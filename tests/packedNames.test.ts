/**
 * The one-file look build's refusal (a video game; tools/packedNames.mjs): a packed file the code names that the
 * checkout lacks stops the build, by its literal name or by a glob over packed/ that matches nothing, so a page opened
 * from disk never fetches a file it does not hold (or itself).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error: a tool's plain module, without types
import { missingPacked } from '../tools/packedNames.mjs';

const files: Record<string, string[]> = { 'packed/vehicles': ['t72.glb'], 'packed/aircraft': ['a10.glb'] };
const has = (p: string) => (files[p.replace(/\/[^/]*$/, '')] ?? []).includes(p.replace(/^.*\//, ''));
const list = (dir: string) => files[dir] ?? [];
const missing = (text: string, at = 'src/ui/table/room.ts'): string[] => missingPacked({ [at]: text }, has, list);

describe('the look build\'s packed files', () => {
  it('names a literal file the checkout lacks', () => {
    expect(missing("new URL('../../../packed/vehicles/sa9.glb', import.meta.url)")).toEqual(['packed/vehicles/sa9.glb']);
    expect(missing("new URL('../../../packed/vehicles/t72.glb', import.meta.url)")).toEqual([]);
  });

  it('names a glob over packed/ that matches nothing (the map room\'s concrete, #167)', () => {
    expect(missing("import.meta.glob<string>('../../../packed/room/*.ktx2', { query: '?url', eager: true })")).toEqual(['packed/room/*.ktx2']);
    expect(missing("import.meta.glob<string>(['../../../packed/aircraft/*.glb', '../../../packed/vehicles/m102.glb'], { eager: true })")).toEqual(['packed/vehicles/m102.glb']);
  });

  it('leaves globs outside packed/ alone', () => {
    expect(missing("import.meta.glob('../../missions/*/chapter.json', { eager: true })")).toEqual([]);
  });
});
