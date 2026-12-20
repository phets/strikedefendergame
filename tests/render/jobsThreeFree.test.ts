/**
 * The load workers' code stays small (in the strike video game; src/render/core/jobWorker.ts, inlined in the page as
 * text and started on the first job): nothing the jobs import, all the way down, imports three, which would put the
 * whole renderer into every worker's copy and its start.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { expect, it } from 'vitest';

/** Every module `file` imports, all the way down (relative imports followed; a bare one kept as named). */
function importsOf(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/^\s*import\s+(?!type\b)[^'"]*?from\s+['"]([^'"]+)['"]/gm)) {
    const spec = m[1]!;
    if (!spec.startsWith('.')) { seen.add(spec); continue; }
    const base = resolve(dirname(file), spec), path = /\.\w+$/.test(base) ? base : `${base}.ts`;
    importsOf(path, seen);
  }
  return seen;
}

it('no job imports three', () => {
  const all = [...importsOf(resolve('src/render/core/jobWorker.ts'))];
  expect(all.filter(m => /^three/.test(m))).toEqual([]);
  // (And the jobs it runs are in the walk.)
  expect(all.some(m => m.endsWith('woodsCover.ts')) && all.some(m => m.endsWith('areaForest.ts')) && all.some(m => m.endsWith('dirtPixels.ts')) && all.some(m => m.endsWith('houseShapes.ts')) && all.some(m => m.endsWith('propPlan.ts'))).toBe(true);
});
