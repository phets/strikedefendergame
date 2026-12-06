/**
 * @module
 * The village kit (propPlan.ts): the villages found among the houses, and in each a telephone box and bus shelters on
 * its through road and place-name signs where its roads leave it.
 */

import { VILLAGE, alongX, type PropSite, type Put, type Shape } from './propPlacement';

/** A village: its houses' middles and its middle. */
interface Village { middle: { x: number; y: number }; members: { x: number; y: number }[] }

/** The villages: the houses joined wherever two stand within VILLAGE.gap m, those of VILLAGE.least or more. */
export function villages(houses: readonly unknown[], shapes: readonly Shape[]): Village[] {
  const parent = shapes.map((_, k) => k), find = (k: number): number => (parent[k] === k ? k : (parent[k] = find(parent[k]!)));
  const cell = VILLAGE.gap, grid = new Map<string, number[]>();
  shapes.forEach((s, k) => { const key = `${Math.floor(s.x / cell)},${Math.floor(s.y / cell)}`; (grid.get(key) ?? grid.set(key, []).get(key)!).push(k); });
  shapes.forEach((s, k) => {
    const i = Math.floor(s.x / cell), j = Math.floor(s.y / cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of grid.get(`${i + a},${j + b}`) ?? []) if (o > k && Math.hypot(shapes[o]!.x - s.x, shapes[o]!.y - s.y) < VILLAGE.gap) parent[find(o)] = find(k);
  });
  const groups = new Map<number, number[]>();
  shapes.forEach((_, k) => (groups.get(find(k)) ?? groups.set(find(k), []).get(find(k))!).push(k));
  void houses;
  return [...groups.values()].filter(g => g.length >= VILLAGE.least).map(g => {
    const members = g.map(k => ({ x: shapes[k]!.x, y: shapes[k]!.y }));
    return { members, middle: { x: members.reduce((a, m) => a + m.x, 0) / members.length, y: members.reduce((a, m) => a + m.y, 0) / members.length } };
  });
}

/** A village's telephone box and bus shelters on its through road near its middle, and its place-name signs where its
 * roads leave it. */
export function villageProps(site: PropSite, v: Village, r: () => number, put: Put): void {
  // The through road: the widest road passing within VILLAGE.reach m of the middle, its nearest point.
  let best: { x: number; y: number; ux: number; uy: number; half: number; d: number } | null = null;
  for (const road of site.roads) {
    if ((road.width ?? 0) < VILLAGE.through) continue;
    for (let k = 1; k < road.pts.length; k++) {
      const [ax, ay] = road.pts[k - 1]!, [bx, by] = road.pts[k]!, len = Math.hypot(bx - ax, by - ay);
      if (len < 1e-3) continue;
      const ux = (bx - ax) / len, uy = (by - ay) / len, t = Math.max(0, Math.min(len, (v.middle.x - ax) * ux + (v.middle.y - ay) * uy));
      const x = ax + ux * t, y = ay + uy * t, d = Math.hypot(x - v.middle.x, y - v.middle.y);
      if (d < VILLAGE.reach && (!best || d < best.d)) best = { x, y, ux, uy, half: (road.width ?? 6) / 2, d };
    }
  }
  if (best) {
    const side = (s: number, along: number, out: number) => ({ x: best!.x + best!.ux * along - best!.uy * s * (best!.half + out), y: best!.y + best!.uy * along + best!.ux * s * (best!.half + out) });
    // (Each at the first clear spot of a few along the road and off its edge.)
    const ALONG = [12, 20, 30, -12, -20, 45], OUT = [2.5, 1.6, 3.5];
    tryAt: for (const along of ALONG) for (const s of [1, -1]) for (const out of OUT) { const box = side(s, along, out); if (put('village', 'phone_box', box.x, box.y, alongX(best.ux, best.uy))) break tryAt; }
    // (Its back to the houses, its open side to the road: facing each other across it.)
    for (const s of [1, -1]) shelter: for (const along of [-40, -50, -60, -30]) for (const out of [2.2, 1.6, 3.2]) { const at = side(s, along, out); if (put('village', 'bus_shelter', at.x, at.y, alongX(best.ux, best.uy) + (s > 0 ? Math.PI : 0))) break shelter; }
  }
  // Place-name signs: along each road, where it passes from within 60 m of a house of the village to beyond it.
  const near = (x: number, y: number) => v.members.some(m => Math.hypot(m.x - x, m.y - y) < 60);
  for (const road of site.roads) {
    if ((road.width ?? 0) < 4) continue;
    let was: boolean | null = null;
    for (let k = 1; k < road.pts.length; k++) {
      const [ax, ay] = road.pts[k - 1]!, [bx, by] = road.pts[k]!, len = Math.hypot(bx - ax, by - ay);
      for (let t = 0; t < len; t += 10) {
        const x = ax + ((bx - ax) * t) / len, y = ay + ((by - ay) * t) / len, is = near(x, y);
        if (was !== null && is !== was) {
          // (On the right of the way out, facing the traffic coming in.)
          const ux = (bx - ax) / len, uy = (by - ay) / len, out = is ? -1 : 1, hx = x - uy * out * ((road.width ?? 6) / 2 + 2), hy = y + ux * out * ((road.width ?? 6) / 2 + 2);
          put('village', 'sign_town', hx, hy, alongX(-uy, ux) + (r() - 0.5) * 0.1);
        }
        was = is;
      }
    }
  }
}
