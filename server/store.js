/*
 * The extension's data: one JSON file in hooked's data folder (ctx.hookedDir). An extension keeps
 * its data under its own name and never touches another one's files.
 */
import fs from 'node:fs';
import path from 'node:path';

export function createStore(dir) {
  const file = path.join(dir, 'example', 'notes.json');
  return {
    read() {
      try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return []; }
    },
    write(notes) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(notes, null, 2));
      fs.renameSync(file + '.tmp', file);
    },
  };
}
