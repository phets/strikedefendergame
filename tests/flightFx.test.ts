/**
 * The video game's tests: the aircraft's flight effects (src/render/units/flightFx.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { createFlightFx } from '../src/render/units/flightFx';
import type { Snapshot } from '../src/contract/snapshot';

/** A streak's matrix as flightFx made it before 2026-11-30 (Vector3s and makeBasis): the numbers must not change. */
function oldStreak(p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number }, w: number, eye: THREE.Vector3): number[] {
  const a = new THREE.Vector3(p.x, p.z, -p.y), b = new THREE.Vector3(q.x, q.z, -q.y), dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  dir.divideScalar(len);
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), toEye = new THREE.Vector3().subVectors(eye, mid).normalize();
  const side = new THREE.Vector3().crossVectors(dir, toEye).normalize(), n = new THREE.Vector3().crossVectors(side, dir);
  return [...new Float32Array(new THREE.Matrix4().makeBasis(side.multiplyScalar(w), dir.multiplyScalar(len), n).setPosition(mid).elements)];
}

describe('flightFx', () => {
  it('lays a gun\'s tracer streaks with the same matrices as before', () => {
    const scene = new THREE.Scene(), fx = createFlightFx(scene, () => 0), camera = new THREE.PerspectiveCamera(40, 1.6, 1, 1e5);
    camera.position.set(300, 900, 400);
    const gun = { from: { x: 10, y: 20, z: 5 }, to: { x: 900, y: -300, z: 400 } };
    const s = { clock: { time: 12.25 }, missiles: [], aircraft: [], aaGuns: [gun], aaMissiles: [] } as unknown as Snapshot;
    const perPx = () => 0.01;
    fx.update(s, camera, perPx);
    const bright = scene.children.filter(o => (o as THREE.InstancedMesh).isInstancedMesh)[1] as THREE.InstancedMesh;
    expect(bright.count).toBe(7);
    // (The first streak: the tracer's first part along the line at the clock's phase, PX.tracer px wide at 0.01 m a px.)
    const len = Math.hypot(890, -320, 395), part = Math.min(1, 45 / len), f0 = (12.25 * 1.4) % 1, f1 = Math.min(1, f0 + part);
    const at = (f: number) => ({ x: 10 + 890 * f, y: 20 - 320 * f, z: 5 + 395 * f });
    expect([...bright.instanceMatrix.array.subarray(0, 16)]).toEqual(oldStreak(at(f0), at(f1), Math.max(0.6, 3.5 * 0.01), camera.position));
  });
});
