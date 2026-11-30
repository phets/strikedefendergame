/**
 * The upgrade tree on the chapter table (a video game; the owner's pick of 2026-11-30, concept 4 "SHELF TREE"): each
 * lens's look for its node's state, pick-then-confirm on lenses and the refit cap, the tags' names, and the board's
 * rows read from the trees' data (two nodes a path, the owner's correction of 2026-11-30, never a fixed count).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { newProgress, type Progress } from '../src/rules/progress';
import { buyNode, stateOf, treeViewOf, type UnitTree } from '../src/rules/trees';
import { boardLayout, isBuyable, lensAt, lensLook, pressOn, stepsOf, tagName, type Pickable } from '../src/ui/table/treeLook';

const node = (id: string, price: number) => ({ id, price, sign: 'rounds' });
/** A made-up HOG tree: standard 100, two nodes a path. */
const T: UnitTree = {
  asset: 'hog', standard: node('hog-third-pass', 100),
  paths: [
    { id: 'a', mark: 'ma', nodes: [node('hog-long-run', 200), node('hog-rockets', 300)] },
    { id: 'b', mark: 'mb', nodes: [node('hog-fourth-pass', 250), node('hog-flares', 350)] },
  ],
};
const at = (g: Progress) => treeViewOf(T, stateOf(g, T), g.currency);
const rich = (n = 5000): Progress => ({ ...newProgress(['hog']), currency: n });
const A0: Pickable = { path: 'a', k: 0 }, STD: Pickable = { path: 'std', k: 0 }, REFIT: Pickable = { path: 'refit', k: 0 };

describe('the upgrade tree on the chapter table', () => {
  it('each state has its look: owned amber with a tick, next lit green or dimmed red, locked padlocked, closed shuttered', () => {
    const g = { ...buyNode(buyNode(rich(), T, 'a'), T, 'a'), currency: 250 }, v = at(g);
    expect(lensLook(v.standard, false)).toMatchObject({ glass: 'amber', badge: 'tick', price: null, shutter: false });
    expect(lensLook(v.paths[0]!.nodes[0]!, false)).toMatchObject({ glass: 'amber', badge: 'tick' });
    // The next one, too dear at 300 with 250: dimmed, red price, no rim.
    expect(lensLook(v.paths[0]!.nodes[1]!, false)).toMatchObject({ glass: 'dim', rim: false, price: 'red', badge: null });
    expect(lensLook(v.paths[1]!.nodes[0]!, false)).toMatchObject({ shutter: true, price: null });
    const fresh = at(buyNode(rich(), T, 'a'));
    expect(lensLook(fresh.paths[0]!.nodes[0]!, true)).toMatchObject({ glass: 'clear', rim: true, price: 'green', lifted: true });
    expect(lensLook(at(rich()).paths[1]!.nodes[1]!, false)).toMatchObject({ badge: 'lock', glass: 'dim' });
  });

  it('the first press picks, a second press on the same buys; anything not buyable picks nothing', () => {
    const v = at(rich());
    expect(pressOn(v, null, STD)).toEqual({ picked: STD, buy: null });
    expect(pressOn(v, STD, STD)).toEqual({ picked: null, buy: 'a' });
    // Another buyable thing pressed moves the pick, buys nothing.
    const w = at(buyNode(rich(), T, 'a'));
    expect(pressOn(w, A0, { path: 'b', k: 0 })).toEqual({ picked: { path: 'b', k: 0 }, buy: null });
    expect(pressOn(w, { path: 'b', k: 0 }, { path: 'b', k: 0 }).buy).toBe('b');
    // A locked lens: nothing picked, the pick let go.
    expect(pressOn(w, A0, { path: 'a', k: 1 })).toEqual({ picked: null, buy: null });
    // Too dear: nothing.
    expect(pressOn(at(rich(50)), null, STD)).toEqual({ picked: null, buy: null });
  });

  it('the refit cap: buyable once a path is chosen and paid for, picked then bought', () => {
    expect(isBuyable(at(rich()), REFIT)).toBe(false);
    const g = buyNode(buyNode(rich(), T, 'a'), T, 'a'), v = at(g);
    expect(v.refit).toEqual({ to: 'b', price: 250, canPay: true });
    expect(pressOn(v, REFIT, REFIT)).toEqual({ picked: null, buy: 'refit' });
    expect(isBuyable(at({ ...g, currency: 100 }), REFIT)).toBe(false);
  });

  it('the tags read the node ids without their unit, in capitals', () => {
    expect(tagName('hog', 'hog-long-run')).toBe('LONG RUN');
    expect(tagName('hog', 'third-pass')).toBe('THIRD PASS');
  });

  it('the board has as many rows as the longest path in the data: two today, three if the data had three', () => {
    expect(stepsOf([at(rich())])).toBe(2);
    expect(boardLayout(2).rowY).toHaveLength(2);
    const three = { ...T, paths: [{ ...T.paths[0], nodes: [...T.paths[0].nodes, node('hog-x', 1)] }, T.paths[1]] } as UnitTree;
    expect(stepsOf([treeViewOf(three, stateOf(rich(), three), 0)])).toBe(3);
    const L = boardLayout(3);
    // Path a on the left, b on the right, each row above the last, all above the standard.
    expect(lensAt(L, { path: 'a', k: 0 }).x).toBeLessThan(0);
    expect(lensAt(L, { path: 'b', k: 2 }).y).toBeGreaterThan(lensAt(L, { path: 'b', k: 1 }).y);
    expect(lensAt(L, { path: 'a', k: 0 }).y).toBeGreaterThan(lensAt(L, STD as { path: 'std'; k: number }).y);
  });
});
