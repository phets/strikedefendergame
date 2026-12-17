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
import { REACH_INK, mountReachLines, reachLinesOf } from '../src/ui/reachLines';
import type { Ink, MarkLayer } from '../src/render/marks/markLayer';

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
  it('is drawn as a whole ring in the one pen, yellow a gun\'s, purple a launcher\'s, a line only', () => {
    const s = battleWith(400), drawn: { r: number; from: number; to: number; ink: Ink }[] = [];
    const layer = { ground: { arc: (_c: unknown, r: number, from: number, to: number, ink: Ink) => drawn.push({ r, from, to, ink }) } } as unknown as MarkLayer;
    mountReachLines(layer, s);
    expect(drawn).toHaveLength(AA_TYPES.length);
    for (const [k, d] of drawn.entries()) {
      const aa = typeOf(s.cfg, s.vehicles[k]!).aa!;
      expect([d.from, d.to]).toEqual([0, 1]);
      expect(d.r).toBe(aa.range);
      expect(d.ink.pen && d.ink.thrown).toBe(true);
      expect(d.ink.rgb).toBe(aa.kind === 'gun' ? REACH_INK.gun : REACH_INK.missile);
      // (The yellow a highlighter's ink: held to the darker inks' luminance it came out olive.)
      expect(!!d.ink.bright).toBe(aa.kind === 'gun');
    }
  });
});
