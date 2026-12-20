/**
 * The video game's tests: ULSTER's (geisa-nw) enemy line starts kept back from the border as far as ours
 * (src/rules/frontMirror.ts; the owner, 2026-12-20: "look at how several red units start across the border. They
 * shouldn't. In mission 1 we held the border. They should be as far away from the border as the blue units are").
 * At the start every enemy vehicle stands on his side, at least as far beyond the border as our tanks on its stretch
 * stand short of it on average; no ground on our side is his zone's (each side's nearer circle of half the reach holds
 * it, src/render/marks/frontZones.ts), so the two zones meet on the border; his line holds there until ours come on;
 * BORDER (geisa-hold), which does not ask for it, starts as before.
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
import { loadMission } from '../src/rules/dataFiles';
import { standOffOf } from '../src/rules/frontFrame';
import { oursSideOf } from '../src/rules/frontMirror';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads, graph = roadGraph(roads);
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers, {}, border);
const start = (id: string) => startMission(graph, B, MISSIONS[id]!, undefined, [], area);
/** A zone's radius on the table, m: half a tank's reach (src/ui/frontZones.ts). */
const RADIUS = B.frontRules!.fire.range / 2;

describe('ULSTER: the enemy\'s line starts back from the border', () => {
  const { battle: s, balance: b } = start('geisa-nw'), f = b.front!;
  const ours = s.front!.ours.filter(t => t.along === undefined), theirs = s.vehicles.filter(v => v.at);

  it('every enemy vehicle stands on his side, at least as far beyond it as ours on its stretch stand short of it', () => {
    expect(ours.every(t => oursSideOf(f, t.x, t.y) > 0)).toBe(true);
    for (const v of theirs) {
      const mine = ours.filter(t => t.stretch === v.stretch), mean = mine.reduce((a, t) => a + oursSideOf(f, t.x, t.y), 0) / mine.length;
      expect(-oursSideOf(f, v.at!.x, v.at!.y), `${v.id} on stretch ${v.stretch}`).toBeGreaterThanOrEqual(mean - 1e-6);
    }
    // (As far as the nearest of ours, everywhere.)
    expect(Math.min(...theirs.map(v => -oursSideOf(f, v.at!.x, v.at!.y)))).toBeGreaterThanOrEqual(Math.min(...ours.map(t => oursSideOf(f, t.x, t.y))));
  });

  it('none of the ground on our side is his zone: the two zones meet on the border', () => {
    const over: string[] = [];
    let ourEdge = 0;
    for (let x = -2200; x <= 1200; x += 20) for (let y = -4700; y <= -2500; y += 20) {
      const side = oursSideOf(f, x, y), red = Math.min(...theirs.map(v => Math.hypot(v.at!.x - x, v.at!.y - y))), blue = Math.min(...ours.map(t => Math.hypot(t.x - x, t.y - y)));
      if (side > 0 && red < RADIUS && blue > red) over.push(`(${x}, ${y})`);
      // (Our zone reaches the border: the line between the two lies on it, not short of it on our side.)
      if (side < 0 && side > -20 && blue < RADIUS) ourEdge++;
    }
    expect(over.slice(0, 5)).toEqual([]);
    expect(ourEdge).toBeGreaterThan(20);
  });

  it('his line holds there, beyond his stand-off, until ours come on; it never opens further', () => {
    const was = [...s.front!.apart!];
    expect(Math.max(...was)).toBeGreaterThan(standOffOf(f));
    const t = start('geisa-nw');
    let least = [...was];
    for (let i = 0; i < 50 * 60; i++) {
      stepBattle(t.battle, t.balance);
      const now = t.battle.front!.apart!;
      now.forEach((a, k) => { if (least[k]! > standOffOf(f)) expect(a, `stretch ${k}, ${t.battle.time.toFixed(1)} s`).toBeLessThanOrEqual(least[k]! + 1e-9); });
      least = [...now];
    }
  });

  it('BORDER, which does not ask for it, starts as before; a mission may ask for no other kind', () => {
    expect(start('geisa-hold').battle.front!.apart).toBeUndefined();
    const m = MISSIONS['geisa-nw']!;
    expect(() => loadMission({ ...structuredClone(m), front: { ...structuredClone(m.front!), theirs: { ...structuredClone(m.front!.theirs), back: 'far' } } }, 'm2.json')).toThrow(/front.theirs.back/);
  });
});
