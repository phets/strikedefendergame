/**
 * The video game's tests: the balance table and the outer loop's files as they are read (src/balance.json, src/missions/*.json).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import outer from '../src/missions/outer.json';
import trees from '../src/missions/trees.json';
import geisa1 from '../src/missions/geisa/m1.json';
import geisa from '../src/missions/geisa/chapter.json';
import { loadBalance } from '../src/rules/spec';
import { loadChapter, loadMission, loadOuter, loadTrees } from '../src/rules/dataFiles';
import { ALL_CHAPTERS, MISSIONS, OUTER, TREES } from '../src/missions';

// A video game's data files, checked as they are read (src/rules/spec.ts loadBalance, src/rules/dataFiles.ts): the
// shipped files pass, a typo fails with its file and field, and the names pointing from one file into another exist.
const copy = <T>(v: T): T => structuredClone(v);
const problemsOf = (load: () => unknown): string => { try { load(); return ''; } catch (e) { return (e as Error).message; } };

describe('the balance table as it is read', () => {
  it('passes the shipped table and gives it back untouched', () => {
    const table = copy(balance);
    expect(loadBalance(table)).toBe(table);
    expect(table).toEqual(balance);
  });
  it('fails a typo with every problem at once, each with its field', () => {
    const table = copy(balance) as unknown as { assets: { weapon: Record<string, unknown> }[]; waves: { mixes: string[][] }; column: Record<string, unknown> };
    delete table.assets[0]!.weapon.damage;
    table.waves.mixes[1]![0] = 't27';
    table.column.speed = '12';
    (table.assets[1]!.weapon.pattern as { shape: string }).shape = 'spiral';
    const message = problemsOf(() => loadBalance(table));
    expect(message).toMatch(/^src\/balance\.json has 4 problems/);
    expect(message).toContain('assets[0].weapon.damage');
    expect(message).toContain('waves.mixes[1][0]: no row "t27"');
    expect(message).toContain('column.speed');
    expect(message).toContain('assets[1].weapon.pattern.shape');
  });
});

describe('the outer loop’s files as they are read', () => {
  it('passes every shipped file', () => {
    expect(loadOuter(copy(outer))).toEqual(outer);
    expect(loadTrees(copy(trees))).toEqual(trees.trees);
    expect(Object.keys(MISSIONS).length).toBeGreaterThan(0);
  });
  it('fails a mission whose wave comes in at an entry it does not have', () => {
    const m = copy(geisa1);
    m.waves.list[0]!.entry = 'nowhere';
    expect(problemsOf(() => loadMission(m, 'm1.json'))).toContain('waves.list[0].entry');
  });
  it('fails a chapter without its pay, outer choices it does not know, and a tree with a third path', () => {
    expect(problemsOf(() => loadChapter({ ...copy(geisa), pay: undefined }, 'chapter.json'))).toContain('pay: an object');
    expect(problemsOf(() => loadOuter({ ...copy(outer), stars: 'all' }))).toContain('stars: one of');
    const t = copy(trees);
    (t.trees[0]!.paths as unknown[]).push(t.trees[0]!.paths[0]);
    expect(problemsOf(() => loadTrees(t))).toContain('trees[0].paths: two paths, not 3');
  });
  it('names only rows that exist in the other files', () => {
    const types = new Set(Object.keys(balance.types)), assets = new Set(balance.assets.map(a => a.id));
    const nodes = new Set(TREES.flatMap(t => [t.standard.id, ...t.paths.flatMap(p => p.nodes.map(n => n.id))]));
    for (const m of Object.values(MISSIONS)) {
      for (const w of m.waves.list) for (const t of w.mix) expect(types, `${m.id}: ${t}`).toContain(t);
      for (const t of m.front ? [m.front.ours.type, m.front.theirs.type, ...(m.front.theirs.with ?? []).map(w => w.type), ...(m.front.reserve?.mix ?? [])] : []) expect(types, `${m.id}: ${t}`).toContain(t);
      for (const id of [...(m.fleet?.start ?? []), ...(m.expects ?? [])]) expect(assets, `${m.id}: ${id}`).toContain(id);
      if (m.thirdStarNeeds) expect(nodes, m.id).toContain(m.thirdStarNeeds);
    }
    for (const c of Object.values(ALL_CHAPTERS)) for (const id of c.missions) expect(MISSIONS, `${c.id}: ${id}`).toHaveProperty([id]);
    for (const id of OUTER.chapters) expect(ALL_CHAPTERS).toHaveProperty([id]);
    for (const id of [...OUTER.roster.start, ...OUTER.roster.offers.map(o => o.id), ...TREES.map(t => t.asset)]) expect(assets).toContain(id);
  });
});
