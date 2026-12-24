/* NIKA Hub provider lifecycle — the single source of truth for what a
   provider's state actually is.
 *
 * Rules (agreed product behaviour):
 *   - A catalogue preset is only ever AVAILABLE (or DETECTED once the Hub has
 *     actually seen it). Catalogue availability is never connection.
 *   - Detection creates no provider row, no key and no enabled flag.
 *   - CONNECTED requires a real, successful verification recorded by the Hub
 *     through an explicit owner Connect (provider_keys.verified_at), or a
 *     genuinely local provider.
 *   - A key TEST, a health probe or a model listing records evidence
 *     (last_test_at/last_test_ok) but NEVER verification: those paths cannot
 *     promote a provider to Connected.
 *   - DISCONNECT is a real state change: provider disabled, its keys disabled
 *     and their verification cleared, but the keys kept, so an existing
 *     legitimate configuration survives.
 *
 * Every state below is derived from stored rows; nothing is guessed and no
 * state is written unless an owner action caused it.
 */
const STATES = ['available', 'detected', 'not_configured', 'configured', 'connecting', 'connected', 'failed', 'rate_limited', 'disconnected'];

const LABELS = {
  available: 'Available in catalogue',
  detected: 'Detected',
  not_configured: 'Not configured',
  configured: 'Configured — not verified',
  connecting: 'Connecting',
  connected: 'Connected',
  failed: 'Connection failed',
  rate_limited: 'Rate limited',
  disconnected: 'Disconnected',
};

/* In-flight connection attempts. Ephemeral on purpose: after a restart no
   attempt is running, so nothing may claim to be connecting. */
const inflight = new Set();

function isConnecting(id) { return inflight.has(String(id)); }
function beginAttempt(id) {
  id = String(id);
  if (inflight.has(id)) return false;
  inflight.add(id);
  return true;
}
function endAttempt(id) { inflight.delete(String(id)); }

function preset(db, id) {
  try { return db.prepare('SELECT * FROM catalog_presets WHERE id=?').get(id) || null; } catch { return null; }
}

/* A provider that genuinely needs no credential: a local runtime or a preset
   whose auth mode is "none". Only these may be connected without a key. */
function keyless(db, id, prov) {
  /* Callers may pass a partial row (e.g. only `enabled`); read the full record
     so a local endpoint is still recognised. */
  let row = prov;
  if (!row || row.base_url === undefined || row.kind === undefined)
    row = db.prepare('SELECT * FROM providers WHERE id=?').get(id) || row || null;
  /* A provider that has a stored credential is never keyless: its credential
     must be verified, even when it happens to point at this machine. */
  if (keys(db, id).length) return false;
  if (row && String(row.kind) === 'local') return true;
  /* A provider served from this machine (local runtime) needs no credential;
     its reachability is the whole connection. */
  const base = row ? String(row.base_url || '') : '';
  if (base && /^[a-z]+:\/\/(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/i.test(base)) return true;
  const p = preset(db, id);
  return !!(p && String(p.auth || '').toLowerCase() === 'none');
}

function keys(db, id) {
  try { return db.prepare('SELECT * FROM provider_keys WHERE provider_id=?').all(id); } catch { return []; }
}

/* Explicit-Connect proof for a provider that needs no credential. A keyless
   provider has no key row to carry verified_at, so its proof lives here and is
   written only by an explicit owner Connect. */
function providerProof(db, id) {
  try {
    return db.prepare('SELECT verified_at FROM provider_verifications WHERE provider_id=?').get(id)?.verified_at || null;
  } catch { return null; }
}

/* Derived state for one provider id. `connecting` is passed in so the caller
   can report the real in-flight attempt instead of a stale stored row. */
function stateOf(db, id, prov) {
  prov = prov || (db.prepare('SELECT * FROM providers WHERE id=?').get(id) || null);
  const ks = keys(db, id);
  const connecting = isConnecting(id);
  const keylessProv = keyless(db, id, prov);
  /* Nothing is verified without a provider record: a catalogue entry can be
     keyless and still never have been connected. */
  /* verified_at is written ONLY by an explicit owner Connect. A test or a
     listing may set last_test_ok, but without verified_at it is evidence,
     not a connection. */
  /* Keyless is NOT verification: a local runtime or an auth-free preset needs
     the owner's explicit Connect recorded in providers.verified_at, exactly
     like a key needs provider_keys.verified_at. Both markers are written only
     by an explicit Connect, so neither a stored key, a successful test, a
     health probe nor a model listing can produce Connected. */
  const proof = providerProof(db, id);
  const verified = !!prov && (keylessProv
    ? !!proof
    : ks.some((k) => k.enabled === 1 && k.last_test_ok === 1 && !!k.verified_at));
  const failedKey = ks.filter((k) => k.last_test_at && k.last_test_ok === 0)
    .sort((a, b) => String(b.last_test_at).localeCompare(String(a.last_test_at)))[0] || null;

  const base = {
    id,
    has_credentials: ks.length > 0,
    keyless: keylessProv,
    keys: ks.length,
    enabled: !!(prov && prov.enabled),
    verified: !!verified,
    verified_at: proof,
    models: (() => {
      try { return db.prepare('SELECT COUNT(*)c FROM models WHERE provider_id=? AND approved=1 AND enabled=1').get(id).c; } catch { return 0; }
    })(),
    last_error: failedKey ? String(failedKey.last_error || '').slice(0, 300) : null,
    last_checked_at: ks.map((k) => k.last_test_at).filter(Boolean).sort().pop() || null,
  };

  if (!prov) {
    /* No provider record: never connected, never configured. A provider the
       Hub has actually discovered shows as detected, everything else in the
       catalogue stays available. */
    let discovered = false;
    try { discovered = !!db.prepare('SELECT id FROM discovery_proposals WHERE provider=? LIMIT 1').get(id); } catch { discovered = false; }
    const p = preset(db, id);
    if (!p && !discovered) return null;
    return { ...base, state: discovered ? 'detected' : 'available',
      reason: discovered ? 'Detected by the Hub — not connected. Connect it to verify credentials.' : 'In the provider catalogue — never connected.',
      can_connect: true };
  }

  if (connecting) return { ...base, state: 'connecting', reason: 'Connection attempt in progress.', can_connect: false };
  if (prov.enabled && verified) {
    const cooled = ks.filter((k) => k.enabled === 1 && k.cooldown_until && k.cooldown_until > new Date().toISOString())[0] || null;
    if (cooled) return { ...base, state: 'rate_limited', reason: 'Rate limited — resets ' + new Date(cooled.cooldown_until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), can_connect: false, can_disconnect: true };
    return { ...base, state: 'connected', reason: keylessProv ? 'Local provider — no credential required.' : 'Credentials verified by the Hub.', can_connect: false, can_disconnect: true };
  }
  /* A recorded failure is more specific than "enabled but unverified". */
  if (failedKey) return { ...base, state: 'failed', reason: 'Connection failed: ' + (base.last_error || 'verification did not pass'), can_connect: true };
  if (prov.enabled) return { ...base, state: 'configured', reason: 'Enabled but never verified. Connect to verify the credentials.', can_connect: true, can_disconnect: true };
  /* Stored but never tested is Configured, not Disconnected: the owner has a
     credential on file and has not verified it yet. */
  if (ks.length && !ks.some((k) => k.last_test_at)) return { ...base, state: 'configured', reason: 'Credentials stored — never verified. Connect to verify them.', can_connect: true };
  /* A key that passed a test is still not connected: a test is availability
     evidence, and only an explicit Connect may start routing. */
  if (ks.some((k) => k.last_test_ok === 1)) return { ...base, state: 'configured', reason: 'Credentials passed a test — connect this provider to start routing.', can_connect: true };
  if (ks.length) return { ...base, state: 'disconnected', reason: 'Disconnected by the owner. Stored credentials were kept.', can_connect: true };
  return { ...base, state: 'not_configured', reason: keylessProv ? 'Local provider — connect it to start routing.' : 'No credentials stored. Connect it and paste its key.', can_connect: true };
}

/* Every provider the Hub can show: real provider records plus the catalogue
   entries that are only available/detected. Rows are never created here. */
function list(db) {
  const provs = db.prepare('SELECT * FROM providers ORDER BY name').all();
  const rows = provs.map((p) => stateOf(db, p.id, p)).filter(Boolean);
  let presets = [];
  try { presets = db.prepare('SELECT * FROM catalog_presets ORDER BY name').all(); } catch { presets = []; }
  const known = new Set(rows.map((r) => r.id));
  for (const p of presets) {
    if (known.has(p.id)) continue;
    const s = stateOf(db, p.id, null);
    if (!s) continue;
    rows.push({ ...s, name: p.name, base_url: p.base_url || '' });
  }
  return rows;
}

/* Routing eligibility: only a provider that is actually connected (enabled
   with a verified credential, or genuinely keyless) may carry traffic.
   Disconnected, failed, unconfigured and catalogue-only providers may not. */
function routingEligible(db, providerId) {
  const prov = db.prepare('SELECT enabled FROM providers WHERE id=?').get(providerId);
  if (!prov || prov.enabled !== 1) return false;
  /* A keyless provider is not automatically routable: it routes only after the
     owner's explicit Connect recorded its proof. */
  if (keyless(db, providerId, prov)) return !!providerProof(db, providerId);
  return db.prepare(`SELECT COUNT(*)c FROM provider_keys
   WHERE provider_id=? AND enabled=1 AND last_test_ok=1 AND verified_at IS NOT NULL`)
   .get(providerId).c > 0;
}

/* The one way a credential becomes verified: the owner's explicit Connect,
   after the Hub's real verification of that key succeeded. */
function markVerified(db, keyId) {
  if (!keyId) return false;
  try {
    db.prepare('UPDATE provider_keys SET verified_at=? WHERE id=?')
      .run(new Date().toISOString(), keyId);
    return true;
  } catch { return false; }
}

/* The keyless equivalent: an explicit Connect that verified a provider which
   needs no credential (local runtime or auth-free preset) records its proof on
   the provider row. Without this marker a keyless provider is never Connected
   and never routable. */
function markProviderVerified(db, providerId) {
  if (!providerId) return false;
  try {
    db.prepare('INSERT INTO provider_verifications(provider_id,verified_at) VALUES(?,?) ON CONFLICT(provider_id) DO UPDATE SET verified_at=excluded.verified_at')
      .run(providerId, new Date().toISOString());
    return true;
  } catch { return false; }
}

/* Real disconnect: stop routing through the provider, keep its credentials so
   the owner can reconnect without re-entering them. */
function disconnect(db, id) {
  const prov = db.prepare('SELECT * FROM providers WHERE id=?').get(id);
  if (!prov) return null;
  /* Disconnect withdraws the provider-level proof too, so a keyless provider
     stops routing immediately and reads Disconnected until connected again. */
  db.prepare('UPDATE providers SET enabled=0 WHERE id=?').run(id);
  try { db.prepare('DELETE FROM provider_verifications WHERE provider_id=?').run(id); } catch {}
  /* The key is disabled and its verification and last test result withdrawn:
     the owner's Disconnect is the latest fact, so the provider reads
     Disconnected (not "configured") until it is explicitly connected again.
     The credential itself is kept, never deleted. */
  const keysOff = db.prepare(
    'UPDATE provider_keys SET enabled=0, verified_at=NULL, last_test_ok=NULL WHERE provider_id=?'
  ).run(id).changes;
  return { id, keys_disabled: keysOff, state: stateOf(db, id) };
}

module.exports = { STATES, LABELS, list, stateOf, disconnect, routingEligible, keyless, isConnecting, beginAttempt, endAttempt, preset, markVerified, markProviderVerified };
