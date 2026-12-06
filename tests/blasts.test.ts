/**
 * The video game's tests: the blasts as drawn (src/render/units/explosions/).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { BLAST_S, createBlasts, fireLight, type BlastSheets } from '../src/render/units/explosions/blasts';
import { COLUMN, FIRES_S } from '../src/render/units/explosions/blastLayers';
import { glowOf, MAX_FX, createParticleLayer, type ParticleSpec } from '../src/render/units/explosions/gpuFx';
import { vec3, vec4, float } from 'three/tsl';

/** Blank sheets (the tests draw nothing). */
const sheets = (): BlastSheets => ({ fire: new THREE.DataTexture(new Uint8Array(4), 1, 1), smoke: new THREE.DataTexture(new Uint8Array(4), 1, 1), flame: new THREE.DataTexture(new Uint8Array(4), 1, 1) });
const camera = () => { const c = new THREE.PerspectiveCamera(30, 16 / 9, 1, 5000); c.position.set(0, 700, 300); c.lookAt(0, 0, 0); c.updateMatrixWorld(); return c; };

describe('the blasts (the video game\'s explosion VFX)', () => {
  it('keeps a blast as long as its column lives', () => {
    expect(BLAST_S).toBeGreaterThanOrEqual(COLUMN.s + COLUMN.life);
    expect(BLAST_S).toBeGreaterThan(FIRES_S);
  });

  it('lights the ground brightest at once, then by the ground fires, then not at all', () => {
    expect(fireLight(0, 0)).toBeGreaterThan(0.8);
    expect(fireLight(5, 1)).toBeGreaterThan(0);
    expect(fireLight(5, 1)).toBeLessThan(0.3);
    expect(fireLight(FIRES_S + 1, 1)).toBe(0);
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
    for (let k = 0; k < 3; k++) fx.add({ x: k * 100, y: 0, z: 0, t: 0.5, seed: 0.3, width: 70 }, cam);
    fx.end();
    const particles = fx.meshes.filter(m => (m.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry);
    expect(particles.length).toBeGreaterThan(8);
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
});
