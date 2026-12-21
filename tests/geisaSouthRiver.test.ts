/**
 * The video game's tests: GEISA SOUTH's (geisa-south) fronts beyond the strip (src/rules/frontStand.ts; the owner,
 * 2026-12-21: "also red should be along the ulster going north, on the eastern bank. Red should send reinforcements to
 * try to retake the northern bridge. the frontline with red and blue should also continue along the border going south
 * west"). His line on the Ulster's east bank faces our posts across the river, unbroken; his assault columns drive up
 * the B278 on the east bank to the north bridge and stand there, and the mission is lost once they hold its far end
 * with none of ours left there; along the border south-west both lines face each other across the fence, each on its
 * own side as far from it as the other, each unbroken, ours joined to the road's line.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { isLost } from '../src/rules/refusal';
import { isAssault } from '../src/rules/state';
import { isKeepLost } from '../src/rules/frontStand';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads, graph = roadGraph(roads);
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers, {}, border);
const start = () => startMission(graph, B, MISSIONS['geisa-south']!, undefined, [], area);
const RANGE = B.frontRules!.fire.range;
/** The Ulster from Geisa to past the north bridge, south to north (water.json's river, m). */
const ULSTER = rivers.flatMap(l => l.pts).filter(p => p[0] > 800 && p[0] < 1700 && p[1] > -4000 && p[1] < -2600).sort((a, b) => a[1] - b[1]);
/** The fence from the road's crossing south-west (border.json, the line by the fence), m. */
const FENCE = border.find(l => l.some(p => Math.hypot(p[0] + 899, p[1] + 4022) < 1))!;

/** How far (x, y) is from the polyline `line`, m, and on which side of it (1 left of its way, -1 right). */
function sideOf(line: readonly (readonly number[])[], x: number, y: number): { m: number; side: number } {
  let m = Infinity, side = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, t = Math.max(0, Math.min(1, ((x - a[0]!) * dx + (y - a[1]!) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(a[0]! + dx * t - x, a[1]! + dy * t - y);
    if (d < m) { m = d; side = dx * (y - a[1]!) - dy * (x - a[0]!) >= 0 ? 1 : -1; }
  }
  return { m, side };
}

/** Whether every two neighbours of `pts` (in order) stand closer than a tank's reach: their zones overlap. */
const isUnbroken = (pts: readonly { x: number; y: number }[]): boolean => pts.every((p, k) => !k || Math.hypot(p.x - pts[k - 1]!.x, p.y - pts[k - 1]!.y) < RANGE);

describe('GEISA SOUTH: his line on the Ulster\'s east bank', () => {
  const { battle: s, balance: b } = start(), f = b.front!;
  const east = s.vehicles.filter(v => v.stand === 'post' && v.at!.x > 0);

  it('is unbroken from Geisa to short of the north bridge, every vehicle on the east bank, off the water', () => {
    expect(east.length).toBeGreaterThanOrEqual(5);
    expect(isUnbroken(east.map(v => v.at!))).toBe(true);
    // (West of the river is the left of its way north.)
    const west = sideOf(ULSTER, 700, -3700).side;
    for (const v of east) { const q = sideOf(ULSTER, v.at!.x, v.at!.y); expect(q.side, v.id).toBe(-west); expect(q.m, v.id).toBeGreaterThan(25); }
    // (Our posts across the river from it, on the west bank.)
    const ours = s.front!.ours.filter(t => t.post !== undefined && t.x > 700 && t.y > -3900 && t.y < -2900);
    expect(ours.every(t => sideOf(ULSTER, t.x, t.y).side === west)).toBe(true);
    // (And none of his within a tank's reach of the bridge's far end we hold.)
    expect(east.every(v => Math.hypot(v.at!.x - f.keep!.at[0], v.at!.y - f.keep!.at[1]) > RANGE)).toBe(true);
  });
});

describe('GEISA SOUTH: his assault on the north bridge', () => {
  it('sends columns up the east bank\'s road whose way ends at the bridge we keep', () => {
    const { battle: s, balance: b } = start(), w = b.waves!, keep = b.front!.keep!;
    const rows = MISSIONS['geisa-south']!.waves!.list.map((_, n) => (isAssault(w, n) ? n : -1)).filter(n => n >= 0);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    for (const r of s.routes.filter(q => q.to === 1)) {
      const end = r.pts.at(-1)!;
      expect(Math.hypot(end[0] - keep.at[0], end[1] - keep.at[1])).toBeLessThan(keep.radius);
      // (On the east bank all the way: never over the river to our side.)
      const west = sideOf(ULSTER, 700, -3700).side;
      for (const p of r.pts) if (p[1] > -3800 && p[1] < -2760) expect(sideOf(ULSTER, p[0], p[1]).side).toBe(-west);
    }
  });

  it('stands at the bridge and fights; with our bridgehead gone the bridge is his and the mission is lost', () => {
    const { battle: s, balance: b } = start(), keep = b.front!.keep!;
    let stood = -1, lostAt = -1;
    for (let i = 0; i < 50 * 600 && lostAt < 0; i++) {
      // (The line's own loss held off: only the bridge decides here.)
      s.holds[0] = Math.max(s.holds[0] ?? 0, 1e6); s.hold = s.holds[0]!;
      stepBattle(s, b);
      if (stood < 0 && s.vehicles.some(v => v.stand === 'assault' && v.hp > 0 && Math.hypot(v.at!.x - keep.at[0], v.at!.y - keep.at[1]) <= keep.radius)) stood = s.time;
      if (isKeepLost(s, b.front!)) { lostAt = s.time; s.holds[0] = 1e6; stepBattle(s, b); }
    }
    expect(stood).toBeGreaterThan(0);
    expect(lostAt).toBeGreaterThan(stood);
    expect(s.front!.ours.some(t => t.hp > 0 && t.along === undefined && Math.hypot(t.x - keep.at[0], t.y - keep.at[1]) <= keep.radius)).toBe(false);
    expect(isLost(s)).toBe(true);
  });
});

describe('GEISA SOUTH: the front along the border south-west', () => {
  const { battle: s } = start();
  const westSide = sideOf(FENCE, -2000, -4300).side;
  const ours = s.front!.ours.filter(t => t.post !== undefined && t.y < -3880 && t.x < -1000).sort((a, b) => b.y - a.y);
  const theirs = s.vehicles.filter(v => v.stand === 'post' && v.at!.x < -500).sort((a, b) => b.at!.y - a.at!.y);

  it('has both lines along the fence to the table\'s south edge, each unbroken and on its own side, as far from it as the other', () => {
    expect(ours.length).toBeGreaterThanOrEqual(6);
    expect(theirs.length).toBeGreaterThanOrEqual(6);
    expect(isUnbroken(ours)).toBe(true);
    expect(isUnbroken(theirs.map(v => v.at!))).toBe(true);
    const mine = ours.map(t => sideOf(FENCE, t.x, t.y)), his = theirs.map(v => sideOf(FENCE, v.at!.x, v.at!.y));
    expect(mine.every(q => q.side === westSide && q.m > 120)).toBe(true);
    expect(his.every(q => q.side === -westSide && q.m > 120)).toBe(true);
    const mean = (q: { m: number }[]) => q.reduce((a, r) => a + r.m, 0) / q.length;
    expect(Math.abs(mean(mine) - mean(his))).toBeLessThan(15);
    expect(Math.min(...theirs.map(v => v.at!.y))).toBeLessThan(-5300);
  });

  it('joins ours to the road\'s line at the border crossing', () => {
    const atCrossing = s.front!.ours.find(t => Math.hypot(t.x + 935, t.y + 3987) < 5)!;
    expect(atCrossing).toBeDefined();
    expect(Math.min(...ours.map(t => Math.hypot(t.x - atCrossing.x, t.y - atCrossing.y)))).toBeLessThan(RANGE);
  });
});
