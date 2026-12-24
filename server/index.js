/*
 * The lifecycle. While the extension is on, a poll every 2 minutes keeps the count next to the page
 * (your open incidents) and sends a notification for each new open incident. Nothing runs where
 * the incident.io desktop app is not installed: the extension is then not available at all.
 */
import { installed, status, listIncidents, closeIncidents } from './incidents.js';
import { isOpen, nameOf, newIncidents } from '../lib/model.js';

const POLL_MS = 2 * 60_000;
let timer = null;
let seen = null;

export async function poll(ctx) {
  const st = await status();
  if (!st.available) return ctx.setBadge?.(null);
  const mine = await listIncidents('mine', { limit: 200 });
  ctx.setBadge?.({ count: mine.incidents.filter(isOpen).length });
  const open = await listIncidents('open', { limit: 200 });
  const fresh = newIncidents(seen, open.incidents);
  seen = new Set(open.incidents.map((i) => i.id));
  if (ctx.settings()['incidentIo.notify'] === false) return;
  for (const i of fresh) {
    const sev = nameOf(i.severity);
    ctx.notify?.({ key: `inc-${i.id}`, title: `New incident ${i.reference}`, body: sev ? `${sev} · ${i.name}` : i.name, open: { view: `incident/${i.id}` } });
  }
}

export default {
  start(ctx) {
    seen = null;
    const tick = () => poll(ctx).catch((e) => ctx.log('poll:', e.message || e));
    tick();
    timer = setInterval(tick, POLL_MS);
    timer.unref?.();
  },
  stop() {
    clearInterval(timer);
    timer = null;
    seen = null;
    closeIncidents();
  },
  available() {
    return installed();
  },
};
