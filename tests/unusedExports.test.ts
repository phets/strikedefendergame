/**
 * The video game's tests: the unused-export check (tools/unusedExports.mjs).
 *
 * @module
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error: a plain script of the tools, without types.
import { findUnusedExports } from '../tools/unusedExports.mjs';

// A video game's code hygiene: the lint's unused-export check (tools/unusedExports.mjs) on a small made-up repo.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'unused-exports-'));
const write = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};
write('src/a.ts', 'export const used = 1;\nexport const inside = 2;\nexport function nowhere() {}\nconsole.log(inside);\n');
write('src/b.ts', "import { used } from './a';\nexport * from './c';\nconsole.log(used);\n");
write('src/c.ts', 'export const viaStar = 1;\n');
write('src/d.ts', 'export interface Shape { x: number }\n');
write('src/e.ts', 'export const fromPage = 1;\n');
write('src/f.ts', 'export const fromTool = 1;\n');
write('src/g.ts', 'export const lazy = 1;\n');
write('src/parts/one.ts', 'export const part = 1;\nexport const other = 2;\n');
write('src/parts/two.ts', 'export const part = 2;\n');
write('src/h.ts', "export const parts = import.meta.glob('./parts/*.ts', { import: 'part', eager: true });\n");
write('tests/t.test.ts', "import type { Shape } from '../src/d';\nconst m = await import('../src/g');\nexport type S = Shape;\nvoid m;\n");
write('tools/x.mjs', "await page.evaluate(async () => (await import('/src/f.ts')).fromTool);\n");
write('look/p.html', `<script type="module">\nimport { fromPage } from '../src/e';\n</script>\n`);
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe('the unused-export check', () => {
  const found = findUnusedExports(root) as { file: string; name: string; usedInside: boolean }[];
  it('names an export no other file imports, and says whether its own file uses it', () => {
    expect(found).toEqual([
      { file: 'src/a.ts', name: 'inside', usedInside: true },
      { file: 'src/a.ts', name: 'nowhere', usedInside: false },
      { file: 'src/h.ts', name: 'parts', usedInside: true },
      { file: 'src/parts/one.ts', name: 'other', usedInside: false },
    ]);
  });
  it('counts named, type, star and dynamic imports, a tool page\'s root path and a dev page\'s script as uses', () => {
    const names = found.map(u => u.name);
    for (const n of ['used', 'viaStar', 'Shape', 'lazy', 'fromTool', 'fromPage']) expect(names).not.toContain(n);
  });
  it('counts the export a glob imports (import.meta.glob with `import`) as used in every file the glob matches', () => {
    expect(found.filter(u => u.name === 'part')).toEqual([]);
  });
});
