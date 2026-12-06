/**
 * The battle view's parts taken out of lookView.ts (a video game; src/render/look/view/): the renderer settings' swap
 * between the sand table and the battle, and the camera rig's placing, picking and projecting.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { rendererSettings } from '../../src/render/look/view/rendererSettings';
import { createBattleCameraRig } from '../../src/render/look/view/cameraRig';

/** A renderer stand-in with the four settings the swap moves. */
const fakeRenderer = (shadows: boolean, exposure: number) => ({ shadowMap: { enabled: shadows }, toneMapping: THREE.NoToneMapping, toneMappingExposure: exposure, outputColorSpace: 'srgb' }) as unknown as THREE.WebGPURenderer;

describe('the renderer settings swap', () => {
  it('keeps the host screen\'s settings on the renderer while a view builds behind it', async () => {
    const r = fakeRenderer(false, 1), swap = rendererSettings(r, true);
    // The view's own set while it builds, then kept aside.
    r.shadowMap.enabled = true; r.toneMappingExposure = 0.8;
    swap.built();
    expect([r.shadowMap.enabled, r.toneMappingExposure]).toEqual([false, 1]);
    // Its own work runs with its own settings, the host's back after.
    const seen = await swap.asOwn(async () => [r.shadowMap.enabled, r.toneMappingExposure]);
    expect(seen).toEqual([true, 0.8]);
    expect([r.shadowMap.enabled, r.toneMappingExposure]).toEqual([false, 1]);
    expect(swap.hasTaken()).toBe(false);
    // Taken at the battle's first frame: its own for good.
    swap.take();
    expect([r.shadowMap.enabled, r.toneMappingExposure]).toEqual([true, 0.8]);
    expect(swap.hasTaken()).toBe(true);
    expect(swap.mine()?.exposure).toBe(0.8);
  });
  it('waits for the host with the host\'s settings on, its own put back after', async () => {
    const r = fakeRenderer(false, 1), swap = rendererSettings(r, true);
    r.toneMappingExposure = 0.8;
    let during = 0;
    await swap.asHost(async () => { during = r.toneMappingExposure; });
    expect(during).toBe(1);
    expect(r.toneMappingExposure).toBe(0.8);
  });
  it('runs a view\'s work as it is when it is not behind another screen', async () => {
    const r = fakeRenderer(true, 0.8), swap = rendererSettings(r, false);
    expect(await swap.asOwn(async () => r.toneMappingExposure)).toBe(0.8);
    expect(swap.mine()).toBeNull();
  });
});

describe('the camera rig', () => {
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) as DOMRect } as HTMLCanvasElement;
  const flat = () => 100;
  it('places the camera over the ground and picks the ground point under the screen\'s middle', () => {
    const cam = new THREE.PerspectiveCamera(35, 800 / 600, 2, 40000), rig = createBattleCameraRig(canvas, cam, flat);
    const state = { at: { x: 500, y: 300 }, az: 0.3, el: 0.8, dist: 1000 };
    rig.place(state);
    expect(cam.position.y).toBeCloseTo(100 + Math.sin(0.8) * 1000, 6);
    // (The measures read the frame on the screen: the frame sent, then shown.)
    rig.sending(); rig.shown();
    const hit = rig.pick(400, 300)!;
    expect(hit.x).toBeCloseTo(500, 0);
    expect(hit.y).toBeCloseTo(300, 0);
    expect(hit.z).toBe(100);
    const p = rig.project({ x: 500, y: 300, z: 100 });
    expect(p.x).toBeCloseTo(400, 3);
    expect(p.y).toBeCloseTo(300, 3);
    expect(p.isVisible).toBe(true);
  });
  it('keeps the camera at least 20 m over the ground under it', () => {
    const cam = new THREE.PerspectiveCamera(35, 4 / 3, 2, 40000), rig = createBattleCameraRig(canvas, cam, flat);
    rig.place({ at: { x: 0, y: 0 }, az: 0, el: 0, dist: 500 });
    expect(cam.position.y).toBe(120);
  });
});
