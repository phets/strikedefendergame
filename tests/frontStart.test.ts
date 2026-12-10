/**
 * The video game's tests: the front's start as the mission's data (src/rules/frontFrame.ts FrontPlan; the build plan
 * 2's A1), on front-1's ground with each field set in turn: the lines' depth and tanks one a stretch (an empty side),
 * the enemy's vehicles that stand with its line or behind it, our platoons' own road, and a stretch closed by water.
 * And front-2 (SPIT as an advance, src/missions/front-luebeck/m2.json): a trial chapter's, its line a quarter of the
 * strip in, lost when left alone.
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
import { outcomeOf, startMission, type Mission } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { frontViewOf, GAVE_UP } from '../src/rules/front';
import { loadMission } from '../src/rules/dataFiles';
import { LAND, makeArea, type AreaFile } from '../src/area/area';
import { CHAPTERS, CHAPTER_OF, MISSIONS } from '../src/missions';
import { runFor, STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance;
const graphOf = (dir: string) => roadGraph(JSON.parse(readFileSync(`areas/${dir}/network.json`, 'utf8')).roads);
const areaOf = (dir: string) => makeArea(JSON.parse(readFileSync(`areas/${dir}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`areas/${dir}/ground.bin`)));
const graph = graphOf('pointalpha-1985'), area = areaOf('pointalpha-1985');
const m = MISSIONS['front-1']!, plan = m.front!, GAP = plan.theirs.gap, N = plan.stretches;

/** front-1 with its front's lines changed (`ours`, `theirs`), and its stretches held still when `isStill`. */
function withLines(ours: Partial<typeof plan.ours>, theirs: Partial<typeof plan.theirs> = {}, isStill = false): Mission {
  const move = isStill ? { move: { ...B.frontRules!.move, step: 0, max: 1e-9, free: 1e-9 } } : {};
  return { ...m, front: { ...plan, ...move, ours: { ...plan.ours, ...ours }, theirs: { ...plan.theirs, ...theirs } } };
}

/** How far point `p` is along front-1's axis and across it, m. */
function inStrip(p: { x: number; y: number }) {
  const dx = plan.to[0] - plan.from[0], dy = plan.to[1] - plan.from[1], length = Math.hypot(dx, dy), x = p.x - plan.from[0], y = p.y - plan.from[1];
  return { depth: (x * dx + y * dy) / length, across: (x * dy - y * dx) / length };
}

/** The stretch the point `across` m across front-1's axis lies on. */
/** How far from its line a tank's own place may be, m (the table's `frontRules.spots`: `back` is the further). */
const NEAR = B.frontRules!.spots.back;
const stretchAt = (across: number) => Math.floor(across / plan.width + N / 2);
/** The enemy's vehicles standing in battle `s`'s line on stretch `k`. */
const lineOn = (s: Battle, k: number) => s.vehicles.filter(v => v.stretch === k && v.at);
/** Our tanks of battle `s` on stretch `k`. */
const oursOn = (s: Battle, k: number) => s.front!.ours.filter(t => t.stretch === k);

describe('the front’s start as the mission’s data', () => {
  it('stands each line where its stretch says, with its own count: a side may be empty', () => {
    const at = [60, 100, 140, 100, 60], ours = [3, 0, 2, 3, 3], theirs = [0, 3, 3, 1, 3];
    const { battle: s } = startMission(graph, B, withLines({ at, each: ours }, { each: theirs }), undefined, [], area);
    expect(s.front!.line).toEqual(at);
    for (let k = 0; k < N; k++) {
      expect(oursOn(s, k).length, `ours ${k}`).toBe(ours[k]);
      expect(lineOn(s, k).length, `theirs ${k}`).toBe(theirs[k]);
      // (Each tank in a place of its own near its line: src/rules/frontSpots.ts.)
      for (const t of oursOn(s, k)) expect(Math.abs(inStrip(t).depth - at[k]!)).toBeLessThanOrEqual(NEAR);
      for (const v of lineOn(s, k)) expect(Math.abs(inStrip(v.at!).depth - at[k]! - GAP)).toBeLessThanOrEqual(NEAR);
    }
    // (The picture reads the bent line as any other; the enemy's place only where an enemy stands.)
    expect(frontViewOf(s)!.stretches.map(q => !!q.ahead)).toEqual(theirs.map(n => n > 0));
    expect(frontViewOf(s)!.stretches.map(q => Math.round(inStrip(q.mid).depth))).toEqual(at);
  });

  it('stands the enemy’s guns with its line: in it, or as far behind it as the mission says, and they keep that place', () => {
    const guns = [{ type: 'zsu234', stretch: 1, behind: 0 }, { type: 'zsu234', stretch: 3, behind: 80 }];
    const { battle: s, balance: b } = startMission(graph, B, withLines({}, { with: guns }), undefined, [], area);
    const [inLine, behind] = [s.vehicles.find(v => v.id === 'g0')!, s.vehicles.find(v => v.id === 'g1')!];
    expect([inLine.type, inLine.stretch, behind.stretch]).toEqual(['zsu234', 1, 3]);
    expect(Math.abs(inStrip(inLine.at!).depth - (plan.ours.at as number) - GAP)).toBeLessThanOrEqual(NEAR);
    expect(Math.abs(inStrip(behind.at!).depth - (plan.ours.at as number) - GAP - 80)).toBeLessThanOrEqual(NEAR);
    expect(stretchAt(inStrip(behind.at!).across)).toBe(3);
    // Not tanks: the stretches' counts, and so their moves, are those of the mission without them.
    const plain = startMission(graph, B, m, undefined, [], area);
    for (const q of [s, plain.battle]) { q.nextColumn = Infinity; q.front!.nextPlatoon = Infinity; }
    runFor(s, b, 30);
    runFor(plain.battle, plain.balance, 30);
    expect(s.front!.line.map(d => Math.round(d))).toEqual(plain.battle.front!.line.map(d => Math.round(d)));
    // The gun behind the line follows it, as far behind as at the start.
    expect(Math.abs(inStrip(behind.at!).depth - s.front!.line[3]! - GAP - 80)).toBeLessThanOrEqual(NEAR + 10);
    expect(() => loadMission({ ...m, front: { ...plan, theirs: { ...plan.theirs, with: [{ type: 'zsu234', stretch: N, behind: 0 }] } } }, 'a test')).toThrow('front.theirs.with[0].stretch');
  });

  it('brings our platoons by their own road from the mission’s entry of ours', () => {
    const entry = MISSIONS['geisa-1']!.entries.south!, own = startMission(graph, B, withLines({ entry, arrive: { first: 1, every: 600, tanks: 2 } }), undefined, [], area);
    const s = own.battle, road = own.balance.front!.road!;
    expect(Math.hypot(road.pts[0]![0] - entry[0], road.pts[0]![1] - entry[1])).toBeLessThan(60);
    expect(startMission(graph, B, m, undefined, [], area).balance.front!.road).toBeUndefined();
    s.nextColumn = Infinity;
    runFor(s, own.balance, 2);
    const lead = s.front!.ours.find(t => t.id === 'p0-0')!;
    // On the map at once, at our entry, far from the position the enemy's road ends at.
    expect(Math.hypot(lead.x - road.pts[0]![0], lead.y - road.pts[0]![1])).toBeLessThan(own.balance.column.speed * 2);
    expect(Math.hypot(lead.x - own.balance.position.x, lead.y - own.balance.position.y)).toBeGreaterThan(300);
    for (let k = 0; k < 10 * 60 * STEPS_PER_SECOND && lead.stretch < 0; k++) stepBattle(s, own.balance);
    expect(lead.stretch).toBeGreaterThanOrEqual(0);
  });

  it('closes a stretch where its ground is water: no tank on it, no arrival, and the strip’s edge to its neighbours', () => {
    // Stretch 0 under the sea for its whole length.
    const ground = { heightAt: (x: number, y: number) => area.heightAt(x, y), classAt: (x: number, y: number) => (stretchAt(inStrip({ x, y }).across) === 0 ? LAND.sea : area.classAt(x, y)) };
    const wet = (mission: Mission) => startMission(graph, B, mission, undefined, [], ground);
    const { battle: s, balance: b } = wet(m);
    expect([oursOn(s, 0).length, lineOn(s, 0).length]).toEqual([0, 0]);
    expect([oursOn(s, 1).length, lineOn(s, 1).length]).toEqual([plan.ours.each, plan.theirs.each]);
    expect(frontViewOf(s)!.stretches.map(q => !!q.closed)).toEqual([true, false, false, false, false]);
    // (No enemy faces the closed stretch: the picture is given no place for one.)
    expect(frontViewOf(s)!.stretches.map(q => !!q.ahead)).toEqual([false, true, true, true, true]);
    expect(frontViewOf(startMission(graph, B, m, undefined, [], area).battle)!.stretches.some(q => q.closed)).toBe(false);
    // Left to itself for five minutes: columns and platoons arrive, none onto the closed stretch.
    runFor(s, b, 300);
    expect(s.sent).toBeGreaterThan(1);
    expect(s.front!.platoons).toBeGreaterThan(0);
    expect([oursOn(s, 0).length, lineOn(s, 0).length]).toEqual([0, 0]);
    // The edge: stretch 1's enemy, our line level with its own on stretch 2, is cut off (its other side is the sea).
    const cut = wet(withLines({}, {}, true)).battle, table = wet(withLines({}, {}, true)).balance, group = lineOn(cut, 1);
    cut.nextColumn = Infinity;
    cut.front!.nextPlatoon = Infinity;
    lineOn(cut, 2).forEach(v => { v.hp = 0; });
    cut.front!.line[2]! += GAP;
    for (const t of oursOn(cut, 2)) { const q = lineOn(cut, 2)[0]!.at!; t.x = q.x; t.y = q.y; }
    stepBattle(cut, table);
    expect(group.length).toBeGreaterThan(0);
    for (const v of group) expect(v.by).toBe(GAVE_UP);
  });
});

describe('a column joining the front past houses', () => {
  /** Where the first column's lead leaves its road (and the middle of its stretch's enemy line then), with the patch's buildings `rows`. */
  function leaveOf(rows: [number, number, number, number, number][]) {
    const { battle: s, balance: b } = startMission(graph, B, m, undefined, [], area, rows);
    s.front!.nextPlatoon = Infinity;
    for (let k = 0; k < 5 * 60 * STEPS_PER_SECOND; k++) {
      stepBattle(s, b);
      const v = s.vehicles.find(q => q.id === 'c0-0')!;
      if (v?.at) return { at: { ...v.at }, to: frontViewOf(s)!.stretches[v.stretch!]!.ahead!, along: v.along };
    }
    throw new Error('the column never left its road');
  }

  it('keeps to its road while a house stands in its way to its line, and leaves where none does', () => {
    const plain = leaveOf([]), mid: [number, number] = [(plain.at.x + plain.to.x) / 2, (plain.at.y + plain.to.y) / 2], REACH = 12;
    const past = leaveOf([[mid[0], mid[1], REACH, 100, 0]]);
    // Further along its road than without the house, and from there its way to the line's middle clears the house.
    expect(past.along).toBeGreaterThan(plain.along + 1);
    const dx = past.to.x - past.at.x, dy = past.to.y - past.at.y, t = Math.max(0, Math.min(1, ((mid[0] - past.at.x) * dx + (mid[1] - past.at.y) * dy) / (dx * dx + dy * dy)));
    expect(Math.hypot(past.at.x + dx * t - mid[0], past.at.y + dy * t - mid[1])).toBeGreaterThanOrEqual(REACH);
  });
});

describe('front-2: SPIT on the moving front', () => {
  const two = MISSIONS['front-2']!, c = CHAPTER_OF['front-2']!, land = areaOf(c.area);
  const start = () => startMission(graphOf(c.area), B, two, undefined, [], land);

  it('is a trial chapter’s on SPIT’s own patch, beside the original, which is untouched', () => {
    expect(CHAPTERS.includes(c)).toBe(false);
    const spit = CHAPTER_OF['luebeck-1']!;
    expect([c.area, two.patch ?? c.patch]).toEqual([spit.area, MISSIONS['luebeck-1']!.patch ?? spit.patch]);
    expect(MISSIONS['luebeck-1']!.front).toBeUndefined();
  });

  it('starts with our line a quarter of the strip in, on dry open ground, our platoons on their own road', () => {
    const { battle: s, balance: b } = start(), f = b.front!, length = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);
    for (const d of s.front!.line) expect(Math.abs(d / length - 0.25)).toBeLessThan(0.02);
    expect(f.road).toBeDefined();
    // (Dry ground a crew would choose: the open, a wood's edge, beside a house.)
    const open: number[] = [LAND.grass, LAND.shrub, LAND.bare, LAND.urban, LAND.forest];
    for (const p of [...s.front!.ours, ...s.vehicles.map(v => v.at!)]) expect(open, `${Math.round(p.x)}, ${Math.round(p.y)}`).toContain(land.classAt(p.x, p.y));
    expect(frontViewOf(s)!.stretches.some(q => q.closed)).toBe(false);
    // (Its anti-aircraft gun stands behind the middle of the enemy's line.)
    expect(s.vehicles.filter(v => !B.types[v.type]!.ground).map(v => [v.type, v.stretch, v.behind])).toEqual([['zsu234', 1, 50]]);
  });

  it('is lost when left alone (waiting loses)', () => {
    const { battle: s, balance: b } = start();
    let out: ReturnType<typeof outcomeOf>;
    for (let k = 0; k < 12 * 60 * STEPS_PER_SECOND && !(out = outcomeOf(s, two)); k++) stepBattle(s, b);
    expect(out).toBe('lost');
    expect(s.time).toBeGreaterThan(4 * 60);
  });
});
