/**
 * Buildings the map does not have (a video game's area data, tools/bake/extraBuildings.ts; the lead, 2026-12-02): the
 * Brocken's GRU radomes stood on no rules building, so they could never fall. The step's arithmetic (appended after the
 * map's, no index moved, run twice the same), and the Harz as shipped: both domes are buildings of patch-brocken that a
 * Mk 84 flattens, and neither is a place for paratroopers.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { hpOf, hurtBuildings, isStanding, structuresOf, type Structure } from '../src/rules/buildings';
import type { Balance } from '../src/rules/battle';
import { ringOf, SIDES, withExtra, type BuildingsJson, type ExtraBuilding } from '../tools/bake/extraBuildings';

const B = balance as unknown as Balance;

describe('buildings the map does not have', () => {
  it('are appended after the map’s, each a round footprint on the ground, once, the radome no place', () => {
    const json: BuildingsJson = { version: 't', count: 1, offsets: [0, 4], base: [100], top: [106] };
    const bin = new Float32Array([0, 0, 10, 0, 10, 10, 0, 10]);
    const extra: ExtraBuilding[] = [{ name: 'dome', at: [50, 60], r: 7, height: 12, isPlace: false }];
    const out = withExtra(json, bin, extra, () => 200);
    expect(json.count).toBe(2);
    expect(json.offsets).toEqual([0, 4, 4 + SIDES]);
    expect([json.base[1], json.top[1]]).toEqual([200, 212]);
    expect(json.notPlaces).toEqual([1]);
    expect([...out.subarray(0, 8)]).toEqual([...bin]);
    expect([...out.subarray(8)]).toEqual(ringOf([50, 60], 7).map(v => Math.fround(v)));
    // Run again: nothing more.
    const again = withExtra(json, out, extra, () => 200);
    expect([json.count, again.length]).toEqual([2, out.length]);
  });

  it('the Harz as shipped: the GRU’s two radomes are patch-brocken’s buildings, a Mk 84 flattens them, no paratrooper holds one', () => {
    const json = JSON.parse(readFileSync('areas/harz-1985/buildings.json', 'utf8')) as BuildingsJson;
    const cfg = JSON.parse(readFileSync('tools/bake/areas/harz-1985.json', 'utf8')) as { extraBuildings: ExtraBuilding[] };
    expect(json.added).toEqual(cfg.extraBuildings.map(e => e.name));
    const domes = json.notPlaces!;
    expect(domes).toHaveLength(2);
    const rows = (JSON.parse(readFileSync('areas/harz-1985/structures.json', 'utf8')) as { patches: Record<string, [number, number, number, number, number][]> }).patches['patch-brocken']!;
    const list: Structure[] = structuresOf(rows, B.buildings!).filter(st => domes.includes(st.index));
    expect(list.map(st => st.index).sort()).toEqual([...domes].sort());
    const places = (JSON.parse(readFileSync('areas/harz-1985/houses.json', 'utf8')) as { places: [number, number, number][] }).places;
    expect(places.filter(p => domes.includes(p[2]))).toEqual([]);
    // One Mk 84 between them fells both (their walls within its first ring).
    const mk84 = B.assets.map(a => a.weapon).find(w => w.id === 'mk84')!, wrecks = {};
    expect(list.every(st => st.hp >= hpOf(0, B.buildings!))).toBe(true);
    hurtBuildings(list, wrecks, {}, 1, { x: (list[0]!.x + list[1]!.x) / 2, y: (list[0]!.y + list[1]!.y) / 2 }, mk84.radius, mk84.damage, mk84.structure ?? 1, undefined, mk84.blast);
    for (const st of list) expect(isStanding(list, wrecks, st.index)).toBe(false);
  });
});
