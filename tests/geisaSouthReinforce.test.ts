/**
 * The video game's tests: GEISA SOUTH's (geisa-south) reinforcements come out of Rasdorf (the owner, 2026-12-21: "to
 * hold the current border and push the southern part, blue reinforcements are needed. The first few groups will be
 * already on the road from rasdorf and heading the the road leading to NW geisa in order to reinforce and push south
 * from there. More spawns from rasdorf will reinforce the frontline in the south"). At the start the opening's platoons
 * stand on the road from Rasdorf short of NW Geisa (PlatoonPlan `opening`), the first reach the strip by the road
 * into NW Geisa and join its line, later ones come the same road to the southern line; a held line's post left
 * without its tank gets a refill from Rasdorf that drives along the line to it (src/rules/frontRefillOurs.ts).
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
import { isInside } from '../src/rules/frontLimit';
import { postNow } from '../src/rules/frontWheel';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads, graph = roadGraph(roads);
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers, {}, border);
const start = () => startMission(graph, B, MISSIONS['geisa-south']!, undefined, [], area);
/** The road through the south woods into NW Geisa (the area's r15899 to r15902), m. */
const ROAD = (['r15899', 'r15900', 'r15901', 'r15902'] as const).flatMap(id => roads.find(r => r.id === id)!.pts);
/** ULSTER's OBJ NW GEISA ring, m. */
const NW = MISSIONS['geisa-nw']!.objectives!.marks.find(o => o.name === 'OBJ NW GEISA')!.ring;

/** How far (x, y) is from the polyline `line`, m. */
function gapTo(line: readonly (readonly number[])[], x: number, y: number): number {
  let least = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, t = Math.max(0, Math.min(1, ((x - a[0]!) * dx + (y - a[1]!) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, Math.hypot(a[0]! + dx * t - x, a[1]! + dy * t - y));
  }
  return least;
}

describe('GEISA SOUTH: our reinforcements from Rasdorf', () => {
  it('has the opening\'s platoons on the road from Rasdorf at the start, short of NW Geisa', () => {
    const { battle: s, balance: b } = start(), a = b.front!.ours.arrive!;
    stepBattle(s, b);
    const onRoad = s.front!.ours.filter(t => t.id[0] === 'p' && t.along !== undefined && t.along > 0);
    expect(onRoad.length).toBe(a.opening! * a.tanks);
    // (On the road into NW Geisa, short of our line's west end.)
    for (const t of onRoad) { expect(gapTo(b.front!.road!.pts, t.x, t.y), t.id).toBeLessThan(1); expect(t.x, t.id).toBeLessThan(-430); }
    // (That road is the one through the south woods into NW Geisa.)
    expect(gapTo(b.front!.road!.pts, ROAD.at(-1)![0], ROAD.at(-1)![1])).toBeLessThan(1);
    // (Their road starts in Rasdorf, west of the border.)
    expect(b.front!.road!.pts[0]![0]).toBeLessThan(-2500);
  });

  it('brings the first platoons along the road into NW Geisa and onto the strip, and later ones to the line as well', () => {
    const { battle: s, balance: b } = start(), f = b.front!;
    const off = new Set<string>(), joined = new Map<string, number>();
    for (let i = 0; i < 50 * 420; i++) {
      // (The line's own loss held off: the arrivals only.)
      s.holds[0] = Math.max(s.holds[0] ?? 0, 1e6); s.hold = s.holds[0]!;
      stepBattle(s, b);
      for (const t of s.front!.ours) {
        if (t.id[0] !== 'p' || t.hp <= 0) continue;
        // (While on its road east of Rasdorf's fields, it is on the road into NW Geisa.)
        if (t.along !== undefined && t.along > 0 && t.x > -1370 && gapTo(ROAD, t.x, t.y) > 2) off.add(t.id);
        if (t.along === undefined && t.stretch >= 0 && !joined.has(t.id)) joined.set(t.id, t.stretch);
      }
    }
    const opening = Array.from({ length: f.ours.arrive!.opening! }, (_, n) => `p${n}-0`);
    expect([...off]).toEqual([]);
    for (const id of opening) expect(joined.has(id), `${id} on the line`).toBe(true);
    // (Later platoons, sent from Rasdorf after the start, join the line too.)
    expect([...joined.keys()].filter(id => Number(id.slice(1, id.indexOf('-'))) >= 5).length).toBeGreaterThan(0);
  });

  it('refills a held post left without its tank: one from Rasdorf, driving along its line to it', () => {
    const { battle: s, balance: b } = start(), f = b.front!, delay = f.ours.arrive!.refill!.delay;
    // (A post of the river's line: the wheeling line's are fed by the platoons as well, src/rules/frontWheel.ts.)
    const n = f.posts!.findIndex(p => p.held && p.line === 1), post = f.posts![n]!;
    s.front!.ours.find(t => t.post === n)!.hp = 0;
    // (No enemy on the table: the refill's own way, not the fight, is what is tried.)
    for (const v of s.vehicles) v.hp = 0;
    s.nextColumn = Infinity;
    let sentAt = -1, at = -1;
    for (let i = 0; i < 50 * 600 && at < 0; i++) {
      s.holds[0] = Math.max(s.holds[0] ?? 0, 1e6); s.hold = s.holds[0]!;
      stepBattle(s, b);
      const u = s.front!.ours.find(t => t.id[0] === 'u' && t.post === n && t.hp > 0);
      if (u && sentAt < 0) { sentAt = s.time; expect(u.along).toBeLessThanOrEqual(1); }
      if (u && u.along === undefined && !u.path && Math.hypot(u.x - post.x, u.y - post.y) < 1) at = s.time;
    }
    expect(sentAt).toBeGreaterThanOrEqual(delay - 0.05);
    expect(sentAt).toBeLessThan(delay + 1);
    expect(at).toBeGreaterThan(sentAt);
    // (One refill for the one gap.)
    expect(s.front!.ours.filter(t => t.id[0] === 'u' && t.post === n).length).toBe(1);
  });

  it('draws our push south from NW Geisa as a blue chevron train', () => {
    const a = MISSIONS['geisa-south']!.objectives!.arrows.find(q => q.side === 'ours')!;
    expect(isInside(NW, a.path[0]![0], a.path[0]![1]) || gapTo(ROAD, a.path[0]![0], a.path[0]![1]) < 60).toBe(true);
    expect(a.path.at(-1)![1]).toBeLessThan(a.path[0]![1] - 800);
  });
});

describe('GEISA SOUTH: the south-west border line wheels east to OBJ ULSTER', () => {
  const ULSTER = MISSIONS['geisa-south']!.objectives!.marks.find(o => o.name === 'OBJ ULSTER')!.ring;

  it('stands still while the two lines are even, and comes on once his line there is broken, its far end reaching the objective', () => {
    const { battle: s, balance: b } = start(), f = b.front!, w = f.wheelNow!, far = w.ours[w.ours.length - 1]!;
    expect(w.ours.length).toBeGreaterThan(5);
    expect(w.theirs.length).toBeGreaterThan(5);
    const x0 = postNow(f, s.front!, far).x;
    for (const n of w.theirs) s.vehicles.find(v => v.id === `r${n}`)!.hp = 0;
    let turns = 0, reachedAt = -1;
    for (let i = 0; i < 50 * 900 && reachedAt < 0; i++) {
      s.holds[0] = Math.max(s.holds[0] ?? 0, 1e6); s.hold = s.holds[0]!;
      const was = s.front!.wheel?.ours ?? 0;
      stepBattle(s, b);
      if ((s.front!.wheel?.ours ?? 0) < was - 1e-12) turns++;
      const p = postNow(f, s.front!, far);
      if (isInside(ULSTER, p.x, p.y) || Math.hypot(p.x - f.wheel!.to[0], p.y - f.wheel!.to[1]) < 150) reachedAt = s.time;
    }
    expect(turns).toBe(0);
    expect(reachedAt).toBeGreaterThan(0);
    expect(postNow(f, s.front!, far).x).toBeGreaterThan(x0 + 1500);
    // (Our tanks on the line went round with it: the far post's own stands by it.)
    const t = s.front!.ours.find(q => q.post === far && q.hp > 0 && !q.path && q.along === undefined)!;
    expect(Math.hypot(t.x - postNow(f, s.front!, far).x, t.y - postNow(f, s.front!, far).y)).toBeLessThan(1);
  });

  it('stands still while the two lines are even: neither turns', () => {
    const { battle: s, balance: b } = start();
    // (At the start the two lines stand out of each other's reach with even counts: nothing turns.)
    s.holds[0] = 1e6; s.hold = 1e6;
    stepBattle(s, b);
    expect(s.front!.wheel).toEqual({ ours: 0, theirs: 0 });
  });

  it('is fed by later platoons from Rasdorf: their tanks come to the wheeling line\'s posts', () => {
    const { battle: s, balance: b } = start(), w = b.front!.wheelNow!;
    let fed = 0;
    for (let i = 0; i < 50 * 400; i++) {
      s.holds[0] = Math.max(s.holds[0] ?? 0, 1e6); s.hold = s.holds[0]!;
      stepBattle(s, b);
      fed = Math.max(fed, s.front!.ours.filter(t => t.id[0] === 'p' && t.hp > 0 && t.post !== undefined && w.ours.includes(t.post)).length);
    }
    expect(fed).toBeGreaterThan(0);
  });

  it('draws the push east along the south as a blue chevron train', () => {
    const a = MISSIONS['geisa-south']!.objectives!.arrows.filter(q => q.side === 'ours').find(q => q.path[0]![0] < -1000)!;
    expect(a.path.at(-1)![0]).toBeGreaterThan(a.path[0]![0] + 1000);
  });
});
