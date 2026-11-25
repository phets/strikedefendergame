// The houses' roofs over every building of the patch (src/render/houses): the owner's question, "roofs all the way to
// the ground", and the lead's rules after it.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

import { houseShapes, type Trim } from '../../src/render/houses/houseShapes';
import { footprintsIn } from '../../src/render/houses/village';

const A = 'areas/pointalpha-1985/';
const buffer = (f: string) => { const b = readFileSync(A + f); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
const p = JSON.parse(readFileSync(A + 'patch-geisa/patch.json', 'utf8')) as { box: { x0: number; y0: number; size: number }; heights: { n: number; step: number } };
const h = buffer('patch-geisa/heights.bin'), n = p.heights.n;
const ground = (x: number, y: number) => {
  const gx = Math.min(n - 1.001, Math.max(0, (x - p.box.x0) / p.heights.step)), gy = Math.min(n - 1.001, Math.max(0, (y - p.box.y0) / p.heights.step));
  const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * n + i;
  return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - v) + (h[k + n]! * (1 - u) + h[k + n + 1]! * u) * v;
};
const strip = (name: string) => ({ name, u0: 0, u1: 1, v0: 0, v1: 0.1, heightMetres: 3, tileWidthMetres: 30, tintable: false });
const TRIM: Trim = {
  strips: ['wall_plaster', 'wall_halftimber', 'wall_roughcast_grey', 'roof_clay', 'roof_slate', 'plinth', 'eaves', 'roof_ridge', 'roof_felt', 'wall_barn_boards', 'wall_concrete_block', 'roof_corrugated', 'wall_planks_rough', 'wall_corrugated'].map(strip),
  openings: ['window_shutters', 'window_wide', 'window_small', 'door_front', 'door_barn', 'door_shed', 'door_garage_metal', 'window_stable', 'vent_barn'].map(name => ({ name, u0: 0, u1: 0.1, v0: 0.5, v1: 0.6, widthMetres: 1.2, heightMetres: 1.3 })),
  tints: {},
};

test('every house and barn of the patch: its eaves a full storey over the highest ground under it, its roof no taller than 1.5 × its walls; the old town two storeys', () => {
  const fp = footprintsIn(buffer('buildings.bin'), JSON.parse(readFileSync(A + 'buildings.json', 'utf8')), p.box, ground);
  const built = houseShapes(fp, TRIM).built, homes = built.filter(b => b.look === 'house' || b.look === 'barn');
  expect(homes.length).toBeGreaterThan(1000);
  const low = homes.filter(b => b.edge < 2.6), tall = homes.filter(b => b.roofOverWall > 1.5 + 1e-6);
  expect(low.length).toBe(0);
  expect(tall.length).toBe(0);
  const old = built.filter(b => b.oldTown && b.look === 'house');
  expect(old.filter(b => b.storeys >= 2).length / old.length).toBeGreaterThan(0.8);
});
