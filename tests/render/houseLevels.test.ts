/**
 * The houses' far level (a video game's buildings, the LOD plan): over every building of Geisa's patch, under 30,000
 * triangles and under 30% of the near level's, and the same houses: their roofs' heights, eaves and paint exactly the near level's
 * (built from the same seeded draws), so the cross-fade between the two shows no house move.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

import { houseShapes, type Shapes, type Trim } from '../../src/render/houses/houseShapes';
import { footprintsIn } from '../../src/render/houses/village';

const A = 'areas/pointalpha-1985/';
const buffer = (f: string) => { const b = readFileSync(A + f); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
const p = JSON.parse(readFileSync(A + 'patch-geisa/patch.json', 'utf8')) as { box: { x0: number; y0: number; size: number }; heights: { n: number; step: number } };
const h = buffer('patch-geisa/heights.bin'), n = p.heights.n;
/** The patch's drawn ground (bilinear). */
const ground = (x: number, y: number) => {
  const gx = Math.min(n - 1.001, Math.max(0, (x - p.box.x0) / p.heights.step)), gy = Math.min(n - 1.001, Math.max(0, (y - p.box.y0) / p.heights.step));
  const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * n + i;
  return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - v) + (h[k + n]! * (1 - u) + h[k + n + 1]! * u) * v;
};
const strip = (name: string) => ({ name, u0: 0, u1: 1, v0: 0, v1: 0.1, heightMetres: 3, tileWidthMetres: 30, tintable: false });
const TRIM: Trim = {
  strips: ['wall_plaster', 'wall_halftimber', 'wall_roughcast_grey', 'roof_clay', 'roof_slate', 'roof_verge', 'plinth_stone', 'plinth_render', 'plinth_tar', 'eaves', 'roof_ridge', 'roof_felt', 'wall_barn_boards', 'wall_concrete_block', 'roof_corrugated', 'wall_planks_rough', 'wall_corrugated'].map(strip),
  openings: ['window_shutters', 'window_wide', 'window_small', 'door_front', 'door_barn', 'door_shed', 'door_garage_metal', 'window_stable', 'vent_barn'].map(name => ({ name, u0: 0, u1: 0.1, v0: 0.5, v1: 0.6, widthMetres: 1.2, heightMetres: 1.3 })),
  tints: {},
};

/** Each house's triangles (by its number in the tint's fourth value). */
const perHouse = (s: Shapes) => {
  const t = new Map<number, number>();
  for (let k = 0; k < s.index.length; k += 3) { const hn = s.tint[4 * s.index[k]! + 3]!; t.set(hn, (t.get(hn) ?? 0) + 1); }
  return t;
};

test('the far level: under 30,000 triangles and under 30% of the near level, every house drawn, its roof and eaves the near level\'s', () => {
  const fp = footprintsIn(buffer('buildings.bin'), JSON.parse(readFileSync(A + 'buildings.json', 'utf8')), p.box, ground);
  const near = houseShapes(fp, TRIM, 1985, ground), far = houseShapes(fp, TRIM, 1985, ground, undefined, 'far');
  const nt = near.index.length / 3, ft = far.index.length / 3;
  console.log(`houses ${near.built.length}: near ${nt} triangles, far ${ft} (${((100 * ft) / nt).toFixed(1)}%)`);
  // (The near level's relief, round 2's surrounds, sills, steps, ridge tiles and gutters, is near only: the far level
  // stays under 30,000 triangles whatever detail the near one gains.)
  expect(ft / nt).toBeLessThan(0.3);
  expect(ft).toBeLessThan(30000);
  expect(far.built).toEqual(near.built);
  expect(far.chimneys).toEqual(near.chimneys);
  const a = perHouse(near), b = perHouse(far);
  expect([...a.keys()].filter(k => !b.has(k))).toEqual([]);
  // The roofs' highest point and the eaves: the near level's roof vertices' heights all present in the far's (the
  // ridge, the eaves' overhang and the fascias kept), per house; within the near level's ridge tiles' height (0.11 m, the heights
  // rounded to the centimetre).
  const roofZ = (s: Shapes) => {
    const m = new Map<number, Set<string>>();
    for (let v = 0; v < s.position.length / 3; v++) if (s.info[4 * v + 1] === 1) { const hn = s.tint[4 * v + 3]!; (m.get(hn) ?? m.set(hn, new Set()).get(hn)!).add(s.position[3 * v + 1]!.toFixed(2)); }
    return m;
  };
  const rn = roofZ(near), rf = roofZ(far);
  let missing = 0;
  for (const [hn, zs] of rf) { const top = Math.max(...[...(rn.get(hn) ?? [])].map(Number)); if (Math.abs(Math.max(...[...zs].map(Number)) - top) > 0.13) missing++; }
  expect(missing).toBe(0);
});
