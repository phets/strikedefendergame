/**
 * The video game's tests: in BORDER (geisa-hold) and NORTH-WEST (geisa-nw) our platoons come out of Rasdorf (the
 * owner, 2026-12-15: our reinforcements appeared in the open fields between Rasdorf and the line, "they should come
 * from Rasdorf"). Their road starts inside Rasdorf's built-up area on the table and each platoon drives the whole road
 * (src/rules/frontArrive.ts aheadOf, PlatoonPlan `whole`), `ahead` m along at its time in the schedule. The opening
 * (the owner, 2026-12-16): only the battle's first platoon is already on the road at the start; every other one first
 * stands in Rasdorf, those whose time fell before the start leaving it at once, one right behind the other.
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
import { aheadOf, onOurRoad } from '../src/rules/frontArrive';
import { makeArea, type AreaFile, type River } from '../src/area/area';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads, graph = roadGraph(roads);
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers, {}, border);

/** Rasdorf's buildings on Geisa's big table (its structures, x y first): every one west of x -2300, where the table
 * holds no other village (docs/roles/rendering.md, Geisa's big table: its west edge, x -3260, is Rasdorf's stream). */
const RASDORF = (JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, number[][]> }).patches['patch-geisa-wide']!.filter(s => s[0]! < -2300);

/** Whether (x, y) lies in Rasdorf's built-up area: on the table, with ten of its buildings or more within 80 m. */
function isInRasdorf(x: number, y: number): boolean {
  return x > -3260 && RASDORF.filter(s => Math.hypot(s[0]! - x, s[1]! - y) < 80).length >= 10;
}

describe('our platoons come out of Rasdorf', () => {
  it('has a village of buildings to come out of', () => expect(RASDORF.length).toBeGreaterThan(500));

  it.each(['geisa-hold', 'geisa-nw'])('%s: our road starts in Rasdorf', id => {
    const { battle: s, balance: b } = startMission(graph, B, MISSIONS[id]!, undefined, [], area), f = b.front!;
    const p = onOurRoad(f, s.routes[0]!, 0);
    expect(f.road).toBeDefined();
    expect(isInRasdorf(p.x, p.y)).toBe(true);
  });

  it.each(['geisa-hold', 'geisa-nw'])('%s: only the first platoon starts on the road; every other first stands in Rasdorf', id => {
    const { battle: s, balance: b } = startMission(graph, B, MISSIONS[id]!, undefined, [], area);
    const seen = new Set<string>();
    let sent = 0;
    for (let i = 0; i < 50 * 300; i++) {
      stepBattle(s, b);
      for (const t of s.front!.ours) {
        if (t.id[0] !== 'p' || t.along === undefined || t.along < 0 || seen.has(t.id)) continue;
        seen.add(t.id);
        if (t.id.startsWith('p0-')) { expect(s.time, `${t.id} on the road at the start`).toBeLessThan(0.1); continue; }
        sent++;
        expect(isInRasdorf(t.x, t.y), `${t.id} at (${t.x.toFixed(0)}, ${t.y.toFixed(0)}), ${s.time.toFixed(1)} s`).toBe(true);
      }
    }
    expect(sent).toBeGreaterThan(8);
  });

  it('a platoon driving the whole road: the first already on its way, every other from the road\'s start, never on the road', () => {
    const a = { first: 20, every: 40, tanks: 2, ahead: 1470, whole: true };
    expect(aheadOf(a, 12, 0, true)).toBe(1470);
    expect(aheadOf(a, 12, -20, true)).toBe(1230);
    expect(aheadOf(a, 12, -200, true)).toBe(0);
    expect(aheadOf(a, 12, -60, false, Infinity)).toBe(0);
    expect(aheadOf(a, 12, -20, false, -45)).toBe(-45);
    expect(aheadOf(a, 12, 0, false, 800)).toBe(0);
    expect(aheadOf({ ...a, whole: false }, 12, -20, true)).toBe(1470);
  });

  it('BORDER: the first platoon still reaches the line by its old time (joined within 60 s)', () => {
    const { battle: s, balance: b } = startMission(graph, B, MISSIONS['geisa-hold']!, undefined, [], area);
    for (let i = 0; i < 50 * 60; i++) stepBattle(s, b);
    expect(s.front!.ours.find(t => t.id === 'p0-0')?.along).toBeUndefined();
  });
});
