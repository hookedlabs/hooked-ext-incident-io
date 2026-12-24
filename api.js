/*
 * The routes, under /api/incident-io.
 *   GET  /api/incident-io        what the connection can do and for whom (JSON)
 *   GET  /api/incident-io/view   the desktop page (server/view.js), ?path= the view
 *   POST /api/incident-io/view   the page's buttons and forms
 */
import os from 'node:os';
import * as svc from './server/incidents.js';
import { createStore } from './server/store.js';
import { view, action } from './server/view.js';

export default (ctx) => {
  const store = createStore(ctx.dataDir);
  const launch = (prompt) => new Promise((resolve, reject) => {
    const cwd = ctx.settings()['incidentIo.project'] || ctx.home || os.homedir();
    ctx.launchSession({ cwd, prompt }, (err, info) => (err ? reject(err) : resolve(info?.sessionId || null)));
  });
  const fail = (e) => ctx.json({ error: e.message || String(e) });
  return {
    '': {
      GET: async (request) => ctx.json(await svc.status({ refresh: new URL(request.url).searchParams.has('refresh') })),
    },
    view: {
      GET: async (request) => {
        try {
          return ctx.json(await view(svc, store, new URL(request.url).searchParams.get('path')));
        } catch (e) {
          return ctx.json({ type: 'column', children: [{ type: 'empty', text: `incident.io: ${e.message || e}` }, { type: 'row', children: [{ type: 'button', label: 'Back', action: { view: '' } }] }] });
        }
      },
      POST: async (request) => {
        try {
          return ctx.json(await action(svc, store, launch, (await ctx.readJson(request)) || {}));
        } catch (e) {
          return fail(e);
        }
      },
    },
  };
};
