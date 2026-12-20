/**
 * The video game's tests: ULSTER's (geisa-nw) push along the road through the south woods into Geisa's north-west
 * quarter and its limit of advance (src/rules/frontPush.ts, src/rules/frontLimit.ts; the owner, 2026-12-20, drawing on
 * a battle: "another set of blue chevrons along the road to NW geisa, which blue units should use", "Blue units must not
 * advance beyond the red border", "a unit should stop every X meters along the road to control the road and create a
 * new border", "X is based on the distance between tanks that creates a continuous border"). The limit is a rule only
 * (his: "the red line is for your corrections to the logic, not for symbology"): no tank of ours, on its road or off
 * it, and no line of ours ever stands beyond it. The push's posts lie along the road closer together than a unit's
 * zone's diameter, so their zones join; its tanks drive the road and stop one at each post in order; NW GEISA is held
 * once our line stands in it with no enemy there.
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
import { loadMission } from '../src/rules/dataFiles';
import { isBeyond, isInside, limitCells, limitsOf } from '../src/rules/frontLimit';
import { alongNearest, pushNeeded, spacingOf } from '../src/rules/frontPush';
import { routeOf } from '../src/rules/road';
import { pointOf, type FrontPlan } from '../src/rules/frontFrame';
import { isAreaHeld, isObjectiveDone } from '../src/rules/objectives';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads, graph = roadGraph(roads);
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers, {}, border);
const start = () => startMission(graph, B, MISSIONS['geisa-nw']!, undefined, [], area);
const NW = MISSIONS['geisa-nw']!.objectives!.marks.find(o => o.name === 'OBJ NW GEISA')!;
/** A tank's reach on the ULSTER table, m: the zones' diameter (src/ui/frontZones.ts draws each at half of it). */
const RANGE = B.frontRules!.fire.range;
/** The major road through the south woods into Geisa (the area's r15899 to r15902), m. */
const ROAD = (['r15899', 'r15900', 'r15901', 'r15902'] as const).flatMap(id => roads.find(r => r.id === id)!.pts);

/** How far the point `p` is from the polyline `line`, m. */
function gapTo(line: readonly (readonly [number, number])[], p: { x: number; y: number }): number {
  let least = Infinity;
  for (let k = 1; k < line.length; k++) {
    const a = line[k - 1]!, b = line[k]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, Math.hypot(a[0] + dx * t - p.x, a[1] + dy * t - p.y));
  }
  return least;
}

/** One ULSTER battle run `seconds` with no calls of ours, `each` called after every step. */
function run(seconds: number, each: (s: Battle) => void): Battle {
  const { battle: s, balance: b } = start();
  for (let i = 0; i < seconds * 50; i++) { stepBattle(s, b); each(s); }
  return s;
}

/** The step's record of a run (kept once: the runs are a few seconds each). */
const RUN = (() => {
  const taken: { post: number; id: string; t: number }[] = [], beyond: string[] = [], over: string[] = [];
  let posts = 0, firstHeld = Infinity, pushedWhenFull = -1;
  const first: { held: Battle | null } = { held: null };
  const s = run(600, s => {
    const f = s.cfg.front!, front = s.front!;
    posts = f.posts!.length;
    for (const t of front.ours) {
      if (t.hp > 0 && t.post !== undefined && !taken.some(q => q.id === t.id)) taken.push({ post: t.post, id: t.id, t: s.time });
      if (t.hp > 0 && (t.along === undefined || t.along >= 0) && isBeyond(f.limit, t.x, t.y)) beyond.push(`${t.id} (${t.x.toFixed(0)}, ${t.y.toFixed(0)}) ${s.time.toFixed(1)} s`);
    }
    front.line.forEach((d, k) => { if (d > f.limits![k]! + 1e-6) over.push(`stretch ${k} at ${d.toFixed(0)} m, ${s.time.toFixed(1)} s`); });
    if (pushedWhenFull < 0 && f.posts!.every((_, n) => front.ours.some(t => t.post === n && t.hp > 0))) pushedWhenFull = front.pushed ?? 0;
    // (The battle as it stood when NW Geisa was first held: its vehicles and our tanks copied.)
    if (firstHeld === Infinity && isObjectiveDone(s, NW)) { firstHeld = s.time; first.held = { ...s, vehicles: s.vehicles.map(v => ({ ...v })), front: { ...front, ours: front.ours.map(t => ({ ...t })) } }; }
  });
  return { s, taken, beyond, over, posts, firstHeld, pushedWhenFull, held: first.held };
})();

describe('the limit of advance (a rule, never drawn)', () => {
  it('reads a point inside an outline by its sides crossed', () => {
    const square: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(isInside(square, 5, 5)).toBe(true);
    expect(isInside(square, 15, 5)).toBe(false);
    expect(isInside(square.slice(0, 2), 5, 0)).toBe(false);
    expect(isBeyond(undefined, 5, 5)).toBe(false);
  });

  it('stops each stretch\'s line where its middle first meets the ground beyond, and closes those cells to ours', () => {
    // (A straight strip east, 2 stretches 100 m wide; the ground beyond: x past 500 on the left stretch only.)
    const f = { from: [0, 0], to: [1000, 0], stretches: 2, width: 100, limit: [[500, 0], [2000, 0], [2000, 200], [500, 200]] } as unknown as FrontPlan;
    const limits = limitsOf(f)!;
    expect(limits[0]).toBeGreaterThanOrEqual(490);
    expect(limits[0]).toBeLessThanOrEqual(500);
    expect(limits[1]).toBe(Infinity);
    const g = { d0: 0, a0: -100, cell: 50, nd: 20, na: 4 }, cells = limitCells(f, g)!;
    for (let i = 0; i < g.nd; i++) for (let j = 0; j < g.na; j++) {
      const p = pointOf(f, g.d0 + (i + 0.5) * g.cell, g.a0 + (j + 0.5) * g.cell);
      expect(cells[i * g.na + j], `(${p.x}, ${p.y})`).toBe(p.x > 500 && p.y > 0 && p.y < 200 ? 1 : 0);
    }
    expect(limitsOf({ ...f, limit: undefined })).toBeUndefined();
  });

  it('ULSTER: the owner\'s line runs south of the road to NW Geisa, along the river, and leaves the mission winnable', () => {
    const { balance: b } = start(), f = b.front!;
    // (The road itself is ours from the border to its end in NW Geisa; 60 m south of it is beyond.)
    const a0 = alongNearest(routeOf(ROAD), f.push!.from), a1 = alongNearest(routeOf(ROAD), f.push!.to), road = routeOf(ROAD);
    for (let a = a0; a <= a1; a += 10) {
      const k = road.cum.findIndex(c => c >= a), p = road.pts[Math.max(1, k) - 1]!, q = road.pts[Math.max(1, k)]!, u = Math.min(1, Math.max(0, (a - road.cum[Math.max(1, k) - 1]!) / (road.cum[Math.max(1, k)]! - road.cum[Math.max(1, k) - 1]! || 1)));
      const x = p[0] + (q[0] - p[0]) * u, y = p[1] + (q[1] - p[1]) * u;
      expect(isBeyond(f.limit, x, y), `road at (${x.toFixed(0)}, ${y.toFixed(0)})`).toBe(false);
    }
    for (const [x, y] of [[-623, -4040], [-150, -3960], [100, -3830], [700, -3950], [1300, -3300]]) expect(isBeyond(f.limit, x!, y!), `(${x}, ${y})`).toBe(true);
    // (The bridge to take and each stretch's river bank lie short of the limit: the advance can still be won.)
    expect(f.limits![0]).toBeGreaterThan(f.banks![0]!.far);
    for (const k of [1, 2, 3]) expect(f.limits![k]).toBeGreaterThan(f.banks![k]!.near);
  });

  it('ULSTER: in ten minutes no tank of ours, on its road or off it, and no line of ours stands beyond it', () => {
    expect(RUN.beyond.slice(0, 5)).toEqual([]);
    expect(RUN.over.slice(0, 5)).toEqual([]);
  });

  it('is checked in the mission\'s file', () => {
    const m = MISSIONS['geisa-nw']!, bad = (front: object) => () => loadMission({ ...structuredClone(m), front: { ...structuredClone(m.front!), ...front } }, 'm2.json');
    expect(bad({ limit: [[0, 0], [1, 1]] })).toThrow(/front.limit: an outline of three points or more/);
    expect(bad({ push: { from: [0, 0], to: [1, 1] } })).toThrow(/front.push.arrive/);
  });
});

describe('the push along the road to NW Geisa', () => {
  it('spaces its posts evenly, always under a tank\'s reach (the zones\' diameter): the posts\' zones overlap', () => {
    expect(spacingOf(1386, 280)).toBeCloseTo(277.2, 6);
    expect(spacingOf(560, 280)).toBeCloseTo(560 / 3, 6);
    for (let length = 1; length <= 4000; length += 7) {
      const step = spacingOf(length, 280);
      expect(step).toBeLessThan(280);
      expect(Math.abs(length / step - Math.round(length / step))).toBeLessThan(1e-9);
    }
  });

  it('ULSTER: its posts run along the road from the border into NW GEISA, none beyond the limit, no gap in their zones', () => {
    const { balance: b } = start(), f = b.front!, posts = f.posts!;
    expect(posts.length).toBe(6);
    expect(Math.hypot(posts[0]!.x - f.push!.from[0], posts[0]!.y - f.push!.from[1])).toBeLessThan(10);
    expect(isInside(NW.ring, posts.at(-1)!.x, posts.at(-1)!.y)).toBe(true);
    for (const p of posts) {
      expect(gapTo(ROAD, p), `post at (${p.x.toFixed(0)}, ${p.y.toFixed(0)}) on the road`).toBeLessThan(1);
      expect(isBeyond(f.limit, p.x, p.y)).toBe(false);
    }
    for (let n = 1; n < posts.length; n++) {
      expect(posts[n]!.along - posts[n - 1]!.along).toBeCloseTo(spacingOf(posts.at(-1)!.along - posts[0]!.along, RANGE), 6);
      // (Two neighbours' circles, each of half the reach, overlap: one band of ours along the road.)
      expect(Math.hypot(posts[n]!.x - posts[n - 1]!.x, posts[n]!.y - posts[n - 1]!.y)).toBeLessThan(RANGE);
    }
  });

  it('ULSTER: its tanks drive the road and stop one at each post in order, the first post first', () => {
    const opening = RUN.taken.filter(q => q.id[0] === 'q').slice(0, RUN.posts);
    expect(opening.map(q => q.post)).toEqual([0, 1, 2, 3, 4, 5]);
    // (In the order they were sent: q<platoon>-<tank>.)
    expect(opening.map(q => q.id)).toEqual(['q0-0', 'q0-1', 'q1-0', 'q1-1', 'q2-0', 'q2-1']);
    for (let n = 1; n < opening.length; n++) expect(opening[n]!.t).toBeGreaterThanOrEqual(opening[n - 1]!.t);
    // (Only the push's tanks hold posts.)
    expect(RUN.taken.every(q => q.id[0] === 'q')).toBe(true);
  });

  it('ULSTER: brings as many tanks as the road takes (one platoon of two for each two posts), and replaces a loss', () => {
    expect(RUN.pushedWhenFull).toBe(3);
    const { battle: s, balance: b } = start(), f = b.front!;
    expect(pushNeeded(f, s.front!)).toBe(6);
    // (A post's tank knocked out: one post is free again.)
    for (let i = 0; i < 50 * 400; i++) stepBattle(s, b);
    const held = s.front!.ours.filter(t => t.post !== undefined && t.hp > 0), onRoad = s.front!.ours.filter(t => t.id[0] === 'q' && t.hp > 0 && t.along !== undefined).length;
    expect(pushNeeded(f, s.front!)).toBe(6 - held.length - onRoad);
    held[0]!.hp = 0;
    expect(pushNeeded(f, s.front!)).toBe(7 - held.length - onRoad);
  });

  it('ULSTER: a post\'s tank stands on its post and never moves its stretch\'s line', () => {
    const posts = RUN.s.front!.ours.filter(t => t.post !== undefined && t.hp > 0), f = RUN.s.cfg.front!;
    expect(posts.length).toBeGreaterThan(0);
    for (const t of posts) { const p = f.posts![t.post!]!; expect(Math.hypot(t.x - p.x, t.y - p.y)).toBeLessThan(1e-6); expect(t.path).toBeUndefined(); }
  });
});

describe('OBJ NW GEISA', () => {
  it('is taken once our line holds it: a tank of ours in it, none of the enemy\'s', () => {
    expect(NW.done).toBe('held');
    expect(RUN.firstHeld).toBeLessThan(600);
    /** The run's battle with its vehicles and our tanks copied (a battle holds functions: no structuredClone). */
    const at = RUN.held!, copy = (): Battle => ({ ...at, vehicles: at.vehicles.map(v => ({ ...v })), front: { ...at.front!, ours: at.front!.ours.map(t => ({ ...t })) } });
    const s = copy();
    // (Held when first taken; an enemy vehicle driven into it takes it back.)
    expect(isAreaHeld(s, NW.ring)).toBe(true);
    const v = s.vehicles.find(q => q.hp > 0)!;
    v.at = { x: 358, y: -3905 };
    expect(isAreaHeld(s, NW.ring)).toBe(false);
    // (And with no tank of ours in it, nothing is held.)
    const t = copy();
    for (const q of t.front!.ours) if (isInside(NW.ring, q.x, q.y)) q.hp = 0;
    expect(isAreaHeld(t, NW.ring)).toBe(false);
  });

  it('its chevrons run along the push\'s road and go once it is taken', () => {
    const arrows = MISSIONS['geisa-nw']!.objectives!.arrows, a = arrows.at(-1)!, marks = MISSIONS['geisa-nw']!.objectives!.marks;
    expect(a.side).toBe('ours');
    expect(marks[a.until!]!.name).toBe('OBJ NW GEISA');
    for (const p of a.path) expect(gapTo(ROAD, { x: p[0], y: p[1] })).toBeLessThan(10);
  });
});
