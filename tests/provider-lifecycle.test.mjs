/* Provider lifecycle: real state transitions against a real SQLite database.
   Every assertion drives stored rows and reads the derived state back, so the
   test fails if any state is fabricated instead of earned. */
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const LIFE = require('../src/lifecycle.js');

const file = path.join('/tmp', 'nika-lifecycle-' + process.pid + '.db');
try { fs.unlinkSync(file); } catch {}
const db = new DatabaseSync(file);
db.exec(`
CREATE TABLE providers(id TEXT PRIMARY KEY,name TEXT,base_url TEXT,kind TEXT,enabled INTEGER DEFAULT 0,terms_reviewed INTEGER DEFAULT 0,created_at TEXT);
CREATE TABLE provider_keys(id TEXT PRIMARY KEY,provider_id TEXT,label TEXT,secret_enc TEXT,capacity_class TEXT,balance REAL,expires_at TEXT,enabled INTEGER DEFAULT 1,created_at TEXT,last_test_at TEXT,last_test_ok INTEGER,last_error TEXT,cooldown_until TEXT,verified_at TEXT);
CREATE TABLE models(id TEXT PRIMARY KEY,provider_id TEXT,approved INTEGER DEFAULT 1,enabled INTEGER DEFAULT 1);
CREATE TABLE catalog_presets(id TEXT PRIMARY KEY,name TEXT,base_url TEXT,auth TEXT,verified INTEGER);
CREATE TABLE discovery_proposals(id TEXT PRIMARY KEY,provider TEXT,status TEXT);
CREATE TABLE provider_verifications(provider_id TEXT PRIMARY KEY,verified_at TEXT);
`);
const now = new Date().toISOString();
db.prepare('INSERT INTO catalog_presets VALUES(?,?,?,?,?)').run('openai', 'OpenAI', 'https://api.openai.com/v1', 'bearer', 1);
db.prepare('INSERT INTO catalog_presets VALUES(?,?,?,?,?)').run('groq', 'Groq', 'https://api.groq.com/openai/v1', 'bearer', 1);
db.prepare('INSERT INTO catalog_presets VALUES(?,?,?,?,?)').run('ollama', 'Ollama (local)', 'http://127.0.0.1:11434/v1', 'none', 1);
const state = (id) => LIFE.stateOf(db, id).state;
const key = (id, prov, ok, extra = {}) => db.prepare(
  'INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,enabled,created_at,last_test_at,last_test_ok,last_error,cooldown_until) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
).run(id, prov, id, 'x', 'free', extra.enabled ?? 1, now, now, ok, extra.error ?? null, extra.cooldown ?? null);

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '—', e.message); } };

t('catalogue entries are available, never detected or connected', () => {
  const rows = LIFE.list(db);
  assert.equal(rows.length, 3);
  for (const r of rows) {
    assert.equal(r.state, 'available', r.id + ' should be available, got ' + r.state);
    assert.equal(r.verified, false);
    assert.equal(r.has_credentials, false);
  }
  assert.equal(db.prepare('SELECT COUNT(*)c FROM providers').get().c, 0, 'listing must create no provider record');
  assert.equal(db.prepare('SELECT COUNT(*)c FROM provider_keys').get().c, 0, 'listing must create no key');
});

t('detection marks a provider detected and still connects nothing', () => {
  db.prepare('INSERT INTO discovery_proposals VALUES(?,?,?)').run('p1', 'groq', 'pending');
  assert.equal(state('groq'), 'detected');
  assert.equal(LIFE.routingEligible(db, 'groq'), false, 'a detected provider must not route');
  assert.equal(db.prepare('SELECT COUNT(*)c FROM providers').get().c, 0);
});

t('a provider with no credentials is not configured', () => {
  db.prepare('INSERT INTO providers VALUES(?,?,?,?,?,?,?)').run('openai', 'OpenAI', 'https://api.openai.com/v1', 'openai-compat', 0, 0, now);
  assert.equal(state('openai'), 'not_configured');
  assert.equal(LIFE.routingEligible(db, 'openai'), false);
});

t('a stored but failed credential is failed, never connected', () => {
  key('k1', 'openai', 0, { error: '401 invalid api key' });
  const s = LIFE.stateOf(db, 'openai');
  assert.equal(s.state, 'failed');
  assert.match(s.reason, /401 invalid api key/);
  assert.equal(LIFE.routingEligible(db, 'openai'), false);
});

t('configured but unverified never reads as connected', () => {
  db.prepare("UPDATE provider_keys SET last_test_ok=NULL,last_test_at=NULL,last_error=NULL WHERE id='k1'").run();
  db.prepare("UPDATE providers SET enabled=1 WHERE id='openai'").run();
  const s = LIFE.stateOf(db, 'openai');
  assert.equal(s.state, 'configured');
  assert.equal(s.verified, false);
  assert.equal(LIFE.routingEligible(db, 'openai'), false);
});

t('a passing test alone is evidence, never a connection', () => {
  db.prepare("UPDATE provider_keys SET last_test_ok=1,last_test_at=?,verified_at=NULL WHERE id='k1'").run(now);
  assert.equal(state('openai'), 'configured', 'a tested key must not read as connected');
  assert.equal(LIFE.stateOf(db, 'openai').verified, false);
  assert.equal(LIFE.routingEligible(db, 'openai'), false, 'a tested key must not route');
});

t('a verified credential is the only path to connected, and it routes', () => {
  db.prepare("UPDATE provider_keys SET last_test_ok=1,last_test_at=? WHERE id='k1'").run(now);
  LIFE.markVerified(db, 'k1');
  assert.equal(state('openai'), 'connected');
  assert.equal(LIFE.routingEligible(db, 'openai'), true);
  assert.ok(LIFE.stateOf(db, 'openai').verified);
});

t('an in-flight attempt reports connecting and blocks duplicates', () => {
  assert.equal(LIFE.beginAttempt('openai'), true);
  assert.equal(LIFE.beginAttempt('openai'), false, 'a second attempt must be refused');
  assert.equal(state('openai'), 'connecting');
  assert.equal(LIFE.routingEligible(db, 'openai'), true, 'an in-flight re-check keeps an existing connection');
  LIFE.endAttempt('openai');
  assert.equal(state('openai'), 'connected');
});

t('rate limiting is its own state', () => {
  db.prepare("UPDATE provider_keys SET cooldown_until=? WHERE id='k1'").run(new Date(Date.now() + 60000).toISOString());
  assert.equal(state('openai'), 'rate_limited');
  db.prepare("UPDATE provider_keys SET cooldown_until=NULL WHERE id='k1'").run();
});

t('disconnect stops routing, keeps credentials, and survives a restart read', () => {
  const out = LIFE.disconnect(db, 'openai');
  assert.equal(out.state.state, 'disconnected');
  assert.equal(out.keys_disabled, 1);
  assert.equal(db.prepare("SELECT COUNT(*)c FROM provider_keys WHERE provider_id='openai'").get().c, 1, 'credentials must be preserved');
  assert.equal(db.prepare("SELECT enabled FROM provider_keys WHERE id='k1'").get().enabled, 0, 'keys must stop being usable');
  assert.equal(LIFE.routingEligible(db, 'openai'), false, 'a disconnected provider must not route');
  // fresh read = restart persistence: the state is stored, not in memory
  const rows = LIFE.list(db);
  assert.equal(rows.find((r) => r.id === 'openai').state, 'disconnected');
});

t('reconnect after disconnect verifies again and restores routing', () => {
  assert.equal(db.prepare("SELECT verified_at FROM provider_keys WHERE id='k1'").get().verified_at, null,
    'disconnect must clear the verification fact');
  db.prepare("UPDATE provider_keys SET enabled=1,last_test_ok=1,last_test_at=? WHERE id='k1'").run(now);
  db.prepare("UPDATE providers SET enabled=1 WHERE id='openai'").run();
  assert.equal(state('openai'), 'configured', 're-enabling the key is not a verification');
  LIFE.markVerified(db, 'k1');
  assert.equal(state('openai'), 'connected');
  assert.equal(LIFE.routingEligible(db, 'openai'), true);
});

t('a keyless local provider connects only through an explicit Connect', () => {
  db.prepare('INSERT INTO providers VALUES(?,?,?,?,?,?,?)').run('ollama', 'Ollama (local)', 'http://127.0.0.1:11434/v1', 'local', 1, 0, now);
  const before = LIFE.stateOf(db, 'ollama');
  assert.equal(before.keyless, true, 'a local runtime needs no credential');
  assert.equal(before.has_credentials, false);
  assert.equal(before.state, 'configured', 'enabled keyless is not a connection');
  assert.equal(LIFE.routingEligible(db, 'ollama'), false, 'keyless without proof must not route');
  /* The owner's explicit Connect is the only thing that connects it. */
  LIFE.markProviderVerified(db, 'ollama');
  const after = LIFE.stateOf(db, 'ollama');
  assert.equal(after.state, 'connected');
  assert.equal(after.has_credentials, false, 'no credential may be invented');
  assert.equal(LIFE.routingEligible(db, 'ollama'), true);
  /* Disconnect withdraws routing and the proof immediately. */
  LIFE.disconnect(db, 'ollama');
  assert.equal(LIFE.routingEligible(db, 'ollama'), false);
  assert.equal(LIFE.stateOf(db, 'ollama').verified, false);
});

t('a non-local provider with no key cannot route on catalogue presence', () => {
  db.prepare('INSERT INTO providers VALUES(?,?,?,?,?,?,?)').run('groq', 'Groq', 'https://api.groq.com/openai/v1', 'openai-compat', 1, 0, now);
  assert.equal(LIFE.routingEligible(db, 'groq'), false, 'enabled without a verified key must not route');
  assert.equal(state('groq'), 'configured');
});

t('a loopback provider with a stored credential is never keyless', () => {
  db.prepare('INSERT INTO providers VALUES(?,?,?,?,?,?,?)').run('local2', 'Local with key', 'http://127.0.0.1:9999/v1', 'openai-compat', 1, 0, now);
  key('k2', 'local2', 0, { error: 'ECONNREFUSED' });
  const s = LIFE.stateOf(db, 'local2');
  assert.equal(s.keyless, false, 'a stored credential must be verified, not bypassed');
  assert.equal(s.verified, false);
  assert.equal(s.state, 'failed');
  assert.equal(LIFE.routingEligible(db, 'local2'), false);
});

t('every lifecycle state has an honest label', () => {
  for (const s of LIFE.STATES) assert.ok(LIFE.LABELS[s], 'missing label for ' + s);
  assert.equal(LIFE.STATES.length, 9);
});

console.log(`\nprovider lifecycle: ${pass} PASS, ${fail} FAIL`);
try { db.close(); } catch {}
try { fs.unlinkSync(file); } catch {}
process.exit(fail ? 1 : 0);
