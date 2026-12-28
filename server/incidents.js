/*
 * incident.io through the desktop binary's MCP server (../lib/client.js): one process shared by the
 * whole extension, pinned on globalThis so a reload of the extension does not leave one behind.
 * The reads (status, lists, one incident) and the writes (merge, unmerge, take a role, pin).
 */
import { IncidentClient, findIncidentBin } from '../lib/client.js';
import { PAGE_SIZE, listArgs, parseOrg, parsePinned, scopeOf } from '../lib/model.js';

const SLOT = Symbol.for('hooked.ext.incident-io.client');
const HELLO_TTL_MS = 5 * 60_000;
const NOT_INSTALLED = 'The incident.io desktop app is not installed on this machine.';
const WRITES = ['incident_merge', 'incident_unmerge', 'incident_update'];

function slot() {
  const bin = findIncidentBin();
  const cur = globalThis[SLOT];
  if (cur && cur.bin === bin) return cur;
  cur?.client?.close();
  globalThis[SLOT] = { bin, client: bin ? new IncidentClient(bin) : null, hello: null };
  return globalThis[SLOT];
}

function client() {
  const c = slot().client;
  if (!c) throw new Error(NOT_INSTALLED);
  return c;
}

export const installed = () => !!findIncidentBin();

/** The extension stops: no process left behind. */
export function closeIncidents() {
  globalThis[SLOT]?.client?.close();
  globalThis[SLOT] = null;
}

/**
 * The first exchange: is there a binary, which tools it serves, whether writes are allowed, who the
 * caller is, the organisation's roles, the pinned incident. Cached a few minutes; a failure is not.
 * → { available, reason?, tools, writable, me, roles, pinned }
 */
export async function status({ refresh = false } = {}) {
  const s = slot();
  if (!s.client) return { available: false, reason: NOT_INSTALLED };
  if (!refresh && s.hello && Date.now() - s.hello.at < HELLO_TTL_MS) return s.hello.value;
  try {
    const c = s.client;
    const tools = await c.tools();
    if (!tools.includes('incident_list')) throw new Error('the incident.io server lists no incident tools');
    let me = null;
    let writable = true;
    if (tools.includes('identity_show')) {
      const id = await c.tool('identity_show', {});
      if (id?.user?.id) me = { id: id.user.id, name: id.user.name || id.user.id };
      // Only an explicit read-only level hides the writes.
      writable = !(typeof id?.access_level === 'string' && !id.access_level.includes('write'));
    }
    let org = { me: null, roles: [], severities: [] };
    try { org = parseOrg(await c.resource('config://organisation')); } catch (_) { /* older server */ }
    const pinned = tools.includes('incident_pin') ? parsePinned(await c.tool('incident_pin', {}).catch(() => null)) : null;
    const value = { available: true, tools, writable, me: me || org.me, roles: org.roles, severities: org.severities, pinned };
    s.hello = { at: Date.now(), value };
    return value;
  } catch (e) {
    // A process started before the desktop app reached its backend (at login, after a sleep)
    // stays alive with no incident tools: the next check starts a fresh one instead of asking it again.
    s.client.close();
    return { available: false, reason: e.message || String(e) };
  }
}

/** Whether the connection serves `tool` and, for a write, allows writes. */
export function can(st, tool) {
  return !!st?.available && st.tools.includes(tool) && (st.writable || !WRITES.includes(tool));
}

/** Up to `limit` incidents of a scope, a page at a time. → { incidents, total, more } */
export async function listIncidents(scopeKey, { limit = PAGE_SIZE } = {}) {
  const scope = scopeOf(scopeKey);
  if (!scope) throw new Error('unknown scope: ' + scopeKey);
  const st = await status();
  const out = [];
  let after = null;
  let total = null;
  for (;;) {
    const v = await client().tool('incident_list', listArgs(scope, st.me, after));
    const p = v?.pagination || {};
    out.push(...(Array.isArray(v?.incidents) ? v.incidents : []));
    if (typeof p.total_count === 'number') total = p.total_count;
    after = p.has_more && p.next_cursor ? p.next_cursor : null;
    if (!after || out.length >= limit) return { incidents: out.slice(0, limit), total, more: !!after || out.length > limit };
  }
}

export async function showIncident(id) {
  if (typeof id !== 'string' || !id || id.length > 64) throw new Error('invalid incident id');
  return client().tool('incident_show', { id, include: ['investigation'] });
}

export const mergeIncidents = (args) => client().tool('incident_merge', args);
export const unmergeIncident = (id) => client().tool('incident_unmerge', { incident_id: id });

/** Gives the caller a role on an incident (the holder loses it). */
export async function takeRole(incidentId, roleId) {
  const st = await status();
  if (!st.me) throw new Error('incident.io did not say who you are');
  return client().tool('incident_update', { incident_id: incidentId, role_assignments: [{ role: roleId, user_id: st.me.id }] });
}

/** Pins an incident (what "my incident" means to an agent), or clears the pin. → the pinned number */
export async function pin(reference) {
  const c = client();
  await c.tool('incident_pin', reference ? { incident_id: reference } : { unset: true });
  const pinned = parsePinned(await c.tool('incident_pin', {}));
  const s = globalThis[SLOT];
  if (s?.hello) s.hello.value = { ...s.hello.value, pinned };
  return pinned;
}
