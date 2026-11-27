/**
 * The look world pictured from straight above, unlit (a video game; the map room's far tables, src/ui/table/relief.ts):
 * a place's look scene (lookScene.ts: its ground's paint, roads, water, woods and houses as the battle draws them)
 * drawn by an orthographic camera over its area's whole box, lit by an even light alone (no sun, shadows, fog or tone
 * mapping), so the picture is the world's albedo and the room's own lamps light it as they light the main table. Run by
 * tools/bake/relief.mjs in a headless browser, offline; nothing of the game imports it.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { decodeGrid, type AreaFile } from '../../area/area';
import { areaFile } from '../../area/areaFiles';
import { placeFile, type Place } from './patchFiles';
import { ktx2Loader } from './ktx2';
import { lookScene } from './lookScene';

/** The picture's box in the area's frame, m, and its size, px. */
export interface ReliefPicture { box: { x0: number; y0: number; x1: number; y1: number }; width: number; height: number; png: string }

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
  const patch = (await (await fetch(placeFile(place, 'patch.json'))).json()) as { box: { x0: number; y0: number; size: number } }, mx = patch.box.x0 + patch.box.size / 2, my = patch.box.y0 + patch.box.size / 2;
  const reach = Math.max(...[[box.x0, box.y0], [box.x1, box.y0], [box.x0, box.y1], [box.x1, box.y1]].map(([x, y]) => Math.hypot(x! - mx, y! - my))) + 100;
  const look = await lookScene(renderer, { fields: true, edges: true, day: true, houses: true, far: true, hull: true, farWhole: true, place, reach });
  const w = box.x1 - box.x0, h = box.y1 - box.y0, width = w >= h ? long : Math.round((long * w) / h), height = w >= h ? Math.round((long * h) / w) : long;
  // Unlit: every light out, one even light of π (three's ambient light gives albedo / π per unit), no fog, no shadows.
  const { scene } = look;
  scene.traverse(o => { if ((o as THREE.Light).isLight) o.visible = false; });
  scene.add(new THREE.AmbientLight(0xffffff, Math.PI));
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
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 20000);
  cam.position.set((box.x0 + box.x1) / 2, 10000, -(box.y0 + box.y1) / 2);
  cam.up.set(0, 0, -1);
  cam.lookAt((box.x0 + box.x1) / 2, 0, -(box.y0 + box.y1) / 2);
  cam.updateMatrixWorld();
  look.woods?.update(cam as unknown as THREE.PerspectiveCamera);
  renderer.shadowMap.enabled = false;
  renderer.toneMapping = THREE.NoToneMapping;
  const target = new THREE.RenderTarget(width, height, { samples: 4 });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  await renderer.renderAsync(scene, cam);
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
  return { box, width, height, png: btoa(s) };
}
