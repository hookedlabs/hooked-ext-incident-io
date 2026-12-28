/*
 * A process that started with no incident tools is not asked again: the next check starts a
 * fresh one, so the page comes back once the desktop app reached its backend.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'incident-io-reconnect-'));
const OFFLINE = path.join(TMP, 'offline');
process.env.HOOKED_INCIDENT_BIN = path.join(import.meta.dirname, 'fake-incident');
process.env.FAKE_INCIDENT_OFFLINE = OFFLINE;
const svc = await import('../server/incidents.js');

after(() => { svc.closeIncidents(); fs.rmSync(TMP, { recursive: true, force: true }); });

test('a failed check starts a fresh process on the next one', async () => {
  fs.writeFileSync(OFFLINE, '');
  const down = await svc.status({ refresh: true });
  assert.equal(down.available, false);
  assert.match(down.reason, /no incident tools/);

  fs.rmSync(OFFLINE);
  const up = await svc.status({ refresh: true });
  assert.equal(up.available, true);
});
