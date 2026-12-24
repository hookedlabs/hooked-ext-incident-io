#!/usr/bin/env node
/*
 * Loads this extension into a real hooked, the way an install does, and calls its routes.
 *   HOOKED_CHECKOUT=/path/to/hooked node scripts/check.mjs
 * HOOKED_CHECKOUT is a clone of hookedlabs/hooked with its dependencies (`npm ci`). Nothing touches
 * your real hooked: every folder hooked uses is a temporary one.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HOOKED = path.resolve(process.env.HOOKED_CHECKOUT || '../hooked');
const HERE = path.resolve(import.meta.dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(HERE, 'extension.json'), 'utf8'));
const fail = (msg) => { console.error(`✗ ${msg}`); process.exit(1); };
if (!fs.existsSync(path.join(HOOKED, 'server', 'extensions.js'))) fail(`no hooked checkout at ${HOOKED} (set HOOKED_CHECKOUT)`);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hooked-ext-check-'));
for (const d of ['data', 'installed', 'bundled']) fs.mkdirSync(path.join(tmp, d));
Object.assign(process.env, {
  HOOKED_DATA_DIR: path.join(tmp, 'data'),
  HOOKED_EXTENSIONS_DIR: path.join(tmp, 'installed'),
  HOOKED_BUNDLED_EXTENSIONS_DIR: path.join(tmp, 'bundled'),
});
// What an install copies: the whole repository, named after the id, without .git.
const skip = new Set(['.git', '.hooked', 'node_modules']);
fs.cpSync(HERE, path.join(tmp, 'installed', manifest.id), { recursive: true, filter: (src) => !skip.has(path.basename(src)) });

try {
  const ext = await import(pathToFileURL(path.join(HOOKED, 'server', 'extensions.js')).href);
  await ext.bootExtensions({ service: true });
  const { extensions, rejected } = ext.listExtensions();
  const bad = rejected.find((r) => r.id === manifest.id);
  if (bad) fail(`hooked rejects it: ${bad.error}`);
  const me = extensions.find((e) => e.id === manifest.id);
  if (!me) fail('hooked did not load it');
  if (me.errors.length) fail(`it loaded with errors: ${me.errors.join('; ')}`);
  console.log(`✓ loaded ${me.id} ${me.version}: active=${me.active}, tools=[${me.tools.join(', ')}], settings=${me.settings.length}`);

  const call = async (rest, method = 'GET', body) => {
    const r = await ext.dispatchExtensionRoute(manifest.id, rest, new Request(`http://hooked/api/${manifest.id}/${rest}`, { method, body: body && JSON.stringify(body) }));
    if (!r) fail(`no route for ${method} /api/${manifest.id}/${rest}`);
    return r;
  };
  if (manifest.desktop?.view) {
    const r = await call(manifest.desktop.view);
    const view = await r.json();
    if (!r.ok || !view?.type) fail(`GET /api/${manifest.id}/${manifest.desktop.view} does not answer a view (${r.status})`);
    console.log(`✓ the page answers a "${view.type}" view`);
  }
  await ext.reloadExtension(manifest.id);
  fs.rmSync(path.join(tmp, 'installed', manifest.id), { recursive: true });
  if ((await ext.reloadExtension(manifest.id)).state !== 'removed') fail('it does not unload cleanly');
  console.log('✓ it reloads and unloads with no restart');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(0);
