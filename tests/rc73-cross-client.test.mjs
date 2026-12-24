/* rc73: the classification and routing correction is GLOBAL — one shared
   classifier, one shared policy, one decision. This file proves that the
   same content and the same policy settings produce the same classification
   and the same routing decision for every client entry point the Hub serves:
   desktop apps, coding agents, API clients, the internal agents and a client
   the code has never special-cased. No client gets an exception or a
   different classifier. */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import assert from 'node:assert';
import { openDb } from '../src/db.js'; import C from '../src/core.js';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
let pass = 0, fail = 0;
async function t(n, fn) {
  try { await fn(); pass++; console.log('PASS', n) }
  catch (e) { fail++; console.log('FAIL', n, e.message) }
}

/* Every entry point a request can arrive through. Internal agents are
   included on purpose: they use the same classifier as external clients. */
const CLIENTS = [
  ['claude-desktop', 'Claude Desktop', 'desktop'],
  ['grok-build', 'Grok Build', 'coding-agent'],
  ['zz-future-client', 'Future client', 'api'],
  ['jael-ai', 'Jael', 'desktop'],
  ['nika-playground', 'Playground', 'console'],
  ['nika-console', 'Console', 'console'],
];
const ENDPOINTS = ['/v1/chat/completions', '/v1/messages', '/v1/responses'];
const token = id => 'nika_rc73_' + id.replace(/-/g, '_') + '_token';
const BODIES = {
  clean: 'Hello, summarise the file I just opened.',
  email: 'contact a@example.co.uk and confirm.',
  salary: 'My salary is 450000 naira',
  secret: 'password: q7',
};
function body(endpoint, text) {
  if (endpoint === '/v1/messages')
    return { model: 'claude-hub-auto', max_tokens: 32, messages: [{ role: 'user', content: text }] };
  if (endpoint === '/v1/responses')
    return { model: 'auto:free-first', input: [{ role: 'user', content: text }] };
  return { model: 'auto:free-first', messages: [{ role: 'user', content: text }] };
}
function seed(data, extra = {}) {
  fs.mkdirSync(data, { recursive: true });
  const db = openDb(path.join(data, 'nika.db'));
  const now = new Date().toISOString();
  const insC = db.prepare(`INSERT OR REPLACE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at)
    VALUES(?,?,?,1,0,'auto:free-first',?)`);
  const insT = db.prepare(`INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at)
    VALUES(?,?,?,'inference,models',0,?)`);
  for (const [id, name, kind] of CLIENTS) {
    insC.run(id, name, kind, now);
    insT.run('tok-' + id, id, C.hash(token(id)), now);
  }
  const set = db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
  set.run('default_classification', 'internal');
  set.run('paid_ceiling_usd', '0');
  set.run('watch_catalog', '0'); set.run('watch_provider_models', '0');
  set.run('watch_official_pages', '0');
  set.run('health_probe_interval_min', '0');
  for (const [k, v] of Object.entries(extra)) set.run(k, v);
  db.close();
}
async function withHub(port, data, fn) {
  const hub = spawn(process.execPath, [path.join(ROOT, 'src/server.js')],
    { env: { ...process.env, NIKA_DATA: data, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  hub.stdout.on('data', c => log += c); hub.stderr.on('data', c => log += c);
  try {
    for (let i = 0; i < 80; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}/healthz`); if (r.ok) break; } catch {}
      await new Promise(r => setTimeout(r, 250));
    }
    const ask = async (clientId, endpoint, text) => {
      const r = await fetch(`http://127.0.0.1:${port}` + endpoint, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token(clientId), 'Content-Type': 'application/json' },
        body: JSON.stringify(body(endpoint, text)) });
      const raw = await r.text(); let j = null;
      try { j = JSON.parse(raw); } catch {}
      const err = (j && j.error) || {};
      const elig = err.eligibility || {};
      return {
        status: r.status,
        code: err.code || err.type || null,
        classification: elig.classification || null,
        rules: ((elig.classification_trace || {}).findings || []).map(f => f.rule_id).sort().join(','),
        message: String(err.message || ''),
        raw,
      };
    };
    return await fn(ask);
  } finally { hub.kill(); }
}
/* One decision per content, shared by every client and endpoint. */
function assertConsistent(results, label) {
  const first = results[0];
  for (const r of results.slice(1)) {
    assert.equal(r.status, first.status, label + ' status differs: ' + JSON.stringify([first.status, r.status]));
    assert.equal(r.code, first.code, label + ' code differs');
    assert.equal(r.classification, first.classification, label + ' classification differs');
    assert.equal(r.rules, first.rules, label + ' raising rules differ');
  }
  return first;
}
async function sweep(ask) {
  const out = {};
  for (const [clientId] of CLIENTS) {
    for (const endpoint of ENDPOINTS) {
      for (const [name, text] of Object.entries(BODIES)) {
        out[name + '|' + endpoint] = out[name + '|' + endpoint] || [];
        out[name + '|' + endpoint].push(await ask(clientId, endpoint, text));
      }
    }
  }
  return out;
}

// ---- default policy: fail-closed for confidential and restricted ---------
const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'nika-rc73-cc-a-'));
seed(path.join(dirA, 'data'));
await withHub(18491, path.join(dirA, 'data'), async (ask) => {
  const out = await sweep(ask);
  await t('every client + endpoint: identical decision for identical content', () => {
    for (const [key, rows] of Object.entries(out)) {
      const d = assertConsistent(rows, key);
      if (key.startsWith('clean|'))
        assert.equal(d.classification, 'internal', key + ' classification ' + d.classification);
    }
  });
  await t('confidential content fails closed the same way everywhere', () => {
    for (const endpoint of ENDPOINTS) {
      for (const name of ['email', 'salary']) {
        const d = assertConsistent(out[name + '|' + endpoint], name + endpoint);
        assert.equal(d.status, 403, name + endpoint + ' status ' + d.status);
        assert.equal(d.code, 'classification_blocked', name + endpoint + ' code ' + d.code);
        assert.ok(/Fail-closed/.test(d.message), name + endpoint + ' message ' + d.message);
        assert.ok(!d.raw.includes('a@example.co.uk') && !d.raw.includes('450000'), 'matched value never returned');
      }
    }
  });
  await t('restricted credentials fail closed the same way everywhere', () => {
    for (const endpoint of ENDPOINTS) {
      const d = assertConsistent(out['secret|' + endpoint], 'secret' + endpoint);
      assert.equal(d.status, 403, d.status + ' ' + d.raw.slice(0, 200));
      assert.equal(d.code, 'classification_blocked');
      assert.equal(d.rules, 'secrets.labelled_value');
    }
  });
  await t('clean content is never classified confidential by any client', () => {
    for (const endpoint of ENDPOINTS) {
      const d = assertConsistent(out['clean|' + endpoint], 'clean' + endpoint);
      assert.equal(d.classification, 'internal');
      assert.equal(d.status, 503, 'no models connected: ' + d.status);
      assert.equal(d.code, 'no_eligible_model');
    }
  });
});

// ---- explicit owner policy: confidential may use approved providers ------
const dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'nika-rc73-cc-b-'));
seed(path.join(dirB, 'data'), { confidential_routing: 'approved_cloud' });
await withHub(18492, path.join(dirB, 'data'), async (ask) => {
  const out = await sweep(ask);
  await t('approved_cloud applies to every client identically', () => {
    for (const endpoint of ENDPOINTS) {
      for (const name of ['email', 'salary']) {
        const d = assertConsistent(out[name + '|' + endpoint], name + endpoint);
        assert.notEqual(d.code, 'classification_blocked', name + endpoint + ' still blocked');
        assert.equal(d.code, 'no_eligible_model', name + endpoint + ' code ' + d.code);
      }
    }
  });
  await t('approved_cloud never lets credentials out, for any client', () => {
    for (const endpoint of ENDPOINTS) {
      const d = assertConsistent(out['secret|' + endpoint], 'secret' + endpoint);
      assert.equal(d.status, 403);
      assert.equal(d.code, 'classification_blocked');
    }
  });
  await t('clean content still routes the same way under the policy', () => {
    for (const endpoint of ENDPOINTS) {
      const d = assertConsistent(out['clean|' + endpoint], 'clean' + endpoint);
      assert.equal(d.classification, 'internal');
      assert.equal(d.code, 'no_eligible_model');
    }
  });
});

// ---- the classifier itself carries no client identity --------------------
await t('shared classifier returns one answer for one content, whatever the client', () => {
  const parts = C.requestParts({ messages: [{ role: 'user', content: BODIES.email }] });
  const answers = CLIENTS.map(() => C.classifyRequest('internal', parts).classification);
  assert.deepEqual([...new Set(answers)], ['confidential']);
  const secret = C.requestParts({ messages: [{ role: 'user', content: BODIES.secret }] });
  assert.deepEqual([...new Set(CLIENTS.map(() => C.classifyRequest('internal', secret).classification))], ['restricted']);
});
await t('embeddings classify the same content as chat', () => {
  const chat = C.classifyRequest('internal', C.requestParts({ messages: [{ role: 'user', content: BODIES.email }] }));
  const emb = C.classifyRequest('internal', { user: BODIES.email });
  assert.equal(emb.classification, chat.classification);
  assert.deepEqual(emb.findings.map(f => f.rule_id), chat.findings.map(f => f.rule_id));
});

console.log(`\nrc73 cross-client: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
