import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { plain, SCOPES, listArgs, parseOrg, parsePinned, mergeBlock, defaultTarget, mergePlan, normalizeReference, newIncidents, incidentPrompt, leadOf, isOpen, nameOf } from '../lib/model.js';

test('builds the list arguments of each scope', () => {
  const mine = SCOPES.find((s) => s.key === 'mine');
  assert.deepEqual(listArgs(SCOPES[0]), { page_size: 50, include: ['summary', 'roles'], status_category: ['triage', 'active', 'paused'] });
  assert.deepEqual(listArgs(mine, { id: 'U-1' }, 'C1').assigned_to, ['U-1']);
  assert.equal(listArgs(mine, { id: 'U-1' }, 'C1').after, 'C1');
  assert.deepEqual(listArgs(mine).assigned_to, ['me']);
});

test('reads the organisation document: who, roles, severities', () => {
  const src = fs.readFileSync(new URL('./fake-incident', import.meta.url), 'utf8');
  const md = '# Organisation configuration\n\n## You\n\n- **Name:** Ada Lovelace\n- **User ID:** `U-ME`\n- **Teams:**\n  - Platform `TEAM-PLATFORM`\n\n## Severities\n\n- **Minor** (rank 0) `SEV-MINOR` — x\n- **High** (rank 2) `SEV-HIGH` — y\n\n## Incident roles\n\n- **Incident Lead** `ROLE-LEAD` — Lead\n- **Scribe** `ROLE-SCRIBE` — Scribe\n';
  assert.ok(src.includes('## Incident roles'));
  assert.deepEqual(parseOrg(md), {
    me: { id: 'U-ME', name: 'Ada Lovelace' },
    roles: [{ id: 'ROLE-LEAD', name: 'Incident Lead' }, { id: 'ROLE-SCRIBE', name: 'Scribe' }],
    severities: [{ id: 'SEV-MINOR', name: 'Minor', rank: 0 }, { id: 'SEV-HIGH', name: 'High', rank: 2 }],
  });
});

test('reads the pinned incident from either answer', () => {
  assert.equal(parsePinned('Active incident: 409'), 409);
  assert.equal(parsePinned('No active incident'), null);
  assert.equal(parsePinned({ external_id: 12 }), 12);
});

test('plans a merge: keeps the incident being worked, skips what cannot be merged', () => {
  const inc = (id, cat, at, mode = 'standard') => ({ id, reference: `INC-${id}`, status: { category: cat }, reported_at: at, mode });
  const items = [inc('1', 'triage', '2026-01-01'), inc('2', 'active', '2026-01-02'), inc('3', 'merged', '2026-01-03'), inc('4', 'triage', '2026-01-04', 'stream')];
  assert.equal(defaultTarget(items).id, '2');
  const plan = mergePlan(items, items[1]);
  assert.deepEqual(plan.args, { incident_ids: ['1'], merged_into_incident_id: '2' });
  assert.deepEqual(plan.skipped.map((s) => [s.incident.id, s.reason]), [['3', 'already merged'], ['4', 'a stream']]);
  assert.match(mergePlan(items, null).error, /Pick/);
  assert.match(mergePlan(items, items[2]).error, /cannot be kept/);
  assert.match(mergePlan([items[1]], items[1]).error, /Nothing left/);
  assert.equal(mergeBlock(items[0]), null);
});

test('reads an incident reference however it is typed', () => {
  for (const t of ['inc-12', '12', '#12', 'INC-12', 'https://app.incident.io/acme/incidents/12?tab=x']) assert.equal(normalizeReference(t), 'INC-12');
  assert.equal(normalizeReference('https://x/incidents/01ABC'), '01ABC');
  assert.equal(normalizeReference('  '), null);
});

test('reports new incidents only after a first look', () => {
  const a = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual(newIncidents(null, a), []);
  assert.deepEqual(newIncidents(new Set(['a']), a), [{ id: 'b' }]);
});

test('reads an incident: open or not, its lead, the prompt a session starts from', () => {
  const i = { reference: 'INC-1', name: 'Down', permalink: 'https://x/1', status: { category: 'active' }, roles: [{ role: 'Incident Lead', user: 'Ada' }] };
  assert.equal(isOpen(i), true);
  assert.equal(leadOf(i).user, 'Ada');
  assert.equal(nameOf({ name: 'Grace' }), 'Grace');
  assert.match(incidentPrompt(i), /^Look into incident INC-1 "Down" \(https:\/\/x\/1\).*Read only/);
});

test('turns the Markdown of a summary into plain text', () => {
  assert.equal(plain('- **Impact:** a `key` is [missing](https://x)'), '• Impact: a key is missing');
});
