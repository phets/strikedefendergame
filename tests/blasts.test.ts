/**
 * The video game's tests: the blasts as drawn (src/render/units/explosions/).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { BLAST_S, createBlasts, fireLight, type BlastSheets } from '../src/render/units/explosions/blasts';
import { COLUMN, DIRT_LIFE } from '../src/render/units/explosions/blastLayers';
import { DIRT, dirtCell } from '../src/render/units/explosions/dirtAtlas';
import { dirtAtlasPixels } from '../src/render/units/explosions/dirtPixels';
import { glowOf, MAX_FX, createParticleLayer, type ParticleSpec } from '../src/render/units/explosions/gpuFx';
import { vec3, vec4, float } from 'three/tsl';

/** Blank sheets (the tests draw nothing). */
const sheets = (): BlastSheets => ({ fire: new THREE.DataTexture(new Uint8Array(4), 1, 1), smoke: new THREE.DataTexture(new Uint8Array(4), 1, 1), flame: new THREE.DataTexture(new Uint8Array(4), 1, 1), dirt: new THREE.DataTexture(new Uint8Array(4), 1, 1) });
const camera = () => { const c = new THREE.PerspectiveCamera(30, 16 / 9, 1, 5000); c.position.set(0, 700, 300); c.lookAt(0, 0, 0); c.updateMatrixWorld(); return c; };

describe('the blasts (the video game\'s explosion VFX)', () => {
  it('keeps a blast as long as its column lives', () => {
    expect(BLAST_S).toBeGreaterThanOrEqual(COLUMN.s + COLUMN.life);
  });

  it('lights the ground brightest at once, then for under two seconds, then not at all', () => {
    expect(fireLight(0)).toBeGreaterThan(0.8);
    expect(fireLight(1)).toBeGreaterThan(0);
    expect(fireLight(1.5)).toBe(0);
  });

  it('gives each layer only the blasts still in its life, and one unseen effect when none', () => {
    const scene = new THREE.Scene();
    const spec: ParticleSpec = { count: 3, lifeS: 2, vertex: ({ origin }) => ({ at: origin, size: float(1), life: float(0), data: vec4(0) }), fragment: () => ({ rgb: vec3(0), a: float(0) }) };
    const L = createParticleLayer(scene, spec), geo = L.mesh.geometry as THREE.InstancedBufferGeometry;
    const spot = (t: number) => ({ x: 0, y: 0, z: 0, t, seed: 0.5, scale: 40, sparks: 1 });
    L.place([spot(9), spot(8.5), spot(5)], 10);
    expect(geo.instanceCount).toBe(2);
    L.place([], 10);
    expect(geo.instanceCount).toBe(1);
    L.place(Array.from({ length: MAX_FX + 20 }, () => spot(10)), 10);
    expect(geo.instanceCount).toBe(MAX_FX);
    // (Only the first `count` of a reused list.)
    L.place([spot(10), spot(10), spot(10)], 10, 1);
    expect(geo.instanceCount).toBe(1);
  });

  it('draws every blast added in a frame on every layer, and thins or hides layers by level', () => {
    const scene = new THREE.Scene(), fx = createBlasts(scene, () => 0, sheets()), cam = camera();
    fx.begin(1, cam, 768);
    for (let k = 0; k < 3; k++) fx.add({ x: k * 100, y: 0, z: 0, t: 0.8, seed: 0.3, width: 70 }, cam);
    fx.end();
    const particles = fx.meshes.filter(m => (m.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry);
    expect(particles.length).toBeGreaterThan(6);
    for (const m of particles) expect((m.geometry as THREE.InstancedBufferGeometry).instanceCount).toBe(3);
    fx.setLevel('least');
    expect(particles.filter(m => m.visible).length).toBeLessThan(particles.length);
    expect(particles.filter(m => m.visible).length).toBeGreaterThan(2);
    fx.setLevel('full');
    expect(particles.every(m => m.visible)).toBe(true);
    fx.dispose();
  });

  it('gives every layer a glare light (fire) or a cover (smoke), so smoke hides the glare behind it', () => {
    const scene = new THREE.Scene(), fx = createBlasts(scene, () => 0, sheets());
    for (const m of fx.meshes) expect(glowOf.has(m.material as THREE.Material) || (m.material as THREE.Material).blendSrc === THREE.DstColorFactor).toBe(true);
    fx.dispose();
  });

  it('keeps the explosion bench out of the build (a dev-only dynamic import)', () => {
    // (Built with the battle's layers: src/render/look/view/battleLayers.ts.)
    const layers = readFileSync('src/render/look/view/battleLayers.ts', 'utf8');
    expect(layers).not.toMatch(/^import .*fxlab/m);
    expect(layers).toMatch(/import\.meta\.env\.DEV && .*await import\('\.\.\/\.\.\/\.\.\/dev\/fxlab\/bench'\)/);
  });
  it('draws the dirt atlas the same every load: distinct clumps, each clear of the rim of its cell', () => {
    const px = dirtAtlasPixels(), W = DIRT.cell * DIRT.cols;
    expect(dirtAtlasPixels()).toEqual(px);
    const alpha = (v: number, i: number, j: number) => px[(((Math.floor(v / DIRT.cols) * DIRT.cell + j) * W) + (v % DIRT.cols) * DIRT.cell + i) * 4 + 3]!;
    const covers: number[][] = [];
    for (let v = 0; v < DIRT.n; v++) {
      const cells: number[] = [];
      for (let j = 0; j < DIRT.cell; j += 4) for (let i = 0; i < DIRT.cell; i += 4) cells.push(alpha(v, i, j));
      // (Nothing on its rim, so the mipmaps do not bleed; covering a fair share of the cell.)
      for (let k = 0; k < DIRT.cell; k++) expect(alpha(v, k, 0) + alpha(v, 0, k) + alpha(v, k, DIRT.cell - 1) + alpha(v, DIRT.cell - 1, k)).toBe(0);
      const share = cells.filter(a => a > 64).length / cells.length;
      expect(share).toBeGreaterThan(0.06);
      expect(share).toBeLessThan(0.6);
      covers.push(cells);
    }
    // (Every two shapes differ in a good share of the cell: not one sprite stamped over and over.)
    for (let a = 0; a < DIRT.n; a++) for (let b = a + 1; b < DIRT.n; b++) {
      const differ = covers[a]!.filter((x, k) => Math.abs(x - covers[b]![k]!) > 64).length / covers[a]!.length;
      expect(differ).toBeGreaterThan(0.04);
    }
  });

  it('reads each dirt shape from its own cell, even a hair off its whole number (as a varying brings it)', () => {
    for (let v = 0; v < DIRT.n; v++) {
      const own = { column: v % DIRT.cols, row: Math.floor(v / DIRT.cols) };
      for (const e of [0, 2.4e-7, -2.4e-7, 1e-4, -1e-4]) expect(dirtCell(v + e)).toEqual(own);
    }
  });

  it('keeps the dirt a quick burst that settles: gone within about two seconds of its birth or landing', () => {
    expect(DIRT_LIFE.skirt[1]).toBeLessThanOrEqual(2.5);
    expect(DIRT_LIFE.landing[1]).toBeLessThanOrEqual(2);
    expect(DIRT_LIFE.skirt[0]).toBeLessThan(DIRT_LIFE.skirt[1]);
    expect(DIRT_LIFE.landing[0]).toBeLessThan(DIRT_LIFE.landing[1]);
    // (The skirt fed for its longest life after its latest birth, 0.3 s: none cut off while still showing.)
    expect(DIRT_LIFE.skirtFeedS).toBeGreaterThanOrEqual(DIRT_LIFE.skirt[1] + 0.3);
  });
});
