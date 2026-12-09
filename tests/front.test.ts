/**
 * The video game's tests: the moving front's skeleton (src/rules/front.ts; the build plan's G1): the front mission's
 * two lines at the start, standing on its stretches clear of the roads, the view the picture reads, and a forecast's
 * copy equal to the battle.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { cloneBattle } from '../src/rules/state';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission } from '../src/rules/mission';
import { frontViewOf, LAND_STEP_M } from '../src/rules/front';
import { vehiclePlace } from '../src/rules/vehicles';
import { makeArea, type AreaFile } from '../src/area/area';
import { CHAPTERS, CHAPTER_OF, MISSIONS } from '../src/missions';
import { runFor } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const graph = roadGraph(JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads);
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
const m = MISSIONS['front-1']!, f = m.front!;
const start = () => startMission(graph, B, m, undefined, [], area);

/** How far point `p` is along the front's axis and across it, m. */
function inStrip(p: { x: number; y: number }) {
  const dx = f.to[0] - f.from[0], dy = f.to[1] - f.from[1], length = Math.hypot(dx, dy), x = p.x - f.from[0], y = p.y - f.from[1];
  return { depth: (x * dx + y * dy) / length, across: (x * dy - y * dx) / length };
}

describe('the front mission’s two lines at the start', () => {
  it('stands every tank on its stretch, ours short of theirs, facing each other', () => {
    const { battle: s } = start(), ours = s.front!.ours, theirs = s.vehicles;
    expect(ours.length).toBe(f.stretches * f.ours.each);
    expect(theirs.length).toBe(f.stretches * f.theirs.each);
    expect(s.front!.line).toEqual(Array.from({ length: f.stretches }, () => f.ours.at));
    for (const [list, depth] of [[ours, f.ours.at], [theirs.map(v => ({ ...vehiclePlace(s, v), id: v.id, stretch: v.stretch! })), f.ours.at + f.theirs.gap]] as const) for (const t of list) {
      const at = inStrip(t), left = (t.stretch - f.stretches / 2) * f.width;
      // (Moved off a road at most a few tens of metres: still its stretch's, still its side's.)
      expect(Math.abs(at.depth - depth), t.id).toBeLessThan(f.theirs.gap / 2);
      expect(at.across, t.id).toBeGreaterThan(left - 40);
      expect(at.across, t.id).toBeLessThan(left + f.width + 40);
    }
    const heading = Math.atan2(f.to[0] - f.from[0], f.to[1] - f.from[1]);
    for (const t of ours) expect(t.heading).toBeCloseTo(heading, 9);
    for (const v of theirs) { expect(v.type).toBe(f.theirs.type); expect(vehiclePlace(s, v).heading).toBeCloseTo(heading + Math.PI, 9); }
  });

  it('keeps every tank off the columns’ road and apart from the others', () => {
    const { battle: s, balance: b } = start(), all = [...s.front!.ours, ...s.vehicles.map(v => vehiclePlace(s, v))];
    const road = s.routes[0]!.pts;
    for (const t of all) {
      expect(Math.min(...road.map(([x, y]) => Math.hypot(x - t.x, y - t.y)))).toBeGreaterThanOrEqual(f.clear);
      expect(all.filter(q => q !== t && Math.hypot(q.x - t.x, q.y - t.y) < 2 * b.column.body).length).toBe(0);
    }
  });

  it('leaves the columns driving and the lines standing', () => {
    const { battle: s, balance: b } = start(), before = structuredClone({ ours: s.front!.ours, theirs: s.vehicles.map(v => v.at) });
    runFor(s, b, 60);
    expect(s.sent).toBe(1);
    expect(s.vehicles.filter(v => v.wave === 0 && v.along > 0).length).toBe(m.waves.list[0]!.mix.length);
    expect({ ours: s.front!.ours, theirs: s.vehicles.filter(v => v.wave < 0).map(v => v.at) }).toEqual(before);
    // (Standing tanks never wear the post's hold.)
    expect(s.hold).toBe(b.position.hold);
  });

  it('gives the picture the held ground and each stretch’s line', () => {
    const { battle: s, balance: b } = start(), view = frontViewOf(s)!;
    expect(view.stretches.length).toBe(f.stretches);
    expect(view.held.length).toBe(2 * f.stretches + 2);
    view.stretches.forEach((q, k) => {
      expect(Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y)).toBeCloseTo(f.width, 6);
      expect(inStrip(q.mid).depth).toBeCloseTo(f.ours.at, 6);
      expect(inStrip(q.ahead).depth).toBeCloseTo(f.ours.at + f.theirs.gap, 6);
      expect(q.flow).toBe(0);
      if (k) expect(q.a).toEqual(view.stretches[k - 1]!.b);
    });
    // Each stretch's land, read once from the area: one class every LAND_STEP_M from our edge to the far edge.
    expect(b.front!.land!.length).toBe(f.stretches);
    for (const row of b.front!.land!) expect(row.length).toBe(Math.floor(Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]) / LAND_STEP_M) + 1);
  });

  it('is copied whole for a forecast, and is the same battle every time', () => {
    const { battle: s, balance: b } = start(), other = start().battle;
    runFor(s, b, 30);
    runFor(other, b, 30);
    const c = cloneBattle(s);
    expect(c.front).toEqual(s.front);
    expect(c.front).not.toBe(s.front);
    expect(c.vehicles).toEqual(s.vehicles);
    expect(other.front).toEqual(s.front);
    expect(other.vehicles).toEqual(s.vehicles);
  });
});

describe('the front mission’s place in the game', () => {
  it('is a trial chapter’s: off the game’s chapters, its tank types rows of the table', () => {
    expect(CHAPTERS.includes(CHAPTER_OF['front-1']!)).toBe(false);
    for (const type of [f.ours.type, f.theirs.type]) expect(B.types, type).toHaveProperty([type]);
    expect(frontViewOf(startMission(graph, B, MISSIONS['geisa-1']!).battle)).toBeNull();
  });
});
