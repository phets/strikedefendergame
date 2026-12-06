/**
 * The marks layer pinned (a video game; src/render/marks/markLayer.ts): a frame of every kind of shape, ground and
 * screen, anchored and not, dashed, hatched, roofs, a dome and text, sent for two cameras and view sizes; each texture
 * the last pass reads checksummed, and the presses' answers, compared with what the layer gave before markLayer.ts was
 * split into its binning, upload and pick (code review R12): the split moved code only.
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

/** FNV-1a over a typed array's bytes, as hex. */
function checksum(a: ArrayBufferView): string {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let x = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) x = Math.imul(x ^ b[i]!, 0x01000193) >>> 0;
  return x.toString(16);
}

/** One frame of every kind of shape. */
function frame(layer: ReturnType<typeof markLayer>): void {
  layer.begin();
  const g = layer.ground, s = layer.screen;
  g.segment({ x: -200, y: 100 }, { x: 300, y: 250 }, { rgb: '255,0,0', alpha: 0.5, width: 2, casing: 1.5, under: 0.6, vital: true, id: 'seg' });
  g.arc({ x: 120, y: -80 }, 90, 0.1, 0.6, { rgb: '0,200,40', width: 3, dash: [6, 4], glow: 1, id: 'arc' });
  g.disc({ x: -400, y: -300 }, 40, { rgb: '20,20,220', alpha: 0.3, pulse: true, id: 'disc' });
  g.quad({ x: 0, y: 0 }, { x: 150, y: 400 }, { x: 600, y: 50 }, { rgb: '200,200,0', width: 4, metres: 12, id: 'quad' });
  g.polyline([{ x: -800, y: 0 }, { x: -500, y: 120 }, { x: -260, y: -40 }, { x: 40, y: -600 }], { rgb: '255,255,255', width: 2, alpha: 1, fadeTo: 0.2, dash: [10, 5], id: 'line' });
  g.fill([{ x: 500, y: 500 }, { x: 700, y: 520 }, { x: 600, y: 700 }, { x: 600, y: 700 }, { x: 700, y: 520 }, { x: 800, y: 760 }], { rgb: '120,40,200', alpha: 0.4, hatch: { spacing: 6, width: 1.5, slant: 30 }, id: 'band' });
  g.roof([1000, 1000, 1020, 1004, 1016, 1024, 996, 1020], 9, { rgb: '255,128,0', width: 2, keep: true, id: 'roof' });
  const a = layer.anchorAt({ x: 100, y: 200, z: 320 }), b = layer.anchorAt({ x: -900, y: 900, z: 310 });
  s.segment({ x: -20, y: 0 }, { x: 20, y: 0 }, { rgb: '255,255,0', width: 2, id: 'tick' }, a);
  s.arc({ x: 0, y: 0 }, 14, 0, 0.75, { rgb: '0,255,255', width: 2 }, a);
  s.disc({ x: 640, y: 360 }, 6, { rgb: '255,0,255' });
  s.triangle({ x: 0, y: -10 }, { x: 8, y: 6 }, { x: -8, y: 6 }, { rgb: '255,255,255', id: 'tri' }, b);
  s.rect({ x: 200, y: 100 }, { x: 40, y: 12 }, 4, { rgb: '30,30,30', alpha: 0.8, id: 'card' });
  s.rect({ x: 200, y: 140 }, { x: 40, y: 12 }, 4, { rgb: '30,30,30', width: 1.5 });
  s.quad({ x: 10, y: 10 }, { x: 60, y: 90 }, { x: 140, y: 20 }, { rgb: '90,90,255', width: 3 }, b);
  s.polyline([{ x: 900, y: 600 }, { x: 960, y: 640 }, { x: 1010, y: 600 }], { rgb: '255,90,90', width: 2, id: 'zig' });
  s.polygon([{ x: 1100, y: 100 }, { x: 1180, y: 110 }, { x: 1190, y: 170 }, { x: 1120, y: 190 }], { rgb: '0,0,0', alpha: 0.5 });
  s.dome({ x: 400, y: 600 }, 30, 18, { rgb: '200,255,200', width: 2 });
  s.text({ x: 300, y: 300 }, 'GEISA 1985', { face: 'stencil', px: 18, align: 'centre', ink: { rgb: '255,255,255', casing: 2 } });
  s.glyph({ x: 330, y: 340 }, '!', { px: 24, ink: { rgb: '255,0,0', hollow: 2 } });
}

/** The frame sent for `cam` on a `w` × `h` view: the textures' checksums and the presses' answers. */
function sentFor(cam: THREE.PerspectiveCamera, w: number, h: number) {
  const layer = markLayer(box);
  frame(layer);
  layer.end(cam, w, h);
  const gpu = layer.gpu, img = (t: THREE.DataTexture) => checksum(t.image.data as ArrayBufferView);
  const picks = [[640, 360], [200, 100], [960, 640], [0, 0]].map(([x, y]) => layer.pick({ x: x!, y: y! }, null, 1));
  const ground = [[-50, 140], [120, 10], [-400, -300], [700, 600], [1008, 1012], [3000, 3000]].map(([x, y]) => layer.pick({ x: 5000, y: 5000 }, { x: x!, y: y! }, 2, 8));
  return { shapes: img(gpu.shapes), heads: img(gpu.heads), list: img(gpu.list), anchors: img(gpu.anchors), picks, ground };
}

test('a frame of every kind of shape is sent and picked as it was before the split', () => {
  const down = sentFor(camera([0, 1200, 0], [0, 300, -1], 1280, 720), 1280, 720);
  const low = sentFor(camera([-1500, 600, 1500], [200, 300, -200], 1366, 768), 1366, 768);
  expect({ down, low }).toEqual(PINNED);
});

/** The layer's answers before the split (main 369b6d72's markLayer.ts). */
const PINNED = {
  down: { shapes: 'fd985ee7', heads: '1dd61981', list: '69b28e52', anchors: 'f461c5ab', picks: [null, 'card', 'zig', null], ground: ['seg', 'arc', 'disc', null, 'roof', null] },
  low: { shapes: '6f101b15', heads: 'daeea74f', list: 'a58977d2', anchors: '6230ca49', picks: [null, 'card', 'zig', null], ground: ['seg', 'arc', 'disc', null, 'roof', null] },
};
