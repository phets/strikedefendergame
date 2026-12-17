/**
 * The video game's tests: the air defence's reach lines (src/ui/reachLines.ts) at the rules' own reach.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { newBattle } from '../src/rules/state';
import { reaches } from '../src/rules/air';
import { typeOf, vehiclePlace } from '../src/rules/vehicles';
import { routeOf } from '../src/rules/road';
import { LINE, REACH_INK, UNIT_RING, WASH, createReachLines, hatchesOf, lineWidth, reachLinesOf } from '../src/ui/reachLines';
import { PEN_M } from '../src/render/marks/projector';
import type { Ink, MarkLayer, Pt } from '../src/render/marks/markLayer';

// The owner's rule of 2026-12-17: an AAA's reach a yellow line, a SAM's a purple one, on the terrain at the edge of its
// reach; the line is the rules' reach (src/rules/air.ts reaches), follows the vehicle, and goes when it is lost.

const B = balance as unknown as Balance;
const route = routeOf([[3000, 0], [1500, 300], [0, 0]]);
const AA_TYPES = Object.entries(B.types).filter(([, t]) => t.aa).map(([k]) => k);

/** A battle with one vehicle of each anti-aircraft type and a tank on the road, `along` m in. */
function battleWith(along: number) {
  const s = newBattle([route], { ...B, waves: undefined }, 1);
  s.vehicles.length = 0;
  for (const [k, type] of [...AA_TYPES, 't72'].entries()) s.vehicles.push({ id: `v${k}`, type, route: 0, slot: k, along: along + 30 * k, hp: 100, reloadAt: 0, wave: 0 });
  return s;
}

describe('the reach lines', () => {
  it('has every anti-aircraft type in the balance (gun and missile)', () => {
    expect(AA_TYPES).toEqual(expect.arrayContaining(['zsu234', 'sa9']));
  });
  it('draws one line for every anti-aircraft vehicle running, at its type\'s range from the rules, none for the tank', () => {
    const s = battleWith(400), lines = reachLinesOf(s);
    expect(lines).toHaveLength(AA_TYPES.length);
    for (const [k, l] of lines.entries()) {
      const v = s.vehicles[k]!, aa = typeOf(s.cfg, v).aa!, p = vehiclePlace(s, v);
      expect(l.r).toBe(aa.range);
      expect(l.kind).toBe(aa.kind);
      expect(l.at).toEqual({ x: p.x, y: p.y });
      // (The line is the rules' edge: a point just inside is reached at a height in the band, just outside is not.)
      const height = (aa.floor ?? 0) + 10;
      expect(reaches(aa, l.at, { x: l.at.x + l.r - 0.5, y: l.at.y }, height)).toBe(true);
      expect(reaches(aa, l.at, { x: l.at.x + l.r + 0.5, y: l.at.y }, height)).toBe(false);
    }
  });
  it('moves with the vehicle and goes when it is lost or not yet on the map', () => {
    const s = battleWith(400), before = reachLinesOf(s)[0]!.at;
    s.vehicles[0]!.along += 200;
    expect(reachLinesOf(s)[0]!.at).not.toEqual(before);
    s.vehicles[0]!.hp = 0;
    s.vehicles[1]!.along = -1;
    expect(reachLinesOf(s)).toHaveLength(AA_TYPES.length - 2);
  });
  it('draws each unit\'s reach as one solid line at the rules\' range, a light shading inside it, and its 22 m hatched ring, in its kind\'s colour', () => {
    const s = battleWith(400), arcs: { at: Pt; r: number; from: number; to: number; ink: Ink }[] = [], discs: { r: number; ink: Ink }[] = [], segs: { a: Pt; b: Pt; ink: Ink }[] = [];
    const layer = { ground: { arc: (at: Pt, r: number, from: number, to: number, ink: Ink) => arcs.push({ at, r, from, to, ink }), disc: (_c: Pt, r: number, ink: Ink) => discs.push({ r, ink }), segment: (a: Pt, b: Pt, ink: Ink) => segs.push({ a, b, ink }) } } as unknown as MarkLayer;
    createReachLines().draw(layer, s, 0.55);
    const units = s.vehicles.filter(v => typeOf(s.cfg, v).aa);
    expect(discs).toHaveLength(units.length);
    for (const v of units) {
      const aa = typeOf(s.cfg, v).aa!, p = vehiclePlace(s, v), mine = arcs.filter(a => a.at.x === p.x && a.at.y === p.y);
      const rgb = aa.kind === 'gun' ? REACH_INK.gun : REACH_INK.missile;
      for (const a of mine) { expect([a.from, a.to]).toEqual([0, 1]); expect(a.ink.rgb).toBe(rgb); expect(!!a.ink.bright).toBe(aa.kind === 'gun'); expect(a.ink.dash).toBeUndefined(); }
      // (The reach: a solid line at the rules' range, full strength.)
      const line = mine.find(a => a.r === aa.range)!;
      expect(line.ink.alpha).toBe(1);
      // (Its shading: faint bands ending at the line, about 0.15 together.)
      const wash = mine.filter(a => a.ink.alpha! < 0.1);
      expect(wash).toHaveLength(WASH.metres.length);
      for (const w of wash) expect(w.r + w.ink.metres! / 2).toBeCloseTo(aa.range, 9);
      expect(wash.reduce((t, w) => t + w.ink.alpha!, 0)).toBeGreaterThan(0.12);
      expect(wash.reduce((t, w) => t + w.ink.alpha!, 0)).toBeLessThan(0.18);
      // (The unit's ring: 22 m, the same stroke as the line.)
      const ring = mine.find(a => a.r === UNIT_RING.radius)!;
      expect(ring.ink).toBe(line.ink);
    }
    expect(discs.every(d => d.ink.alpha === WASH.inside)).toBe(true);
    expect(segs.length).toBe(units.length * hatchesOf({ x: 0, y: 0 }).length);
  });
});

describe('the unit ring\'s hatches', () => {
  it('lean 45 degrees to the ring, all the same way, inward to the band\'s depth (18 % of 22 m, at least 4.5 m), about 8 m apart', () => {
    const h = hatchesOf({ x: 100, y: -50 }), band = Math.max(0.18 * 22, 4.5);
    expect(band).toBe(4.5);
    expect(h.length).toBe(Math.round((2 * Math.PI * 22) / UNIT_RING.spacing));
    let turn: number | null = null;
    for (const [a, b] of h) {
      const ox = (a.x - 100) / 22, oy = (a.y + 50) / 22, dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      expect(Math.hypot(ox, oy)).toBeCloseTo(1, 9);
      // (Inward by the band's depth, and 45 degrees to the ring.)
      expect(-(dx * ox + dy * oy)).toBeCloseTo(band, 9);
      expect(Math.abs(dx * ox + dy * oy) / len).toBeCloseTo(Math.SQRT1_2, 9);
      // (All leaning the same way round.)
      const side = Math.sign(ox * dy - oy * dx);
      turn ??= side;
      expect(side).toBe(turn);
    }
  });
});

describe('the strokes\' width', () => {
  it('is the one pen close up, LINE.px on the screen farther off, and holds its step near an edge', () => {
    expect(lineWidth(0.4, null).width).toBe(PEN_M);
    const far = lineWidth(2.5, null);
    expect(far.width / 2.5).toBeGreaterThan(LINE.px / LINE.step);
    expect(far.width / 2.5).toBeLessThan(LINE.px * LINE.step);
    expect(lineWidth(2.5 * 1.1, far.level).level).toBe(far.level);
    expect(lineWidth(2.5 * 2, far.level).level).toBeGreaterThan(far.level);
  });
});
