/**
 * The houses' shapes pinned (a video game's buildings): every building of Geisa's patch built near and far, on the
 * drawn ground and beside a stand-in street, and each output array's checksum compared with the numbers the shapes gave
 * before houseShapes.ts was split into its parts (code review R9): the split moved code only, so not one vertex, tint or
 * index may change.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

import { houseShapes } from '../../src/render/houses/houseShapes';
import type { Shapes, Trim } from '../../src/render/houses/houseTypes';
import { footprintsIn } from '../../src/render/houses/village';
import { patchBox, type BoxFile } from '../../src/area/patchBox';

const A = 'areas/pointalpha-1985/';
const buffer = (f: string) => { const b = readFileSync(A + f); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
const file = JSON.parse(readFileSync(A + 'patch-geisa/patch.json', 'utf8')) as { box: BoxFile; heights: { n: number; step: number } };
const p = { box: patchBox(file.box), heights: file.heights };
const h = buffer('patch-geisa/heights.bin'), n = p.heights.n;
/** The patch's drawn ground (bilinear). */
const ground = (x: number, y: number) => {
  const gx = Math.min(n - 1.001, Math.max(0, (x - p.box.x0) / p.heights.step)), gy = Math.min(n - 1.001, Math.max(0, (y - p.box.y0) / p.heights.step));
  const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * n + i;
  return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - v) + (h[k + n]! * (1 - u) + h[k + n + 1]! * u) * v;
};
/** A stand-in street grid every 90 m: the distance to its nearest line, m (so the street sides and their rules show). */
const roadAt = (x: number, y: number) => Math.min(Math.abs(((x % 90) + 90) % 90 - 45), Math.abs(((y % 90) + 90) % 90 - 45));
const strip = (name: string) => ({ name, u0: 0, u1: 1, v0: 0, v1: 0.1, heightMetres: 3, tileWidthMetres: 30, tintable: false });
const TRIM: Trim = {
  strips: ['wall_plaster', 'wall_halftimber', 'wall_roughcast_grey', 'roof_clay', 'roof_slate', 'roof_verge', 'plinth_stone', 'plinth_render', 'plinth_tar', 'eaves', 'roof_ridge', 'roof_felt', 'wall_barn_boards', 'wall_concrete_block', 'roof_corrugated', 'wall_planks_rough', 'wall_corrugated'].map(strip),
  openings: ['window_shutters', 'window_wide', 'window_small', 'door_front', 'door_barn', 'door_shed', 'door_garage_metal', 'window_stable', 'vent_barn'].map(name => ({ name, u0: 0, u1: 0.1, v0: 0.5, v1: 0.6, widthMetres: 1.2, heightMetres: 1.3 })),
  tints: { wall_plaster: { baseMean: [226, 220, 206], palette: [[228, 186, 172], [210, 200, 180]], weights: [2, 1] }, roof_clay: { baseMean: [150, 70, 50], palette: [[160, 80, 60], [130, 60, 45]] } },
};

/** FNV-1a over a typed array's bytes, as hex. */
function checksum(a: ArrayBufferView): string {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let x = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) x = Math.imul(x ^ b[i]!, 0x01000193) >>> 0;
  return x.toString(16);
}
/** FNV-1a over a value's JSON. */
const jsonSum = (v: unknown) => checksum(new TextEncoder().encode(JSON.stringify(v)));

/** Every output of the shapes, checksummed. */
function sums(s: Shapes): Record<string, string> {
  return {
    position: checksum(s.position), normal: checksum(s.normal), tangent: checksum(s.tangent), rect: checksum(s.rect), tile: checksum(s.tile),
    tint: checksum(s.tint), info: checksum(s.info), size: checksum(s.size), index: checksum(s.index),
    chimneys: jsonSum(s.chimneys), counts: jsonSum(s.counts), built: jsonSum(s.built), feet: jsonSum(s.feet),
  };
}

test('every building of the patch comes out as it did before the split, near and far', () => {
  const fp = footprintsIn(buffer('buildings.bin'), JSON.parse(readFileSync(A + 'buildings.json', 'utf8')), p.box, ground);
  const near = sums(houseShapes(fp, TRIM, 1985, ground, roadAt)), far = sums(houseShapes(fp, TRIM, 1985, ground, roadAt, 'far'));
  const bare = sums(houseShapes(fp.slice(0, 200), TRIM, 1986));
  expect({ near, far, bare }).toEqual(PINNED);
});

/** The checksums before the split (main 369b6d72's houseShapes.ts). */
const PINNED = {
  near: { built: '1c616c3b', chimneys: '471593b9', counts: '348a9879', feet: 'f6d08581', index: 'c8b4413', info: '894db3e4', normal: '443f6ce4', position: '2d0dcea8', rect: '7dbb74f1', size: 'e4d3ad55', tangent: 'a5d35f2', tile: 'cc73af94', tint: 'efacd60' },
  far: { built: '1c616c3b', chimneys: '471593b9', counts: '348a9879', feet: 'f6d08581', index: 'a693353c', info: 'a15e398', normal: '593eca88', position: 'ec4c5fe0', rect: '7025809a', size: '906b3c25', tangent: 'e4084ef4', tile: '84143dff', tint: 'a607fe2c' },
  bare: { built: 'caf39f34', chimneys: '5c94719d', counts: '5782b248', feet: '337a665b', index: 'aa71d5ca', info: 'd151cbec', normal: '10599ca7', position: '7bdb61c2', rect: 'aa5c4355', size: 'a103f3dd', tangent: '7f3a7840', tile: 'eeee3160', tint: 'c95a58be' },
};
