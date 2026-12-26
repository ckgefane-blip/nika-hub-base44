import assert from 'node:assert';import fs from 'node:fs';
const core=fs.readFileSync('public/redesign/app/10-views-core.js','utf8');
assert(core.includes("stat.requests != null ? stat.requests"),'Requests today uses Hub totals');
assert(core.includes("' answered · '"),'answered/failed meta consistent');
assert(core.includes("toFixed(1) + '%'"),'percent 1 decimal');
assert(!core.includes("stat.successRate + '%'"),'no raw percent');
assert.equal(JSON.parse(fs.readFileSync('package.json','utf8')).version,'1.0.0-rc.101');
console.log('rc88-kpi 5 PASS');
