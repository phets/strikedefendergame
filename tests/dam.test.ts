/**
 * The dam that can be breached, and its flood (a video game's rules, src/rules/dam.ts; the owner, 2026-12-02: "we will
 * keep the DAM mission!"): the flood's table and its bake, what wears the dam and what does not, and DAM as shipped —
 * a breach sweeps away the column below the crest, drowns our team in a flooded house, flattens the houses it reaches,
 * and the crest's waves come by the Torfhaus road from then on.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { makeArea, type AreaFile } from '../src/area/area';
import { balanceForLook, type Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { stepBattle } from '../src/rules/step';
import { vehiclePlace } from '../src/rules/vehicles';
import { floodAt, HOUSE_PER_M, hurtDam, SWEEP_M, waterAt, type FloodFile } from '../src/rules/dam';
import { isStanding } from '../src/rules/buildings';
import { startMission } from '../src/rules/mission';
import { loadMission } from '../src/rules/dataFiles';
import { roadGraph } from '../src/rules/roadGraph';
import { CHAPTERS, MISSIONS, OUTER } from '../src/missions';
import { floodCells } from '../tools/bake/floodRules';

const B = balanceForLook(balance as unknown as Balance);
const run = (s: Battle, b: Balance, seconds: number) => { for (let k = 0; k < seconds * 50; k++) stepBattle(s, b); };

describe('a flood’s table', () => {
  it('bakes each cell the water reaches that was dry: arrival, deepest, dry again', () => {
    // Two cells, three frames 2 s apart: the first wet from the start (left out), the second wet at 2 s, 150 cm, dry at 4.
    const frames = [new Uint16Array([100, 0]), new Uint16Array([100, 150]), new Uint16Array([100, 10])];
    expect(floodCells(frames, 2, 2)).toEqual([[0, 1, 2, 150, 4]]);
  });

  it('reads the water at a point: none before it comes or once it is gone', () => {
    const f: FloodFile = { version: 't', about: '', x0: 0, y0: 0, cell: 10, n: 4, wet: 0.3, cells: [[1, 2, 20, 250, 300]] };
    expect(floodAt(f, 25, 15)).toEqual({ arrive: 20, deepest: 2.5, dry: 300 });
    expect(floodAt(f, 5, 5)).toBeNull();
    expect([waterAt(f, 25, 15, 10), waterAt(f, 25, 15, 20), waterAt(f, 25, 15, 300)]).toEqual([0, 2.5, 0]);
  });
});

describe('a mission’s dam as it is read', () => {
  it('passes DAM as shipped, and fails a dam that opens an entry the mission does not have', () => {
    const m = structuredClone(MISSIONS['harz-2']!);
    expect(loadMission(m, 'm2.json')).toBe(m);
    m.dam!.opens = 'nowhere';
    expect(() => loadMission(m, 'm2.json')).toThrow('dam.opens: no entry nowhere');
  });
});

describe('DAM as shipped', () => {
  const c = CHAPTERS.find(q => q.missions.includes('harz-2'))!, m = MISSIONS['harz-2']!;
  const start = () => startMission(roadGraph(JSON.parse(readFileSync(`areas/${c.area}/network.json`, 'utf8')).roads), B, m, [...OUTER.roster.start, ...(m.expects ?? [])],
    JSON.parse(readFileSync(`areas/${c.area}/houses.json`, 'utf8')).places, makeArea(JSON.parse(readFileSync(`areas/${c.area}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`areas/${c.area}/ground.bin`))),
    (JSON.parse(readFileSync(`areas/${c.area}/structures.json`, 'utf8')) as { patches: Record<string, [number, number, number, number, number][]> }).patches[m.patch ?? c.patch] ?? []);
  const crest = { x: -760, y: 6770 };

  it('takes only heavy hits: the cannon and the light guns never wear it', () => {
    // (A Mk 84 as phets/strikedefendergame#409 sets it: 120 damage, structure 6.5.)
    const { battle: s } = start(), mk84 = { radius: 60, damage: 120, structure: 6.5 };
    for (let k = 0; k < 50; k++) hurtDam(s, crest, 12, 30, 0.25);
    hurtDam(s, crest, 30, 55, 0.6);
    expect(s.damDamage ?? 0).toBe(0);
    // A burst that misses the crest does nothing either.
    hurtDam(s, { x: crest.x + 500, y: crest.y }, mk84.radius, mk84.damage, mk84.structure ?? 1);
    expect(s.damDamage ?? 0).toBe(0);
    const hits = Math.ceil(s.cfg.dam!.hp / (mk84.damage * (mk84.structure ?? 1)));
    for (let k = 1; k < hits; k++) expect(hurtDam(s, crest, mk84.radius, mk84.damage, mk84.structure ?? 1)).toBe(false);
    expect(hurtDam(s, crest, mk84.radius, mk84.damage, mk84.structure ?? 1)).toBe(true);
    expect(s.breach).toEqual({ t: s.time, x: crest.x, y: crest.y });
  });

  it('counts a heavy hit anywhere along the dam, as the picture draws it', () => {
    // (The drawn dam's crest, src/render/areaSpecials.ts: near its two ends and its middle; a PIG's Mk 82, 15 m off.)
    const mk82 = { radius: 30, damage: 110, structure: 4.5 };
    for (const p of [{ x: -800, y: 6727 }, { x: -760, y: 6770 }, { x: -712, y: 6838 }]) {
      const { battle: s } = start();
      hurtDam(s, { x: p.x + 9, y: p.y - 12 }, mk82.radius, mk82.damage, mk82.structure);
      expect(s.damDamage).toBe(mk82.damage * mk82.structure);
    }
    // In the valley below it or out on the lake, none.
    for (const p of [{ x: -830, y: 6850 }, { x: -690, y: 6700 }]) {
      const { battle: s } = start();
      hurtDam(s, p, mk82.radius, mk82.damage, mk82.structure);
      expect(s.damDamage ?? 0).toBe(0);
    }
  });

  it('breached under a crest column: it is swept away and paid, the houses below fall, and the crest’s waves come by Torfhaus', () => {
    const { balance: b, battle: s } = start(), d = b.dam!;
    // Until the first crest column is below the crest, in the flood's way.
    const isBelow = () => s.vehicles.some(v => v.hp > 0 && v.along >= 0 && d.waves.includes(v.wave) && waterAt(d.flood, vehiclePlace(s, v).x, vehiclePlace(s, v).y, 60) >= SWEEP_M);
    for (let k = 0; k < 200 * 50 && !isBelow(); k++) stepBattle(s, b);
    expect(isBelow()).toBe(true);
    const doomed = s.vehicles.filter(v => v.hp > 0 && v.along >= 0 && waterAt(d.flood, vehiclePlace(s, v).x, vehiclePlace(s, v).y, 60) >= SWEEP_M), kills = s.kills, money = s.money;
    s.damDamage = d.hp - 1;
    hurtDam(s, crest, 60, 120, 6.5);
    expect(s.breach).toBeDefined();
    run(s, b, 60);
    for (const v of doomed) expect(v.hp).toBe(0);
    expect(s.kills).toBeGreaterThanOrEqual(kills + doomed.length);
    expect(s.money).toBeGreaterThan(money);
    // The houses at the dam's foot are flattened.
    const flooded = (b.structures ?? []).filter(st => (floodAt(d.flood, st.x, st.y)?.deepest ?? 0) * HOUSE_PER_M >= st.hp);
    expect(flooded.length).toBeGreaterThan(0);
    for (const st of flooded) expect(isStanding(b.structures, s.wrecks, st.index)).toBe(false);
    // The crest's next wave comes in from the Torfhaus road.
    const next = d.waves.find(n => n >= s.sent);
    if (next !== undefined) {
      const r = s.routes[s.detoured[next]!]!, at = m.entries.torfhaus!;
      expect(Math.hypot(r.pts[0]![0] - at[0], r.pts[0]![1] - at[1])).toBeLessThan(150);
    }
  }, 120_000);
});
