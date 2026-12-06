/**
 * The upgrade tree on the chapter table (a video game; the owner's pick of 2026-11-30, concept 4 "SHELF TREE"): each
 * lens's look for its node's state, pick-then-confirm on lenses and the refit cap, a press on a shelf stand (its tree up
 * or down), the tags' names, and the tree's parts: rows from the trees' data (two nodes a path, the owner's correction
 * of 2026-11-30, never a fixed count), straight above the unit; one tree at a time.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { newProgress, type Progress } from '../src/rules/progress';
import { buyNode, refit, treeStateOf, treeViewOf, type UnitTree } from '../src/rules/trees';
import { branchCourse, columnCourses, isAnotherTree, isBuyable, lockedView, neededFirst, supportOf, lensLook, pressOn, pressStand, SAME_TREE_M, stepsOf, tagName, TREE, treeSpots, trunkCourse, type Pickable } from '../src/ui/table/treeLook';

const node = (id: string, price: number) => ({ id, price, sign: 'rounds' });
/** A made-up HOG tree: standard 100, two nodes a path. */
const T: UnitTree = {
  asset: 'hog', standard: node('hog-third-pass', 100),
  paths: [
    { id: 'a', mark: 'ma', nodes: [node('hog-long-run', 200), node('hog-rockets', 300)] },
    { id: 'b', mark: 'mb', nodes: [node('hog-fourth-pass', 250), node('hog-flares', 350)] },
  ],
};
const at = (g: Progress) => treeViewOf(T, treeStateOf(g, T), g.currency);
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

  it('both paths join the fork on their supports; only the chosen one’s lit, swapped by a refit (the owner)', () => {
    const open = at(buyNode(rich(), T, 'a'));
    expect([supportOf(open, 'a'), supportOf(open, 'b')]).toEqual([{ shown: true, lit: false }, { shown: true, lit: false }]);
    const g = buyNode(buyNode(rich(), T, 'a'), T, 'a'), chosen = at(g);
    expect([supportOf(chosen, 'a'), supportOf(chosen, 'b')]).toEqual([{ shown: true, lit: true }, { shown: true, lit: false }]);
    const swapped = at(refit(g, T));
    expect([supportOf(swapped, 'a').lit, supportOf(swapped, 'b').lit]).toEqual([false, true]);
    // A path with no nodes has no support.
    const empty = treeViewOf({ ...T, paths: [T.paths[0], { ...T.paths[1], nodes: [] }] } as UnitTree, treeStateOf(g, T), g.currency);
    expect(supportOf(empty, 'b').shown).toBe(false);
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

  it('a press on an owned stand: its tree up, again down; a unit with no tree: nothing but the tree down', () => {
    expect(pressStand('viper', null, true, true)).toEqual({ up: 'viper', buy: false });
    expect(pressStand('viper', 'viper', true, true)).toEqual({ up: null, buy: false });
    expect(pressStand('c130', 'viper', true, false)).toEqual({ up: null, buy: false });
  });

  it('an unowned stand (the owner): the first press shows its tree without buying, all locked', () => {
    expect(pressStand('pig', null, false, true, true)).toEqual({ up: 'pig', buy: false });
    // From another tree up: that one down, this one up, still nothing bought.
    expect(pressStand('pig', 'viper', false, true, true)).toEqual({ up: 'pig', buy: false });
    const v = lockedView(at(buyNode(buyNode(rich(), T, 'a'), T, 'a')));
    expect([v.standard, ...v.paths.flatMap(p => p.nodes)].every(n => n.state === 'locked' && !n.canPay)).toBe(true);
    expect(v.chosen).toBeNull(); expect(v.refit).toBeNull();
    expect([supportOf(v, 'a').lit, supportOf(v, 'b').lit]).toEqual([false, false]);
    expect(lensLook(v.standard, false)).toMatchObject({ badge: 'lock', glass: 'dim' });
  });

  it('an unowned stand: the second press buys it; too dear, nothing; another press drops it unbought', () => {
    expect(pressStand('pig', 'pig', false, true, true)).toEqual({ up: 'pig', buy: true });
    expect(pressStand('pig', 'pig', false, true, false)).toEqual({ up: 'pig', buy: false });
    // Another stand pressed instead: its tree up, the first dropped, nothing bought (outside presses: the screen drops it).
    expect(pressStand('viper', 'pig', true, true, true)).toEqual({ up: 'viper', buy: false });
    // Once bought, the same stand's tree is an owned one: the standard next (rules: treeViewOf).
    expect(at(rich()).standard.state).toBe('next');
  });

  it('one tree at a time (the owner): another unit’s stand pressed with a tree up puts that one down and this one up', () => {
    let up: string | null = null;
    for (const stand of ['viper', 'pig', 'hog']) {
      up = pressStand(stand, up, true, true).up;
      expect(up).toBe(stand);
    }
    // Never two: the stand up is one id, the last pressed.
    expect(pressStand('pig', 'hog', true, true)).toEqual({ up: 'pig', buy: false });
  });

  it('the tree: rows from the data (two today), straight above its unit, every part clear of the next', () => {
    expect(stepsOf([at(rich())])).toBe(2);
    const three = { ...T, paths: [{ ...T.paths[0], nodes: [...T.paths[0].nodes, node('hog-x', 1)] }, T.paths[1]] } as UnitTree;
    expect(stepsOf([treeViewOf(three, treeStateOf(rich(), three), 0)])).toBe(3);
    const t = treeSpots(2);
    // No lean: the trunk and the standard straight up the unit's middle, the paths either side of it.
    expect([...trunkCourse().lower, ...trunkCourse().upper].every(p => p.u === 0)).toBe(true);
    expect(t.std.u).toBe(0); expect(t.fork.u).toBe(0);
    expect(t.lens({ path: 'a', k: 0 }).u).toBe(-t.lens({ path: 'b', k: 0 }).u);
    // Each row above the last, all above the fork, the fork above the standard, the standard above the model.
    expect(t.lens({ path: 'a', k: 1 }).v).toBeGreaterThan(t.lens({ path: 'a', k: 0 }).v + 2 * TREE.lens);
    expect(t.lens({ path: 'a', k: 0 }).v).toBeGreaterThan(t.fork.v);
    expect(t.fork.v).toBeGreaterThan(t.std.v); expect(t.std.v).toBeGreaterThan(0);
    // The standard's tag clear of path b's first lens; the refit cap clear of its path's first lens.
    expect(t.lens({ path: 'b', k: 0 }).v - TREE.lens).toBeGreaterThan(t.std.v + TREE.tag.h / 2);
    expect(Math.abs(t.refit('b').u - t.lens({ path: 'b', k: 0 }).u)).toBeGreaterThan(TREE.lens);
    const branch = branchCourse(t.fork, t.lens({ path: 'b', k: 0 }));
    expect(branch[branch.length - 1]!.u).toBe(t.lens({ path: 'b', k: 0 }).u);
  });
  it('no stem crosses a lens: each stops at its rim and starts again past it (the owner, 2026-12-01)', () => {
    for (const steps of [1, 2, 3]) {
      const t = treeSpots(steps), lenses = [t.std, ...(['a', 'b'] as const).flatMap(path => Array.from({ length: steps }, (_, k) => t.lens({ path, k })))];
      const courses = [trunkCourse().lower, trunkCourse().upper, ...(['a', 'b'] as const).flatMap(path => [branchCourse(t.fork, t.lens({ path, k: 0 })), ...columnCourses(t, path, steps)])];
      // (Each course sampled along its straight pieces: none of it inside a lens's rim.)
      for (const c of courses) for (let i = 0; i + 1 < c.length; i++) for (let f = 0; f <= 1; f += 0.05) {
        const u = c[i]!.u + (c[i + 1]!.u - c[i]!.u) * f, v = c[i]!.v + (c[i + 1]!.v - c[i]!.v) * f;
        for (const l of lenses) expect(Math.hypot(u - l.u, v - l.v)).toBeGreaterThanOrEqual(TREE.lens - 1e-9);
      }
      // A column between each lens and the next.
      expect(columnCourses(t, 'a', steps)).toHaveLength(steps - 1);
    }
  });
});

describe('a refused press on the tree (the owner’s bug of 2026-12-02: A REARM pressed before SOONER)', () => {
  it('names the lens to buy first: the standard while it is not owned, else the next node of the same path', () => {
    // Nothing owned: REARM (a:0) and REARM AGAIN (a:1) both wait on SOONER, the standard.
    const none = at(rich());
    expect(pressOn(none, null, A0)).toEqual({ picked: null, buy: null });
    expect(neededFirst(none, A0)).toEqual(STD);
    expect(neededFirst(none, { path: 'a', k: 1 })).toEqual(STD);
    // The standard owned: a:1 waits on a:0.
    const std = at(buyNode(rich(), T, 'a'));
    expect(neededFirst(std, { path: 'a', k: 1 })).toEqual(A0);
    // Nothing is needed first for what is not locked: the next one (buyable, or too dear) or the refit cap.
    expect(neededFirst(none, STD)).toBeNull();
    expect(neededFirst(at({ ...buyNode(rich(), T, 'a'), currency: 10 }), A0)).toBeNull();
    expect(neededFirst(none, REFIT)).toBeNull();
  });

  it('keeps the same unit’s tree up when its place is measured again a little off (the unit flies in place)', () => {
    const was = { asset: 'light', at: { x: 0.2, y: 0.9, z: 0.74 } };
    expect(isAnotherTree(was, 'light', { x: 0.21, y: 0.93, z: 0.74 })).toBe(false);
    expect(isAnotherTree(was, 'light', { x: 0.2 + SAME_TREE_M * 2, y: 0.9, z: 0.74 })).toBe(true);
    expect(isAnotherTree(was, 'hog', { x: 0.2, y: 0.9, z: 0.74 })).toBe(true);
    expect(isAnotherTree(null, 'light', { x: 0.2, y: 0.9, z: 0.74 })).toBe(true);
  });
});
