/**
 * The Geisa campaign's big table (a video game's detailed terrain; the owner's choices of 2026-12-10: one big table, a
 * rectangle, with the eastern part of Rasdorf): its baked files are its config's box, the places its missions need lie
 * on it, the first table lies inside it, and the house of 2003 on the road cut is in neither its picture nor its rules.
 * Its rules read its own houses and its own ground (the camp's clearing open); every other table keeps the area's.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { gridCounts, isInBox, patchBox, type BoxFile, type CountsFile } from '../src/area/patchBox';
import { AREA_SPECIALS } from '../src/render/areaSpecials';
import { LAND, makeArea, tableGround, type Area, type AreaFile } from '../src/area/area';

const AREA = 'areas/pointalpha-1985/', ID = 'patch-geisa-wide';
const json = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;
const config = json<{ tables: { id: string; box: BoxFile; notBuilt?: number[] }[] }>('tools/bake/areas/pointalpha-1985.tables.json').tables.find(t => t.id === ID)!;
const patch = json<{ box: BoxFile; heights: { step: number } & CountsFile; weights: { step: number } & CountsFile }>(`${AREA}${ID}/patch.json`);
const box = patchBox(patch.box);

describe("Geisa's big table", () => {
  it("is baked over its config's box, a rectangle, each grid by its own rows", () => {
    expect(box).toEqual(patchBox(config.box));
    expect(box.w).toBeGreaterThan(box.h);
    for (const [g, file, bytes] of [[patch.heights, 'heights.bin', 4], [patch.weights, 'weights.bin', 8], [patch.weights, 'edges.bin', 4]] as const) {
      const { nx, ny } = gridCounts(g);
      expect([nx, ny]).toEqual([box.w / g.step + 1, box.h / g.step + 1]);
      expect(readFileSync(`${AREA}${ID}/${file}`).length).toBe(nx * ny * bytes);
    }
  });

  it("takes in Point Alpha's camp, the road cut, the south bridge, Rasdorf's east and all of the first table", () => {
    for (const [x, y] of [[-540, -3420], [-934, -3986], [614, -5392], [-2950, -4250]] as const) expect(isInBox(box, x, y)).toBe(true);
    const first = patchBox(json<{ box: BoxFile }>(`${AREA}patch-geisa/patch.json`).box);
    expect(first.x0 >= box.x0 && first.y0 >= box.y0 && first.x0 + first.w <= box.x0 + box.w && first.y0 + first.h <= box.y0 + box.h).toBe(true);
  });

  it("takes in the B278's bridge over the Ulster south-west of Borsch (ULSTER's to take), no tree on it", () => {
    // (The area's road r15558, a bridge 165 m north of the table until it grew, 2026-12-14; a tree's crown hid it.)
    const b278 = json<{ roads: { id: string; bridge: boolean; pts: [number, number][] }[] }>(`${AREA}network.json`).roads.find(r => r.id === 'r15558')!;
    expect(b278.bridge).toBe(true);
    for (const [x, y] of b278.pts) expect(isInBox(box, x, y)).toBe(true);
    // (And 300 m of its road past it: the far ground's roads overlap a table 260 m in from its edge, farGround.ts.)
    for (const [x, y] of b278.pts) expect(box.y0 + box.h - y).toBeGreaterThan(300);
    const bin = readFileSync(`${AREA}${ID}/trees.bin`), trees = new Float32Array(bin.buffer, bin.byteOffset, bin.byteLength / 4);
    const [a, c] = [b278.pts[0]!, b278.pts[b278.pts.length - 1]!];
    for (let k = 0; k < trees.length; k += 6) {
      const t = Math.max(0, Math.min(1, ((trees[k]! - a[0]) * (c[0] - a[0]) + (trees[k + 1]! - a[1]) * (c[1] - a[1])) / ((c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2)));
      expect(Math.hypot(trees[k]! - (a[0] + (c[0] - a[0]) * t), trees[k + 1]! - (a[1] + (c[1] - a[1]) * t))).toBeGreaterThan(20);
    }
  });

  it('has the house of 2003 on the road cut in neither its picture nor its rules', () => {
    expect(config.notBuilt).toEqual([32302]);
    expect(AREA_SPECIALS[ID]?.notBuilt).toEqual(config.notBuilt);
    const structures = json<{ patches: Record<string, number[][]> }>(`${AREA}structures.json`).patches;
    expect(structures[ID]!.length).toBeGreaterThan(structures['patch-geisa']!.length);
    expect(structures[ID]!.some(s => s[4] === 32302)).toBe(false);
  });

  it("has its own houses and the camp's clearing open in its rules; every other table keeps the area's", () => {
    const houses = json<{ places: [number, number, number][]; tables: Area['tables'] }>(`${AREA}houses.json`);
    const area = makeArea(json<AreaFile>(`${AREA}ground.json`), gunzipSync(readFileSync(`${AREA}ground.bin`)), [], houses.places, {}, [], houses.tables);
    const own = tableGround(area, ID), first = tableGround(area, 'patch-geisa');
    expect(own.places.length).toBeGreaterThan(houses.places.length);
    expect(own.places.every(([x, y, k]) => isInBox(box, x, y) && k !== 32302)).toBe(true);
    // (The camp at Point Alpha: wood in the area's 30 m classes, open ground on this table, as its picture has it.)
    expect(area.classAt(-540, -3420)).toBe(LAND.forest);
    expect(own.classAt(-540, -3420)).toBe(LAND.grass);
    expect(first.places).toBe(houses.places);
    expect(first.classAt(-540, -3420)).toBe(LAND.forest);
  });
});
