/*
 * The pure model of the extension, with no hooked API and no process: the list scopes, the
 * arguments of the incident.io tools, the organisation document, what a merge may do, and what
 * counts as a new incident. Tested with `node --test`.
 */

export const PAGE_SIZE = 50;

export const SCOPES = [
  { key: 'open', label: 'Open', categories: ['triage', 'active', 'paused'], mine: false },
  { key: 'mine', label: 'Mine', categories: ['triage', 'active', 'paused', 'post-incident'], mine: true },
  { key: 'post', label: 'Post-incident', categories: ['post-incident'], mine: false },
  { key: 'closed', label: 'Closed', categories: ['closed'], mine: false },
  { key: 'merged', label: 'Merged', categories: ['merged'], mine: false },
];

export const scopeOf = (key) => SCOPES.find((s) => s.key === key) || null;

/** `incident_list` arguments. "Mine" is about one person, so it filters on the caller's roles. */
export function listArgs(scope, me = null, after = null) {
  const a = { page_size: PAGE_SIZE, include: ['summary', 'roles'], status_category: scope.categories };
  if (scope.mine) a.assigned_to = [me?.id || 'me'];
  if (after) a.after = after;
  return a;
}

/** A person or a thing as text: a string as is, an object by its name. */
export function nameOf(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  return v.name || v.label || v.reference || '';
}

export const isOpen = (i) => ['triage', 'active', 'paused'].includes(i?.status?.category);
export const leadOf = (i) => (i?.roles || []).find((r) => /lead/i.test(r.role || '')) || null;

/** What a session is asked when it is handed an incident: read only, ask before acting. */
export function incidentPrompt(i) {
  return `Look into incident ${i.reference} "${i.name}" (${i.permalink}) with the incident.io tools: read the incident, its alerts and its investigation, then tell me what is going on and what you would check next. Read only: do not change the incident or post anything in its channel without asking me first.`;
}

const bullet = (line) => {
  const m = /^- \*\*(.+?)\*\*\s*(.*)$/.exec(line);
  return m ? [m[1], m[2]] : null;
};
const ticked = (s) => (/^`([^`]+)`/.exec(s) || [])[1] || null;

/**
 * The organisation document (`config://organisation`, Markdown): who the caller is, the incident
 * roles and the severities. → { me: { id, name }, roles: [{ id, name }], severities: [{ id, name, rank }] }
 */
export function parseOrg(md) {
  const org = { me: null, roles: [], severities: [] };
  let section = '';
  let name = null;
  let id = null;
  for (const line of String(md || '').split('\n')) {
    const h = /^## (.+)$/.exec(line);
    if (h) { section = h[1].trim(); continue; }
    const b = bullet(line);
    if (!b) continue;
    const [label, rest] = b;
    if (section === 'You') {
      if (label === 'Name:') name = rest.trim() || null;
      if (label === 'User ID:') id = ticked(rest);
    } else if (section === 'Incident roles') {
      const rid = ticked(rest);
      if (rid) org.roles.push({ id: rid, name: label });
    } else if (section === 'Severities') {
      const m = /^\(rank (\d+)\)\s*`([^`]+)`/.exec(rest);
      if (m) org.severities.push({ id: m[2], name: label, rank: Number(m[1]) });
    }
  }
  if (id) org.me = { id, name: name || id };
  return org;
}

/** The pinned incident's number, from `incident_pin`'s sentence. */
export function parsePinned(v) {
  if (v && typeof v === 'object') {
    const n = v.external_id ?? v.incident_id;
    if (Number.isInteger(n)) return n;
  }
  const m = /(\d+)/.exec(typeof v === 'string' ? v : '');
  return m ? Number(m[1]) : null;
}

/** Why `incident_merge` would refuse an incident on either side of a merge, or null. */
export function mergeBlock(i) {
  const cat = i?.status?.category;
  if (cat === 'merged') return 'already merged';
  if (cat === 'canceled') return 'canceled';
  if (i?.mode === 'stream') return 'a stream';
  return null;
}

const TARGET_RANK = { active: 0, paused: 1, 'post-incident': 2, triage: 3 };

/** The incident a merge should keep: the one already being worked, else the oldest. */
export function defaultTarget(items) {
  return [...items]
    .filter((i) => !mergeBlock(i))
    .sort((a, b) => (TARGET_RANK[a.status?.category] ?? 4) - (TARGET_RANK[b.status?.category] ?? 4)
      || String(a.reported_at || '').localeCompare(String(b.reported_at || '')))[0] || null;
}

/** `inc-12`, `12`, `#12`, `INC-12` and an incident link all name INC-12. */
export function normalizeReference(text) {
  let t = String(text || '').trim();
  const at = t.indexOf('/incidents/');
  if (at >= 0) t = t.slice(at + '/incidents/'.length).split(/[/?#]/)[0];
  t = t.replace(/^#/, '').trim();
  if (!t) return null;
  const digits = t.replace(/^inc-/i, '');
  return /^\d+$/.test(digits) ? `INC-${digits}` : t;
}

/**
 * The one `incident_merge` call for these incidents into `target`, or why there is none.
 * → { args, sources, skipped: [{ incident, reason }] } | { error }
 */
export function mergePlan(items, target) {
  if (!target) return { error: 'Pick the incident to keep.' };
  const block = mergeBlock(target);
  if (block) return { error: `${target.reference} cannot be kept: ${block}.` };
  const skipped = [];
  const sources = [];
  for (const i of items) {
    if (i.id === target.id) continue;
    const why = mergeBlock(i);
    if (why) skipped.push({ incident: i, reason: why });
    else sources.push(i);
  }
  if (!sources.length) return { error: 'Nothing left to merge into it.' };
  return { args: { incident_ids: sources.map((i) => i.id), merged_into_incident_id: target.id }, sources, skipped };
}

/** The incidents of `items` not in `seen` (ids). The first look (seen null) reports none. */
export function newIncidents(seen, items) {
  if (!seen) return [];
  return items.filter((i) => !seen.has(i.id));
}

/** Markdown as plain text for the page, which draws no Markdown: no bold, no code ticks, no links. */
export function plain(md) {
  return String(md || '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*[-*] /gm, '• ');
}

/** "12 min ago", "3 h ago", "2 d ago". */
export function ago(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
