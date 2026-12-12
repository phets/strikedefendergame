/**
 * The look world pictured from straight above, unlit (a video game; the map room's far tables, src/ui/table/relief.ts):
 * a place's look scene (lookScene.ts: its ground's paint, roads, water, woods and houses as the battle draws them)
 * drawn by an orthographic camera over its area's whole box, lit as the battle's day is (its sun, sky and the terrain's
 * shadows; no fog or tone mapping) at LIT of its strength: the table's world laid in and the bake round it under one
 * light (the room's lamps then light both alike). Run by
 * tools/bake/relief.mjs in a headless browser, offline; nothing of the game imports it.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { decodeGrid, type AreaFile } from '../../area/area';
import { areaFile } from '../../area/areaFiles';
import { placeFile, type Place } from '../core/patchFiles';
import { patchBox, type BoxFile } from '../../area/patchBox';
import { ktx2Loader } from '../core/ktx2';
import { createLookScene } from './lookScene';

/** The picture's box in the area's frame, m, and its size, px. */
export interface ReliefPicture { box: { x0: number; y0: number; x1: number; y1: number }; width: number; height: number; lit: number; png: string }

/** The share of the day's light the picture is drawn with (its brightest sunlit fields under a byte's 1). */
export const LIT = 0.3;

/** `place`'s look world over its area's box, `long` px on its longer side, as a PNG (base64). */
export async function reliefPicture(place: Place, long = 2048): Promise<ReliefPicture> {
  const renderer = new THREE.WebGPURenderer({ antialias: false });
  await renderer.init();
  ktx2Loader(renderer);
  const file = (await (await fetch(areaFile(place.area, 'ground.json')!)).json()) as AreaFile;
  const raw = new Uint8Array(await new Response(new Blob([await (await fetch(areaFile(place.area, 'ground.bin')!)).arrayBuffer()]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const g = { ...file.grid, ...decodeGrid(file.grid, raw) };
  const box = { x0: g.x0, y0: g.y0, x1: g.x0 + (g.nx - 1) * g.step, y1: g.y0 + (g.ny - 1) * g.step };
  // Drawn out to the area's farthest corner from the patch's middle (its far ground, roads, villages and woods).
  const patch = (await (await fetch(placeFile(place, 'patch.json'))).json()) as { box: BoxFile }, table = patchBox(patch.box), mx = table.x0 + table.w / 2, my = table.y0 + table.h / 2;
  const reach = Math.max(...[[box.x0, box.y0], [box.x1, box.y0], [box.x0, box.y1], [box.x1, box.y1]].map(([x, y]) => Math.hypot(x! - mx, y! - my))) + 100;
  const look = await createLookScene(renderer, { fields: true, edges: true, day: true, houses: true, far: true, hull: true, farWhole: true, place, reach });
  // (Each side a multiple of 4: the picture is packed in 4-by-4 blocks (BC7 and the like), and the Harz's 1,565 rows made
  // the GPU refuse it, its table drawn blank, 2026-12-01.)
  const four = (n: number) => Math.max(4, Math.round(n / 4) * 4);
  const w = box.x1 - box.x0, h = box.y1 - box.y0, width = four(w >= h ? long : (long * w) / h), height = four(w >= h ? (long * h) / w : long);
  // Lit as the world is (the lead, 2026-11-28: the sand table's bake and the world laid into it under one light, so
  // the table has one grading and the edge of the world laid in is only a change of detail): the day's sun, its sky's
  // fill and the terrain's own shadows, over the whole box (one map, not the battle's cascades), every light at LIT of
  // its strength so the picture fits a byte (the table lifts it back: src/ui/table/relief.ts bakedLook); no fog.
  const { scene, sun } = look;
  scene.traverse(o => { const l = o as THREE.Light; if (l.isLight) l.intensity *= LIT; });
  (sun.shadow as unknown as { shadowNode: unknown }).shadowNode = undefined;
  const middle = new THREE.Vector3((box.x0 + box.x1) / 2, 0, -(box.y0 + box.y1) / 2), toSun = sun.position.clone().sub(sun.target.position).normalize();
  sun.target.position.copy(middle);
  sun.position.copy(middle).addScaledVector(toSun, 20000);
  const half = Math.hypot(box.x1 - box.x0, box.y1 - box.y0) / 2 + 500;
  Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 45000 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0002; sun.shadow.normalBias = 2;
  sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
  scene.fog = null;
  (scene as unknown as { fogNode: unknown }).fogNode = null;
  scene.background = null;
  // The woods as their canopy from above (the trees' own meshes left out, as the scene's loading pictures draw them).
  for (const t of look.parts.trees ?? []) t.visible = false;
  for (const n of look.parts.near ?? []) n.visible = false;
  // The patch's own ground left out: its detailed material (its water, its shading) read as a stain on the far ground's
  // paint round it (the lead, 2026-11-27); the far ground is drawn under it too (farWhole).
  for (const n of look.parts.ground ?? []) n.visible = false;
  // Straight down over the box, north up.
  const camera = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 20000);
  camera.position.set((box.x0 + box.x1) / 2, 10000, -(box.y0 + box.y1) / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt((box.x0 + box.x1) / 2, 0, -(box.y0 + box.y1) / 2);
  camera.updateMatrixWorld();
  look.woods?.update(camera as unknown as THREE.PerspectiveCamera);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.NoToneMapping;
  const target = new THREE.RenderTarget(width, height, { samples: 4 });
  target.texture.name = 'reliefBake';
  target.texture.colorSpace = THREE.SRGBColorSpace;
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  await renderer.renderAsync(scene, camera);
  renderer.setRenderTarget(null);
  const px = (await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height)) as Uint8Array;
  // (A WebGPU target's rows run from its top: north is row 0, as the picture wants.)
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.buffer, px.byteOffset, width * height * 4), width, height), 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
  target.dispose();
  look.dispose();
  renderer.dispose();
  return { box, width, height, lit: LIT, png: btoa(s) };
}
