/**
 * The video game's tests: the debris thrown by a hit (src/render/units/debris.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { createDebris } from '../src/render/units/debris';
import { onNearMiss } from '../src/render/nearMiss';
import type { WreckParts } from '../src/render/units/wreckParts';
import type { UnitPose } from '../src/contract/snapshot';

// A video game: the debris thrown by kills, and its guard for a restart (game time going back) and a pause.
const unit = (id: string, health: number) => ({ id, type: 't72', side: 'theirs', x: 0, y: 0, z: 0, heading: 0, turret: 0, gun: 0, speed: 0, number: 1, health, body: 7 }) as unknown as UnitPose;
const pieces = (scene: THREE.Scene) => scene.children.reduce((n, o) => n + ((o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 0), 0);
const looking = () => { const c = new THREE.PerspectiveCamera(35, 16 / 9, 2, 40000); c.position.set(0, 600, 600); c.lookAt(0, 0, 0); c.updateMatrixWorld(); return c; };

describe('the debris', () => {
  it('throws on a kill, and again on a second run whose vehicle has the same id', () => {
    const scene = new THREE.Scene(), d = createDebris(scene, () => 0), cam = looking();
    d.update([], [unit('v1', 1)], 10, cam);
    d.update([], [unit('v1', 0)], 10.1, cam);
    d.update([], [unit('v1', 0)], 10.2, cam);
    expect(pieces(scene)).toBeGreaterThan(5);
    // A restart: the clock back to 0, the same vehicle alive, then knocked out again.
    d.update([], [unit('v1', 1)], 0, cam);
    expect(pieces(scene)).toBe(0);
    d.update([], [unit('v1', 0)], 0.1, cam);
    d.update([], [unit('v1', 0)], 0.2, cam);
    expect(pieces(scene)).toBeGreaterThan(5);
  });
  it('throws no near miss while paused, nor when near misses are off', async () => {
    const off = new THREE.Scene(), d0 = createDebris(off, () => 0, false, stubParts), scene = new THREE.Scene(), d = createDebris(scene, () => 0, true, stubParts), cam = looking(), heard: number[] = [], stop = onNearMiss(e => heard.push(e.passAt));
    await d.ready;
    d.update([], [unit('v1', 1)], 5, cam, true);
    d.update([], [unit('v1', 0)], 5, cam, true);
    expect(heard).toHaveLength(0);
    d0.update([], [unit('v3', 1)], 5.1, cam);
    d0.update([], [unit('v3', 0)], 5.2, cam);
    expect(heard).toHaveLength(0);
    d.update([], [unit('v2', 1)], 5.1, cam);
    d.update([], [unit('v2', 0)], 5.2, cam);
    stop();
    expect(heard).toHaveLength(1);
  });
  it('throws no near miss without its wreck parts', async () => {
    const scene = new THREE.Scene(), d = createDebris(scene, () => 0, true, () => Promise.resolve(null)), cam = looking(), heard: number[] = [], stop = onNearMiss(e => heard.push(e.passAt));
    await d.ready;
    d.update([], [unit('v4', 1)], 5.1, cam);
    d.update([], [unit('v4', 0)], 5.2, cam);
    stop();
    expect(heard).toHaveLength(0);
  });
  it("throws a heavy shell's clods near its crater and has them settled away within ten seconds", () => {
    // (Thrown far and kept long, a battery's salvos strewed the fields with black chips, 2026-12-10.)
    const scene = new THREE.Scene(), d = createDebris(scene, () => 0), cam = looking();
    const hit = { x: 0, y: 0, z: 0, t: 10, radius: 40 };
    let most = 0;
    for (let t = 10; t <= 20; t += 0.1) { d.update([hit], [], t, cam); most = Math.max(most, pieces(scene)); }
    expect(most).toBeGreaterThan(0);
    expect(pieces(scene)).toBe(0);
  });
});

/** Wreck parts standing in for the packed file's (no GPU loader in the tests). */
function stubParts(): Promise<WreckParts> {
  const size = [1.6, 0.4, 1.1];
  return Promise.resolve({ show() {}, hide() {}, sizes: { plate: size, wheel: size, hatch: size }, dispose() {} });
}
