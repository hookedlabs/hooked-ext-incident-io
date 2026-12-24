/*
 * The page against a stand-in for `incident mcp` (test/fake-incident): lists, detail, merge and
 * unmerge, taking a role, the pin, a session, and the background poll (badge, notifications).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'incident-io-test-'));
process.env.HOOKED_INCIDENT_BIN = path.join(import.meta.dirname, 'fake-incident');
process.env.FAKE_INCIDENT_LOG = path.join(TMP, 'calls.jsonl');
const svc = await import('../server/incidents.js');
const { view, action } = await import('../server/view.js');
const { createStore } = await import('../server/store.js');
const { poll } = await import('../server/index.js');
const store = createStore(TMP);
const launched = [];
const launch = async (prompt) => { launched.push(prompt); return 'sess-1234567890'; };
const calls = () => fs.readFileSync(process.env.FAKE_INCIDENT_LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const ofType = (v, type) => v.children.filter((n) => n?.type === type);
const list = (v) => ofType(v, 'list')[0];

before(async () => { await svc.status({ refresh: true }); });
after(() => { svc.closeIncidents(); fs.rmSync(TMP, { recursive: true, force: true }); });

test('says who is signed in, with the organisation roles and the pin', async () => {
  const st = await svc.status();
  assert.equal(st.available, true);
  assert.deepEqual(st.me, { id: 'U-ME', name: 'Ada Lovelace' });
  assert.deepEqual(st.roles.map((r) => r.id), ['ROLE-LEAD', 'ROLE-SCRIBE']);
  assert.equal(svc.can(st, 'incident_merge'), true);
});

test('lists the open incidents, selectable for a merge', async () => {
  const v = await view(svc, store, '');
  const l = list(v);
  assert.equal(l.select.actions[0].label, 'Merge…');
  assert.equal(l.select.actions[0].min, 2);
  assert.ok(l.items.length >= 3);
  assert.ok(l.items.every((i) => i.title.startsWith('INC-')));
  assert.equal(ofType(v, 'row')[0].children.find((b) => b.tone === 'primary').label, 'Open');
});

test('shows an incident: summary, roles to take, alerts, updates', async () => {
  const id = list(await view(svc, store, '')).items.find((i) => i.title.startsWith('INC-409')).key;
  const v = await view(svc, store, `incident/${id}`);
  assert.match(v.children[0].title, /^INC-409 · checkout pods/);
  const roles = v.children[v.children.findIndex((n) => n.title === 'Roles') + 1];
  assert.deepEqual(roles.items.map((r) => [r.title, r.subtitle, r.actions.length]), [['Incident Lead', 'Grace Hopper', 1], ['Scribe', 'Nobody', 1]]);
  assert.match(roles.items[0].actions[0].action.confirm, /Grace Hopper loses the Incident Lead role/);
  assert.ok(v.children.some((n) => n.title?.startsWith('Alerts · 2')));
  assert.ok(v.children.some((n) => n.title?.startsWith('AI investigation')));
});

test('takes a role, pins, starts a session that the incident then lists', async () => {
  const id = list(await view(svc, store, '')).items.find((i) => i.title.startsWith('INC-407')).key;
  assert.deepEqual(await action(svc, store, launch, { op: 'take', id, role: 'ROLE-LEAD' }), { flash: 'The role is yours' });
  assert.deepEqual(calls().at(-1), { name: 'incident_update', arguments: { incident_id: id, role_assignments: [{ role: 'ROLE-LEAD', user_id: 'U-ME' }] } });
  await action(svc, store, launch, { op: 'pin', id, reference: 'INC-407' });
  assert.equal((await svc.status()).pinned, 407);
  const r = await action(svc, store, launch, { op: 'session', id });
  assert.equal(r.view, `incident/${id}`);
  assert.match(launched[0], /INC-407/);
  const v = await view(svc, store, `incident/${id}`);
  assert.ok(v.children.some((n) => n.title === 'Sessions on this incident'));
  assert.ok(v.children[1].children.some((b) => b.label === 'pinned'));
});

test('merges the picked incidents into the one kept, then unmerges one', async () => {
  const items = list(await view(svc, store, '')).items;
  const pick = ['INC-412', 'INC-411', 'INC-409'].map((r) => items.find((i) => i.title.startsWith(r)).key);
  const plan = await action(svc, store, launch, { op: 'merge-plan', selected: pick });
  const mv = await view(svc, store, plan.view);
  const form = ofType(mv, 'form')[0];
  assert.equal(form.fields[0].value, pick[2], 'the incident being worked is kept');
  const r = await action(svc, store, launch, { op: 'merge', ids: pick, form: { target: pick[2], other: '' } });
  assert.match(r.flash, /^Merged INC-412, INC-411 into INC-409/);
  assert.deepEqual(calls().at(-1).arguments, { incident_ids: [pick[0], pick[1]], merged_into_incident_id: pick[2] });
  const merged = list(await view(svc, store, 'list/merged'));
  assert.equal(merged.select.actions[0].label, 'Unmerge');
  assert.match((await action(svc, store, launch, { op: 'unmerge', selected: [pick[0]] })).flash, /^Unmerged 1/);
});

test('a merge into another incident takes its reference, and says when it does not exist', async () => {
  const items = list(await view(svc, store, '')).items;
  const r = await action(svc, store, launch, { op: 'merge', ids: [items[0].key], form: { target: 'other', other: 'INC-99999' } });
  assert.match(r.errors.other, /not found/);
});

test('the poll counts your open incidents and notifies only new ones', async () => {
  const badges = [];
  const notes = [];
  const ctx = { setBadge: (b) => badges.push(b), notify: (n) => notes.push(n), settings: () => ({}) };
  await poll(ctx);
  assert.ok(badges.at(-1).count >= 1);
  assert.deepEqual(notes, [], 'the first look notifies nothing');
  await poll(ctx);
  assert.deepEqual(notes, []);
});
