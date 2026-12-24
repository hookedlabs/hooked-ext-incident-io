/*
 * What the extension keeps: the sessions started on each incident, in its own data folder
 * (ctx.dataDir). Kept short: the last 10 per incident, the last 200 incidents.
 */
import fs from 'node:fs';
import path from 'node:path';

export function createStore(dir) {
  const file = path.join(dir, 'sessions.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (_) { return {}; } };
  const write = (all) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(all, null, 2));
    fs.renameSync(file + '.tmp', file);
  };
  return {
    sessionsOf: (incidentId) => read()[incidentId] || [],
    addSession(incidentId, sessionId, at = new Date().toISOString()) {
      if (!sessionId) return;
      const all = read();
      all[incidentId] = [{ id: sessionId, at }, ...(all[incidentId] || [])].slice(0, 10);
      const keep = Object.entries(all).sort((a, b) => String(b[1][0]?.at).localeCompare(String(a[1][0]?.at))).slice(0, 200);
      write(Object.fromEntries(keep));
    },
  };
}
