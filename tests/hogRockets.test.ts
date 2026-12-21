/**
 * The HOG's ROCKETS (a video game; its tree's path A's second node, the owner, 2026-11-30: "rockets with the guns:
 * footprint 12 > 24 m wide"): once bought, 8 of its 30 hits are rockets on the 24 m footprint's outer half, the gun's
 * 22 on its inner 12 m as before; the battle's table carries them, the rules' strike lands them as rockets' bursts, and
 * the black aim dashes their reach down either flank of the chevrons. The owner bought it and saw no rockets and the
 * aim unchanged: the node only widened the gun's scatter, which the aim never drew.
 *
 * @module
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import balance from '../src/balance.json';
import type { Balance, WeaponSpec } from '../src/rules/spec';
import { aimsOf, layPattern, rocketsOf } from '../src/rules/pattern';
import { createRng } from '../src/rules/rng';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { withTrees } from '../src/rules/trees';
import { newProgress } from '../src/rules/progress';
import { TREES } from '../src/missions';
import { markRecorder } from './support/markRecorder';
import { runFor, straightRoute } from './support/battle';

const B = balance as unknown as Balance;
/** The progress of a player who bought the HOG's standard, LONG RUN and ROCKETS, as the shop leaves it. */
const bought = { ...newProgress(['hog']), trees: { hog: { standard: true, path: 'a' as const, depth: 2 } } };
const hogOf = (b: Balance) => b.assets.find(a => a.id === 'hog')!;
/** How far `p` lies across a lane laid north from the origin, m. */
const across = (p: { x: number }) => Math.abs(p.x);

describe('the HOG’s ROCKETS', () => {
  it('a bought upgrade changes the battle’s loadout: 8 of its 30 hits rockets, on a 24 m footprint', () => {
    const base = hogOf(B).weapon.pattern, up = hogOf(withTrees(B, TREES, bought)).weapon.pattern;
    expect(rocketsOf(base)).toBe(0);
    expect(up).toMatchObject({ shape: 'strafe', count: 30, length: 250, width: 24 });
    expect(rocketsOf(up)).toBe(8);
  });

  it('aims the gun on the inner 12 m as before and the rockets on the outer half, alternating sides', () => {
    const base = hogOf(B).weapon.pattern, up = hogOf(withTrees(B, TREES, bought)).weapon.pattern;
    const lay = (p: typeof base) => layPattern(p, { x: 0, y: 0 }, { x: 0, y: 100 }, 0);
    const before = aimsOf(base, lay(base), createRng(7)), after = aimsOf(up, lay(up), createRng(7));
    expect(before.every(p => across(p) <= 6)).toBe(true);
    const gun = after.slice(0, 22), rockets = after.slice(22);
    expect(gun.every(p => across(p) <= 6)).toBe(true);
    expect(rockets).toHaveLength(8);
    expect(rockets.every(p => across(p) >= 6 && across(p) <= 12)).toBe(true);
    expect(rockets.map(p => Math.sign(p.x))).toEqual([1, -1, 1, -1, 1, -1, 1, -1]);
    expect(Math.max(...after.map(across))).toBeGreaterThan(Math.max(...before.map(across)));
  });

  it('the rules’ strike lands the rockets as rockets’ bursts, with the gun’s', () => {
    const b = withTrees({ ...B, waves: undefined, fleet: undefined, spots: [] }, TREES, bought);
    const s = newBattle([straightRoute(3000)], b, 1), a = s.fleet.find(q => q.id === 'hog' || q.id.startsWith('hog')) ?? hogOf(b);
    expect(orderStrike(s, a, a.weapon, { x: 500, y: 0 }, { x: 500, y: 300 })).toBe(true);
    runFor(s, b, a.weapon.toImpact + 1);
    expect(s.bursts).toHaveLength(30);
    expect(s.bursts.filter(q => q.isRocket)).toHaveLength(8);
    // (Without the upgrade, none.)
    const b0 = { ...B, waves: undefined, fleet: undefined, spots: [] }, s0 = newBattle([straightRoute(3000)], b0, 1), a0 = s0.fleet.find(q => q.id.startsWith('hog')) ?? hogOf(b0);
    orderStrike(s0, a0, a0.weapon, { x: 500, y: 0 }, { x: 500, y: 300 });
    runFor(s0, b0, a0.weapon.toImpact + 1);
    expect(s0.bursts.some(q => q.isRocket)).toBe(false);
  });
});

describe('the HOG’s aim with ROCKETS', () => {
  const page = globalThis as { location?: unknown };
  afterEach(() => { delete page.location; vi.resetModules(); });

  /** The ground's dashed segments the black aim lays for weapon `w`'s call laid north from (100, 50). */
  async function dashesOf(w: WeaponSpec) {
    vi.resetModules();
    page.location = { search: '?aim=black' };
    const { mountCallMarks } = await import('../src/ui/callMarks');
    const { MARKS } = await import('../src/ui/marks');
    const { layer, drawn } = markRecorder(), view = { project: (p: { x: number; y: number }) => ({ x: 640 + p.x, y: 360 - p.y, isVisible: true }), heightAt: () => 0, metresPerPx: () => 1 };
    mountCallMarks(layer, view, MARKS.console!, { laid: { start: { x: 100, y: 50 }, heading: 0, length: 250 }, aims: [], weapon: w, alpha: 1, key: 'drawn' });
    return drawn.filter(d => d.space === 'ground' && d.kind === 'segment' && d.ink.dash);
  }

  it('dashes the rockets’ reach down either flank; the base HOG has none', async () => {
    expect(await dashesOf(hogOf(B).weapon)).toHaveLength(0);
    const w = hogOf(withTrees(B, TREES, bought)).weapon, flanks = await dashesOf(w);
    expect(flanks).toHaveLength(2);
    // (Half the footprint's width and the blast's radius either side: 12 + 12 m.)
    expect(flanks.map(d => (d.args[0] as { x: number }).x - 100).sort((p, q) => p - q)).toEqual([-24, 24]);
  });
});
