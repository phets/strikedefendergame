/**
 * The unit upgrade trees (a video game's rules; the owner's answers of 2026-11-28 and 2026-11-29): the standard first,
 * then either path's first node chooses it, each next node after the one before, the other path closed; a refit buys
 * the other path to the same depth and gives the old one up; what the screen reads; and the nodes laid over the table.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { newProgress, parseProgress, type Progress } from '../src/rules/progress';
import { buyNode, owning, PATH_NODES, refit, treeStateOf, treeViewOf, withNode, withTrees, type UnitTree } from '../src/rules/trees';
import { TREES } from '../src/missions';

const SHIPPED = balance as unknown as Balance;
const node = (id: string, price: number, set?: Record<string, number>, fielding?: number) => ({ id, price, sign: 'rounds', ...(set ? { set } : {}), ...(fielding ? { fielding } : {}) });
/** A made-up HOG tree: standard 100, path a 200 then 300, path b 250 then 350. */
const T: UnitTree = {
  asset: 'hog', standard: node('std', 100, { 'weapon.rounds': 3 }),
  paths: [
    { id: 'a', mark: 'ma', nodes: [node('a1', 200, { 'weapon.damage': 40 }), node('a2', 300, { 'weapon.damage': 50 })] },
    { id: 'b', mark: 'mb', nodes: [node('b1', 250, { 'weapon.rounds': 4 }, 100), node('b2', 350, { rearm: 40 })] },
  ],
};
const rich = (n = 5000): Progress => ({ ...newProgress(['hog']), currency: n });
const states = (g: Progress) => treeViewOf(T, treeStateOf(g, T), g.currency);

describe('the unit upgrade trees', () => {
  it('the standard first: no path node can be bought before it, whichever path is asked', () => {
    const g = rich(), v = states(g);
    expect(v.standard).toMatchObject({ state: 'next', canPay: true });
    expect(v.paths.flatMap(p => p.nodes.map(n => n.state))).toEqual(['locked', 'locked', 'locked', 'locked']);
    const after = buyNode(g, T, 'b');
    expect(treeStateOf(after, T)).toEqual({ standard: true, path: null, depth: 0 });
    expect(after.currency).toBe(5000 - 100);
  });

  it('a path’s first node chooses it; the other path closes; its nodes come one after the other', () => {
    let g = buyNode(rich(), T, 'a');
    expect(states(g).paths.map(p => p.nodes[0]!.state)).toEqual(['next', 'next']);
    g = buyNode(g, T, 'a');
    let v = states(g);
    expect(v.chosen).toBe('a');
    expect(v.paths[0]!.nodes.map(n => n.state)).toEqual(['owned', 'next']);
    expect(v.paths[1]!.nodes.map(n => n.state)).toEqual(['closed', 'closed']);
    // Asking the closed path buys nothing.
    expect(buyNode(g, T, 'b')).toBe(g);
    g = buyNode(g, T, 'a');
    v = states(g);
    expect(v.paths[0]!.nodes.map(n => n.state)).toEqual(['owned', 'owned']);
    // A full path has nothing more to buy.
    expect(buyNode(g, T, 'a')).toBe(g);
    expect(g.currency).toBe(5000 - 100 - 200 - 300);
  });

  it('tells the next node and the refit it can pay for from those too dear, without buying', () => {
    const g = { ...buyNode(buyNode(rich(), T, 'a'), T, 'a'), currency: 250 }, v = states(g);
    expect(v.paths[0]!.nodes[1]).toMatchObject({ state: 'next', canPay: false });
    expect(v.refit).toEqual({ to: 'b', price: 250, canPay: true });
    expect(buyNode(g, T, 'a')).toBe(g);
    expect(treeViewOf(T, treeStateOf(g, T), 249).refit!.canPay).toBe(false);
    expect(states(rich()).refit).toBeNull();
  });

  it('a refit restarts the other path at its first node, at that node’s price, gives the old one up, keeps the standard', () => {
    let g = buyNode(buyNode(buyNode(rich(), T, 'a'), T, 'a'), T, 'a');
    const before = g.currency;
    expect(states(g).refit).toEqual({ to: 'b', price: 250, canPay: true });
    g = refit(g, T);
    expect(treeStateOf(g, T)).toEqual({ standard: true, path: 'b', depth: 1 });
    expect(g.currency).toBe(before - 250);
    let v = states(g);
    expect(v.paths[0]!.nodes.map(n => n.state)).toEqual(['closed', 'closed']);
    expect(v.paths[1]!.nodes.map(n => n.state)).toEqual(['owned', 'next']);
    // The new path goes on from its first node; going back restarts the old one at its first too.
    g = buyNode(g, T, 'b');
    v = states(g);
    expect(v.paths[1]!.nodes.map(n => n.state)).toEqual(['owned', 'owned']);
    const back = refit(g, T);
    expect(treeStateOf(back, T)).toEqual({ standard: true, path: 'a', depth: 1 });
    expect(back.currency).toBe(g.currency - 200);
    // Not enough: nothing changes.
    const poor = { ...g, currency: 100 };
    expect(refit(poor, T)).toBe(poor);
  });

  it('the nodes owned are laid over the table: their figures and the fielding price; the table itself untouched', () => {
    const g = buyNode(buyNode(rich(), T, 'b'), T, 'b'), b = withTrees(SHIPPED, [T], g), hog = b.assets.find(a => a.id === 'hog')!;
    const was = SHIPPED.assets.find(a => a.id === 'hog')!;
    expect(hog.weapon.rounds).toBe(4);
    expect(hog.price).toBe(was.price! + 100);
    expect(states(g).fielding).toBe(100);
    expect(was.weapon.rounds).toBe((balance as unknown as Balance).assets.find(a => a.id === 'hog')!.weapon.rounds);
    expect(withTrees(SHIPPED, [T], rich()).assets.find(a => a.id === 'hog')).toEqual(was);
  });

  it('the shipped trees: one per unit type, two paths a and b of at most two nodes, every node’s figure on its row, ids unique', () => {
    const ids = TREES.flatMap(t => [t.standard, ...t.paths.flatMap(p => p.nodes)].map(n => n.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(TREES.map(t => t.asset)).size).toBe(TREES.length);
    for (const t of TREES) {
      expect(t.paths.map(p => p.id), t.asset).toEqual(['a', 'b']);
      for (const p of t.paths) expect(p.nodes.length, t.asset).toBeLessThanOrEqual(PATH_NODES);
      // Everything bought on each path: every figure exists on the row (setIn throws otherwise).
      for (const on of ['a', 'b'] as const) {
        let g = rich(1e6);
        for (let k = 0; k <= PATH_NODES; k++) g = buyNode(g, t, on);
        expect(() => withTrees(SHIPPED, [t], g)).not.toThrow();
      }
    }
  });

  it('a node owned with what it needs: the standard alone, or a path to that node; a node no tree has throws', () => {
    expect(owning([T], 'std')).toEqual({ hog: { standard: true, path: null, depth: 0 } });
    expect(owning([T], 'b2')).toEqual({ hog: { standard: true, path: 'b', depth: 2 } });
    expect(owning([T], 'nope')).toBeNull();
    const hog = withNode(SHIPPED, [T], 'a2').assets.find(a => a.id === 'hog')!;
    expect([hog.weapon.rounds, hog.weapon.damage]).toEqual([3, 50]);
    expect(() => withNode(SHIPPED, [T], 'nope')).toThrow(/nope/);
  });

  it('a save from before the trees reads as nothing bought', () => {
    const old = parseProgress(JSON.stringify(newProgress(['hog'])))!;
    expect(treeStateOf(old, T)).toEqual({ standard: false, path: null, depth: 0 });
  });
});
