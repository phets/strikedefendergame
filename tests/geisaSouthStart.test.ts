/**
 * The video game's tests: GEISA SOUTH (geisa-south) starts where ULSTER left the front (the owner, 2026-12-21: "At the
 * start of mission 3, there should be a continuous frontline line from the border, along the road to NW geisa, north
 * along the ulster up to and including the north bridge"). At the start our tanks stand on one line with no gap in
 * their zones (each a circle of half a tank's reach, src/ui/frontZones.ts): the posts of the lines held beyond the
 * strip (`front.held`, src/rules/frontPush.ts heldPostsOf) from the border along the road, the strip's own line
 * through NW Geisa, and the posts north along the Ulster's west bank to the north bridge, whose far end is ours; no
 * enemy vehicle stands on our side of it.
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
import { loadMission } from '../src/rules/dataFiles';
import { isInside } from '../src/rules/frontLimit';
import { heldPostsOf, spacingOf } from '../src/rules/frontPush';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads, graph = roadGraph(roads);
const water = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines, rivers = water.filter(l => l.kind === 'river');
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers, {}, border);
const RANGE = B.frontRules!.fire.range;
/** Where the road through the south woods crosses the border (ULSTER's push's start), m. */
const BORDER_ROAD: [number, number] = [-935, -3987];
/** The north bridge (the B278's over the Ulster, r15558; ULSTER's bridge to take): its middle and its far end, m. */
const BRIDGE = roads.find(r => r.id === 'r15558')!.pts, BRIDGE_MID = BRIDGE[1]!;
/** Our side at the start: north and west of the start line (the road posts, the strip's line and the front of its
 * band, the Ulster's west bank, the bridgehead), closed round the north and back down the border's fence. */
const OURS: [number, number][] = [[-935, -3987], [-636, -3940], [-440, -3925], [-310, -3967], [-70, -3870], [170, -3843], [410, -3950], [650, -3910], [780, -3890],
  [843, -3768], [905, -3685], [1078, -3633], [1093, -3560], [995, -3461], [1071, -3295], [1139, -3163], [1137, -3034], [1206, -2952], [1338, -2918], [1320, -2833], [1369, -2748], [1487, -2731], [1540, -2790],
  [1600, -2650], [1500, -2300], [1000, -1500], [-3000, -1500], [-3000, -6000], [-2262, -6000], [-2262, -5743], [-1976, -5123], [-1335, -4409], [-1223, -4299], [-1094, -4170], [-968, -4024]];

/** How far (x, y) is from the area's river, m. */
function riverGap(x: number, y: number): number {
  let least = Infinity;
  for (const l of rivers) for (let i = 1; i < l.pts.length; i++) {
    const a = l.pts[i - 1]!, b = l.pts[i]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y));
  }
  return least;
}

describe('GEISA SOUTH starts on the line ULSTER left', () => {
  const { battle: s, balance: b } = startMission(graph, B, MISSIONS['geisa-south']!, undefined, [], area), f = b.front!;
  const ours = s.front!.ours.filter(t => t.hp > 0 && t.along === undefined), theirs = s.vehicles.filter(v => v.hp > 0 && v.at);

  it('cuts each held line into posts closer together than a tank\'s reach, a tank of ours on each, none in the river', () => {
    const lines = f.held!, posts = f.posts!.filter(p => p.held);
    expect(posts.length).toBe(heldPostsOf(lines, RANGE).length);
    for (const line of lines) { let length = 0; for (let i = 1; i < line.length; i++) length += Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]); expect(spacingOf(length, RANGE)).toBeLessThan(RANGE); }
    posts.forEach(p => {
      const n = f.posts!.indexOf(p), t = ours.find(q => q.post === n);
      expect(t, `post ${n}`).toBeDefined();
      expect(Math.hypot(t!.x - p.x, t!.y - p.y)).toBeLessThan(1e-6);
      expect(riverGap(p.x, p.y), `post ${n} at (${p.x.toFixed(0)}, ${p.y.toFixed(0)})`).toBeGreaterThan(25);
    });
  });

  it('stands on one line with no gap from the border through the road to NW Geisa, up the Ulster to the north bridge', () => {
    // (Two of ours whose zones overlap are linked; the line is one if the tank at the border reaches the bridgehead.)
    const atBorder = ours.reduce((a, t) => (Math.hypot(t.x - BORDER_ROAD[0], t.y - BORDER_ROAD[1]) < Math.hypot(a.x - BORDER_ROAD[0], a.y - BORDER_ROAD[1]) ? t : a));
    expect(Math.hypot(atBorder.x - BORDER_ROAD[0], atBorder.y - BORDER_ROAD[1])).toBeLessThan(5);
    const seen = new Set([atBorder.id]), queue = [atBorder];
    while (queue.length) { const a = queue.pop()!; for (const t of ours) if (!seen.has(t.id) && Math.hypot(t.x - a.x, t.y - a.y) < RANGE) { seen.add(t.id); queue.push(t); } }
    const bridgehead = ours.filter(t => Math.hypot(t.x - BRIDGE_MID[0], t.y - BRIDGE_MID[1]) < RANGE / 4);
    expect(bridgehead.length).toBeGreaterThan(0);
    expect(bridgehead.every(t => seen.has(t.id))).toBe(true);
    // (Through NW Geisa: a tank of ours in ULSTER's OBJ NW GEISA ring on the same line.)
    const nw = MISSIONS['geisa-nw']!.objectives!.marks.find(o => o.name === 'OBJ NW GEISA')!.ring;
    expect(ours.some(t => seen.has(t.id) && isInside(nw, t.x, t.y))).toBe(true);
    // (And every stretch's line tanks are on it.)
    for (let k = 0; k < f.stretches; k++) expect(ours.some(t => t.stretch === k && t.post === undefined && seen.has(t.id)), `stretch ${k}`).toBe(true);
  });

  it('holds the north bridge: a tank of ours at its far end, no enemy within a tank\'s reach of it', () => {
    // (Its far end, over the river from our bank: the B278's south-east end.)
    const [se, nw] = [BRIDGE[0]!, BRIDGE[2]!], far = ours.filter(t => Math.hypot(t.x - BRIDGE_MID[0], t.y - BRIDGE_MID[1]) < RANGE / 4 && Math.hypot(t.x - se[0], t.y - se[1]) < Math.hypot(t.x - nw[0], t.y - nw[1]));
    expect(far.length).toBeGreaterThan(0);
    expect(theirs.every(v => Math.hypot(v.at!.x - BRIDGE_MID[0], v.at!.y - BRIDGE_MID[1]) > RANGE)).toBe(true);
  });

  it('has none of the enemy on our side, and all of ours on it', () => {
    expect(theirs.length).toBeGreaterThan(10);
    expect(theirs.filter(v => isInside(OURS, v.at!.x, v.at!.y)).map(v => v.id)).toEqual([]);
    expect(ours.filter(t => !isInside(OURS, t.x, t.y) && t.post === undefined).map(t => t.id)).toEqual([]);
  });

  it('keeps OBJ BORDER round the holding stretches\' tanks on the new line', () => {
    const ring = MISSIONS['geisa-south']!.objectives!.marks.find(o => o.name === 'OBJ BORDER')!.ring;
    const held = ours.filter(t => t.post === undefined && (t.stretch === 3 || t.stretch === 4));
    expect(held.length).toBe(6);
    expect(held.filter(t => !isInside(ring, t.x, t.y)).map(t => `${t.id} (${t.x.toFixed(0)}, ${t.y.toFixed(0)})`)).toEqual([]);
  });

  it('checks the held lines in the mission\'s file', () => {
    const m = MISSIONS['geisa-south']!;
    expect(() => loadMission({ ...structuredClone(m), front: { ...structuredClone(m.front!), held: [[[0, 0]]] } }, 'm3.json')).toThrow(/front.held\[0\]: a line of two points or more/);
  });
});
