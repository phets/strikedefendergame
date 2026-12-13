/**
 * The owner's drawn mission borders (a video game's mission chooser, src/ui/table/missionBorders.ts; the owner,
 * 2026-12-13: "correct the mission selection projection with these borders"): his three lines meet exactly at their
 * two junctions and run past the map's edges, and walled into a grid of the whole-table map they cut it into his four
 * areas, each mission's point inside its own, the ground he drew on each side where he drew it.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { DRAWN_BORDERS } from '../src/ui/table/missionBorders';
import { areasOf } from '../src/ui/table/missionAreas';

const G = DRAWN_BORDERS.geisa!;
/** His picture's ground (m): x -3300 to 3700, y -1750 down to -6601; a cell of the test's grid, m. */
const X0 = -3300, X1 = 3700, Y0 = -1750, Y1 = -6601, CELL = 25;
const W = Math.ceil((X1 - X0) / CELL), H = Math.ceil((Y0 - Y1) / CELL);
const cellOf = ([x, y]: readonly [number, number]): [number, number] => [(x - X0) / CELL, (Y0 - y) / CELL];

/** The areas of the missions over the grid, the lines walls 1.5 cells either side. */
function areas(): { ids: Int16Array; order: string[] } {
  const cost = new Float32Array(W * H).fill(1);
  for (const l of G.lines) for (let k = 0; k + 1 < l.length; k++) {
    const [ax, ay] = cellOf(l[k]!), [bx, by] = cellOf(l[k + 1]!), len = Math.hypot(bx - ax, by - ay);
    for (let s = 0; s <= len * 4; s++) {
      const t = len ? s / (len * 4) : 0, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      for (let j = Math.floor(y - 1.5); j <= Math.ceil(y + 1.5); j++) for (let i = Math.floor(x - 1.5); i <= Math.ceil(x + 1.5); i++) {
        if (i >= 0 && j >= 0 && i < W && j < H && Math.hypot(i - x, j - y) <= 1.5) cost[j * W + i] = 1e6;
      }
    }
  }
  const order = Object.keys(G.inside);
  return { ids: areasOf({ w: W, h: H, cost }, order.map(id => cellOf(G.inside[id]!))), order };
}

describe('the drawn mission borders', () => {
  it('meet exactly at J1 on the border and J2 on the L1026', () => {
    const [border, ulster, south] = G.lines;
    const j1 = ulster![0]!, j2 = south![0]!;
    expect(border!.some(p => p[0] === j1[0] && p[1] === j1[1])).toBe(true);
    expect(ulster!.some(p => p[0] === j2[0] && p[1] === j2[1])).toBe(true);
  });

  it('run past the map on both ends of the border and at the far end of the others', () => {
    const past = (p: readonly [number, number]) => p[1] > Y0 || p[1] < Y1;
    const [border, ulster, south] = G.lines;
    expect(past(border![0]!) && past(border![border!.length - 1]!)).toBe(true);
    expect(past(ulster![ulster!.length - 1]!) && past(south![south!.length - 1]!)).toBe(true);
  });

  it('cut the map into his four areas, the ground on each side where he drew it', () => {
    const { ids, order } = areas(), at = (x: number, y: number) => order[ids[Math.floor((Y0 - y) / CELL) * W + Math.floor((x - X0) / CELL)]!];
    // (Each point inside its own area, and every cell in one.)
    for (const id of order) expect(at(...G.inside[id]!)).toBe(id);
    expect(ids.every(a => a >= 0)).toBe(true);
    // 1 BORDER: west of the border (Rasdorf; the north-west corner; the south-west corner).
    expect(at(-2800, -3700)).toBe('geisa-hold');
    expect(at(-3200, -1800)).toBe('geisa-hold');
    expect(at(-3200, -6500)).toBe('geisa-hold');
    // 2 ULSTER: east of the border, north of the L1026, west of the Ulster.
    expect(at(-400, -3600)).toBe('geisa-nw');
    expect(at(1800, -1800)).toBe('geisa-nw');
    // 3 SOUTH BRIDGE: south of the L1026, west of the Geisa-south line.
    expect(at(-500, -5000)).toBe('geisa-south');
    expect(at(-300, -4200)).toBe('geisa-south');
    // 4 EAST QUARTER: east of the Ulster and the Geisa-south line.
    expect(at(1500, -4500)).toBe('geisa-town');
    expect(at(3600, -1800)).toBe('geisa-town');
    expect(at(3000, -6500)).toBe('geisa-town');
  });
});
