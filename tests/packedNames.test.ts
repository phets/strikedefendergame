/**
 * The one-file look build's refusal (a video game; tools/packedNames.mjs): a packed file the code names that the
 * checkout lacks stops the build, by its literal name or by a glob over packed/ that matches nothing, so a page opened
 * from disk never fetches a file it does not hold (or itself).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error: a tool's plain module, without types
import { missingPacked, unloadedHere, unloadedPacked } from '../tools/packedNames.mjs';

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

  it('names a file under one of packed/\'s folders written as data (the camp of #603, put after packed/ at run time)', () => {
    const withFolders = (text: string): string[] => missingPacked({ 'src/render/areaSpecials.ts': text }, has, (dir: string) => (dir === 'packed' ? ['vehicles', 'aircraft', 'landmarks'] : files[dir] ?? []));
    expect(withFolders("landmarks: { file: 'landmarks/op_alpha.glb', root: 'op_alpha' }")).toEqual(['packed/landmarks/op_alpha.glb']);
    expect(withFolders("{ file: 'vehicles/t72.glb' }")).toEqual([]);
    // (A name under no folder of packed/'s, or a path of the code's own, is not packed's.)
    expect(withFolders("{ file: 'maps/geisa.json', clip: 'clips/boom.glb' }")).toEqual([]);
  });

  it('leaves globs outside packed/ alone', () => {
    expect(missing("import.meta.glob('../../missions/*/chapter.json', { eager: true })")).toEqual([]);
  });
});

describe('the packed files no code loads (pack only what a loader names)', () => {
  const unloaded = (texts: Record<string, string>, outs: string[]): string[] => unloadedPacked(texts, outs);

  it('keeps a file named by its path, its end under packed/, or a glob', () => {
    const texts = {
      'src/ui/stopwatch.ts': "const MODEL = new URL('../../packed/props/stopwatch.glb', import.meta.url).href;",
      'src/render/houses/summit.ts': "export const BROCKEN = { file: 'landmarks/brocken.glb' };",
      'src/ui/shelf/scorch.ts': "import.meta.glob<string>('../../../packed/aircraft/*_damage.ktx2', { eager: true })",
    };
    expect(unloaded(texts, ['packed/props/stopwatch.glb', 'packed/landmarks/brocken.glb', 'packed/aircraft/a10_damage.ktx2', 'packed/props/farm_kit.glb']))
      .toEqual(['packed/props/farm_kit.glb']);
  });

  it('keeps a file a template builds from its own file\'s names, and no other folder\'s look-alike', () => {
    const texts = {
      'src/render/destruction/collapse.ts': "export const ARCHETYPES = ['house1', 'barn'] as const;",
      'src/render/destruction/stagedFalls.ts': "import { ARCHETYPES } from './collapse';\nexport const SIDES = ['f', 'b', 'l', 'r'] as const;\nload(`${dir}/${name}_staged_${s}.glb`);",
    };
    expect(unloaded(texts, ['packed/destruction/archetypes/house1_staged_f.glb', 'packed/destruction/archetypes/barn_staged_r.glb',
      'packed/destruction/landmarks/geisa-church_staged_f.glb', 'packed/destruction/archetypes/house1_staged_x.glb']))
      .toEqual(['packed/destruction/archetypes/house1_staged_x.glb', 'packed/destruction/landmarks/geisa-church_staged_f.glb']);
  });

  it('reads a template inside a template, and a list\'s words (`spruce#0`)', () => {
    const texts = { 'src/render/look/lookScene.ts': "const TREE_FILES = ['spruce#0', 'oak#1'].map(v => { const [f, n] = v.split('#'); return `${new URL(`../../../packed/trees/${f}.glb`, import.meta.url).href}#${n}`; });" };
    expect(unloaded(texts, ['packed/trees/spruce.glb', 'packed/trees/oak.glb', 'packed/trees/apple.glb'])).toEqual(['packed/trees/apple.glb']);
  });

  it('reads this checkout\'s code: a file it never names is unloaded, one it loads is kept', () => {
    // (Not this checkout's packed/ itself: one packed by an older pack.ts may hold files since dropped; pack.ts and the
    // one-file build leave those out.)
    expect(unloadedHere(['packed/props/stopwatch.glb', 'packed/props/never_named.glb'])).toEqual(['packed/props/never_named.glb']);
  });
});
