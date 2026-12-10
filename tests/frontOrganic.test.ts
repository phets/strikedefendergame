/**
 * The video game's tests: the moving front's tanks stand and move like tanks, not a parade (the owner, 2026-12-10;
 * src/rules/frontSpots.ts, frontBound.ts, frontGround.ts). Each rule pinned once on front-1's real ground with its
 * buildings: a crew's own place (staggered, apart, on ground a tank may stand on), the bounds (at most
 * `bound.movers` of a stretch at once while the enemy faces it, never through water or a house), a knocked-out
 * tank's gap partly closed, the shots and the arrivals spread in time, and the same battle from the same seed.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { acrossOf, depthOf, frameOf } from '../src/rules/frontFrame';
import { canStand, cellAt, wayOn } from '../src/rules/frontGround';
import { makeArea, type AreaFile } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import { runFor, STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const graph = roadGraph(JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads);
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
const houses = Object.values((JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, never[]> }).patches)[0]!;
const m = MISSIONS['front-1']!;
const start = () => startMission(graph, B, m, undefined, [], area, houses);

/** Every running tank of the two lines of battle `s`: its side (0 ours, 1 the enemy's), itself and where it is. */
function tanksOf(s: Battle) {
  return [...s.front!.ours.filter(t => t.hp > 0 && t.stretch >= 0).map(t => ({ side: 0, u: t, p: { x: t.x, y: t.y } })), ...s.vehicles.filter(v => v.hp > 0 && v.stretch !== undefined && v.at).map(v => ({ side: 1, u: v, p: v.at! }))];
}

describe('where a tank of the front stands', () => {
  it('is its crew’s own place: staggered in depth, unevenly spaced, apart, on ground a tank may stand on', () => {
    const { battle: s, balance: b } = start(), f = b.front!, q = frameOf(f), g = f.ground!;
    expect(b.structures!.length).toBeGreaterThan(100);
    for (const side of [0, 1]) {
      const mine = tanksOf(s).filter(t => t.side === side), depths = mine.map(t => depthOf(f, q, t.p.x, t.p.y)), across = mine.map(t => acrossOf(f, q, t.p.x, t.p.y)).sort((a, c) => a - c);
      // (Tens of metres forward and back, never a ruler's row; no two gaps along the line alike.)
      expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(30);
      const gaps = across.slice(1).map((a, k) => Math.round(a - across[k]!));
      expect(new Set(gaps).size).toBeGreaterThan(gaps.length / 2);
      for (const t of mine) {
        expect(canStand(g, depthOf(f, q, t.p.x, t.p.y), acrossOf(f, q, t.p.x, t.p.y)), t.u.id).toBe(true);
        for (const st of b.structures!) expect(Math.hypot(st.x - t.p.x, st.y - t.p.y), t.u.id).toBeGreaterThan(st.reach + f.clear);
        for (const o of mine) if (o !== t) expect(Math.hypot(o.p.x - t.p.x, o.p.y - t.p.y), `${t.u.id} ${o.u.id}`).toBeGreaterThanOrEqual(f.spots.apart - 1e-6);
      }
    }
  });

  it('is by the ground: a wood’s edge and a house’s side are worth more than the open field beside them, water and houses nothing', () => {
    const f = start().balance.front!, g = f.ground!, worth = [...new Set(g.worth)];
    expect(worth).toContain(f.spots.worth.edge);
    expect(worth.some(w => Math.abs(w - f.spots.worth.open) < 1e-6)).toBe(true);
    expect(g.pass.some(c => c === 0)).toBe(true);
    for (let n = 0; n < g.pass.length; n++) if (!g.pass[n]) expect(g.worth[n]).toBeLessThan(-1e6);
  });
});

describe('how a stretch of the front moves', () => {
  it('by bounds: at most bound.movers of its tanks at once while the enemy faces it, the others standing; never through water or a house', () => {
    const { battle: s, balance: b } = start(), f = b.front!, q = frameOf(f), g = f.ground!;
    // (An enemy tank less on every stretch: ours go forward, the enemy falls back, both under fire.)
    for (let k = 0; k < f.stretches; k++) s.vehicles.find(v => v.stretch === k)!.hp = 0;
    const bounded = new Set<string>();
    let most = 0;
    for (let n = 0; n < 150 * STEPS_PER_SECOND; n++) {
      stepBattle(s, b);
      const tanks = tanksOf(s);
      for (let k = 0; k < f.stretches; k++) for (const side of [0, 1]) {
        const mine = tanks.filter(t => t.side === side && t.u.stretch === k), isFaced = tanks.some(t => t.side !== side && t.u.stretch === k);
        const bounding = mine.filter(t => t.u.isBounding);
        for (const t of bounding) bounded.add(t.u.id);
        if (!isFaced) continue;
        most = Math.max(most, bounding.length);
        expect(bounding.length, `${side} ${k} at ${s.time}`).toBeLessThanOrEqual(f.bound.movers);
        if (mine.length > 1) expect(bounding.length).toBeLessThan(mine.length);
      }
      // (Nobody in a cell no tank may enter.)
      for (const t of tanks) expect(g.pass[cellAt(g, depthOf(f, q, t.p.x, t.p.y), acrossOf(f, q, t.p.x, t.p.y))], `${t.u.id} at ${s.time}`).toBeGreaterThan(0);
    }
    expect(most).toBeGreaterThan(0);
    expect(bounded.size).toBeGreaterThan(8);
  });

  it('drives a tank round a house, never through it', () => {
    const { balance: b } = start(), f = b.front!, g = f.ground!, st = b.structures!.find(q => canStand(g, depthOf(f, frameOf(f), q.x - q.reach - 40, q.y), acrossOf(f, frameOf(f), q.x - q.reach - 40, q.y)) && canStand(g, depthOf(f, frameOf(f), q.x + q.reach + 40, q.y), acrossOf(f, frameOf(f), q.x + q.reach + 40, q.y)))!;
    const way = wayOn(g, f, { x: st.x - st.reach - 40, y: st.y }, { x: st.x + st.reach + 40, y: st.y }, 7, f.bound.wander)!;
    expect(way.length).toBeGreaterThan(2);
    for (let k = 0; k < way.length; k += 2) expect(Math.hypot(way[k]! - st.x, way[k + 1]! - st.y)).toBeGreaterThan(st.reach);
  });

  it('partly closes a knocked-out tank’s gap: its neighbours shift toward it, after some seconds', () => {
    const { battle: s, balance: b } = start(), f = b.front!;
    s.nextColumn = Infinity;
    s.front!.nextPlatoon = Infinity;
    const mine = s.front!.ours.filter(t => t.stretch === 2).sort((a, c) => a.across - c.across), [left, dead, right] = mine as [typeof mine[0], typeof mine[0], typeof mine[0]];
    const was = [left.across, right.across], gap = [dead.across - left.across, right.across - dead.across];
    dead.hp = 0;
    runFor(s, b, f.bound.closeAfter[0] - 0.5);
    expect(left.across).toBeCloseTo(was[0]!, 3);
    expect(right.across).toBeCloseTo(was[1]!, 3);
    runFor(s, b, 30);
    // (Each by about `bound.close` of the way, to a place of its own choice near there.)
    expect(left.across - was[0]!).toBeGreaterThan(gap[0]! * f.bound.close - 25);
    expect(was[1]! - right.across).toBeGreaterThan(gap[1]! * f.bound.close - 25);
    expect(left.across).toBeLessThan(dead.across);
    expect(right.across).toBeGreaterThan(dead.across);
  });
});

describe('when things happen at the front', () => {
  it('spreads each tank’s shots: no two reloads alike, about a reload apart', () => {
    const { battle: s, balance: b } = start(), f = b.front!, at: number[] = [];
    for (let n = 0; n < 60 * STEPS_PER_SECOND; n++) { stepBattle(s, b); if (s.unitShots.some(q => q.unit === 'o2-0' && q.t === s.time)) at.push(s.time); }
    const waits = at.slice(1).map((t, k) => Math.round((t - at[k]!) * 100) / 100);
    expect(waits.length).toBeGreaterThan(6);
    expect(new Set(waits).size).toBeGreaterThan(waits.length / 2);
    for (const w of waits) { expect(w).toBeGreaterThanOrEqual(f.fire.reload * (1 - f.stagger.reload) - 0.03); expect(w).toBeLessThanOrEqual(f.fire.reload * (1 + f.stagger.reload) + 0.03); }
  });

  it('peels a column’s vehicles off their road one after another, each at its own place', () => {
    const { battle: s, balance: b } = start(), left = new Map<string, { t: number; x: number; y: number }>();
    for (let n = 0; n < 120 * STEPS_PER_SECOND; n++) {
      stepBattle(s, b);
      for (const v of s.vehicles) if (v.wave === 0 && v.at && !left.has(v.id)) left.set(v.id, { t: s.time, x: v.at.x, y: v.at.y });
    }
    const all = [...left.values()];
    expect(all.length).toBe(m.waves.list[0]!.mix.length);
    for (let k = 1; k < all.length; k++) {
      expect(Math.abs(all[k]!.t - all[k - 1]!.t)).toBeGreaterThan(0.5);
      expect(Math.hypot(all[k]!.x - all[k - 1]!.x, all[k]!.y - all[k - 1]!.y)).toBeGreaterThan(5);
    }
  });

  it('is the same battle from the same seed, and another from another', () => {
    const a = start(), c = start(), other = startMission(graph, B, { ...m, seed: m.seed + 1 }, undefined, [], area, houses);
    runFor(a.battle, a.balance, 200);
    runFor(c.battle, c.balance, 200);
    expect(c.battle.front).toEqual(a.battle.front);
    expect(c.battle.vehicles).toEqual(a.battle.vehicles);
    expect(other.battle.front!.ours.map(t => t.across)).not.toEqual(startMission(graph, B, m, undefined, [], area, houses).battle.front!.ours.map(t => t.across));
  });
});
