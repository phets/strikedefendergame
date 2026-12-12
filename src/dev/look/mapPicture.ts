/**
 * A big table pictured straight from above, as a map to draw on (in the strike video game; the owner's "a render of the
 * whole Geisa map that I can draw on to explain mission concepts", 2026-12-12): a place's look scene (lookScene.ts:
 * its ground, fields, roads, water, woods, houses, the border's course and the landmarks, as the battle draws them, no
 * units, marks, shelf or post chain) drawn tile by tile by an orthographic camera, north up. Every tree in three
 * dimensions (the page's `?middle=` and budgets, forest.ts), the ground in full (no baked far), no haze; the sun high
 * (`?sunEl=`, `?sunAz=`, core/sun.ts) and one shadow map per tile, its texels on one grid over the whole table, so the
 * tiles meet without a seam. Driven by tools/mapRender.mjs (look/map.html, headless); nothing of the game imports it.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { ktx2Loader } from '../../render/core/ktx2';
import { createLookScene } from '../../render/look/lookScene';
import { sunDirection } from '../../render/core/sun';
import type { Place } from '../../render/core/patchFiles';

/** A box in the area's frame, m (east, north). */
interface Box { x0: number; y0: number; x1: number; y1: number }

/** How the map is lit and drawn: the canvas's side, px; the sun's and the sky fill's strength; the side of the light's
 * window over a tile, m, and its shadow map's, texels. */
export interface MapLight { px: number; sun: number; fill: number; shadowM: number; shadowPx: number }

/** The scene once built, and its cameras. */
interface MapState {
  renderer: THREE.WebGPURenderer;
  look: Awaited<ReturnType<typeof createLookScene>>;
  camera: THREE.OrthographicCamera;
  viewer: THREE.PerspectiveCamera;
  light: MapLight;
  anchor: THREE.Vector3;
}

let state: MapState | null = null;

/** How high over the ground the map's camera stands, m (its rays are parallel: only the shaders' view direction reads
 * it, and that stays within a degree of straight down). */
const CAMERA_UP = 30000;
/** How far east of a tile's middle the camera stands, m, past its edge: the fields' "under the blades" ring
 * (fieldShading.ts) round the camera's foot falls outside the tile. */
const CAMERA_ASIDE = 1200;

/** Builds `place`'s look scene for the map, drawn on a `light.px` square canvas. */
export async function openMap(place: Place, light: MapLight): Promise<{ trees: unknown }> {
  const renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(light.px, light.px);
  Object.assign(renderer.domElement.style, { position: 'fixed', left: '0', top: '0', zIndex: '99999' });
  document.body.appendChild(renderer.domElement);
  await renderer.init();
  ktx2Loader(renderer);
  // The game's own world (lookView.ts's flags), without its post chain: the patch's ground in full, the whole area's
  // trees, the houses, the far ground round the table.
  const look = await createLookScene(renderer, { fields: true, edges: true, day: true, area: true, houses: true, far: true, place });
  look.setGround('full', false);
  const { scene, sun } = look;
  // No haze, no sky dome (seen from above it is only the ground's backdrop), no near grass, no canopy hull (every
  // tree is drawn whole).
  scene.fog = null;
  (scene as unknown as { fogNode: unknown }).fogNode = null;
  scene.traverse(o => { if ((o as { isSkyMesh?: boolean }).isSkyMesh || o.constructor.name === 'SkyMesh') o.visible = false; });
  scene.background = new THREE.Color(0xc9d8e6);
  for (const n of [...(look.parts.near ?? []), ...(look.parts.hull ?? [])]) n.visible = false;
  // The day's light, its sun high and even: one plain shadow map, not the battle's cascades.
  sun.intensity = light.sun;
  scene.traverse(o => { const h = o as THREE.HemisphereLight; if (h.isHemisphereLight) h.intensity = light.fill; });
  (sun.shadow as unknown as { shadowNode: unknown }).shadowNode = undefined;
  sun.shadow.mapSize.set(light.shadowPx, light.shadowPx);
  sun.shadow.bias = -0.00015;
  sun.shadow.normalBias = 0.4;
  const p = look.patch.box, anchor = new THREE.Vector3(p.x0 + p.w / 2, 0, -(p.y0 + p.h / 2));
  sun.target.position.copy(anchor);
  sun.position.copy(anchor).addScaledVector(sunDirection(), 6000);
  sun.updateMatrixWorld();
  sun.target.updateMatrixWorld();
  renderer.shadowMap.enabled = true;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, CAMERA_UP - 3000, CAMERA_UP + 3000);
  camera.up.set(0, 0, -1);
  const viewer = new THREE.PerspectiveCamera(35, 1, 2, 40000);
  viewer.up.set(0, 0, -1);
  state = { renderer, look, camera, viewer, light, anchor };
  return { trees: look.info.trees };
}

/** The light's view of point `at` (three's axes): its place across the light's window, m. */
function inLightView(at: THREE.Vector3, sun: THREE.DirectionalLight): THREE.Vector3 {
  // (A camera, as the shadow's is: an Object3D's lookAt turns its +Z to the target, a camera's −Z, the x mirrored.)
  const eye = new THREE.OrthographicCamera();
  eye.position.copy(sun.position);
  eye.lookAt(sun.target.position);
  eye.updateMatrixWorld();
  return at.clone().applyMatrix4(eye.matrixWorld.clone().invert());
}

/** Draws box `b` (the area's m) on the canvas, north up; the trees chosen for it and the frame drawn twice (the
 * shadow map and the instance lists settled). */
export async function drawTile(b: Box): Promise<{ trees: unknown }> {
  if (!state) throw new Error('mapPicture: openMap first');
  const { renderer, look, camera, viewer, light } = state, sun = look.sun;
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, w = b.x1 - b.x0, h = b.y1 - b.y0, ground = look.groundAt(cx, cy);
  // The trees for a camera over the tile that sees all of it and a margin (their shadows falling in).
  const half = Math.max(w, h) / 2 + 120;
  viewer.position.set(cx, ground + half / Math.tan((17.5 * Math.PI) / 180), -cy);
  viewer.lookAt(cx, ground, -cy);
  viewer.updateMatrixWorld();
  look.prepareFor(viewer);
  // The parallel camera, off to the east of the tile, its window laid back over the tile.
  camera.position.set(cx + CAMERA_ASIDE, ground + CAMERA_UP, -cy);
  camera.lookAt(cx + CAMERA_ASIDE, ground, -cy);
  Object.assign(camera, { left: -CAMERA_ASIDE - w / 2, right: -CAMERA_ASIDE + w / 2, top: h / 2, bottom: -h / 2 });
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  // The light's window over the tile, its edges on whole texels of one grid for the whole table.
  const texel = light.shadowM / light.shadowPx, mid = inLightView(new THREE.Vector3(cx, ground, -cy), sun);
  const sx = Math.round(mid.x / texel) * texel, sy = Math.round(mid.y / texel) * texel;
  Object.assign(sun.shadow.camera, { left: sx - light.shadowM / 2, right: sx + light.shadowM / 2, top: sy + light.shadowM / 2, bottom: sy - light.shadowM / 2, near: 1000, far: 12000 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.needsUpdate = true;
  await renderer.renderAsync(look.scene, camera);
  sun.shadow.needsUpdate = true;
  await renderer.renderAsync(look.scene, camera);
  return { trees: look.woods ? { ...look.woods.stats } : null };
}
