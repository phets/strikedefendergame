/**
 * packed/ taken from another checkout (a video game's packed models and textures, which git does not carry): for a
 * builder without toktx (tools/bake/pack.ts NO_TOKTX), each file of the other checkout's packed/ that is missing here or
 * differs is copied in; nothing here is deleted. It lists what it copied, and what this checkout has that the other
 * lacks.
 *
 *   npm run pack:copy -- <a checkout whose packed/ is up to date>
 *
 * @module
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const from = process.argv[2];
if (!from || !existsSync(join(from, 'packed'))) throw new Error('usage: npm run pack:copy -- <a checkout with packed/> (its packed/ folder was not found)');
/** Every file under `dir`. */
const walk = dir => (existsSync(dir) ? readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; }) : []);
const theirs = walk(join(from, 'packed')).map(p => relative(from, p)), ours = new Set(walk('packed'));
const copied = [];
for (const rel of theirs) {
  const src = join(from, rel);
  if (existsSync(rel) && readFileSync(rel).equals(readFileSync(src))) continue;
  mkdirSync(dirname(rel), { recursive: true });
  copyFileSync(src, rel);
  copied.push(rel);
}
const only = [...ours].filter(p => !theirs.includes(p));
console.log(`pack:copy: ${copied.length} file(s) copied from ${from}${copied.length ? `:\n  ${copied.join('\n  ')}` : ''}`);
if (only.length) console.log(`only here (kept): ${only.join(', ')}`);
