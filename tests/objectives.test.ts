/**
 * The video game's tests: the mission objectives marked on the battle map (src/rules/objectives.ts,
 * src/ui/objectiveInk.ts; the owner's pick of 2026-12-20, round 2 at the regular line). Every Geisa mission names
 * its objectives (marks with a stencil name and a verb, arrows); an objective is done only by the rules' own state
 * (the source flattened, the bridge taken, the advance reached, the mission won) and turns back if the battle takes it
 * back; a holding stretch pushed back past the front's slack is threatened, and is no more once done or back; the
 * picture's shapes come out closed and whole.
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
import { startOf } from '../src/rules/frontObjective';
import { zoneOf } from '../src/rules/frontSources';
import { takeOf } from '../src/rules/frontTake';
import { loadMission } from '../src/rules/dataFiles';
import { VERB_TEXT, isObjectiveDone, isStretchThreatened, threatenedOf, type ObjectiveMark } from '../src/rules/objectives';
import { CHEVRON, CHEVRON_CORNERS, arrowOutline, chevronAt, clearShare, roundedLine, wayClearance, zigzagOf } from '../src/ui/objectiveInk';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { type StructureRow } from '../src/rules/buildings';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const rows = (JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, StructureRow[]> }).patches['patch-geisa-wide']!;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers, {}, border);
const GEISA = ['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town'];
const start = (id: string) => startMission(roadGraph(roads), B, MISSIONS[id]!, undefined, [], area, rows);
const markOf = (id: string, name: string): ObjectiveMark => MISSIONS[id]!.objectives!.marks.find(o => o.name === name)!;

describe('the objectives on the map', () => {
  it('are named in every Geisa mission: stencil words, a verb, an outline and a tag; arrows of ours or theirs', () => {
    for (const id of GEISA) {
      const o = MISSIONS[id]!.objectives;
      expect(o, id).toBeDefined();
      expect(o!.marks.length, id).toBeGreaterThan(0);
      for (const m of o!.marks) {
        expect(m.name).toMatch(/^[A-Z][A-Z -]*$/);
        expect(Object.keys(VERB_TEXT)).toContain(m.verb);
        expect(m.ring.length).toBeGreaterThanOrEqual(3);
      }
      for (const a of o!.arrows) expect(['ours', 'theirs']).toContain(a.side);
    }
    // (The verbs the owner picked, done and not: "flatten (change it with destroy)".)
    expect(Object.values(VERB_TEXT).map(v => v.join('/'))).toEqual(['HOLD/HELD', 'DESTROY/DESTROYED', 'REACH/REACHED', 'TAKE/TAKEN']);
    // (The enemy's push is red, ours blue: BORDER's red arrow goes once Alpha is held; ULSTER's two are ours.)
    expect(MISSIONS['geisa-hold']!.objectives!.arrows.map(a => [a.side, a.until])).toEqual([['theirs', 0]]);
    expect(MISSIONS['geisa-nw']!.objectives!.arrows.map(a => a.side)).toEqual(['ours', 'ours']);
  });

  it('refuses a name with a digit, an unknown verb, a source the front has not, a threat off the front', () => {
    const bad = (o: object) => () => loadMission({ ...structuredClone(MISSIONS['geisa-hold']!), objectives: o }, 'm1.json');
    const mark = MISSIONS['geisa-hold']!.objectives!.marks[1]!;
    expect(bad({ marks: [{ ...mark, name: 'DEPOT 1' }], arrows: [] })).toThrow(/stencil capitals/);
    expect(bad({ marks: [{ ...mark, verb: 'flatten' }], arrows: [] })).toThrow(/verb/);
    expect(bad({ marks: [{ ...mark, source: 'Z' }], arrows: [] })).toThrow(/no source Z/);
    expect(bad({ marks: [{ ...mark, threat: [0, 40] }], arrows: [] })).toThrow(/threat/);
    expect(bad({ marks: [mark], arrows: [{ side: 'ours', path: [[0, 0], [1, 1]], half: 50, head: [100, 80], until: 3 }] })).toThrow(/until/);
  });

  it('BORDER: depot A destroyed only once every big building of A is down, and back if one stood again', () => {
    const { battle: s } = start('geisa-hold'), depot = markOf('geisa-hold', 'DEPOT A'), z = s.cfg.front!.sources!.find(q => q.id === 'A')!;
    expect(isObjectiveDone(s, depot)).toBe(false);
    const halls = zoneOf(s.cfg, z);
    for (const st of halls.slice(0, -1)) s.wrecks[st.index] = st.hp;
    expect(isObjectiveDone(s, depot)).toBe(false);
    s.wrecks[halls[halls.length - 1]!.index] = halls[halls.length - 1]!.hp;
    expect(isObjectiveDone(s, depot)).toBe(true);
  });

  it('BORDER: a stretch pushed back past the slack is threatened, and no more once our line is back or Alpha held', () => {
    const { battle: s } = start('geisa-hold'), alpha = markOf('geisa-hold', 'OBJ ALPHA'), f = s.cfg.front!, out: number[] = [];
    expect(isObjectiveDone(s, alpha)).toBe(false);
    expect(threatenedOf(s, alpha, false, out)).toEqual([]);
    s.front!.line[1] = startOf(f, 1) - f.hold.slack + 1;
    expect(isStretchThreatened(s, 1)).toBe(false);
    s.front!.line[1] = startOf(f, 1) - f.hold.slack - 1;
    s.front!.line[2] = startOf(f, 2) - 120;
    expect(threatenedOf(s, alpha, false, out)).toEqual([1, 2]);
    // (Done: no over-scoring, whatever the line.)
    expect(threatenedOf(s, alpha, true, out)).toEqual([]);
    s.front!.line[1] = startOf(f, 1);
    expect(threatenedOf(s, alpha, false, out)).toEqual([2]);
  });

  it('ULSTER: the bridge taken once our line stands on its far bank; the Ulster reached once every pushing stretch is at its edge', () => {
    const { battle: s } = start('geisa-nw'), bridge = markOf('geisa-nw', 'OBJ BRIDGE'), ulster = markOf('geisa-nw', 'OBJ ULSTER'), f = s.cfg.front!, t = takeOf(f)!;
    expect(isObjectiveDone(s, bridge)).toBe(false);
    expect(isObjectiveDone(s, ulster)).toBe(false);
    s.front!.line[t.stretch] = f.banks![t.stretch]!.far;
    expect(isObjectiveDone(s, bridge)).toBe(true);
    // (A holding stretch, the south's, need not reach anything; the pushing ones at their far edge.)
    for (let k = 0; k < f.stretches; k++) if (f.holds?.[k] === null || f.holds?.[k] === undefined) s.front!.line[k] = 1e6;
    expect(isObjectiveDone(s, ulster)).toBe(true);
    // (Holding no stretch, ULSTER watches none for a threat.)
    expect(threatenedOf(s, ulster, false, [])).toEqual([]);
  });

  it('never done before the battle has begun, in every mission', () => {
    for (const id of GEISA) {
      const { battle: s } = start(id);
      for (const o of MISSIONS[id]!.objectives!.marks) expect(isObjectiveDone(s, o), `${id} ${o.name}`).toBe(false);
    }
  });

  it('draws closed outlines through the given points, a closed hollow arrow, and a zigzag from end to end', () => {
    const ring = roundedLine([[0, 0], [100, 0], [100, 100], [0, 100]], true);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(ring.some(p => Math.hypot(p.x - 100, p.y - 100) < 1e-6)).toBe(true);
    const arrow = arrowOutline({ path: [[0, 0], [500, 0], [1000, 0]], half: 50, head: [200, 150] });
    expect(arrow[0]).toEqual(arrow[arrow.length - 1]);
    expect(Math.max(...arrow.map(p => p.x))).toBeCloseTo(1000);
    expect(Math.max(...arrow.map(p => p.y))).toBeCloseTo(150);
    const z = zigzagOf({ x: 0, y: 0 }, { x: 250, y: 0 }, 45, 55);
    expect(z[0]).toEqual({ x: 0, y: 0 });
    expect(z[z.length - 1]!.x).toBeCloseTo(250);
    expect(Math.max(...z.map(p => Math.abs(p.y)))).toBe(45);
  });

  it('slides each arrow’s chevrons calmly along its way, faded in at its start and out at its end, wrapping round', () => {
    const out = new Float64Array(2), at = (k: number, t: number) => [...chevronAt(1500, k, t, out)];
    // (Two moments a second apart: each chevron has moved on by the train's pace, no more.)
    const [d0] = at(3, 10), [d1] = at(3, 11);
    expect(d1! - d0!).toBeCloseTo(CHEVRON.speedMps);
    expect(CHEVRON.speedMps).toBeLessThan(40);
    // (Faint at the ends, whole in the middle; past the way's end, not drawn.)
    expect(chevronAt(1500, 0, 0, out)[1]).toBe(0);
    expect(chevronAt(1500, 0, 750 / CHEVRON.speedMps, out)[1]).toBe(1);
    expect(chevronAt(1500, 0, (1500 - 10) / CHEVRON.speedMps, out)[1]).toBeLessThan(0.1);
    // (The train wraps: a chevron comes round to the start again.)
    const span = Math.ceil(1500 / CHEVRON.everyM) * CHEVRON.everyM;
    expect(chevronAt(1500, 2, 5, out)[0]).toBeCloseTo(chevronAt(1500, 2, 5 + span / CHEVRON.speedMps, new Float64Array(2))[0]!);
  });

  it('cuts each chevron an even width: both edges of an arm parallel, CHEVRON.armM apart, mirrored about its way', () => {
    const c = CHEVRON_CORNERS, dist = (p: readonly number[], a: readonly number[], b: readonly number[]) => Math.abs((b[0]! - a[0]!) * (a[1]! - p[1]!) - (a[0]! - p[0]!) * (b[1]! - a[1]!)) / Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
    // (The top arm: outer edge c0 to c1, inner edge c5 to c4; the bottom arm: c1 to c2, c4 to c3.)
    for (const [p, a, b] of [[c[5]!, c[0]!, c[1]!], [c[4]!, c[0]!, c[1]!], [c[3]!, c[1]!, c[2]!], [c[4]!, c[1]!, c[2]!]] as const) expect(dist(p, a, b)).toBeCloseTo(CHEVRON.armM, 6);
    for (const [k, j] of [[0, 2], [5, 3]] as const) { expect(c[k]![0]).toBeCloseTo(c[j]![0]); expect(c[k]![1]).toBeCloseTo(-c[j]![1]); }
    expect(c[1]![1]).toBe(0);
    expect(c[4]![1]).toBe(0);
  });

  it('fades a chevron out over a building and back in past it, never laid on a roof', () => {
    const path: [number, number][] = [[0, 0], [500, 0], [1000, 0]], clear = wayClearance(path, [{ x: 500, y: 10, reach: 12 }]);
    expect(clearShare(clear, 500)).toBe(0);
    expect(clearShare(clear, 470)).toBe(0);
    expect(clearShare(clear, 100)).toBe(1);
    expect(clearShare(clear, 900)).toBe(1);
    // (Smoothly between: some share between the building's edge and the open field.)
    const between = [400, 410, 420, 430, 440].map(d => clearShare(clear, d));
    expect(between.some(v => v > 0 && v < 1)).toBe(true);
    // (With no buildings, whole everywhere.)
    expect(clearShare(wayClearance(path, []), 500)).toBe(1);
  });
});
