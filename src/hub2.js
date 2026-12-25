'use strict';
/* NIKA Hub rc.49 — Routing 2.0 + Brain integration layer (rc.84 honesty:
 * Brain OFF = no learning recording, no supervision cycles, no adaptive
 * score in router2 (q neutral/undefined). Modes are advisory labels;
 * deterministic routing is unchanged by a mode. Most Brain actions are
 * LOG-ONLY here (see BRAIN_EXECUTED_ACTIONS) and voice says so. Judge
 * and prediction are retired/not wired; reflex decideRoute is a pure
 * library only (router2 is the request path); guardrails are wired in
 * order() below as a post-order assertion filter. The adaptive score
 * is a reliability score — no per-request answer-quality signal exists,
 * so it is never labelled quality unless quality samples were supplied.
 * Wraps the pure cores (src/router2.js, src/brain.mjs) with persistence:
 * hub_* tables, quota buckets + leases, provider data-terms approval,
 * shadow-mode disagreement log, Brain supervision (10s cycle), voice and
 * the notification store. Server.js owns HTTP/inference; this module owns
 * ordering, reservation, failover state and Brain wiring. No secrets here.
 */
const crypto = require('crypto');
const R2 = require('./router2');
const GW = require('./gateway');
const FR = require('./free-rank');
let Brain = null;
try { Brain = require('./brain.mjs'); } catch (e) { Brain = null; }

const uid = () => crypto.randomUUID();
const iso = (ms) => new Date(ms == null ? Date.now() : ms).toISOString();

/* ---------------- schema ---------------- */
function ensureSchema(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS hub_provider_terms(provider_id TEXT PRIMARY KEY,
  terms_class TEXT NOT NULL DEFAULT 'unknown', approved_internal INTEGER NOT NULL DEFAULT 0,
  approved_at TEXT, approved_by TEXT, notes TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS hub_quota_buckets(id TEXT PRIMARY KEY, provider_id TEXT,
  model_id TEXT, pool_id TEXT, kind TEXT NOT NULL, label TEXT, limit_v REAL,
  used REAL NOT NULL DEFAULT 0, reserved REAL NOT NULL DEFAULT 0,
  window TEXT, reset_at TEXT, source TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS hub_leases(id TEXT PRIMARY KEY, bucket_id TEXT,
  request_id TEXT, route_id TEXT, amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active', outcome TEXT,
  created_at TEXT, expires_at TEXT, settled_at TEXT);
CREATE TABLE IF NOT EXISTS hub_route_state(route_id TEXT PRIMARY KEY, provider_id TEXT,
  model_id TEXT, health TEXT DEFAULT 'unknown', ttft_ms REAL, latency_ms REAL,
  ok_count INTEGER NOT NULL DEFAULT 0, fail_count INTEGER NOT NULL DEFAULT 0,
  cooled_until INTEGER, exhausted INTEGER NOT NULL DEFAULT 0,
  dead INTEGER NOT NULL DEFAULT 0, suspect INTEGER NOT NULL DEFAULT 0,
  context_cap INTEGER, last_empty_at INTEGER, last_checked_at TEXT,
  last_error TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS hub_shadow_log(id TEXT PRIMARY KEY, request_id TEXT,
  legacy_top TEXT, new_top TEXT, agree INTEGER, detail TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS hub_router_events(id TEXT PRIMARY KEY, request_id TEXT,
  kind TEXT, detail TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS hub_brain_state(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS hub_brain_voice(id TEXT PRIMARY KEY, level TEXT,
  what TEXT, why TEXT, did TEXT, needs TEXT, at TEXT, read INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS hub_notifications(id TEXT PRIMARY KEY, kind TEXT,
  title TEXT, desc TEXT, model_id TEXT, provider_id TEXT, page TEXT,
  read INTEGER NOT NULL DEFAULT 0, dismissed INTEGER NOT NULL DEFAULT 0,
  dedupe_key TEXT UNIQUE, at TEXT, read_at TEXT);
CREATE TABLE IF NOT EXISTS hub_speed_samples(id TEXT PRIMARY KEY, model_id TEXT,
  provider_id TEXT, ttft_ms REAL, latency_ms REAL, source TEXT, at TEXT);
CREATE INDEX IF NOT EXISTS hub_leases_status ON hub_leases(status);
CREATE INDEX IF NOT EXISTS hub_buckets_provider ON hub_quota_buckets(provider_id);
CREATE INDEX IF NOT EXISTS hub_notif_read ON hub_notifications(read,dismissed);
`);
  // rc.62: persist 403 pair-blocks (provider+model entitlement) so a
  // dead pair leaves Auto and the picker instead of failing every time.
  try { const cols = db.prepare('PRAGMA table_info(hub_route_state)').all()
      .map(c => c.name);
    if (!cols.includes('blocked_until'))
      db.exec('ALTER TABLE hub_route_state ADD COLUMN blocked_until INTEGER');
  } catch {}
  // Restart recovery (T17): leases from a previous process are stale.
  // Release their reservations; never double-count quota after a restart.
  const stale = db.prepare("SELECT * FROM hub_leases WHERE status='active'").all();
  for (const l of stale) {
    db.prepare('UPDATE hub_quota_buckets SET reserved=MAX(0,reserved-?) WHERE id=?')
      .run(l.amount, l.bucket_id);
    db.prepare("UPDATE hub_leases SET status='expired',outcome='restart_recovery',settled_at=? WHERE id=?")
      .run(iso(), l.id);
  }
  // Settings defaults (INSERT OR IGNORE: owner edits survive upgrades).
  const ins = db.prepare('INSERT OR IGNORE INTO settings(k,v) VALUES(?,?)');
  ins.run('router_mode', process.env.NIKA_ROUTER || 'new'); // legacy|shadow|new
  ins.run('brain_paused', '0'); ins.run('brain_enabled', '0');
  seedTerms(db);
  syncBuckets(db);
  return { staleLeasesReleased: stale.length };
}

/* Provider data-terms: internal material only to owner-approved providers.
 * A provider starts UNAPPROVED (terms_class 'unknown', public material only).
 * Consent is recorded ONLY by an explicit owner action through approveTerms
 * (the Providers -> provider -> Configuration -> Data terms control, or the
 * one-screen re-confirmation below). Connecting a provider, adding a model,
 * seeding, or the legacy terms_reviewed flag never creates an approval. */
const TERMS_CONTROL = 'Providers → select the provider → Configuration → Data terms → Approve for internal material';
/* Owner approval given 2026-12-23 for exactly these six providers (Groq was
 * NOT in it). It is provenance for a re-confirmation screen only: nothing is
 * approved from this list until the owner clicks that screen's button, and
 * only providers that exist in this database and are still unapproved are
 * listed there. */
const TERMS_RECONFIRM = Object.freeze({
  provenanceDate: '2026-12-23',
  providers: Object.freeze([
    { id: 'cerebras', name: 'Cerebras' },
    { id: 'openrouter', name: 'OpenRouter' },
    { id: 'cloudflare', name: 'Cloudflare' },
    { id: 'google', name: 'Google' },
    { id: 'mistral', name: 'Mistral' },
    { id: 'nvidia', name: 'NVIDIA' },
  ]),
  excluded: Object.freeze([{ id: 'groq', name: 'Groq' }]),
});
const TERMS_SEED_MIGRATION_KEY = 'terms_seed_migration_rc84';
function seedTerms(db) {
  const provs = db.prepare('SELECT id,terms_reviewed FROM providers').all();
  const ins = db.prepare(`INSERT OR IGNORE INTO hub_provider_terms
    (provider_id,terms_class,approved_internal,approved_at,approved_by,notes,updated_at)
    VALUES(?,?,?,?,?,?,?)`);
  for (const p of provs) {
    // terms_reviewed was hard-coded true by the old connect UI. It was never
    // an owner approval for internal material — seed Unknown. INSERT OR
    // IGNORE: an existing row (approved or not) is never rewritten here.
    ins.run(p.id, 'unknown', 0, null, null,
      'Data terms not approved by owner — public material only until approved in ' + TERMS_CONTROL, iso());
  }
  /* One-time migration (rc.84): invalidate approvals auto-carried in
   * rc.49-rc.51 from the old connect flag (not owner clicks), exactly once,
   * recorded by a settings marker. Only those providers' terms_reviewed
   * mirror is cleared — never every provider's, and never again on later
   * seedTerms/termsList/startup calls, so a real owner approval and its
   * mirror survive restarts and re-seeding. */
  try {
    const done = db.prepare('SELECT v FROM settings WHERE k=?')
      .get(TERMS_SEED_MIGRATION_KEY);
    if (!done) {
      const carried = db.prepare(`SELECT provider_id FROM hub_provider_terms
        WHERE notes='Carried from existing terms_reviewed flag'`).all();
      for (const r of carried) {
        db.prepare(`UPDATE hub_provider_terms SET terms_class='unknown',
          approved_internal=0, approved_at=NULL, approved_by=NULL,
          notes='Previous approved label was auto-carried from the old connect flag, not an owner approval — removed in rc.52. Public material only until you approve in ${TERMS_CONTROL}.',
          updated_at=? WHERE provider_id=?`).run(iso(), r.provider_id);
        db.prepare('UPDATE providers SET terms_reviewed=0 WHERE id=?')
          .run(r.provider_id);
      }
      /* Do not burn the one-time migration on an empty database (fresh
       * install / schema creation before any provider exists): leave the
       * marker unset until there is a provider population to migrate. */
      if (carried.length || provs.length)
        db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)')
          .run(TERMS_SEED_MIGRATION_KEY, iso());
    }
  } catch { /* settings unavailable (unit DB): seeding above still stands */ }
}
function termsOf(db, providerId) {
  let row = db.prepare('SELECT * FROM hub_provider_terms WHERE provider_id=?').get(providerId);
  if (!row) { seedTerms(db); row = db.prepare('SELECT * FROM hub_provider_terms WHERE provider_id=?').get(providerId); }
  return row || { provider_id: providerId, terms_class: 'unknown', approved_internal: 0 };
}
function providerExists(db, providerId) {
  try { return !!db.prepare('SELECT id FROM providers WHERE id=?').get(providerId); }
  catch { return false; }
}
function approveTerms(db, providerId, approved, by, notes) {
  if (!providerExists(db, providerId))
    throw Object.assign(new Error('Provider not found: ' + providerId),
      { code: 'provider_not_found', status: 404 });
  if (typeof approved !== 'boolean')
    throw Object.assign(new Error('approved_internal must be true or false'),
      { code: 'approved_internal_required', status: 400 });
  db.prepare(`INSERT INTO hub_provider_terms(provider_id,terms_class,approved_internal,approved_at,approved_by,notes,updated_at)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(provider_id) DO UPDATE SET
    terms_class=excluded.terms_class,approved_internal=excluded.approved_internal,
    approved_at=excluded.approved_at,approved_by=excluded.approved_by,
    notes=excluded.notes,updated_at=excluded.updated_at`)
    .run(providerId, approved ? 'approved' : 'unknown', approved ? 1 : 0,
      approved ? iso() : null, approved ? (by || 'owner') : null,
      notes || (approved ? 'Owner approved this provider for internal material'
               : 'Approval withdrawn — public material only'), iso());
  try { db.prepare('UPDATE providers SET terms_reviewed=? WHERE id=?').run(approved?1:0, providerId); } catch {}
  return termsOf(db, providerId);
}
/* The one-screen re-confirmation state: only the six 2026-12-23 providers
 * that exist in this database AND are still unapproved. Empty => no screen.
 * Groq is never listed. Reading this approves nothing. */
function termsReconfirmation(db) {
  seedTerms(db);
  const providers = [];
  for (const p of TERMS_RECONFIRM.providers) {
    const row = db.prepare('SELECT id,name FROM providers WHERE id=?').get(p.id);
    if (!row) continue;
    if (termsOf(db, p.id).approved_internal === 1) continue;
    providers.push({ id: p.id, name: p.name }); // canonical provenance name
  }
  return { show: providers.length > 0, provenance_date: TERMS_RECONFIRM.provenanceDate,
    providers, excluded: TERMS_RECONFIRM.excluded.map(x => ({ ...x })) };
}
/* The owner's one click on that screen. Approves exactly the listed IDs the
 * caller sends — each must exist and be one of the six; anything else
 * (including Groq) is refused and nothing is approved. Never called by
 * seeding, startup, connect, or routing. */
function reconfirmTerms(db, providerIds, by) {
  const allowed = new Set(TERMS_RECONFIRM.providers.map(p => p.id));
  const ids = [...new Set((providerIds || []).map(x => String(x || '').trim()).filter(Boolean))];
  if (!ids.length)
    throw Object.assign(new Error('provider_ids must list the providers to approve'),
      { code: 'provider_ids_required', status: 400 });
  for (const id of ids) {
    if (!allowed.has(id))
      throw Object.assign(new Error(id + ' was not in the 2026-12-23 approval and cannot be approved from the re-confirmation screen; approve it individually in ' + TERMS_CONTROL + ' if you choose.'),
        { code: 'not_in_reconfirmation', status: 400 });
    if (!providerExists(db, id))
      throw Object.assign(new Error('Provider not found: ' + id),
        { code: 'provider_not_found', status: 404 });
  }
  return ids.map(id => approveTerms(db, id, true, by || 'owner',
    'Owner re-confirmed the 2026-12-23 data-terms approval for internal material'));
}
/* An endpoint change is a new data destination: a prior approval does not
 * carry to it. Flag the provider needs_reconfirm and suspend the approval
 * (public-only) until the owner approves again in the Data terms control.
 * Same URL (trailing slash aside) or a never-approved provider: no change. */
function flagTermsForBaseUrlChange(db, providerId, oldUrl, newUrl) {
  const norm = (u) => String(u || '').trim().replace(/\/+$/, '');
  if (!oldUrl || !newUrl || norm(oldUrl) === norm(newUrl)) return false;
  let row = null;
  try { row = db.prepare('SELECT * FROM hub_provider_terms WHERE provider_id=?').get(providerId); } catch {}
  if (!row || row.approved_internal !== 1) return false;
  db.prepare(`UPDATE hub_provider_terms SET terms_class='needs_reconfirm',
    approved_internal=0, approved_at=NULL, approved_by=NULL,
    notes=?, updated_at=? WHERE provider_id=?`)
    .run('Provider endpoint (base URL) changed — data-terms approval suspended until you re-confirm in ' + TERMS_CONTROL + '. Public material only until then.',
      iso(), providerId);
  try { db.prepare('UPDATE providers SET terms_reviewed=0 WHERE id=?').run(providerId); } catch {}
  return true;
}
/* Reset (full / connections) removes providers, so their approvals go too:
 * a provider recreated later under the same id must not resurrect consent. */
function clearTerms(db) {
  try { return db.prepare('DELETE FROM hub_provider_terms').run().changes; }
  catch { return 0; }
}
function termsList(db) {
  seedTerms(db);
  return db.prepare(`SELECT t.*,p.name,p.enabled FROM hub_provider_terms t
    LEFT JOIN providers p ON p.id=t.provider_id ORDER BY p.name,t.provider_id`).all()
    .map(r => ({ provider_id: r.provider_id, name: r.name || r.provider_id,
      enabled: !!r.enabled, terms_class: r.terms_class,
      approved_internal: !!r.approved_internal, approved_at: r.approved_at,
      approved_by: r.approved_by, notes: r.notes,
      needs_reconfirm: r.terms_class === 'needs_reconfirm',
      allowed_classes: r.approved_internal ? ['public', 'internal'] : ['public'] }));
}
function termsApprovedSet(db) {
  try {
    return new Set(db.prepare(
      'SELECT provider_id FROM hub_provider_terms WHERE approved_internal=1')
      .all().map(r => r.provider_id));
  } catch { return new Set(); }
}
/* The single terms-gate rule, shared by candidateStages (every modality,
 * legacy/shadow/new), HUB2.order and router2:
 *   public       -> any provider
 *   internal     -> local, or owner-approved for data terms
 *   confidential -> local only, unless the owner set confidential routing
 *                   to approved_cloud, then local or approved (never
 *                   an unapproved cloud provider)
 *   restricted   -> local only, always (approval never opens it)
 *   anything else-> treated as confidential (fail closed, as the classifier
 *                   normalizes unknown labels to confidential) */
function normalizeTermsClass(classification) {
  const c = String(classification || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (['public', 'internal', 'confidential', 'restricted'].includes(c)) return c;
  if (['local_only', 'localonly', 'private', 'secret', 'top_secret'].includes(c)) return 'restricted';
  return 'confidential';
}
function termsAllows(classification, opts) {
  const o = opts || {};
  if (o.local) return true;
  const cls = normalizeTermsClass(classification);
  if (cls === 'public') return true;
  if (cls === 'restricted') return false;
  if (cls === 'confidential' && o.confidentialRouting !== 'approved_cloud') return false;
  return o.approved === true;
}

/* ---------------- quota buckets ----------------
 * Kinds carry their own plain label so a per-minute limit is never shown
 * as a daily one (and vice versa). Unknown limit stays NULL = Unknown. */
const BUCKET_LABELS = {
  requests_per_minute: 'requests per minute',
  tokens_per_minute: 'tokens per minute',
  requests_per_day: 'requests per day',
  tokens_per_day: 'tokens per day',
  neurons_per_day: 'neurons per day',
  requests: 'requests (pool)',
  tokens: 'tokens (pool)',
  cost_micro: 'cost (micro-USD)',
};
const bucketLabel = (kind) => BUCKET_LABELS[kind] || kind;

function upsertBucket(db, b) {
  const id = b.id || [b.provider_id || '', b.model_id || '', b.kind].join('|');
  const ex = db.prepare('SELECT * FROM hub_quota_buckets WHERE id=?').get(id);
  if (ex) {
    db.prepare(`UPDATE hub_quota_buckets SET limit_v=?,window=?,reset_at=COALESCE(?,reset_at),
      source=?,label=?,updated_at=? WHERE id=?`)
      .run(b.limit_v === undefined ? ex.limit_v : b.limit_v, b.window || ex.window,
        b.reset_at || null, b.source || ex.source, bucketLabel(b.kind), iso(), id);
  } else {
    db.prepare(`INSERT INTO hub_quota_buckets(id,provider_id,model_id,pool_id,kind,label,
      limit_v,used,reserved,window,reset_at,source,updated_at) VALUES(?,?,?,?,?,?,?,0,0,?,?,?,?)`)
      .run(id, b.provider_id || null, b.model_id || null, b.pool_id || null, b.kind,
        bucketLabel(b.kind), b.limit_v === undefined ? null : b.limit_v,
        b.window || null, b.reset_at || null, b.source || null, iso());
  }
  return id;
}
/* Sync buckets from capacity pools + catalog-stated per-minute limits.
 * Only numbers already recorded in the Hub are used; nothing invented. */
function syncBuckets(db) {
  try {
    for (const p of db.prepare('SELECT * FROM capacity_pools').all()) {
      if (p.quota_tokens !== null && p.quota_tokens !== undefined)
        upsertBucket(db, { id: 'pool|' + p.id + '|tokens', provider_id: p.provider_id,
          model_id: p.model_id, pool_id: p.id, kind: 'tokens',
          limit_v: null, window: 'pool', reset_at: p.reset_at, source: 'capacity_pool' });
      if (p.quota_requests !== null && p.quota_requests !== undefined)
        upsertBucket(db, { id: 'pool|' + p.id + '|requests', provider_id: p.provider_id,
          model_id: p.model_id, pool_id: p.id, kind: 'requests',
          limit_v: null, window: 'pool', reset_at: p.reset_at, source: 'capacity_pool' });
      if (p.provider_id === 'cloudflare')
        upsertBucket(db, { provider_id: 'cloudflare', model_id: p.model_id,
          pool_id: p.id, kind: 'neurons_per_day', limit_v: null,
          window: 'day', reset_at: p.reset_at, source: 'cloudflare_neurons_unknown_limit' });
    }
    // Catalog-stated per-minute limits (evidence text already in the Hub).
    for (const pr of db.prepare('SELECT id,quota_info FROM catalog_presets').all()) {
      const q = String(pr.quota_info || '');
      const rpm = q.match(/([\d,]+)\s*(?:requests?|req)\s*(?:\/|per\s*)min/i)
        || q.match(/\bRPM\s*([\d,]+)/i);
      if (rpm) upsertBucket(db, { provider_id: pr.id, kind: 'requests_per_minute',
        limit_v: Number(rpm[1].replace(/,/g, '')), window: 'minute',
        source: 'catalog_quota_info' });
      const tpm = q.match(/([\d,]+)\s*tokens?\s*(?:\/|per\s*)min/i)
        || q.match(/\bTPM\s*([\d,]+)/i);
      if (tpm) upsertBucket(db, { provider_id: pr.id, kind: 'tokens_per_minute',
        limit_v: Number(tpm[1].replace(/,/g, '')), window: 'minute',
        source: 'catalog_quota_info' });
    }
    if (db.prepare("SELECT id FROM providers WHERE id='cloudflare'").get())
      upsertBucket(db, { provider_id: 'cloudflare', kind: 'neurons_per_day',
        limit_v: null, window: 'day', source: 'cloudflare_free_neurons' });
  } catch (e) { /* buckets are additive; never block startup */ }
}
function bucketsFor(db, model) {
  return db.prepare(`SELECT * FROM hub_quota_buckets
    WHERE provider_id=? AND (model_id IS NULL OR model_id=?)`)
    .all(model.provider_id, model.id);
}
function bucketView(b) {
  const known = b.limit_v !== null && b.limit_v !== undefined;
  return { id: b.id, provider_id: b.provider_id, model_id: b.model_id, kind: b.kind,
    label: b.label || bucketLabel(b.kind),
    limit: known ? b.limit_v : null, limit_label: known ? String(b.limit_v) : 'Unknown',
    used: b.used, reserved: b.reserved,
    remaining: known ? Math.max(0, b.limit_v - b.used - b.reserved) : null,
    remaining_label: known ? String(Math.max(0, b.limit_v - b.used - b.reserved)) : 'Unknown',
    window: b.window, reset_at: b.reset_at, source: b.source };
}

/* Reserve every applicable bucket or none, in one IMMEDIATE transaction
 * (T4: one slot, 50 concurrent -> exactly one lease). Amounts: 1 request,
 * est tokens, neurons estimated as tokens for Cloudflare when a limit is
 * known (labelled estimate in the lease outcome). Unknown-limit buckets
 * are recorded but never block (Unknown is not zero). */
function reserve(db, model, est, requestId) {
  const buckets = bucketsFor(db, model).filter(b => b.limit_v !== null && b.limit_v !== undefined);
  if (!buckets.length) return { ok: true, leases: [] };
  const nowMs = Date.now();
  const amountFor = (b) => {
    switch (b.kind) {
      case 'requests_per_minute': case 'requests_per_day': case 'requests': return 1;
      case 'tokens_per_minute': case 'tokens_per_day': case 'tokens':
        return Math.ceil((est.tokens_in || 0) * 1.15) + (est.tokens_out || 0);
      case 'neurons_per_day':
        return Math.ceil((est.tokens_in || 0) * 1.15) + (est.tokens_out || 0);
      case 'cost_micro': return est.cost_micro || 0;
      default: return 1;
    }
  };
  db.exec('BEGIN IMMEDIATE');
  try {
    const leases = [];
    for (const b0 of buckets) {
      let b = db.prepare('SELECT * FROM hub_quota_buckets WHERE id=?').get(b0.id);
      // Window reset: per-minute/day buckets replenish at reset_at.
      if (b.reset_at && Date.parse(b.reset_at) <= nowMs) {
        const next = b.window === 'minute' ? nowMs + 60000
          : b.window === 'day' ? nowMs + 86400000 : null;
        db.prepare('UPDATE hub_quota_buckets SET used=0,reset_at=? WHERE id=?')
          .run(next ? iso(next) : null, b.id);
        b = db.prepare('SELECT * FROM hub_quota_buckets WHERE id=?').get(b.id);
      } else if (!b.reset_at && (b.window === 'minute' || b.window === 'day')) {
        const next = nowMs + (b.window === 'minute' ? 60000 : 86400000);
        db.prepare('UPDATE hub_quota_buckets SET reset_at=? WHERE id=?').run(iso(next), b.id);
        b.reset_at = iso(next);
      }
      const amount = amountFor(b);
      if (b.used + b.reserved + amount > b.limit_v) {
        db.exec('ROLLBACK');
        return { ok: false, reason: 'BUCKET_FULL', bucket: bucketView(b),
          retry_after_ms: b.reset_at ? Math.max(0, Date.parse(b.reset_at) - nowMs) : null };
      }
      const leaseId = uid();
      db.prepare('UPDATE hub_quota_buckets SET reserved=reserved+?,updated_at=? WHERE id=?')
        .run(amount, iso(), b.id);
      db.prepare(`INSERT INTO hub_leases(id,bucket_id,request_id,route_id,amount,status,created_at,expires_at)
        VALUES(?,?,?,?,?,'active',?,?)`)
        .run(leaseId, b.id, requestId || null, model.id, amount, iso(), iso(nowMs + 10 * 60000));
      leases.push({ id: leaseId, bucket_id: b.id, amount, kind: b.kind });
    }
    db.exec('COMMIT');
    return { ok: true, leases };
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    throw e;
  }
}
function settle(db, leases, outcome, actualTokens) {
  for (const l of leases || []) {
    const row = db.prepare('SELECT * FROM hub_leases WHERE id=?').get(l.id);
    if (!row || row.status !== 'active') continue;
    if (outcome === 'success') {
      // Convert reservation to used; token-like buckets settle at actuals.
      let usedAmt = row.amount;
      const b = db.prepare('SELECT * FROM hub_quota_buckets WHERE id=?').get(row.bucket_id);
      if (b && /tokens|neurons/.test(b.kind) && actualTokens != null)
        usedAmt = Math.max(0, Math.round(actualTokens));
      db.prepare('UPDATE hub_quota_buckets SET reserved=MAX(0,reserved-?),used=used+?,updated_at=? WHERE id=?')
        .run(row.amount, usedAmt, iso(), row.bucket_id);
      db.prepare("UPDATE hub_leases SET status='settled',outcome='success',settled_at=? WHERE id=?")
        .run(iso(), l.id);
    } else {
      db.prepare('UPDATE hub_quota_buckets SET reserved=MAX(0,reserved-?),updated_at=? WHERE id=?')
        .run(row.amount, iso(), row.bucket_id);
      db.prepare("UPDATE hub_leases SET status='released',outcome=?,settled_at=? WHERE id=?")
        .run(outcome || 'released', iso(), l.id);
    }
  }
}

/* ---------------- route state / health / speed ---------------- */
function routeState(db, routeId) {
  return db.prepare('SELECT * FROM hub_route_state WHERE route_id=?').get(routeId) || null;
}
function recordSpeed(db, model, ttftMs, latencyMs, source) {
  try {
    db.prepare(`INSERT INTO hub_speed_samples(id,model_id,provider_id,ttft_ms,latency_ms,source,at)
      VALUES(?,?,?,?,?,?,?)`).run(uid(), model.id, model.provider_id,
      ttftMs == null ? null : Math.round(ttftMs),
      latencyMs == null ? null : Math.round(latencyMs), source || 'inference', iso());
    const prev = routeState(db, model.id);
    const blend = (old, v) => v == null ? old : (old == null ? v : Math.round(old * 0.6 + v * 0.4));
    db.prepare(`INSERT INTO hub_route_state(route_id,provider_id,model_id,ttft_ms,latency_ms,last_checked_at,updated_at)
      VALUES(?,?,?,?,?,?,?) ON CONFLICT(route_id) DO UPDATE SET
      ttft_ms=excluded.ttft_ms,latency_ms=excluded.latency_ms,
      last_checked_at=excluded.last_checked_at,updated_at=excluded.updated_at`)
      .run(model.id, model.provider_id, model.id,
        blend(prev && prev.ttft_ms, ttftMs), blend(prev && prev.latency_ms, latencyMs),
        iso(), iso());
  } catch {}
}
function recordOutcome(db, model, ok, error) {
  try {
    const prev = routeState(db, model.id);
    db.prepare(`INSERT INTO hub_route_state(route_id,provider_id,model_id,ok_count,fail_count,health,last_checked_at,last_error,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(route_id) DO UPDATE SET
      ok_count=excluded.ok_count,fail_count=excluded.fail_count,health=excluded.health,
      last_checked_at=excluded.last_checked_at,last_error=excluded.last_error,updated_at=excluded.updated_at`)
      .run(model.id, model.provider_id, model.id,
        (prev ? prev.ok_count : 0) + (ok ? 1 : 0),
        (prev ? prev.fail_count : 0) + (ok ? 0 : 1),
        ok ? 'green' : ((prev && prev.fail_count >= 2) ? 'red' : 'yellow'),
        iso(), ok ? null : String((error && error.message) || error || '').slice(0, 200), iso());
  } catch {}
}
/* Persist router2 failure state so ordering survives restarts. */
function persistFailure(db, model, verdict) {
  try {
    const prev = routeState(db, model.id) || {};
    const patch = { cooled_until: prev.cooled_until || null,
      exhausted: prev.exhausted || 0, dead: prev.dead || 0,
      suspect: prev.suspect || 0, context_cap: prev.context_cap || null,
      blocked_until: prev.blocked_until || null,
      last_empty_at: prev.last_empty_at || null };
    if (verdict.code === 'RATE_LIMITED') patch.cooled_until = verdict.resetAt;
    if (verdict.code === 'BUDGET_EXHAUSTED') patch.exhausted = 1;
    if (verdict.code === 'ROUTE_DEAD') patch.dead = 1;
    if (verdict.code === 'UNSUPPORTED_SUSPECT') patch.suspect = 1;
    if (verdict.code === 'CONTEXT_LOWERED' && Number.isFinite(verdict.contextCap))
      patch.context_cap = verdict.contextCap;
    if (verdict.code === 'EMPTY_RESPONSE') patch.last_empty_at = Date.now();
    if (verdict.code === 'PAIR_BLOCKED') patch.blocked_until = Date.now() + 6 * 3600e3;
    db.prepare(`INSERT INTO hub_route_state(route_id,provider_id,model_id,cooled_until,exhausted,dead,suspect,context_cap,last_empty_at,blocked_until,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(route_id) DO UPDATE SET
      cooled_until=excluded.cooled_until,exhausted=excluded.exhausted,dead=excluded.dead,
      suspect=excluded.suspect,context_cap=excluded.context_cap,
      last_empty_at=excluded.last_empty_at,blocked_until=excluded.blocked_until,updated_at=excluded.updated_at`)
      .run(model.id, model.provider_id, model.upstream_id || model.id, patch.cooled_until, patch.exhausted,
        patch.dead, patch.suspect, patch.context_cap, patch.last_empty_at,
        patch.blocked_until, iso());
    if (verdict.code === 'KEY_DEAD' && verdict.keyId)
      db.prepare("UPDATE provider_keys SET cooldown_until=?,cooldown_reason='401 key rejected' WHERE id=?")
        .run(iso(Date.now() + 3600000), verdict.keyId);
  } catch {}
}
function routeBlocked(db, model) {
  try { const r = routeState(db, model.id); if (!r) return false;
    return !!(r.dead || r.exhausted ||
      (r.blocked_until && r.blocked_until > Date.now()));
  } catch { return false; }
}
function routerStateFromDb(db) {
  const st = R2.createState();
  const nowMs = Date.now();
  for (const r of db.prepare('SELECT * FROM hub_route_state').all()) {
    if (r.cooled_until && r.cooled_until > nowMs) st.cooledPools.set(r.provider_id + ':' + r.route_id, r.cooled_until);
    if (r.exhausted) { st.exhausted.add(r.provider_id + ':' + r.route_id); }
    if (r.dead) st.routeDead.add(r.route_id);
    if (r.suspect) st.suspect.add(r.route_id);
    if (r.context_cap) st.contextCaps.set(r.route_id, r.context_cap);
    if (r.last_empty_at) st.emptyAt.set(r.route_id, r.last_empty_at);
    if (r.blocked_until && r.blocked_until > nowMs)
      st.blockedPairs.add(r.provider_id + '::' + r.model_id);
  }
  return st;
}

/* ---------------- candidate building + ordering ---------------- */
function profileOf(reqModel, profile, body) {
  if (body && body._goal) return body._goal.profile;
  const p = (body && body.nika && body.nika.profile) || profile || '';
  if (/code|coding/.test(p)) return 'coding';
  if (/reason/.test(p)) return 'reasoning';
  if (/fast/.test(p)) return 'fast';
  if (/best|heavy/.test(p) || reqModel === 'auto:best') return 'heavy';
  if (/agent/.test(p)) return 'agent';
  return 'general';
}
function buildCandidate(db, m, ctx) {
  const cls = GW.effectiveClass(m);
  const local = cls === 'local';
  const priceKnown = m.price_in !== null && m.price_in !== undefined
    || m.price_out !== null && m.price_out !== undefined;
  const canBill = local ? false
    : cls === 'free' ? false
    : cls === 'limited_time_paid' ? !(((m.price_in || 0) === 0) && ((m.price_out || 0) === 0) && priceKnown)
    : true; // paid / unknown: can bill (T6 — "free" that might bill is money lane)
  const rs = routeState(db, m.id);
  const health = ctx.healthOf ? ctx.healthOf(m.id) : { status: 'unknown' };
  const pool = ctx.poolFor ? ctx.poolFor(m.id) : null;
  const caps = (() => { try { return JSON.parse(m.capabilities || '{}'); } catch { return {}; } })();
  const capabilities = [];
  if (caps.tools !== false) capabilities.push('tools');
  if (caps.vision) capabilities.push('vision');
  if (caps.json !== false) capabilities.push('json');
  const buckets = bucketsFor(db, m).map(b => ({
    id: b.id, kind: b.kind, limit: b.limit_v, used: b.used, reserved: b.reserved }));
  // Brain OFF (or paused): q stays undefined = router2 neutral prior.
  // Callers pass brainScores={} when off (brainScores() gates on the
  // setting); ctx.brainEnabled===false is a second, explicit gate.
  const learning = ctx.brainEnabled === false ? null
    : ctx.brainScores && ctx.brainScores[m.provider_id + ':' + m.id];
  return {
    id: m.id, providerId: m.provider_id, modelId: m.upstream_id,
    poolId: m.provider_id + ':' + m.id, approved: true,
    userState: ctx.overrides[m.id] === 'exclude' ? 'exclude'
      : ctx.overrides[m.id] === 'include' ? 'include' : 'default',
    chat: (()=>{try{return require('./hero').modalitiesOf(m).includes('chat');}catch{return m.modality==='chat'||!m.modality;}})(), capabilities,
    contextTokens: (rs && rs.context_cap) || m.context_limit || null,
    local, canBill, limited: cls === 'limited_time_paid',
    expiresAt: pool && pool.expires_at ? Date.parse(pool.expires_at) : null,
    priceInPerM: m.price_in, priceOutPerM: m.price_out,
    hasKey: true, // hard-filtered upstream (usable key / keyless local)
    termsApproved: termsOf(db, m.provider_id).approved_internal === 1,
    privacyOk: local || termsOf(db, m.provider_id).approved_internal === 1,
    unstable: health.status === 'yellow' || health.status === 'red',
    health: health.status === 'red' ? 'unstable' : health.status,
    // Deterministic intelligence prior always ranks free models (not Brain
    // learning); Brain reliability score blends in only when Brain is ON
    // with >=3 samples. Brain OFF still stops learning/adaptive influence.
    q: (() => { const intel = FR.intelligence(m).value;
      return learning && learning.samples >= 3
        ? Math.round((intel * 0.6 + learning.score * 0.4) * 1000) / 1000 : intel; })(),
    qKind: learning && learning.samples >= 3
      ? 'intelligence+reliability' : 'intelligence',
    qLabel: learning && learning.samples >= 3
      ? 'intelligence prior + Brain reliability score'
      : 'intelligence prior (measured quality overrides when available)',
    ok: rs ? rs.ok_count : 0, fail: rs ? rs.fail_count : 0,
    ttftMs: rs && rs.ttft_ms != null ? rs.ttft_ms
      : (health.latency_ms != null ? health.latency_ms : null),
    buckets: buckets.filter(b => b.limit !== null && b.limit !== undefined),
    lastEmptyAt: rs ? rs.last_empty_at : null,
    _model: m, _cls: cls,
  };
}
/* Order hard-eligible models with Routing 2.0. ctx: {classification,
 * reqModel, profile, body, est, overrides, healthOf, poolFor, ceilingUsd,
 * spentUsd, exactId, fallbackAllowed, brainScores} */
function order(db, models, ctx) {
  const classification = normalizeTermsClass(ctx.classification);
  const confidentialRouting = ctx.confidentialRouting === 'approved_cloud'
    ? 'approved_cloud' : 'local_only';
  const localOnly = classification === 'restricted'
    || (classification === 'confidential' && confidentialRouting !== 'approved_cloud')
    || ctx.reqModel === 'auto:private';
  const cands = models.map(m => buildCandidate(db, m, ctx));
  // Terms gate (defence in depth behind candidateStages, which is the
  // single point every modality/mode passes): internal and
  // confidential-to-approved-cloud only to approved providers or local;
  // restricted/confidential-local-only never leaves the machine.
  const termsRejected = [];
  const gated = cands.filter(c => {
    if (!termsAllows(classification,
      { local: c.local, approved: c.termsApproved, confidentialRouting })) {
      termsRejected.push(c); return false;
    }
    return true;
  });
  const ceilingMicro = Math.max(0, Math.round(((ctx.ceilingUsd || 0) - (ctx.spentUsd || 0)) * 1e6));
  const req = {
    profile: profileOf(ctx.reqModel, ctx.profile, ctx.body),
    estIn: ctx.est.tokens_in || 0, maxOut: ctx.est.tokens_out || 512,
    requiredCapabilities: ctx.requiredCapabilities || [],
    pinnedRouteId: ctx.exactId && !ctx.fallbackAllowed ? ctx.exactId : null,
    fallbackRouteIds: ctx.chainOrder || null,
    localOnly,
    localFirst: ctx.reqModel === 'auto:private',
    privacy: classification === 'restricted' ? 'restricted' : 'normal',
    classification, confidentialRouting,
    allowPaid: ceilingMicro > 0,
    ceilingMicro,
    activeRouteId: ctx.activeRouteId || null,
  };
  const state = routerStateFromDb(db);
  const { ordered, rejected } = R2.orderCandidates(gated, req,
    { state, includeRejected: true });
  let list = ordered.map(r => ({ ...r.candidate._model,
    _lane: r.lane, _score2: Math.round(r.score.S * 1000) / 1000,
    _scoreParts: r.score, _candidate: r.candidate }));
  // Guardrails wired (rc.84): re-check every ordered candidate against
  // the pure Brain guardrails. This can only DROP a candidate that
  // violates a hard rule (restricted->external, exact substitution,
  // owner exclusion, paid with no ceiling headroom); it never promotes,
  // reorders, or uses the advisory Brain mode. Router2/terms rejections
  // above keep their original reasons.
  const guardrailRejected = [];
  if (Brain && typeof Brain.checkGuardrails === 'function') {
    const excludedIds = Object.keys(ctx.overrides || {})
      .filter(id => ctx.overrides[id] === 'exclude');
    list = list.filter(m => {
      const c = m._candidate;
      const check = Brain.checkGuardrails({
        classification,
        localOnly: classification === 'restricted' || ctx.reqModel === 'auto:private',
        confidentialApproved: classification === 'confidential' && confidentialRouting === 'approved_cloud' && c.termsApproved,
        destination: c.local ? 'local' : 'external',
        model: c.id, provider: c.providerId,
        exactModel: ctx.exactId && !ctx.fallbackAllowed ? ctx.exactId : null,
        excludedModels: excludedIds,
        paid: !c.local && c.canBill !== false,
      }, {
        mode: 'NORMAL', // advisory Brain mode never gates routing
        paidAllowed: ceilingMicro > 0,
        ceiling: (ctx.ceilingUsd || 0), spent: (ctx.spentUsd || 0),
        approvedModels: cands.map(x => x.id),
      });
      if (!check.allowed) {
        guardrailRejected.push({ id: m.id,
          reason: 'GUARDRAIL:' + check.violations[0].rule });
        return false;
      }
      return true;
    });
  }
  for (const m of list) delete m._candidate;
  // Exact + fallback allowed: exact first, then the rest in router order.
  if (ctx.exactId && ctx.fallbackAllowed) {
    const i = list.findIndex(m => m.id === ctx.exactId);
    if (i > 0) { const [m] = list.splice(i, 1); list.unshift(m); }
  }
  return { list, req,
    rejected: [...rejected.map(r => ({ id: r.candidate.id, reason: r.reject })),
      ...termsRejected.map(c => ({ id: c.id, reason: 'TERMS_NOT_APPROVED' })),
      ...guardrailRejected] };
}
function logShadow(db, requestId, legacyList, newList) {
  try {
    const lt = legacyList[0] ? legacyList[0].id : null;
    const nt = newList[0] ? newList[0].id : null;
    db.prepare('INSERT INTO hub_shadow_log(id,request_id,legacy_top,new_top,agree,detail,at) VALUES(?,?,?,?,?,?,?)')
      .run(uid(), requestId || null, lt, nt, lt === nt ? 1 : 0,
        JSON.stringify({ legacy: legacyList.slice(0, 6).map(m => m.id),
          new: newList.slice(0, 6).map(m => m.id) }), iso());
  } catch {}
}
function routerMode(db) {
  const env = process.env.NIKA_ROUTER;
  if (env && ['legacy', 'shadow', 'new'].includes(env)) return env;
  const v = db.prepare("SELECT v FROM settings WHERE k='router_mode'").get();
  return v && ['legacy', 'shadow', 'new'].includes(v.v) ? v.v : 'new';
}

/* ---------------- notifications ---------------- */
const PLAIN_KIND = {
  model_vanished: 'A model is no longer listed by its provider',
  model_live: 'A model is live again',
  update_available: 'A Hub update is available',
  update_failed: 'A Hub update check failed',
  brain: 'NIKA Brain',
  alert: 'Hub alert',
};
function plainTitle(kind, title) {
  if (kind === 'model_vanished')
    return 'A model is no longer listed by its provider';
  return title || PLAIN_KIND[kind] || 'Notification';
}
/* rc.98: notifications are signals, not just display. Every notice is
 * classified by what the Hub actually did with it, within owner consent:
 *  acted   — routing/health/quota already changed because of this signal
 *            (auto-use applied here or verified at its source);
 *  waiting — needs the owner's decision; nothing auto-applied (new model
 *            Add, provider terms approval, Hub update install);
 *  logged  — recorded for the owner/Brain, no automatic change claimed
 *            (Brain advisory, catalog/page changes needing re-verify).
 * The panel shows this state truthfully; Brain sensors carry the counts. */
function ensureNotifColumns(db) {
  try {
    const cols = db.prepare('PRAGMA table_info(hub_notifications)').all()
      .map(c => c.name);
    if (!cols.length) return;
    for (const [col, type] of [['action_state', 'TEXT'],
      ['action_detail', 'TEXT'], ['acted_at', 'TEXT']])
      if (!cols.includes(col))
        db.exec(`ALTER TABLE hub_notifications ADD COLUMN ${col} ${type}`);
  } catch {}
}
function settingJson(db, k, fallback) {
  try {
    const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k);
    return r ? JSON.parse(r.v) : fallback;
  } catch { return fallback; }
}
function applyNotificationSignal(db, n) {
  const kind = n.kind || 'info';
  try {
    if (kind === 'model_live') {
      const health = settingJson(db, 'model_health', {})[n.model_id];
      if (health && health.status === 'green')
        return { state: 'acted', detail: 'Health is green (inference-proven); routing rank already boosts this model.' };
      return { state: 'logged', detail: 'Live signal recorded; health is not green yet, so routing rank is unchanged until a real request proves it.' };
    }
    if (kind === 'model_vanished') {
      // Auto-use: bench the vanished model so Auto stops wasting attempts
      // on it (discovery also demotes; this is idempotent belt-and-braces).
      const modelId = n.model_id
        || (String(n.desc || '').match(/^(\S+)\s+is no longer listed/) || [])[1];
      if (modelId) {
        const cds = settingJson(db, 'model_cooldowns', {});
        if (!cds[modelId] || cds[modelId].until < Date.now())
          cds[modelId] = { until: Date.now() + 6 * 3600e3,
            reason: 'No longer listed by its provider', at: iso() };
        db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)')
          .run('model_cooldowns', JSON.stringify(cds));
        return { state: 'acted', detail: 'Model benched (cooldown) — Auto routes around it until it returns or you re-add it.' };
      }
      return { state: 'logged', detail: 'Vanished-model signal recorded; model id unknown, nothing benched.' };
    }
    if (kind === 'expiry')
      return { state: 'acted', detail: 'Routing draws earliest-expiring capacity first, so this pool is used before it is lost.' };
    if (kind === 'rate_limited' || kind === 'quota')
      return { state: 'acted', detail: 'Cooldown/circuit is active; Auto already routes around this provider until reset.' };
    if (kind === 'free_model_available' || kind === 'model_awaiting_approval')
      return { state: 'waiting', detail: 'Waiting for you: nothing is added until you Connect/Add it in Discovery.' };
    if (kind === 'update_available')
      return { state: 'waiting', detail: 'Waiting for you: update installs only when you click Update now.' };
    if (kind === 'brain')
      return { state: 'logged', detail: 'Brain advisory logged; deterministic routing unchanged unless a real executed action is named.' };
    if (kind === 'official_page_changed' || kind === 'catalog_changed')
      return { state: 'logged', detail: 'Logged for re-verification; catalog/free-tier facts are not auto-changed without your review.' };
    if (kind === 'update_failed')
      return { state: 'logged', detail: 'Update check failure logged; will retry on the next scheduled check.' };
  } catch {}
  return { state: 'logged', detail: 'Recorded; no automatic routing/health/quota change claimed for this signal.' };
}
function notificationActionSummary(db) {
  ensureNotifColumns(db);
  const out = { acted: 0, waiting: 0, logged: 0, recent_acted: [] };
  try {
    for (const r of db.prepare(`SELECT action_state, COUNT(*) c
      FROM hub_notifications WHERE dismissed=0 GROUP BY action_state`).all())
      if (out[r.action_state] !== undefined) out[r.action_state] = r.c;
    out.recent_acted = db.prepare(`SELECT kind,title,action_detail,at
      FROM hub_notifications WHERE dismissed=0 AND action_state='acted'
      ORDER BY at DESC LIMIT 5`).all();
  } catch {}
  return out;
}
/* Quota/rate-limit signals into the panel: an active provider cooldown or
 * open circuit is already acted on by routing — surface it as a notice
 * saying so, once per provider+reset, instead of leaving it invisible. */
function syncQuotaSignals(db) {
  let created = 0;
  try {
    const nowIso = iso();
    for (const k of db.prepare(`SELECT provider_id, MIN(cooldown_until) until
      FROM provider_keys WHERE enabled=1 AND cooldown_until IS NOT NULL
      AND cooldown_until>? GROUP BY provider_id`).all(nowIso)) {
      if (notify(db, { kind: 'rate_limited',
        title: k.provider_id + ' is rate limited — Auto is routing around it',
        desc: 'Cooldown until ' + k.until + '. Failover uses other providers; no action needed.',
        provider_id: k.provider_id, page: 'providers',
        dedupe_key: 'rate:' + k.provider_id + ':' + k.until })) created++;
    }
    const circuits = settingJson(db, 'circuit_state', {});
    for (const [provider, c] of Object.entries(circuits || {})) {
      if (c && (c.benched || (c.state === 'open' && Date.now() < (c.opened_until || 0)))) {
        if (notify(db, { kind: 'rate_limited',
          title: provider + ' circuit open — Auto is routing around it',
          desc: 'Repeated failures opened the circuit; routing skips this provider until it recovers.',
          provider_id: provider, page: 'providers',
          dedupe_key: 'circuit:' + provider + ':' + (c.opened_until || 'benched') })) created++;
      }
    }
  } catch {}
  return created;
}
function notify(db, n) {
  ensureNotifColumns(db);
  const dedupe = n.dedupe_key || null;
  if (dedupe && db.prepare('SELECT id FROM hub_notifications WHERE dedupe_key=?').get(dedupe))
    return null;
  const id = uid();
  const action = applyNotificationSignal(db, n);
  db.prepare(`INSERT INTO hub_notifications(id,kind,title,desc,model_id,provider_id,page,read,dismissed,dedupe_key,at,action_state,action_detail,acted_at)
    VALUES(?,?,?,?,?,?,?,0,0,?,?,?,?,?)`)
    .run(id, n.kind || 'info', plainTitle(n.kind, n.title), n.desc || '',
      n.model_id || null, n.provider_id || null, n.page || null, dedupe, iso(),
      action.state, action.detail, action.state === 'acted' ? iso() : null);
  return id;
}
/* rc.96: an "Update available" notice must vanish by itself once that
 * version (or a newer one) is installed — the owner should never have to
 * dismiss a notice for an update he already applied. Compare versions
 * numerically per segment (rc.100 > rc.99), clear every update_available
 * row at or below the running version, and leave newer notices alone. */
function versionCmp(a, b) {
  const seg = (v) => String(v || '').replace(/^v/, '').split(/[-.]/)
    .map((s) => (/^\d+$/.test(s) ? Number(s) : s));
  const pa = seg(a), pb = seg(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i], y = pb[i];
    if (x === y) continue;
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (typeof x === 'number' && typeof y === 'number') return x - y;
    return String(x).localeCompare(String(y));
  }
  return 0;
}
function clearInstalledUpdateNotifications(db, currentVersion) {
  const current = currentVersion
    || (() => { try { return require('../package.json').version; } catch { return null; } })();
  if (!current) return 0;
  let cleared = 0;
  try {
    const rows = db.prepare(`SELECT id,title,dedupe_key FROM hub_notifications
      WHERE kind='update_available' AND dismissed=0`).all();
    for (const r of rows) {
      const version = String(r.dedupe_key || '').replace(/^update:/, '')
        || String(r.title || '').replace(/^Update available:\s*/, '');
      if (version && versionCmp(current, version) >= 0) {
        db.prepare('UPDATE hub_notifications SET dismissed=1,read=1,read_at=? WHERE id=?')
          .run(iso(), r.id);
        cleared++;
      }
    }
  } catch {}
  return cleared;
}
function notifications(db, limit, currentVersion) {
  ensureNotifColumns(db);
  syncQuotaSignals(db);
  clearInstalledUpdateNotifications(db, currentVersion);
  // Migrate legacy alerts + health notifications once (dedupe by key),
  // so read state persists in one store across restarts.
  try {
    for (const a of db.prepare('SELECT * FROM alerts ORDER BY at DESC LIMIT 50').all())
      notify(db, { kind: a.kind || 'alert', title: plainTitle(a.kind, a.kind),
        desc: String(a.message || '').replace(/^model_vanished:\s*/i, ''),
        dedupe_key: 'alert:' + a.id, page: 'models' });
    const hn = db.prepare("SELECT v FROM settings WHERE k='health_notifications'").get();
    for (const n of JSON.parse((hn && hn.v) || '[]'))
      notify(db, { kind: 'model_live',
        title: (n.display_name || n.model_id || 'Model') + ' is live again',
        desc: n.message || '', model_id: n.model_id, provider_id: n.provider,
        dedupe_key: 'health:' + (n.id || n.model_id + n.at), page: 'models' });
  } catch {}
  // Backfill action state for notices created before rc.98, applying the
  // same signal rules (vanished models get benched even retroactively).
  try {
    for (const r of db.prepare(`SELECT * FROM hub_notifications
      WHERE dismissed=0 AND (action_state IS NULL OR action_state='')`).all()) {
      const a = applyNotificationSignal(db, r);
      db.prepare(`UPDATE hub_notifications SET action_state=?,action_detail=?,
        acted_at=? WHERE id=?`)
        .run(a.state, a.detail, a.state === 'acted' ? iso() : null, r.id);
    }
  } catch {}
  const rows = db.prepare(`SELECT * FROM hub_notifications WHERE dismissed=0
    ORDER BY read ASC, at DESC LIMIT ?`).all(limit || 50);
  return rows.map(r => ({ id: r.id, kind: r.kind, title: r.title, desc: r.desc,
    model_id: r.model_id, provider_id: r.provider_id, page: r.page,
    read: !!r.read, at: r.at, action_state: r.action_state || 'logged',
    action_detail: r.action_detail || '', acted_at: r.acted_at || null }));
}
function markRead(db, id) {
  if (id) db.prepare('UPDATE hub_notifications SET read=1,read_at=? WHERE id=?').run(iso(), id);
  else db.prepare('UPDATE hub_notifications SET read=1,read_at=? WHERE read=0').run(iso());
  // Keep legacy stores in sync so nothing resurrects as unread.
  try {
    db.prepare('UPDATE alerts SET acknowledged=1').run();
    const hn = db.prepare("SELECT v FROM settings WHERE k='health_notifications'").get();
    const notes = JSON.parse((hn && hn.v) || '[]').map(n => ({ ...n, seen: 1 }));
    db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)')
      .run('health_notifications', JSON.stringify(notes));
  } catch {}
  return { unread: db.prepare('SELECT COUNT(*)c FROM hub_notifications WHERE read=0 AND dismissed=0').get().c };
}
function dismiss(db, id) {
  db.prepare('UPDATE hub_notifications SET dismissed=1,read=1,read_at=? WHERE id=?').run(iso(), id);
  return { ok: true };
}

/* ---------------- Brain wiring ---------------- */
let brain = null, brainTimer = null, lastCycle = null, brainDb = null;
let lastSensors = null;
/* Actions this adapter really executes. Everything else the Brain asks
 * for is written to hub_router_events and reported loggedOnly, so voice
 * says logged/recommended — never executed. Deterministic router2 /
 * route-state / key-cooldown handling is what actually benches routes. */
const BRAIN_EXECUTED_ACTIONS = Object.freeze(['health-check', 'release-stale-lease']);
/* Internet probe: cached DNS lookup, refreshed at most every 60s in the
 * background. Unknown (null) until a probe completes — never assumed
 * online. DNS success is labelled as a DNS probe, not full internet. */
const internetProbe = { value: null, checkedAt: null, error: null, inFlight: false };
function refreshInternetProbe(probeFn) {
  if (internetProbe.inFlight) return Promise.resolve(internetProbe);
  if (!probeFn && internetProbe.checkedAt
      && Date.now() - internetProbe.checkedAt < 60_000) {
    return Promise.resolve(internetProbe);
  }
  internetProbe.inFlight = true;
  const run = probeFn
    ? Promise.resolve().then(probeFn)
    : require('dns').promises.lookup('dns.google').then(() => true);
  return run.then((ok) => {
    internetProbe.value = ok !== false;
    internetProbe.error = null;
  }).catch((e) => {
    internetProbe.value = false;
    internetProbe.error = String((e && e.message) || e).slice(0, 200);
  }).finally(() => {
    internetProbe.checkedAt = Date.now();
    internetProbe.inFlight = false;
  }).then(() => internetProbe);
}
/* Real sensor snapshot from existing Hub data only; unknown stays null.
 * Exported for tests. hooks: {approvedModels, providerEnabled,
 * hasUsableKey, internet} — internet only when a caller measured it. */
function brainSensors(db, hooks) {
  const setting = (k) => { try {
    const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k);
    return r && r.v; } catch { return null; } };
  const models = hooks.approvedModels ? hooks.approvedModels() : [];
  const external = models.filter(m => GW.effectiveClass(m) !== 'local'
    && (!hooks.providerEnabled || hooks.providerEnabled(m))
    && (!hooks.hasUsableKey || hooks.hasUsableKey(m)));
  const local = models.filter(m => GW.effectiveClass(m) === 'local');
  const nowMs = Date.now();
  // Cooldown signals already recorded by deterministic routing.
  let cooldownRoutes = [];
  try {
    cooldownRoutes = db.prepare(
      'SELECT route_id,provider_id,cooled_until FROM hub_route_state WHERE cooled_until>?')
      .all(nowMs).map(r => ({ routeId: r.route_id, providerId: r.provider_id,
        until: r.cooled_until }));
    for (const r of db.prepare(
      "SELECT id,provider_id,cooldown_until FROM provider_keys WHERE enabled=1 AND cooldown_until IS NOT NULL AND cooldown_until>?")
      .all(new Date(nowMs).toISOString())) {
      cooldownRoutes.push({ routeId: null, providerId: r.provider_id,
        keyId: r.id, until: Date.parse(r.cooldown_until) || null });
    }
  } catch {}
  // Free allowance from capacity pools that state a number; burn from
  // the last hour of free/limited usage_ledger rows. No rows = unknown
  // burn (forecast stays unknown, never guessed).
  let free = { remaining: null, resetAt: null, burnRatePerMinute: null };
  try {
    const pools = db.prepare(
      'SELECT quota_tokens,reset_at FROM capacity_pools WHERE quota_tokens IS NOT NULL').all();
    if (pools.length) {
      free.remaining = pools.reduce((a, x) => a + (+x.quota_tokens || 0), 0);
      const resets = pools.map(x => Date.parse(x.reset_at || '')).filter(t => t > nowMs);
      free.resetAt = resets.length ? Math.min(...resets) : null;
      const burn = db.prepare(`SELECT COALESCE(SUM(tokens),0) t, COUNT(*) c
        FROM usage_ledger WHERE at>? AND capacity_class IN ('free','limited_time_paid')`)
        .get(new Date(nowMs - 3600e3).toISOString());
      if (burn && burn.c > 0) free.burnRatePerMinute = burn.t / 60;
    }
  } catch {}
  const unapproved = (() => { try {
    return termsList(db).filter(t => t.enabled && !t.approved_internal);
  } catch { return []; } })();
  const pending = (() => { try { return syncPendingApprovals(db); }
    catch { return { pending: 0 }; } })();
  const internet = hooks.internet !== undefined ? hooks.internet
    : internetProbe.value;
  const snapshot = {
    internet, // true | false | null(unknown, probe not done yet)
    internetProbe: { kind: 'dns', checkedAt: internetProbe.checkedAt,
      error: internetProbe.error },
    externalReadyRoutes: external.length,
    externalReady: external.length > 0,
    // Approved local models exist; "ready" is not separately measured,
    // so this is labelled installed/approved, not inference-proven.
    localReady: local.length > 0, localInstalled: local.length > 0,
    paidEnabled: (+setting('paid_ceiling_usd') || 0) > 0,
    ceiling: +setting('paid_ceiling_usd') || 0,
    // Trust is not measured by a real check today: unknown, not true.
    // (Unknown never triggers SAFE; only an explicit false does.)
    dbTrusted: null, keyTrusted: null, brainTrusted: null,
    cooldownRoutes, free,
    // rc.98: notification signals the Hub acted on / awaits / logged, so
    // Brain supervision sees the same truth the panel shows the owner.
    notificationSignals: notificationActionSummary(db),
    opportunities: [...(pending.pending ? [{ kind: 'approve-model',
      id: 'approve-model:pending', what: pending.pending + ' model(s) waiting for your approval',
      why: 'Discovery found models; nothing is added until you approve.',
      needs: 'Open Discovery and Add the ones you want.' }] : []),
    ...unapproved.map(t => ({ kind: 'approve-provider',
      id: 'approve-provider:' + t.provider_id, providerId: t.provider_id,
      what: 'Approve ' + t.name + ' for internal material?',
      why: 'Its data terms are Unknown, so internal requests cannot use it yet — public material only.',
      needs: 'Approve it in ' + TERMS_CONTROL + ' if you trust its data terms, or leave it public-only.' }))],
  };
  lastSensors = snapshot;
  return snapshot;
}
function brainStore(db) {
  return {
    get: (k) => { const r = db.prepare('SELECT v FROM hub_brain_state WHERE k=?').get(k);
      try { return r ? JSON.parse(r.v) : undefined; } catch { return undefined; } },
    set: (k, v) => db.prepare('INSERT OR REPLACE INTO hub_brain_state(k,v) VALUES(?,?)')
      .run(k, JSON.stringify(v)),
  };
}
function startBrain(db, hooks) {
  if (!Brain || brain) return brain;
  brainDb = db;
  const setting = (k) => { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k); return r && r.v; };
  brain = Brain.createBrain({
    clock: { now: () => Date.now() },
    sensors: () => {
      refreshInternetProbe().catch(() => {}); // cached, background
      return brainSensors(db, hooks);
    },
    actions: {
      execute: async (action) => {
        db.prepare('INSERT INTO hub_router_events(id,kind,detail,at) VALUES(?,?,?,?)')
          .run(uid(), 'brain:' + action.kind, JSON.stringify(action).slice(0, 500), iso());
        if (action.kind === 'release-stale-lease') {
          const stale = db.prepare("SELECT * FROM hub_leases WHERE status='active' AND expires_at<?")
            .all(iso());
          settle(db, stale.map(l => ({ id: l.id })), 'stale_lease_released');
          return { ok: true, executed: true };
        }
        if (action.kind === 'health-check' && hooks.probeHealth) {
          hooks.probeHealth('brain').catch(() => {});
          return { ok: true, executed: true }; // probe started
        }
        // Log-only: recorded above, NOT executed. Voice must say so.
        return { ok: true, executed: false, loggedOnly: true };
      },
      notify: (message) => {
        try {
          db.prepare(`INSERT INTO hub_brain_voice(id,level,what,why,did,needs,at,read)
            VALUES(?,?,?,?,?,?,?,0)`)
            .run(uid(), message.level || 'daily', message.what || '', message.why || '',
              message.did || '', message.needs || '', iso());
          if (message.level === 'urgent' || message.level === 'attention')
            notify(db, { kind: 'brain', title: message.what, desc: message.why,
              page: 'overview',
              dedupe_key: 'brain:' + (message.key || message.what) + ':' + iso().slice(0, 13) });
        } catch {}
      },
    },
    store: brainStore(db),
    // No judge is injected: judgement is retired/not wired in the Hub;
    // deterministic rules only. Prediction likewise retired (brain.mjs).
  });
  if (setting('brain_enabled') === '1') {
    if (setting('brain_paused') === '1') brain.pause();
    brain.start();
    setTimeout(() => { brain.cycle({ type: 'timer' })
      .then(r => { lastCycle = r; }).catch(() => {}); }, 3000).unref?.();
  } else {
    brain.pause(); // OFF: no timer, no cycles, no learning, no score
  }
  return brain;
}
function brainEnabled(db){ try{return db.prepare("SELECT v FROM settings WHERE k='brain_enabled'").get()?.v==='1';}catch{return false;} }
function brainSetEnabled(db, enabled){
  db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('brain_enabled', enabled?'1':'0');
  brainDb = db;
  if (brain){ if(enabled){brain.resume(); brain.start(); brain.cycle({type:'manual'}).then(r=>{lastCycle=r;}).catch(()=>{});} else {brain.pause(); brain.stop();} }
  return brainStatus(db);
}
function brainPausedSetting(db){ try{return db.prepare("SELECT v FROM settings WHERE k='brain_paused'").get()?.v==='1';}catch{return false;} }
function brainOn(db){ return brainEnabled(db) && !brainPausedSetting(db); }
function brainStatus(db) {
  const honesty = {
    mode_effect: 'advisory — mode labels supervision only; deterministic routing unchanged except Brain reliability score while on',
    score_label: 'reliability score (answer quality not measured)',
    executed_actions: [...BRAIN_EXECUTED_ACTIONS],
    logged_only_actions: 'all other Brain actions are logged/recommended only, never executed',
    dormant: { judge: 'retired/not wired — deterministic rules only',
      prediction: 'retired/not wired',
      reflex_route: 'pure library only — router2 is the request path',
      guardrails: 'wired in hub2.order() post-order assertion filter' },
    sensors: lastSensors ? { internet: lastSensors.internet,
      internet_probe: lastSensors.internetProbe,
      external_ready_routes: lastSensors.externalReadyRoutes,
      local_installed: lastSensors.localInstalled,
      cooldown_routes: (lastSensors.cooldownRoutes || []).length,
      free_remaining: lastSensors.free ? lastSensors.free.remaining : null,
      free_reset_at: lastSensors.free ? lastSensors.free.resetAt : null,
      free_burn_per_minute: lastSensors.free ? lastSensors.free.burnRatePerMinute : null }
      : { internet: internetProbe.value,
          internet_probe: { kind: 'dns', checkedAt: internetProbe.checkedAt,
            error: internetProbe.error },
          external_ready_routes: null, local_installed: null,
          cooldown_routes: null, free_remaining: null,
          free_reset_at: null, free_burn_per_minute: null },
  };
  if (!brain) return { available: false, enabled: brainEnabled(db), mode: 'UNKNOWN', paused: brainPausedSetting(db),
    voice: [], learning: { totalOutcomes: 0, routes: 0, successes: 0, failures: 0,
      qualitySamples: 0, scoreKind: 'reliability',
      scoreLabel: honesty.score_label, recording: false, adaptive: false },
    recommendations: [], ...honesty };
  const st = brain.getState();
  const voice = db.prepare('SELECT * FROM hub_brain_voice ORDER BY at DESC LIMIT 20').all()
    .map(v => ({ id: v.id, level: v.level, what: v.what, why: v.why, did: v.did,
      needs: v.needs, at: v.at, read: !!v.read }));
  const scores = brain.routeScores();
  return { available: true, enabled: brainEnabled(db), ...st, ...honesty,
    score_label: (st.learning && st.learning.scoreLabel) || honesty.score_label,
    mode_description: MODE_DESCRIPTIONS[st.mode] || st.mode,
    pending_approvals: syncPendingApprovals(db).pending, voice,
    route_scores: scores,
    last_cycle: lastCycle ? { status: lastCycle.status, mode: lastCycle.mode,
      diagnoses: lastCycle.diagnoses || [] } : null,
    diagnosis: lastCycle && lastCycle.diagnoses && lastCycle.diagnoses[0]
      ? lastCycle.diagnoses[0] : null };
}
function brainPause(db, paused) {
  db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)')
    .run('brain_paused', paused ? '1' : '0');
  if (brain) { if (paused) brain.pause(); else brain.resume(); }
  return brainStatus(db);
}
function brainEvent(event) {
  // OFF stops supervision: no cycles at all while disabled. (Paused but
  // enabled keeps the pre-existing SAFE-reflex exception inside cycle().)
  if (!brain || (brainDb && !brainEnabled(brainDb))) return;
  brain.handleEvent(event).then(r => { lastCycle = r; }).catch(() => {});
}
function brainOutcome(outcome) {
  if (!brain || (brainDb && !brainOn(brainDb))) {
    return { recorded: false, reason: 'off' };
  }
  try { return brain.recordOutcome(outcome); } catch { return { recorded: false, reason: 'error' }; }
}
function brainScores() {
  // OFF/paused: no adaptive influence — router2 q stays neutral.
  if (!brain || (brainDb && !brainOn(brainDb))) return {};
  try { return brain.routeScores(); } catch { return {}; }
}
function diagnose(error, ctx) {
  if (!Brain) return null;
  try { return Brain.diagnoseError(error, ctx || {}); } catch { return null; }
}

module.exports = { ensureSchema, seedTerms, termsOf, approveTerms, termsList,
  TERMS_CONTROL, TERMS_RECONFIRM, TERMS_SEED_MIGRATION_KEY, termsReconfirmation,
  reconfirmTerms, flagTermsForBaseUrlChange, clearTerms, termsApprovedSet,
  normalizeTermsClass, termsAllows, providerExists,
  syncBuckets, upsertBucket, bucketsFor, bucketView, bucketLabel, reserve, settle,
  routeState, routeBlocked, recordSpeed, recordOutcome, persistFailure, routerStateFromDb,
  buildCandidate, order, logShadow, routerMode, notify, notifications,
  applyNotificationSignal, notificationActionSummary, syncQuotaSignals,
  clearInstalledUpdateNotifications, versionCmp,
  markRead, dismiss, plainTitle, startBrain, brainStatus, brainPause, brainEnabled, brainSetEnabled,
  brainEvent, brainOutcome, brainScores, diagnose, R2,
  brainSensors, refreshInternetProbe, internetProbe, BRAIN_EXECUTED_ACTIONS,
  _brainForTest: () => brain };

/* ---------------- Goal Auto (goal/intent routing) ----------------
 * Deterministic, no model call: explicit nika.goal/intent wins; otherwise
 * the last user message is classified by keyword into a routing profile.
 * Goal Auto never crosses gates — it only chooses profile + capabilities. */
const GOALS = {
  coding:    { profile: 'coding',    capabilities: ['tools'],
    description: 'Goal Auto · coding — code, debug and build work, tools required' },
  reasoning: { profile: 'reasoning', capabilities: [],
    description: 'Goal Auto · reasoning — research, plan and analyse' },
  agent:     { profile: 'agent',     capabilities: ['tools'],
    description: 'Goal Auto · agent — autonomous multi-step tool work' },
  vision:    { profile: 'vision',    capabilities: ['vision'],
    description: 'Goal Auto · vision — image understanding' },
  fast:      { profile: 'fast',      capabilities: [],
    description: 'Goal Auto · fast — quick answers, speed first' },
  heavy:     { profile: 'heavy',     capabilities: [],
    description: 'Goal Auto · heavy — long, complex work, headroom first' },
  general:   { profile: 'general',   capabilities: [],
    description: 'Goal Auto · general — everyday chat and writing' },
};
function classifyGoal(explicit, text) {
  const e = String(explicit || '').toLowerCase().trim();
  if (GOALS[e]) return { goal: e, source: 'explicit', ...GOALS[e] };
  const alias = { code: 'coding', build: 'coding', debug: 'coding',
    research: 'reasoning', plan: 'reasoning', analyse: 'reasoning',
    analyze: 'reasoning', autonomous: 'agent', image: 'vision',
    quick: 'fast', complex: 'heavy', write: 'general', chat: 'general' };
  if (alias[e]) return { goal: alias[e], source: 'explicit', ...GOALS[alias[e]] };
  const t = String(text || '').toLowerCase();
  const rules = [
    ['vision', /\b(image|photo|picture|screenshot|diagram)\b/],
    ['coding', /\b(code|bug|debug|function|compile|typescript|javascript|python|sql|api|refactor|test suite|stack trace)\b/],
    ['agent', /\b(agent|autonomous|multi-step|use tools|browse and|execute the plan)\b/],
    ['reasoning', /\b(research|analyse|analyze|plan|strategy|compare|evaluate|why does|explain deeply)\b/],
    ['fast', /\b(quick|quickly|briefly|one line|short answer|tldr)\b/],
    ['heavy', /\b(long document|entire|comprehensive|in depth|detailed report)\b/],
  ];
  for (const [goal, re] of rules)
    if (re.test(t)) return { goal, source: 'inferred', ...GOALS[goal] };
  return { goal: 'general', source: 'default', ...GOALS.general };
}
/* Models awaiting owner approval: notify once per proposal, never auto-add. */
function syncPendingApprovals(db) {
  let created = 0;
  try {
    const rows = db.prepare(
      "SELECT * FROM discovery_proposals WHERE status='pending' ORDER BY created_at DESC LIMIT 100").all();
    for (const r of rows) {
      const isFree = r.capacity_class === 'free'
        || /:free$/i.test(String(r.model_id || ''))
        || (r.price_in === 0 && r.price_out === 0);
      const id = notify(db, isFree
        ? { kind: 'free_model_available',
            title: 'New free model available: ' + (r.display_name || r.model_id),
            desc: (r.display_name || r.model_id) + ' from ' + r.provider +
              ' is free. Connect/Add it in Discovery — nothing is added until you approve it.',
            model_id: r.model_id, provider_id: r.provider, page: 'models',
            dedupe_key: 'free-model:' + r.model_id }
        : { kind: 'model_awaiting_approval',
            title: 'A model is waiting for your approval',
            desc: (r.display_name || r.model_id) + ' from ' + r.provider +
              ' was discovered. Nothing is added until you approve it in Discovery.',
            model_id: r.model_id, provider_id: r.provider, page: 'models',
            dedupe_key: 'proposal:' + r.id });
      if (id) created++;
    }
    return { pending: rows.length, notified: created };
  } catch { return { pending: 0, notified: 0 }; }
}
const MODE_DESCRIPTIONS = {
  SAFE: 'SAFE (advisory) — a trust sensor reported false. Brain logs a stop recommendation; deterministic ceiling/privacy gates are unchanged.',
  OFFLINE: 'OFFLINE (advisory) — internet probe failing. Brain logs recommendations; deterministic failover still decides each request.',
  LOCAL_ONLY: 'LOCAL_ONLY (advisory) — no external route ready in sensors. Deterministic routing is unchanged.',
  CONSERVE: 'CONSERVE (advisory) — free allowance forecast to run out before reset, from measured pools/burn. Background is not paused by the Brain.',
  FRAGILE: 'FRAGILE (advisory) — exactly one external route ready in sensors.',
  NORMAL: 'NORMAL (advisory) — sensors look normal; deterministic routing free-first within your ceiling.',
};
module.exports.classifyGoal = classifyGoal;
module.exports.GOALS = GOALS;
module.exports.syncPendingApprovals = syncPendingApprovals;
module.exports.MODE_DESCRIPTIONS = MODE_DESCRIPTIONS;

/* Stage 1: dead/exhausted/suspect clear on recheck, key change, manual refresh. */
function clearRouteFlags(db, providerId, reason) {
  try {
    const info = providerId
      ? db.prepare('UPDATE hub_route_state SET dead=0,exhausted=0,suspect=0,cooled_until=NULL,blocked_until=NULL,updated_at=? WHERE provider_id=?').run(iso(), providerId)
      : db.prepare('UPDATE hub_route_state SET dead=0,exhausted=0,suspect=0,cooled_until=NULL,blocked_until=NULL,updated_at=?').run(iso());
    return { cleared: info.changes || 0, reason: reason || 'recheck' };
  } catch { return { cleared: 0, reason: reason || 'recheck' }; }
}
module.exports.clearRouteFlags = clearRouteFlags;
