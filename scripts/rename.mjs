#!/usr/bin/env node
/*
 * Turns the template into your extension: replaces the id "example" and the label "Example".
 *   node scripts/rename.mjs <id> "<Label>"
 * The id is lowercase letters, digits and dashes. Run it once, right after "Use this template".
 */
import fs from 'node:fs';
import path from 'node:path';

const [id, label] = process.argv.slice(2);
if (!/^[a-z][a-z0-9-]{1,39}$/.test(id || '') || !label) {
  console.error('usage: node scripts/rename.mjs <id> "<Label>"   (id: lowercase letters, digits, dashes)');
  process.exit(1);
}
const root = path.resolve(import.meta.dirname, '..');
const files = ['extension.json', 'settings.json', 'package.json', 'api.js', 'tools.cjs', 'README.md', 'server/store.js', 'server/view.js', 'test/view.test.mjs'];
const camel = id.replace(/-(\w)/g, (_, c) => c.toUpperCase());
for (const rel of files) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) continue;
  const next = fs.readFileSync(file, 'utf8')
    .replaceAll('/api/example', `/api/${id}`)
    .replaceAll('example_notes', `${id.replaceAll('-', '_')}_notes`)
    .replaceAll("'example.greeting'", `'${camel}.greeting'`)
    .replaceAll('"example.greeting"', `"${camel}.greeting"`)
    .replaceAll('"example-note"', `"${id}-note"`)
    .replaceAll("'example'", `'${id}'`)
    .replaceAll('"example"', `"${id}"`)
    .replaceAll('hooked-extension-example', `hooked-extension-${id}`)
    .replaceAll('"Example"', JSON.stringify(label))
    .replaceAll('Example extension', `${label} extension`);
  fs.writeFileSync(file, next);
}
console.log(`renamed to ${id} (${label}). Next: npm test, then npm run check.`);
