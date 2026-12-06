// The houses' roofs over every building of the patch (src/render/houses): the owner's question, "roofs all the way to
// the ground", and the lead's rules after it.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

import { houseShapes } from '../../src/render/houses/houseShapes';
import type { Trim } from '../../src/render/houses/houseTypes';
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
  strips: ['wall_plaster', 'wall_halftimber', 'wall_roughcast_grey', 'roof_clay', 'roof_slate', 'roof_verge', 'plinth_stone', 'plinth_render', 'plinth_tar', 'eaves', 'roof_ridge', 'roof_felt', 'wall_barn_boards', 'wall_concrete_block', 'roof_corrugated', 'wall_planks_rough', 'wall_corrugated'].map(strip),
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

// The road's edge (edges.bin R − G, tenths of a metre), as the look page reads it, for the streets' sides.
const pw = JSON.parse(readFileSync(A + 'patch-geisa/patch.json', 'utf8')).weights as { n: number; step: number };
const eb = readFileSync(A + 'patch-geisa/edges.bin');
const road = (x: number, y: number) => {
  const i = Math.min(pw.n - 1, Math.max(0, Math.round((x - p.box.x0) / pw.step))), j = Math.min(pw.n - 1, Math.max(0, Math.round((y - p.box.y0) / pw.step))), k = 4 * (j * pw.n + i);
  return (eb[k]! - eb[k + 1]!) / 10;
};

test(`the roofs by rule (the owner: "a rule should be defined based on the buildings shape, size, surroundings"): each rule's count printed; every rule gives some houses; every dormer's ridge under the main one`, () => {
  const fp = footprintsIn(buffer('buildings.bin'), JSON.parse(readFileSync(A + 'buildings.json', 'utf8')), p.box, ground);
  const built = houseShapes(fp, TRIM, 1985, ground, road).built, counts: Record<string, number> = {};
  for (const b of built) for (const r of new Set(b.forms)) counts[r] = (counts[r] ?? 0) + 1;
  console.log(`roof rules over ${built.length} buildings (${built.filter(b => b.look === 'house').length} houses, ${built.filter(b => b.look === 'barn').length} barns):`);
  for (const [rule, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${rule}`);
  for (const rule of ['wall dormers: two storeys, eaves to the street', 'cross gable: detached, set back, 9-14 m', 'gable: barn or hall']) expect(counts[rule] ?? 0).toBeGreaterThan(0);
  expect(Math.max(...built.map(b => b.dormerOverRidge))).toBeLessThan(-0.3);
  // The rules of the first test hold with the new parts.
  expect(built.filter(b => (b.look === 'house' || b.look === 'barn') && (b.edge < 2.6 || b.roofOverWall > 1.5 + 1e-6)).length).toBe(0);
});
