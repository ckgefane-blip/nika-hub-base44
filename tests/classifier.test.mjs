/* Shared classifier fix (rc.70 branch): email/package/file-name
   discrimination, sk- word boundary, labelled secrets require a literal
   value, private-key/bearer/provider-key detection kept, redacted trace
   with stable rule_id + canonical message/content-block indices + count.
   Synthetic values only, assembled from fragments; matched values are
   never printed. Live section runs every inference endpoint, including
   matches in history. */
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os';
import path from 'node:path'; import { spawn } from 'node:child_process';
import { createRequire } from 'node:module'; import assert from 'node:assert';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const C = require(path.join(ROOT, 'src/core.js'));
const GW = require(path.join(ROOT, 'src/gateway.js'));
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const HUB2 = require(path.join(ROOT, 'src/hub2.js'));
let pass = 0, fail = 0;
async function t(n, fn) { try { await fn(); pass++; console.log('PASS', n); }
  catch (e) { fail++; console.log('FAIL', n, '-', e.message); } }
const cls = (parts, declared = 'internal') =>
  C.classifyRequest(declared, parts);
const PW = 'hunt' + 'er2';
const SK = 'sk-' + 'a1'.repeat(10);
const BEARER = 'Bearer ' + 'Ab3'.repeat(8);
const PRIVKEY = '-----BEGIN ' + 'PRIVATE KEY-----';

await t('version stays rc83 (branch fix, no install)', () =>
  assert.equal(JSON.parse(fs.readFileSync(
    path.join(ROOT, 'package.json'), 'utf8')).version, '1.0.0-rc.108'));

// ---- No finding -------------------------------------------------------
const NO_FINDING = [
  ['plain hello', 'Hello'],
  ['package version', 'pkg@1.0.0-rc.81'],
  ['prerelease version', 'react@18.3.1-beta.next'],
  ['retina file name', 'icon@2x.png'],
  ['sk inside a word', 'task-classification-rules'],
  ['type name value', 'api_key: string'],
  ['placeholder value', 'password: <redacted>'],
  ['code reference member', 'req.body.password'],
  ['code reference env', 'process.env.OPENAI_API_KEY'],
  ['prose mention only', 'prose that only mentions "password"'],
  ['bare label', 'api_key:'],
  ['schema object value', '"password":{"type":"string"}'],
  ['quoted type name', 'api_key: "string"'],
  ['required prose', 'password is required'],
  ['env reference value', 'api_key: process.env.OPENAI_API_KEY'],
  ['member reference value', 'password: req.body.password'],
  ['template placeholder', 'api_key: {{api_key}}'],
  ['masked placeholder', 'password: ********'],
  ['awaited call value', 'const password = await bcrypt.hash(x, 10)'],
];
for (const [name, text] of NO_FINDING)
  await t('no finding: ' + name, () => {
    const r = cls({ user: text });
    assert.equal(r.classification, 'internal', JSON.stringify(r.findings));
    assert.equal(r.findings.length, 0);
  });
await t('no finding: all combined in history + Hello', () => {
  const canon = GW.canonRequest({ messages: [
    { role: 'assistant', content: NO_FINDING.map(x => x[1]).join('\n') },
    { role: 'user', content: 'Hello' }] }, 'chat');
  const r = cls(C.requestParts(canon));
  assert.equal(r.classification, 'internal', JSON.stringify(r.findings));
});

// ---- Must still be found ----------------------------------------------
const MUST_FIND = [
  ['real email, trailing full stop', 'a@example.co.uk.',
    'confidential', 'pii.email'],
  ['labelled password literal', 'password: ' + PW,
    'restricted', 'secrets.labelled_value'],
  ['api_key single quotes', "api_key: '" + PW + "99'",
    'restricted', 'secrets.labelled_value'],
  ['api_key double quotes', 'api_key: "' + PW + '99"',
    'restricted', 'secrets.labelled_value'],
  ['api_key JSON', '{"api_key":"' + PW + '99"}',
    'restricted', 'secrets.labelled_value'],
  ['api_key JSON-like single quotes', "{'api_key': '" + PW + "99'}",
    'restricted', 'secrets.labelled_value'],
  ['provider sk- key', SK, 'restricted', 'secrets.provider_key'],
  ['bearer token', BEARER, 'restricted', 'secrets.bearer_token'],
  ['private key header', PRIVKEY, 'restricted', 'secrets.private_key'],
  ['env-style labelled value', 'OPENAI_API_KEY=' + PW + '99',
    'restricted', 'secrets.labelled_value'],
];
for (const [name, text, want, rule] of MUST_FIND)
  await t('must find: ' + name, () => {
    const r = cls({ user: text });
    assert.equal(r.classification, want);
    assert.ok(r.findings.some(f => f.rule_id === rule),
      'rule ' + rule + ' in ' + JSON.stringify(r.findings));
    assert.ok(!JSON.stringify(r.findings).includes(PW),
      'trace must not expose matched value');
  });

// ---- Trace: indices + count -------------------------------------------
await t('trace indices: history match, canonical message/block', () => {
  const canon = GW.canonRequest({ messages: [
    { role: 'user', content: 'Hello' },
    { role: 'assistant', content: [
      { type: 'text', text: 'clean block' },
      { type: 'text', text: 'password: ' + PW }] },
    { role: 'user', content: 'continue' }] }, 'chat');
  const r = cls(C.requestParts(canon));
  const f = r.findings.find(x => x.rule_id === 'secrets.labelled_value');
  assert.ok(f, JSON.stringify(r.findings));
  assert.equal(f.part, 'assistant');
  assert.equal(f.message_index, 1);
  assert.equal(f.content_block_index, 1);
  assert.equal(f.count, 1);
});
await t('trace count: two emails in one block', () => {
  const r = cls({ user: 'a@example.co.uk. and b@example.com' });
  const f = r.findings.find(x => x.rule_id === 'pii.email');
  assert.equal(f.count, 2);
});
await t('trace indices: tool definition has tool index, no message', () => {
  const canon = GW.canonRequest({
    messages: [{ role: 'user', content: 'hi' }],
    tools: [{ type: 'function', function: { name: 'x',
      description: 'password: ' + PW, parameters: { type: 'object' } } },
    { type: 'function', function: { name: 'y', description: 'clean',
      parameters: { type: 'object' } } }] }, 'chat');
  const r = cls(C.requestParts(canon));
  const f = r.findings.find(x => x.rule_id === 'secrets.labelled_value');
  assert.ok(f, JSON.stringify(r.findings));
  assert.equal(f.part, 'tool_definitions');
  assert.equal(f.message_index, null);
  assert.equal(f.content_block_index, 0);
});
await t('boilerplate schema stays internal, genuine value restricted',
  () => {
    assert.equal(cls({ system: '"password":{"type":"string"}',
      user: 'hi' }).classification, 'internal');
    assert.equal(cls({ system: 'api_key: ' + PW + '99',
      user: 'hi' }).classification, 'restricted');
  });
await t('claude system-reminder email stays internal, genuine email confidential',
  () => {
    // Claude Desktop injects account/git context into user messages.
    const injected = '<system-reminder>\nThe user email is ' +
      'owner@example.com. Git user.email owner@example.com.\n' +
      '</system-reminder>\nHello';
    const r = cls({ user: injected });
    assert.equal(r.classification, 'internal', JSON.stringify(r.findings));
    assert.ok(!r.findings.some(f => f.rule_id === 'pii.email'));
    // Genuine user-typed email outside a reminder still raises.
    assert.equal(cls({ user: 'contact owner@example.com' }).classification,
      'confidential');
    assert.equal(cls({ user: injected + '\ncontact other@example.com' })
      .classification, 'confidential');
    // Secrets inside a reminder still raise to restricted.
    assert.equal(cls({ user: '<system-reminder>api_key: ' + PW + '99' +
      '</system-reminder> hi' }).classification, 'restricted');
    // Tool outputs are genuine data: reminder wrapping does not exempt.
    assert.equal(cls({ tool_outputs: [injected] }).classification,
      'confidential');
  });
await t('explicit/unrecognised still fail closed', () => {
  assert.equal(cls({ user: 'Hello' }, 'confidential').classification,
    'confidential');
  assert.ok(C.localOnly(cls({ user: 'Hello' }, 'secret-label')
    .classification));
});

// ---- Short literal passwords: no minimum length -----------------------
// A 1-2 character literal is a plausible credential, quoted or not.
const SHORT_FIND = [
  ['short password unquoted 1 char', 'password: ' + 'q'],
  ['short password unquoted 2 chars', 'password: ' + 'q7'],
  ['short password single-quoted 1 char', "password: '" + 'q' + "'"],
  ['short password double-quoted 2 chars', 'password: "' + 'q7' + '"'],
  ['short api_key JSON 1 char', '{"api_key":"' + 'q' + '"}'],
  ['short password is-separator literal', 'password is ' + 'q7'],
];
for (const [name, text] of SHORT_FIND)
  await t('must find: ' + name, () => {
    const r = cls({ user: text });
    assert.equal(r.classification, 'restricted',
      JSON.stringify(r.findings));
    assert.ok(r.findings.some(f => f.rule_id === 'secrets.labelled_value'));
  });
await t('no finding: prose guard, password is a requirement', () => {
  const r = cls({ user: 'a password is a requirement for login' });
  assert.equal(r.classification, 'internal', JSON.stringify(r.findings));
  assert.equal(r.findings.length, 0);
});

// ---- Live: every inference endpoint, incl. history --------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika-cls-'));
const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
let upstreamCalls = 0;
const upstream = http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    upstreamCalls++;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      choices: [{ message: { content: 'mock reply' } }],
      usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 } }));
  });
});
await new Promise(r => upstream.listen(0, '127.0.0.1', r));
const up = `http://127.0.0.1:${upstream.address().port}/v1`;
{
  const db = openDb(path.join(data, 'nika.db'));
  const vkey = C.vaultKey(data);
  const now = new Date().toISOString();
  db.prepare('INSERT INTO providers VALUES(?,?,?,?,1,0,?)')
    .run('mockp', 'mockp', up, 'openai-compat', now);
  /* Connected provider: the owner's explicit Connect recorded verified_at,
     which is what routing requires. */
  db.prepare(`INSERT INTO provider_keys(id,provider_id,label,secret_enc,
    capacity_class,enabled,created_at,model_scope,last_test_at,last_test_ok,verified_at)
    VALUES('mockp-key','mockp','main',?,'free',1,?,'[]',?,1,?)`)
    .run(C.enc(vkey, 'test-key-123456'), now, now, now);
  db.prepare(`INSERT INTO models(id,provider_id,upstream_id,display_name,
    capacity_class,context_limit,capabilities,approved,enabled,quality,
    speed,reliability,price_in,price_out,source,modality,created_at)
    VALUES('mockp/mock-1','mockp','mock-1','mock-1','free',128000,
    '{"tools":true,"json":true}',1,1,50,50,50,0,0,'test','chat',?)`)
    .run(now);
  db.prepare(`INSERT OR REPLACE INTO clients(id,name,kind,enabled,
    budget_usd,profile,created_at)
    VALUES('claude-desktop','Claude Desktop','desktop',1,0,
    'auto:free-first',?)`).run(now);
  db.prepare(`INSERT INTO client_tokens(id,client_id,token_hash,scopes,
    revoked,created_at,suffix)
    VALUES('tok-cls','claude-desktop',?,'inference,models',0,?,'cls')`)
    .run(C.hash('nika_cls_token_123456'), now);
  const set = db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
  set.run('router_mode', 'new'); set.run('paid_ceiling_usd', '0');
  set.run('watch_catalog', '0'); set.run('watch_provider_models', '0');
  set.run('watch_official_pages', '0');
  set.run('health_probe_interval_min', '0');
  HUB2.ensureSchema(db);
  HUB2.approveTerms(db, 'mockp', true, 'owner');
  db.close();
}
const hubPort = 18471;
const hub = spawn(process.execPath, [path.join(ROOT, 'src/server.js')],
  { env: { ...process.env, NIKA_DATA: data, PORT: String(hubPort) },
    stdio: ['ignore', 'pipe', 'pipe'] });
let hubLog = '';
hub.stdout.on('data', c => hubLog += c);
hub.stderr.on('data', c => hubLog += c);
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${hubPort}/healthz`);
    if (r.ok) break; } catch {}
  await new Promise(r => setTimeout(r, 250));
}
const H = { Authorization: 'Bearer ' + 'nika_cls_token_123456',
  'Content-Type': 'application/json' };
const call = async (p, body) => {
  const r = await fetch(`http://127.0.0.1:${hubPort}` + p,
    { method: 'POST', headers: H, body: JSON.stringify(body) });
  const text = await r.text(); let j = null;
  try { j = JSON.parse(text); } catch {}
  return { status: r.status, j, text };
};
const historyBody = (endpoint, history, hello) => {
  if (endpoint === '/v1/messages') return { model: 'claude-hub-auto',
    max_tokens: 64, messages: [
      { role: 'assistant', content: history },
      { role: 'user', content: hello }] };
  if (endpoint === '/v1/responses') return { model: 'auto:free-first',
    input: [{ role: 'assistant', content: history },
      { role: 'user', content: hello }] };
  return { model: 'auto:free-first', messages: [
    { role: 'assistant', content: history },
    { role: 'user', content: hello }] };
};
const cleanHistory = NO_FINDING.map(x => x[1]).join('\n');
for (const endpoint of ['/v1/chat/completions', '/v1/messages',
  '/v1/responses']) {
  await t('live ' + endpoint + ': clean history + Hello succeeds',
    async () => {
      const r = await call(endpoint,
        historyBody(endpoint, cleanHistory, 'Hello ' + endpoint));
      assert.equal(r.status, 200, r.text.slice(0, 300));
    });
  await t('live ' + endpoint + ': secret in history blocked + trace',
    async () => {
      const before = upstreamCalls;
      const r = await call(endpoint,
        historyBody(endpoint, 'password: ' + PW, 'Hello again'));
      assert.equal(r.status, 403, r.text.slice(0, 300));
      assert.equal(upstreamCalls, before, 'no upstream call when blocked');
      const trace = r.j?.error?.eligibility?.classification_trace;
      assert.ok(trace, 'classification_trace present');
      const f = (trace.findings || [])
        .find(x => x.rule_id === 'secrets.labelled_value');
      assert.ok(f, JSON.stringify(trace.findings));
      assert.equal(f.part, 'assistant');
      assert.equal(f.message_index, 0);
      assert.equal(f.content_block_index, 0);
      assert.equal(f.count, 1);
      assert.ok(!r.text.includes(PW),
        'response must not expose matched value');
    });
  await t('live ' + endpoint + ': email in history blocked + trace + email absent',
    async () => {
      const r = await call(endpoint,
        historyBody(endpoint, 'contact a@example.co.uk.', 'Hello again'));
      assert.equal(r.status, 403, r.text.slice(0, 300));
      const f = (r.j?.error?.eligibility?.classification_trace
        ?.findings || []).find(x => x.rule_id === 'pii.email');
      assert.ok(f, 'pii.email finding');
      assert.equal(f.part, 'assistant');
      assert.equal(f.message_index, 0);
      assert.ok(!r.text.includes('a@example.co.uk'),
        'response must not expose matched email');
    });
}
await t('matched values absent from hub logs', () => {
  assert.ok(!hubLog.includes(PW), 'hub log must not expose matched value');
  assert.ok(!hubLog.includes('a@example.co.uk'),
    'hub log must not expose matched email');
});
hub.kill(); upstream.close();
console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
