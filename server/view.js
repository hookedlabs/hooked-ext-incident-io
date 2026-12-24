/*
 * The page as a declarative view (hooked docs/extensions.md, "Desktop page"):
 *   ''                    the open incidents
 *   'list/<scope>[/<n>]'  a scope (open, mine, post, closed, merged), its first n incidents
 *   'incident/<id>'       one incident: summary, roles, alerts, updates, actions
 *   'merge/<id,id,…>'     what to keep when merging the picked incidents
 * POST { op, … } from its buttons: refresh, merge-plan, merge, unmerge, take, pin, unpin, session.
 *
 * `svc` is ./incidents.js (a stand-in in the tests); `store` keeps the sessions started on an
 * incident; `launch(prompt)` starts one and answers its id.
 */
import { PAGE_SIZE, SCOPES, scopeOf, nameOf, isOpen, leadOf, incidentPrompt, mergeBlock, defaultTarget, mergePlan, normalizeReference, ago, plain } from '../lib/model.js';

const button = (label, action, extra = {}) => ({ type: 'button', label, action, ...extra });
const post = (body, extra = {}) => ({ post: 'view', body, ...extra });
const text = (value, extra = {}) => ({ type: 'text', value, ...extra });
const firstLine = (s, max) => { const l = String(s || '').split('\n').find((x) => x.trim()) || ''; return l.length > max ? l.slice(0, max - 1) + '…' : l; };
const https = (u) => (typeof u === 'string' && /^https?:\/\//.test(u) ? u : null);

const TONES = { triage: 'warn', active: 'error', paused: 'muted', 'post-incident': 'ok', closed: 'muted', merged: 'muted', canceled: 'muted' };
const statusBadge = (i) => ({ label: nameOf(i.status) || i.status?.category || '?', tone: TONES[i.status?.category] || 'muted' });

function badges(i, st) {
  return [
    statusBadge(i),
    i.severity ? { label: nameOf(i.severity), tone: 'normal' } : null,
    st.pinned && i.external_id === st.pinned ? { label: 'pinned', tone: 'ok' } : null,
  ].filter(Boolean);
}

function unavailable(st) {
  return {
    type: 'column',
    children: [
      { type: 'empty', text: st.reason || 'incident.io is not reachable.' },
      { type: 'row', children: [button('Try again', post({ op: 'refresh' }))] },
    ],
  };
}

function scopeRow(current) {
  return {
    type: 'row',
    children: SCOPES.map((s) => button(s.label, { view: `list/${s.key}` }, s.key === current ? { tone: 'primary' } : {})),
  };
}

function who(st) {
  const parts = [st.me ? `Signed in to incident.io as ${st.me.name}` : 'Signed in to incident.io'];
  if (!st.writable) parts.push('read only');
  if (st.pinned) parts.push(`INC-${st.pinned} pinned`);
  return text(parts.join(' · '), { tone: 'muted' });
}

function listItem(i, st, scopeKey) {
  const lead = leadOf(i);
  return {
    key: i.id,
    title: `${i.reference} · ${i.name}`,
    subtitle: [lead ? `Lead ${nameOf(lead.user)}` : 'No lead', `reported ${ago(i.reported_at)}`].join(' · '),
    text: firstLine(plain(i.summary), 240),
    badges: badges(i, st),
    selectable: scopeKey === 'merged' ? true : !mergeBlock(i),
    actions: [button('Open', { view: `incident/${i.id}` })],
  };
}

export async function listView(svc, scopeKey = 'open', limit = PAGE_SIZE) {
  const st = await svc.status();
  if (!st.available) return unavailable(st);
  const scope = scopeOf(scopeKey) || SCOPES[0];
  const { incidents, total, more } = await svc.listIncidents(scope.key, { limit });
  const select = scope.key === 'merged'
    ? (svc.can(st, 'incident_unmerge') ? { id: 'inc', hint: 'Select merged incidents to bring them back', actions: [button('Unmerge', post({ op: 'unmerge' }, { confirm: 'Bring the selected incidents back as incidents of their own?' }))] } : null)
    : (svc.can(st, 'incident_merge') ? { id: 'inc', hint: 'Select incidents to merge them', actions: [button('Merge…', post({ op: 'merge-plan' }), { min: 2 })] } : null);
  const count = total == null ? incidents.length : total;
  return {
    type: 'column',
    refresh: 60,
    children: [
      who(st),
      scopeRow(scope.key),
      { type: 'section', title: `${scope.label} · ${count}`, actions: [button('Refresh', post({ op: 'refresh' }))] },
      incidents.length
        ? { type: 'list', ...(select ? { select } : {}), items: incidents.map((i) => listItem(i, st, scope.key)) }
        : { type: 'empty', text: `No ${scope.label.toLowerCase()} incident.` },
      ...(more ? [{ type: 'row', children: [button(`Show ${PAGE_SIZE} more`, { view: `list/${scope.key}/${limit + PAGE_SIZE}` })] }] : []),
    ],
  };
}

function roleItems(d, st, svc) {
  const held = d.roles || [];
  const roles = st.roles?.length ? st.roles : held.map((r) => ({ id: r.role_id, name: r.role }));
  const take = svc.can(st, 'incident_update') && st.me && isOpen(d);
  return roles.map((r) => {
    const h = held.find((x) => x.role_id === r.id || x.role === r.name);
    const mine = h && st.me && h.user_id === st.me.id;
    const holder = h ? nameOf(h.user) : null;
    return {
      key: `role-${r.id}`,
      title: r.name,
      subtitle: holder ? (mine ? `${holder} (you)` : holder) : 'Nobody',
      actions: take && !mine
        ? [button('Take it', post({ op: 'take', id: d.id, role: r.id }, holder ? { confirm: `${holder} loses the ${r.name} role on ${d.reference}.` } : {}))]
        : [],
    };
  });
}

export async function incidentView(svc, store, id) {
  const st = await svc.status();
  if (!st.available) return unavailable(st);
  const d = await svc.showIncident(id);
  const back = button('Back', { view: d.status?.category === 'merged' ? 'list/merged' : '' });
  const pinned = st.pinned && d.external_id === st.pinned;
  const links = [
    https(d.permalink) && button('Open in incident.io', { open: { url: d.permalink } }),
    https(d.slack_channel_url || d.chat_channel_url) && button('Slack channel', { open: { url: d.slack_channel_url || d.chat_channel_url } }),
    https(d.call_url) && button('Call', { open: { url: d.call_url } }),
  ].filter(Boolean);
  const acts = [
    button('Investigate in a session', post({ op: 'session', id: d.id }), { tone: 'primary' }),
    svc.can(st, 'incident_pin') && button(pinned ? 'Unpin' : 'Pin', post(pinned ? { op: 'unpin', id: d.id } : { op: 'pin', id: d.id, reference: d.reference })),
    d.status?.category === 'merged' && svc.can(st, 'incident_unmerge') && button('Unmerge', post({ op: 'unmerge', selected: [d.id], back: d.id }, { confirm: `Bring ${d.reference} back as an incident of its own?` })),
  ].filter(Boolean);
  const inv = d.investigation;
  const updates = Array.isArray(d.updates) ? d.updates : [];
  const alerts = Array.isArray(d.alerts) ? d.alerts : [];
  const facts = [
    ...(d.custom_fields || []).map((f) => ({ name: nameOf(f.name) || f.name, value: nameOf(f.value) })),
    ...(d.timestamps || []).map((t) => ({ name: t.name, value: t.value ? `${t.value} (${ago(t.value)})` : '' })),
    d.incident_type ? { name: 'Type', value: nameOf(d.incident_type) } : null,
    Array.isArray(d.participants) && d.participants.length ? { name: 'Participants', value: d.participants.map(nameOf).join(', ') } : null,
  ].filter((f) => f && f.value);
  const sessions = store.sessionsOf(d.id);
  const summary = d.ai_summary || d.summary;
  return {
    type: 'column',
    refresh: 60,
    children: [
      { type: 'section', title: `${d.reference} · ${d.name}`, actions: [back] },
      { type: 'row', children: badges(d, st).map((b) => ({ type: 'badge', ...b })) },
      d.merged_into ? { type: 'row', children: [text(`Merged into ${d.merged_into.reference} · ${d.merged_into.name}`, { tone: 'muted' }), button('Open', { view: `incident/${d.merged_into.id}` })] } : null,
      summary ? text(plain(summary)) : { type: 'empty', text: 'No summary yet.' },
      { type: 'row', children: [...acts, ...links] },
      sessions.length ? { type: 'section', title: 'Sessions on this incident' } : null,
      sessions.length ? { type: 'list', items: sessions.map((s) => ({ key: `s-${s.id}`, title: `Session ${s.id.slice(0, 8)}`, subtitle: `started ${ago(s.at)}`, actions: [button('Open', { open: { session: s.id } })] })) } : null,
      { type: 'section', title: 'Roles' },
      { type: 'list', items: roleItems(d, st, svc) },
      inv?.summary ? { type: 'section', title: `AI investigation · ${inv.status || ''}`.replace(/ · $/, '') } : null,
      inv?.summary ? text(plain(inv.summary)) : null,
      alerts.length ? { type: 'section', title: `Alerts · ${alerts.length}` } : null,
      alerts.length ? { type: 'list', items: alerts.map((a, n) => ({ key: `a-${a.id || n}`, title: nameOf(a.title) || 'Alert', badges: [{ label: a.status || '?', tone: a.status === 'firing' ? 'error' : 'muted' }] })) } : null,
      updates.length ? { type: 'section', title: `Updates · ${d.updates_total_count ?? updates.length}` } : null,
      updates.length ? {
        type: 'list',
        items: updates.map((u, n) => ({
          key: `u-${n}`,
          title: nameOf(u.author) || 'Update',
          subtitle: [ago(u.at), nameOf(u.status), nameOf(u.severity)].filter(Boolean).join(' · '),
          text: plain(u.message),
        })),
      } : null,
      facts.length ? { type: 'section', title: 'Details' } : null,
      facts.length ? { type: 'list', items: facts.map((f, n) => ({ key: `f-${n}`, title: f.name, subtitle: f.value })) } : null,
    ].filter(Boolean),
  };
}

export async function mergeView(svc, ids) {
  const st = await svc.status();
  if (!st.available) return unavailable(st);
  const items = await Promise.all(ids.map((id) => svc.showIncident(id)));
  const target = defaultTarget(items);
  const options = items.filter((i) => !mergeBlock(i)).map((i) => ({ value: i.id, label: `${i.reference} · ${i.name}` }));
  return {
    type: 'column',
    children: [
      { type: 'section', title: `Merge ${items.length} incidents`, actions: [button('Cancel', { view: '' })] },
      text('The incidents you do not keep are marked as merged into the one you keep, with their alerts. A merge can be undone from the Merged list.', { tone: 'muted' }),
      {
        type: 'list',
        items: items.map((i) => ({
          key: `m-${i.id}`,
          title: `${i.reference} · ${i.name}`,
          subtitle: `reported ${ago(i.reported_at)}`,
          badges: [statusBadge(i), ...(mergeBlock(i) ? [{ label: `skipped: ${mergeBlock(i)}`, tone: 'warn' }] : [])],
        })),
      },
      {
        type: 'form',
        id: 'merge',
        fields: [
          { type: 'select', key: 'target', label: 'Keep', value: target?.id || '', options: [...options, { value: 'other', label: 'Another incident…' }] },
          { type: 'text', key: 'other', label: 'Another incident', value: '', hint: 'With "Another incident…": its reference (INC-123) or its link.' },
        ],
        submit: button('Merge', post({ op: 'merge', ids }, { confirm: 'Merge these incidents? Their alerts move to the one you keep.' }), { tone: 'primary' }),
      },
    ],
  };
}

/** What a path shows. */
export function view(svc, store, path) {
  const [page, ...rest] = String(path || '').split('/');
  if (page === 'incident' && rest[0]) return incidentView(svc, store, rest[0]);
  if (page === 'merge' && rest[0]) return mergeView(svc, rest[0].split(',').filter(Boolean).slice(0, 50));
  if (page === 'list') return listView(svc, rest[0] || 'open', Math.min(Math.max(Number(rest[1]) || PAGE_SIZE, PAGE_SIZE), 500));
  return listView(svc, 'open');
}

/** A POST of the page. → { flash?, error?, view? } */
export async function action(svc, store, launch, body = {}) {
  const ids = Array.isArray(body.selected) ? body.selected.filter((x) => typeof x === 'string') : [];
  switch (body.op) {
    case 'refresh':
      await svc.status({ refresh: true });
      return { flash: 'Refreshed' };
    case 'merge-plan':
      if (ids.length < 2) return { error: 'Select at least two incidents.' };
      return { view: `merge/${ids.join(',')}` };
    case 'merge': {
      const list = Array.isArray(body.ids) ? body.ids : [];
      const items = await Promise.all(list.map((id) => svc.showIncident(id)));
      let target = items.find((i) => i.id === body.form?.target) || null;
      if (body.form?.target === 'other') {
        const ref = normalizeReference(body.form?.other);
        if (!ref) return { errors: { other: 'Type the reference or the link of the incident to keep.' } };
        try { target = await svc.showIncident(ref); } catch (e) { return { errors: { other: e.message } }; }
      }
      const plan = mergePlan(items, target);
      if (plan.error) return { error: plan.error };
      await svc.mergeIncidents(plan.args);
      const skipped = plan.skipped.length ? ` (${plan.skipped.map((s) => `${s.incident.reference} ${s.reason}`).join(', ')} skipped)` : '';
      return { flash: `Merged ${plan.sources.map((i) => i.reference).join(', ')} into ${target.reference}${skipped}`, view: `incident/${target.id}` };
    }
    case 'unmerge': {
      if (!ids.length) return { error: 'Select merged incidents first.' };
      const failed = [];
      for (const id of ids) { try { await svc.unmergeIncident(id); } catch (e) { failed.push(e.message); } }
      if (failed.length === ids.length) return { error: failed[0] };
      return { flash: `Unmerged ${ids.length - failed.length} incident(s)${failed.length ? `, ${failed.length} failed: ${failed[0]}` : ''}`, ...(body.back ? { view: `incident/${body.back}` } : {}) };
    }
    case 'take':
      await svc.takeRole(body.id, body.role);
      return { flash: 'The role is yours' };
    case 'pin':
      await svc.pin(body.reference);
      return { flash: `${body.reference} pinned` };
    case 'unpin':
      await svc.pin(null);
      return { flash: 'Pin cleared' };
    case 'session': {
      const d = await svc.showIncident(body.id);
      const sid = await launch(incidentPrompt(d));
      store.addSession(d.id, sid);
      return { flash: `Started a session on ${d.reference}`, view: `incident/${d.id}` };
    }
    default:
      return { error: `unknown op ${body.op}` };
  }
}
