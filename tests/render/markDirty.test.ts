/**
 * The marks' dirty ranges (a video game; src/render/marks/markUpload.ts): one layer sent frame after frame (more shapes,
 * fewer, moved, the camera moved, the same frame again) holds after each frame exactly what a fresh layer sent that frame
 * alone holds (the shapes', heads' and anchors' textures whole, the lists as far as the heads reach), and a frame the
 * same as the last sends nothing.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { expect, test } from 'vitest';
import { markLayer } from '../../src/render/marks/markLayer';

const box = { x0: -3200, y0: -3200, size: 6400 };

/** A camera at `at` looking at `to` (three's axes), on a `w` × `h` view. */
function camera(at: [number, number, number], to: [number, number, number], w: number, h: number): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(35, w / h, 2, 40000);
  c.position.set(...at);
  c.lookAt(...to);
  c.updateMatrixWorld();
  return c;
}

/** A frame of `n` rings of shapes, moved `dx` m (the ground's) and px (the screen's). */
function frame(layer: ReturnType<typeof markLayer>, n: number, dx: number): void {
  layer.begin();
  const g = layer.ground, s = layer.screen;
  for (let k = 0; k < n; k++) {
    const x = -1500 + k * 97 + dx, y = -800 + (k % 7) * 211;
    g.segment({ x, y }, { x: x + 300, y: y + 150 }, { rgb: '255,0,0', alpha: 0.5, width: 2 + (k % 3), casing: 1.5, vital: k % 2 === 0 });
    g.arc({ x, y }, 60 + k, 0.1, 0.6, { rgb: '0,200,40', width: 3, dash: [6, 4], glow: k % 4 ? 0 : 1 });
    g.disc({ x: x - 40, y }, 30, { rgb: '20,20,220', alpha: 0.3, pulse: true });
    g.fill([{ x, y }, { x: x + 90, y: y + 10 }, { x: x + 40, y: y + 120 }], { rgb: '120,40,200', alpha: 0.4, hatch: { spacing: 6, width: 1.5, slant: 30 } });
    const a = layer.anchorAt({ x, y, z: 320 });
    s.segment({ x: -20, y: 0 }, { x: 20, y: 0 }, { rgb: '255,255,0', width: 2 }, a);
    s.rect({ x: 100 + k * 13 + dx, y: 100 }, { x: 40, y: 12 }, 4, { rgb: '30,30,30', alpha: 0.8 });
    s.text({ x: 300 + dx, y: 300 + k * 20 }, `W${k}`, { face: 'stencil', px: 18, align: 'centre', ink: { rgb: '255,255,255', casing: 2 } });
  }
}

/** What the last pass reads of `layer`: the shapes, heads and anchors whole, the lists as far as the heads reach. */
function readOf(layer: ReturnType<typeof markLayer>) {
  const gpu = layer.gpu, heads = gpu.heads.image.data as Float32Array, list = gpu.list.image.data as Float32Array;
  let used = 0;
  for (let k = 0; k < heads.length; k += 4) used = Math.max(used, heads[k]! + heads[k + 1]!);
  return { shapes: [...(gpu.shapes.image.data as Float32Array)], heads: [...heads], anchors: [...(gpu.anchors.image.data as Float32Array)], list: [...list.subarray(0, used)] };
}

/** The frames sent one after another: rings, moved, camera, view size. */
const FRAMES: [number, number, [number, number, number], number, number][] = [
  [12, 0, [0, 1200, 0], 1280, 720],
  [20, 0, [0, 1200, 0], 1280, 720],
  [5, 30, [0, 1200, 0], 1280, 720],
  [5, 30, [0, 1200, 0], 1280, 720],
  [5, 30, [-1500, 600, 1500], 1366, 768],
  [16, 30, [-1500, 600, 1500], 1366, 768],
  [0, 0, [-1500, 600, 1500], 1366, 768],
  [9, -50, [0, 1200, 0], 1280, 720],
];

test('one layer frame after frame holds what a fresh layer holds for each frame', () => {
  const layer = markLayer(box);
  for (const [n, dx, at, w, h] of FRAMES) {
    frame(layer, n, dx);
    layer.end(camera(at, [0, 300, -1], w, h), w, h);
    const fresh = markLayer(box);
    frame(fresh, n, dx);
    fresh.end(camera(at, [0, 300, -1], w, h), w, h);
    expect(readOf(layer)).toEqual(readOf(fresh));
  }
});

test('a frame the same as the last sends nothing; a changed one sends', () => {
  const layer = markLayer(box), cam = camera([0, 1200, 0], [0, 300, -1], 1280, 720);
  frame(layer, 10, 0);
  layer.end(cam, 1280, 720);
  const versions = () => [layer.gpu.shapes.version, layer.gpu.heads.version, layer.gpu.list.version, layer.gpu.anchors.version];
  const after = versions();
  frame(layer, 10, 0);
  layer.end(cam, 1280, 720);
  expect(versions()).toEqual(after);
  frame(layer, 10, 5);
  layer.end(cam, 1280, 720);
  expect(versions().every((v, k) => v > after[k]!)).toBe(true);
});
