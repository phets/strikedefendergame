/**
 * The look's scene (from the look trial's patch page, made into a builder so the look pages, the owner's preview and the
 * game's look view (lookView.ts) draw the same picture): the patch round Geisa (src/render/ground/patchGround.ts),
 * the area's 30 m grid round it as a plain backdrop coloured by land class out to the haze, and what each step has added
 * (fields, edges, daylight, trees, near ground, houses, the tank column).
 *
 * @module
 */
import { loadFaces } from '../marks/faces';
import { markLayer, type MarkLayer } from '../marks/markLayer';
import { markUniforms, type MarkUniforms } from '../marks/markNode';
import { paced, vertexNormalsInPieces, type Pieces, type Step } from '../core/paced';
import { freeScene } from './freeScene';

import * as THREE from 'three/webgpu';
import { attribute, float, mrt, mx_noise_float, normalView, output, pass, positionWorld, texture, uniform, vec2 } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { decodeGrid, type AreaFile } from '../../area/area';
import { arrayFromStrip, groundMaterial, patchMeshInPieces, weightTextures, type PatchFile } from '../ground/patchGround';
import { fieldTextures } from '../ground/fieldShading';
import { edgeTextures } from '../ground/hardEdges';
import { cascadeShadows, lightTheDay } from './daylight';
import { dayPost } from './postChain';
import { depthHaze } from './depthHaze';
import { farGroundInPieces, farHeight, farRoadsInPieces, REACH as FAR_REACH } from '../ground/farGround';
import { treeStands, type TreeStands } from '../trees/treeStands';
import { nearGround, type NearGround } from '../ground/nearGround';
import { roadClearanceInPieces } from '../trees/roadClear';
import { useSlopeShadeInPieces } from '../trees/slopeShade';
import { areaTreesInPieces, woodsLine, type Box } from '../trees/areaForest';
import { noScorch, useScorch, type Scorch } from '../trees/scorch';
import { BANDS, forest, type Forest } from '../trees/forest';
import { canopyHullInPieces } from '../trees/canopyHull';
import { footprintsAround, footprintsIn, townOf, village } from '../houses/village';
import { collapseLook, houseCollapses, type HouseCollapses } from '../destruction/collapse';
import { propPlan } from '../props/propPlan';
import { driveRibbons } from '../houses/driveRibbons';
import { drivesOf, openHedges } from '../houses/drives';
import { props as propsLayer, type Props } from '../props/props';
import { SUMMITS, summit } from '../houses/summit';
import { LANDMARK_SETS, isReplaced, landmarkSet } from '../houses/landmarkSet';
import { landmarkFalls, landmarksOver, type Fallable, type LandmarkFalls } from '../destruction/landmarkFall';
import { landmarkBakes } from '../destruction/landmarkBakes';
import { KIT } from '../destruction/ruinPlan';
import { gltfLoader } from '../core/ktx2';
import type { LoosePuff } from '../units/smoke';
import { steadyShadowPass } from '../core/steadyShadowPass';
import { column } from '../units/column';
import { tracks } from '../ground/tracks';
import { DEFAULT_PLACE, placeFile, type Place } from '../core/patchFiles';
import balance from '../../balance.json';
import { hedgesInPieces, plotTextures } from '../houses/gardens';
import colorStrip from '../../../assets/ground/ground-color.jpg?url';
import normalStrip from '../../../assets/ground/ground-normal.jpg?url';
import roughStrip from '../../../assets/ground/ground-roughness.jpg?url';
import { waterDetail } from '../ground/waterLook';

/** Geisa's middle in the area's frame, m (50.7155 N, 9.9524 E): its patch's middle (the look pages' views are set
 * round it). */
export const GEISA = { x: 900, y: -4376 };
/** The backdrop's half-width round the patch, m. */
let BACKDROP = 7000;
/** The haze's colour (the sky near the horizon). */
const HAZE = 0xb4c6d6;

/** The play area for the full-area measure: 16 × 12 km round the patch's middle `mid` (the area's frame, m). */
const playBox = (mid: { x: number; y: number }): Box => ({ x0: mid.x - 8000, y0: mid.y - 6000, w: 16000, h: 12000 });
/** How long the scene's build waits for the collapses' bakes and warm-up, ms (about 1.3 s on the 5080). */
const COLLAPSE_WAIT_MS = 8000;
/** The houses' baked collapses, seven archetypes in three variants each (assets/destruction/house-collapse, packed by
 * tools/bake/pack.ts). */
const COLLAPSE_DIR = new URL('../../../packed/destruction/archetypes', import.meta.url).href;
/** The props' kits (assets/props/farm and village, packed by tools/bake/pack.ts: farm_kit.glb, village_kit.glb). */
const PROPS_DIR = new URL('../../../packed/props', import.meta.url).href;
/** hedges.bin's runs (each its count, then its points' x, y, z) as their points, m. */
const hedgeRuns = (bin: Float32Array): [number, number][][] => {
  const out: [number, number][][] = [];
  for (let k = 0; k < bin.length;) { const n = bin[k++]!, run: [number, number][] = []; for (let j = 0; j < n; j++, k += 3) run.push([bin[k]!, bin[k + 1]!]); out.push(run); }
  return out;
};
/** (`?props=0`: no props, for the measures.) */
const OFF_PROPS = new URLSearchParams(globalThis.location?.search ?? '').get('props') === '0';
/** The rubble kit a fallen landmark's ruin is heaped from (assets/destruction/rubble-kit, packed by tools/bake/pack.ts). */
const RUBBLE_KIT = new URL('../../../packed/destruction/rubble_kit.glb', import.meta.url).href;
/** The landmarks' own collapses (landmarkBakes.ts). */
const LANDMARK_DIR = new URL('../../../packed/destruction/landmarks', import.meta.url).href;
/** The tree files (3D MODELS' assets/trees, packed by tools/bake/pack.ts: a species' shapes as its file's scenes), in
 * trees.bin's variant order (tools/bake/trees.ts VARIANTS). */
const TREE_FILES = ['spruce#0', 'spruce#1', 'beech#0', 'beech#1', 'oak#0', 'oak#1', 'apple#0'].map(v => { const [f, n] = v.split('#'); return `${new URL(`../../../packed/trees/${f}.glb`, import.meta.url).href}#${n}`; });

/** The colour of each land class on the backdrop (the area's LAND codes). */
const BACKDROP_COLOR: Record<number, number> = { 0: 0xb2b65e, 1: 0xc8b88a, 2: 0x2f4a2a, 3: 0x8d8a80, 5: 0x3c5a6e, 6: 0x3c5a6e, 7: 0x9c968a, 16: 0x3c5a6e };
/** Farmland beyond the patch, field by field (cells of FIELD m, each its own): ripe grain, a green crop, ploughed soil,
 * in the patch's own tones as the day's light draws them (measured off its pictures), so its edge does not read. */
const FIELDS = [0xd4c48c, 0xcfbd82, 0x93ad5a, 0x86a052, 0xa08060] as const, FIELD = { w: 260, h: 170 } as const;

/** The area's grid round the patch as a mesh coloured by class, out to BACKDROP: shared corners, so the colours blend
 * between cells, and 1.5 m below the grid, so the patch (on the same heights) covers it where they overlap with no gap
 * between them. */
function* backdrop(file: AreaFile, raw: Uint8Array, p: PatchFile, hole = 0): Pieces<THREE.Mesh> {
  const g = file.grid, { heights, classes } = decodeGrid(g, raw), c = new THREE.Color();
  const cx = p.box.x0 + p.box.size / 2, cy = p.box.y0 + p.box.size / 2;
  const i0 = Math.max(0, Math.floor((cx - BACKDROP - g.x0) / g.step)), i1 = Math.min(g.nx - 1, Math.ceil((cx + BACKDROP - g.x0) / g.step));
  const j0 = Math.max(0, Math.floor((cy - BACKDROP - g.y0) / g.step)), j1 = Math.min(g.ny - 1, Math.ceil((cy + BACKDROP - g.y0) / g.step));
  const w = i1 - i0 + 1, h = j1 - j0 + 1, pos = new Float32Array(w * h * 3), col = new Float32Array(w * h * 3), idx: number[] = [];
  for (let j = 0; j < h; j++, j % 8 === 0 ? yield : 0) for (let i = 0; i < w; i++) {
    const k = (j0 + j) * g.nx + i0 + i, v = j * w + i;
    pos.set([g.x0 + (i0 + i) * g.step, heights[k]! - 1.5, -(g.y0 + (j0 + j) * g.step)], 3 * v);
    const x = g.x0 + (i0 + i) * g.step, y = g.y0 + (j0 + j) * g.step, cls = classes[k]!;
    // A field's cell by a hash of its place (the grid's farmland has no fields of its own).
    const fi = Math.floor(x / FIELD.w + Math.floor(y / FIELD.h) * 0.37), fj = Math.floor(y / FIELD.h), hash = Math.abs(Math.sin(fi * 127.1 + fj * 311.7) * 43758.5453) % 1;
    c.setHex(cls === 1 ? FIELDS[Math.floor(hash * FIELDS.length)]! : BACKDROP_COLOR[cls] ?? BACKDROP_COLOR[0]!).convertSRGBToLinear();
    col.set([c.r, c.g, c.b], 3 * v);
    // (Cells wholly within `hole` m of the patch's middle left out: the far ground lies there.)
    const far = Math.hypot(x - cx, y - cy) > hole || Math.hypot(x + g.step - cx, y + g.step - cy) > hole;
    if (i < w - 1 && j < h - 1 && far) idx.push(v, v + 1, v + w, v + 1, v + w + 1, v + w);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  yield;
  yield* vertexNormalsInPieces(geo, a => new THREE.BufferAttribute(a, 3));
  // Mottled at a few tens of metres (meadows and crops are never one flat colour).
  const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 });
  mat.colorNode = attribute<'vec3'>('color', 'vec3').mul(mx_noise_float(positionWorld.mul(0.025)).mul(0.14).add(mx_noise_float(positionWorld.mul(0.11)).mul(0.06)).add(1));
  return new THREE.Mesh(geo, mat);
}

/** Gunzips bytes. */
async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
const bytesOf = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());

/** The field proof's light (a first part of step 4): a sun about 30° high from the south-west, so rows rake and
 * catch it; shadows over the patch; less fill, so the sun's side and the shade's side differ. */
function lightBySun(renderer: THREE.WebGPURenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, ground: THREE.Mesh, mid: { x: number; y: number }): void {
  const el = (30 * Math.PI) / 180, az = (225 * Math.PI) / 180;
  sun.position.set(mid.x + Math.sin(az) * Math.cos(el) * 5000, 300 + Math.sin(el) * 5000, -(mid.y + Math.cos(az) * Math.cos(el) * 5000));
  sun.target.position.set(mid.x, 300, -mid.y);
  scene.add(sun.target);
  sun.intensity = 4;
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -1600, right: 1600, top: 1600, bottom: -1600, near: 100, far: 12000 });
  sun.shadow.bias = -0.0005;
  ground.castShadow = ground.receiveShadow = true;
  renderer.shadowMap.enabled = true;
  renderer.toneMappingExposure = 0.9;
  for (const o of scene.children) if ((o as THREE.HemisphereLight).isHemisphereLight) (o as THREE.HemisphereLight).intensity = 0.7;
}

/** The field proof's post chain: the scene with its normals, ambient occlusion multiplied in, AgX by the renderer. */
function postChain(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): { render(): Promise<void> } {
  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, normal: normalView }));
  const occlusion = ao(scenePass.getTextureNode('depth'), scenePass.getTextureNode('normal'), camera).getTextureNode().r;
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputNode = scenePass.getTextureNode('output').mul(occlusion);
  return { render: async () => pipeline.render() };
}

/** What a step adds to the patch: from step 2, the fields. */
export interface PatchStep {
  fields: boolean; sun?: boolean; edges?: boolean; day?: boolean; trees?: boolean; near?: boolean;
  /** The full-area measure: the whole play area's trees (areaForest.ts, forest.ts) and the canopy hull. */
  area?: boolean;
  /** From step 6: the houses, their chimneys and the church (src/render/houses). */
  houses?: boolean;
  /** The tank trial: a column of T-72s on the road into Geisa from the south, drawn (the rules' size) or real (?tanks=). */
  tanks?: boolean;
  /** The owner's preview (look/preview.html): flown with the game's own camera controls, drawn every frame. */
  fly?: boolean;
  /** The game's look view: the area's ground round the patch in its materials (farGround.ts), under depth haze
   * (depthHaze.ts), so the patch has no outline. */
  far?: boolean;
  /** Where it is drawn: an area and its patch (src/render/core/patchFiles.ts); Geisa's when absent. */
  place?: Place;
  /** Called as the scene is built, after each stage ('ground', 'trees', 'far', 'houses'), with its camera and a call that
   * draws a plain picture of what is built (without the trees' own meshes): the game's look view draws one at each, so
   * the world shows
   * while the rest loads (the lead: "show something in the world while it loads rather than a blank page"). */
  stage?(name: string, scene: THREE.Scene, camera: THREE.PerspectiveCamera, draw: () => Promise<void>): Promise<void>;
  /** How far round the patch's middle the area is drawn in the patch's materials (the far ground, its roads, the
   * villages, the woods' canopy), m: FAR_REACH; the map room's relief bake asks for the whole area (reliefBake.ts). */
  reach?: number;
  /** The woods' canopy hull alone, without the trees (`area` draws both): the relief bake's woods from above. */
  hull?: boolean;
  /** The far ground over the patch as well (the relief bake: the whole area in one paint, the patch's own ground hidden). */
  farWhole?: boolean;
  /** Awaited between the build's pieces: the world's slicer (src/game/worldBuild.ts) when the world is built behind
   * the sand table, so its every frame stays within the budget; at once without it. */
  step?: Step;
}

/** The look's scene over the patch: the ground made, lit and dressed with what `s` has (the look pages' steps, the
 * owner's preview, the game's look view), a camera, and one call that draws a frame with the step's post chain. */
interface LookScene {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; sun: THREE.DirectionalLight; ground: THREE.Mesh; patch: PatchFile;
  /** The ground's height: the patch's nearest sample (the area's grid outside it), and the drawn surface, bilinear. */
  groundAt(x: number, y: number): number;
  /** Building `k` of the area package (buildings.json's order, as a paratroopers' place names it): its outline (x, y
   * pairs, m) and its height over its base, m; null when the patch's buildings are not loaded or it has none. */
  footprint?(k: number): { ring: Float32Array; height: number } | null;
  surfaceAt(x: number, y: number): number;
  /** The drawn roof's highest point (three's y, m) of the house at (x, y), or null off the houses (or with none drawn). */
  roofTopAt(x: number, y: number): number | null;
  /** Draws a frame (the trees' bands and the near ground follow the camera first). */
  render(): Promise<void>;
  /** Draws a frame as everything stands (nothing chosen for the camera first: a warm-up's draw, the woods' bands left
   * as another pass chose them). */
  renderAsIs(): Promise<void>;
  /** The full-area trees, when the step has them (their bands and counts). */
  woods?: Forest;
  /** The step's numbers for the report (trees, houses, tanks). */
  info: Record<string, unknown>;
  /** Draws the scene from `camera` into `target`, with no post chain: a small extra view (a picture-in-picture). */
  inset(camera: THREE.Camera, target: THREE.RenderTarget): Promise<void>;
  /** What stands over the finished frame (the day's post chain lays it on: src/render/cards), and the camera it is seen
   * with (its own, wider than the world's, so a slanted pane shows its perspective; at the origin, looking down −Z). */
  overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera };
  /** How far round the patch's middle the world's far ground reaches (a square), m: what the sand table shows of it. */
  reach: number;
  /** The landmarks' falls moved to `now` (the battle's wall clock, s): their dust's puffs (landmarkFall.ts). */
  landmarkDust(now: number): LoosePuff[];
  /** The landmark standing in place of building `index` of the area felled at the battle's time `t`, s (false if none). */
  fellLandmark(index: number, t: number): boolean;
  /** Every landmark standing again (a new battle). */
  standLandmarks(): void;
  /** A building of the area's (its index in buildings.json) left out of the picture or put back (its collapse stands in
   * its place); false when the patch does not draw it. */
  hideHouse(index: number, isHidden: boolean): boolean;
  /** A building's damage stages drawn (houseStages.ts): its soot and its fire's heat, 0 to 1; false when the patch does
   * not draw it. */
  damageHouse(index: number, soot: number, heat: number): boolean;
  /** A building's middle (m) and its drawn roof's top over the ground there, m; null when the patch does not draw it. */
  houseAt(index: number): { x: number; y: number; roof: number } | null;
  /** The houses the battle has brought down, falling and fallen in their place (src/render/destruction/collapse.ts);
   * null when the patch draws no houses or the collapses did not load. */
  collapses: HouseCollapses | null;
  /** The farm and village kits' props, wrecked where bursts land (src/render/props); null without houses. */
  readonly props: Props | null;
  /** The woods' scorch from the battle's bursts (scorch.ts): null without the area's woods. */
  scorch: Scorch | null;
  /** The marks in the world (the day's chain only): their layer and the last pass's numbers. */
  marks?: { layer: MarkLayer; u: MarkUniforms };
  /** The near ground (grass and stalks round the camera), if drawn; the day's post chain, if any (its occlusion and TRAA
   * switched by the picture settings). */
  near?: NearGround;
  /** The scene's parts by name: ground, trees, hull, far, houses, hedges, near. */
  parts: Record<string, THREE.Object3D[]>;
  /** The ground drawn plain (baked from above) or in full, and the houses plain or in full (`houses`, the ground's by default): the picture settings' low rungs. */
  setGroundLite(on: boolean, houses?: boolean): void;
  /** The plain ground baked ahead, its shader built by the GPU's compiler in the background (else baked at the first
   * setGroundLite, in one frame: 1.4 s at a laptop rung on the 5080, its pipeline made at once). */
  prepareGroundLite(): Promise<void>;
  /** The scene made ready for a frame from `camera` other than its own (the sand table's view of it): the woods' bands
   * and the hull's reach chosen for it. */
  prepareFor(camera: THREE.PerspectiveCamera): void;
  post?: { configure(o: { ao: boolean; traa: boolean; sharpen?: boolean; fxaa?: boolean }): void; setMood(paused: number, hit: number, graded?: number, dip?: number): void; setScale(scale: number): void };
  /** Frees it all on the GPU: the scene and the overlay, their materials (the ground's and the houses' twins too) and
   * textures, the post chain (src/render/look/freeScene.ts). The renderer stays (the page's). */
  dispose(): void;
}

/** How far round the patch the marks are drawn, m. */
const MARK_MARGIN = 2000;

/** The ground's bake's texels a side (about 1 m each over the 2 km patch). */
const GROUND_BAKE = 2048;

/** The look's scene for step `s`, drawn by `renderer` (WebGPU, its KTX2 loader made). */
export async function lookScene(renderer: THREE.WebGPURenderer, s: PatchStep): Promise<LookScene> {
  const at = s.place ?? DEFAULT_PLACE, file = (name: string) => placeFile(at, name);
  const [patchJson, patchHeights, patchWeights, patchFields, patchEdges, patchEdges2, patchTrees, patchPlots, patchHedges] = ['patch.json', 'heights.bin', 'weights.bin', 'fields.bin', 'edges.bin', 'edges2.bin', 'trees.bin', 'plots.bin', 'hedges.bin'].map(file) as [string, string, string, string, string, string, string, string, string];
  const [groundJson, groundBin, networkJson, buildingsBin, buildingsJson] = ['ground.json', 'ground.bin', 'network.json', 'buildings.bin', 'buildings.json'].map(file) as [string, string, string, string, string];
  const p = (await (await fetch(patchJson)).json()) as PatchFile, n = p.heights.n;
  // The patch's middle: the sun's and the haze's centre, and the full-area measure's play box.
  const mid = { x: p.box.x0 + p.box.size / 2, y: p.box.y0 + p.box.size / 2 }, given = s.reach ?? (Number(new URLSearchParams(globalThis.location?.search ?? '').get('farReach')) || null);
  const PLAY = s.reach ? { x0: mid.x - s.reach, y0: mid.y - s.reach, w: 2 * s.reach, h: 2 * s.reach } : playBox(mid);
  const heights = new Float32Array((await bytesOf(patchHeights)).buffer);
  // (One after another behind the sand table, `step` given, so their uploads fall in different frames; at once else.)
  const strips = [[colorStrip, true], [normalStrip, false], [roughStrip, false]] as const, made: THREE.DataArrayTexture[] = [];
  if (s.step) for (const [url, isColor] of strips) made.push(await arrayFromStrip(renderer, url, 8, isColor, s.step));
  else made.push(...await Promise.all(strips.map(([url, isColor]) => arrayFromStrip(renderer, url, 8, isColor))));
  const [color, normal, roughness] = made as [THREE.DataArrayTexture, THREE.DataArrayTexture, THREE.DataArrayTexture];
  const edges = s.edges ? edgeTextures(p, await bytesOf(patchEdges), await bytesOf(patchEdges2)) : undefined;
  const fields = s.fields ? fieldTextures(p as Parameters<typeof fieldTextures>[0], await bytesOf(patchFields)) : undefined;
  const weights = weightTextures(p, await bytesOf(patchWeights));
  const plots = s.houses ? plotTextures(p, await bytesOf(patchPlots)) : undefined;
  await s.step?.();
  const ground = new THREE.Mesh(await paced(patchMeshInPieces(p, heights), s.step), groundMaterial(p, weights, { color, normal, roughness }, fields, edges, !!s.day, plots));
  await s.step?.();
  const area = (await (await fetch(groundJson)).json()) as AreaFile;
  const scene = new THREE.Scene();
  // (Its shadow pass's material keeps its version: steadyShadowPass.ts.)
  steadyShadowPass(scene);
  scene.background = new THREE.Color(HAZE);
  scene.fog = new THREE.Fog(HAZE, 3000, 12000);
  // The far ground (its paint, roads, woods' line) over the whole area: the sand table shows the world laid in over all of
  // it, at one detail (the owner's rule of 2026-12-01, "full detail over THE WHOLE MAP ON THE TABLE"); out to FAR_REACH
  // only, the Harz's and Lubeck's tables showed the world round the mission as a block in a plainer map. Its villages'
  // houses stay within FAR_REACH (a merged mesh over Lubeck's whole area passed the GPU's buffer limit). `?farReach=`
  // holds it at a reach (the measures').
  const ag = area.grid, corners = [ag.x0 - mid.x, ag.x0 + (ag.nx - 1) * ag.step - mid.x, ag.y0 - mid.y, ag.y0 + (ag.ny - 1) * ag.step - mid.y];
  const reach = given ?? Math.max(FAR_REACH, ...corners.map(Math.abs)) + 30;
  if (s.area) BACKDROP = Math.max(11000, reach + 500);
  const gridRaw = await gunzip(await (await fetch(groundBin)).arrayBuffer());
  // (With the far ground, the backdrop only beyond its reach: under it, it showed through along long strips.)
  scene.add(ground, await paced(backdrop(area, gridRaw, p, s.far ? reach - 120 : 0), s.step));
  await s.step?.();
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
  sun.position.set(-3000, 4200, 1500);
  scene.add(sun, new THREE.HemisphereLight(0xc4d8f0, 0x5a5040, 1.1));
  if (s.day) lightTheDay(renderer, scene, sun, ground, new THREE.Vector3(mid.x, 300, -mid.y));
  if (s.day && s.far) depthHaze(scene);
  else if (s.sun) lightBySun(renderer, scene, sun, ground, mid);
  const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 2, 40000), info: Record<string, unknown> = {};
  let stands: TreeStands | undefined, woods: Forest | undefined;
  const hullFrom = uniform(BANDS.standIn);
  const grid = { ...area.grid, ...decodeGrid(area.grid, gridRaw) };
  await s.step?.();
  /** The scene's parts by name (the picture settings' measure hides them one by one: ?hide=). */
  const parts: Record<string, THREE.Object3D[]> = { ground: [ground] };
  const houseMats: { mesh: THREE.Mesh; full: THREE.Material; plain: THREE.Material }[] = [];
  const overlay = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 50) };
  // The marks in the world (src/render/marks), over the patch and MARK_MARGIN round it, laid on by the day's chain.
  // (The area package's buildings, kept for their outlines: a paratroopers' target house is lit on its own.)
  let buildings: { bin: Float32Array; json: { offsets: number[]; base: number[]; top: number[] } } | undefined;
  const marks = s.day ? { layer: markLayer({ x0: p.box.x0 - MARK_MARGIN, y0: p.box.y0 - MARK_MARGIN, size: p.box.size + 2 * MARK_MARGIN }), u: markUniforms() } : undefined;
  // (?marksWorld=0 to 1: how far the marks are matched to the world; ?marksFaint: a hidden mark's strength.)
  // (The marks' text from the faces' atlas, drawn as the fonts arrive: text waits for it, nothing else does.)
  if (marks) void loadFaces();
  if (marks) { const q = new URLSearchParams(globalThis.location?.search ?? ''); marks.u.world.value = Number(q.get('marksWorld') ?? 0); marks.u.faint.value = Number(q.get('marksFaint') ?? 0.3); }
  const drawn = s.day ? dayPost(renderer, scene, camera, overlay, marks ? { gpu: marks.layer.gpu, u: marks.u } : undefined) : s.sun ? postChain(renderer, scene, camera) : { render: () => renderer.renderAsync(scene, camera) };
  // (Plain, not through the post chain: drawn through it they cost about a second more and did not shorten the first
  // frame of the game.)
  // The trees' own meshes are left out of these pictures (the canopy hull still shows the woods): drawn once outside the
  // post chain, the near and middle trees never drew in it afterwards (the lead found the woods bare in the game).
  const follow = async () => {
    const trees = [woods?.group, stands?.group].filter((g): g is THREE.Group => !!g);
    // (The hull drawn from the camera out, so the woods show in them whole.)
    const from = hullFrom.value;
    hullFrom.value = 0;
    for (const g of trees) g.visible = false;
    renderer.render(scene, camera);
    for (const g of trees) g.visible = true;
    hullFrom.value = from;
  };
  await s.stage?.('ground', scene, camera, follow);
  let scorch: Scorch | null = null;
  noScorch();
  if (s.area) {
    const patchBox = { x0: p.box.x0, y0: p.box.y0, w: p.box.size, h: p.box.size };
    // (The roads' cut corridors through the woods: no tree within a road's half width and 4 m of it, roadClear.ts.)
    const lanes = ((await (await fetch(networkJson)).json()) as { roads: { pts: [number, number][]; width?: number }[] }).roads;
    const t = await paced(areaTreesInPieces(grid, PLAY, new Float32Array((await bytesOf(patchTrees)).buffer), patchBox, 1.5, await paced(roadClearanceInPieces(lanes, 4), s.step)), s.step);
    // (The woods lit by the slopes they stand on, the area's grid: slopeShade.ts.)
    await paced(useSlopeShadeInPieces(grid), s.step);
    // (The woods and their ground scorched by the battle's bursts, the picture only: scorch.ts.)
    scorch = useScorch(p.box, woodsLine(grid));
    woods = await forest(renderer, t, TREE_FILES, (x, y) => groundAt(x, y));
    await s.step?.();
    const hull = await paced(canopyHullInPieces(grid, PLAY, 1.5, hullFrom), s.step);
    await s.step?.();
    scene.add(woods.group, hull);
    parts.trees = [woods.group];
    parts.hull = [hull];
    info.trees = woods.stats.total;
    if (s.day) cascadeShadows(scene, sun);
  } else if (s.hull) {
    // The woods as their canopy alone, without a tree (the map room's relief bake, seen from straight above).
    const hull = await paced(canopyHullInPieces(grid, PLAY, 1.5, hullFrom), s.step);
    hullFrom.value = 0;
    scene.add(hull);
    parts.hull = [hull];
  } else if (s.trees) {
    stands = await treeStands(new Float32Array((await bytesOf(patchTrees)).buffer), TREE_FILES);
    scene.add(stands.group);
    info.trees = stands.count;
    if (s.day) cascadeShadows(scene, sun);
  }
  const groundAt = (x: number, y: number) => {
    const i = Math.round((x - p.box.x0) / p.heights.step), j = Math.round((y - p.box.y0) / p.heights.step);
    if (i < 0 || j < 0 || i >= n || j >= n) {
      // Outside the patch: the area's 30 m grid.
      const gi = Math.min(grid.nx - 1, Math.max(0, Math.round((x - grid.x0) / grid.step))), gj = Math.min(grid.ny - 1, Math.max(0, Math.round((y - grid.y0) / grid.step)));
      return grid.heights[gj * grid.nx + gi]!;
    }
    return heights[j * n + i]!;
  };
  // The drawn ground, bilinear between the patch's heights (as the ground's mesh lies, to a centimetre): the houses'
  // walls stand on it, the game's vehicles are draped on it.
  const hs = p.heights.step, bilinear = (x: number, y: number) => {
    const gx = Math.min(n - 1.001, Math.max(0, (x - p.box.x0) / hs)), gy = Math.min(n - 1.001, Math.max(0, (y - p.box.y0) / hs));
    const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * n + i;
    return (heights[k]! * (1 - u) + heights[k + 1]! * u) * (1 - v) + (heights[k + n]! * (1 - u) + heights[k + n + 1]! * u) * v;
  };
  // (After the ground's heights above: the trees' lists read them.)
  if (s.area || s.trees) await s.stage?.('trees', scene, camera, follow);
  // The area's ground round the patch, in the patch's materials (farGround.ts).
  if (s.far) {
    const net = (await (await fetch(networkJson)).json()) as { roads: Parameters<typeof farRoadsInPieces>[0] };
    const fg = await paced(farGroundInPieces(grid, p, bilinear, color, reach, !!s.farWhole), s.step);
    await s.step?.();
    const fr = await paced(farRoadsInPieces(net.roads, grid, p, bilinear, reach), s.step);
    await s.step?.();
    scene.add(fg, fr);
    parts.far = [fg, fr];
    await s.stage?.('far', scene, camera, follow);
  }
  // (The drawn roofs' tops: none until the houses are built.)
  let roofTopAt: (x: number, y: number) => number | null = () => null;
  /** The landmarks' falls (landmarkFall.ts), when the patch has a landmark. */
  let falls: LandmarkFalls | null = null, lastTime = 0;
  /** The landmark standing in place of each building of the area the village leaves out, by the building's index. */
  const landmarkOf = new Map<number, string>();
  let hideHouse: (index: number, isHidden: boolean) => boolean = () => false;
  let damageHouse: (index: number, soot: number, heat: number) => boolean = () => false;
  let houseAt: (index: number) => { x: number; y: number; roof: number } | null = () => null;
  let collapses: HouseCollapses | null = null;
  /** The farm and village kits' props (props.ts), with the houses. */
  let props: Props | null = null;
  /** The rubble kit (ruinPlan.ts KIT), once loaded with the houses. */
  let kit: THREE.BufferGeometry[] | undefined;
  if (s.houses) {
    // The distance to the nearest road's edge (edges.bin R − G, tenths of a metre), for the houses' street sides.
    const eb = await bytesOf(patchEdges), en = p.weights.n, es = p.weights.step;
    const roadEdge = (x: number, y: number) => {
      const i = Math.min(en - 1, Math.max(0, Math.round((x - p.box.x0) / es))), j = Math.min(en - 1, Math.max(0, Math.round((y - p.box.y0) / es))), k = 4 * (j * en + i);
      return (eb[k]! - eb[k + 1]!) / 10;
    };
    const town = townOf(at.patch, (p as { oldTown?: { x: number; y: number } }).oldTown);
    // A patch's summit (the Brocken's station of 1985, summit.ts): the map's buildings inside its wall left out, its own
    // structures drawn in their place. (Left out with a warning if its model does not load: the map's houses stand.)
    const top = SUMMITS[at.patch] ? await summit(new URL(`../../../packed/${SUMMITS[at.patch]!.file}`, import.meta.url).href, SUMMITS[at.patch]!).catch(e => { console.warn(`the summit did not load, the map's houses drawn: ${String(e)}`); return null; }) : null;
    // A patch's landmarks from one model (Sankt Andreasberg's church and bell tower, landmarkSet.ts): the map's buildings
    // they stand on left out. (Left out with a warning if the model does not load: the map's houses stand.)
    const set = LANDMARK_SETS[at.patch] ? await landmarkSet(new URL(`../../../packed/${LANDMARK_SETS[at.patch]!.file}`, import.meta.url).href, LANDMARK_SETS[at.patch]!).catch(e => { console.warn(`the patch's landmarks did not load, the map's houses drawn: ${String(e)}`); return null; }) : null;
    const middleOf = (r: ArrayLike<number>) => { let x = 0, y = 0; for (let k = 0; k < r.length; k += 2) { x += r[k]!; y += r[k + 1]!; } return { x: (2 * x) / r.length, y: (2 * y) / r.length }; };
    // (A rules building a summit's structure stands over (#423's radomes under the GRU's domes) is that structure's: not
    // drawn as a house inside it, where its fall would leave it standing; it falls with the structure.)
    const under = new Map<number, string>();
    const fpAll = footprintsIn(new Float32Array((await bytesOf(buildingsBin)).buffer), (await (await fetch(buildingsJson)).json()) as { offsets: number[]; base: number[]; top: number[] }, p.box, bilinear, town).filter(f => {
      if (!top) return true;
      const c = middleOf(f.ring), over = top.standingOver(c.x, c.y);
      if (over && f.index !== undefined) under.set(f.index, `summit:${over}`);
      return !over && !top.inside(c.x, c.y);
    });
    // (Each landmark's footprint: the map's building it stands in place of, its ruin's outline when it falls.)
    const replaced = new Map((set?.marks ?? []).map(m => [m.name, fpAll.find(f => isReplaced(f.ring, [m]))]));
    const fp = fpAll.filter(f => !set || !isReplaced(f.ring, set.marks));
    // With the far ground, the villages round the patch too (on its heights).
    const farAt = farHeight(grid, p, bilinear), json = (await (await fetch(buildingsJson)).json()) as { offsets: number[]; base: number[]; top: number[] };
    buildings = { bin: new Float32Array((await bytesOf(buildingsBin)).buffer), json };
    const beyond = s.far ? { footprints: footprintsAround(new Float32Array((await bytesOf(buildingsBin)).buffer), json, { x: p.box.x0 + p.box.size / 2, y: p.box.y0 + p.box.size / 2, reach: Math.min(reach, FAR_REACH) }, p.box, farAt), groundAt: farAt } : undefined;
    await s.step?.();
    const v = await village(renderer, fp, { trim: new URL('../../../assets/houses/trim.json', import.meta.url).href, packed: new URL('../../../packed', import.meta.url).href }, bilinear, roadEdge, beyond, town, s.step);
    // The yards' drives to the roads, and the hedges opened where a drive, a road or a farm track crosses them (drives.ts).
    const drives = drivesOf(fp, roadEdge), hedgeBin = openHedges(new Float32Array((await bytesOf(patchHedges)).buffer), drives, roadEdge);
    const hg = await paced(hedgesInPieces(hedgeBin), s.step);
    await s.step?.();
    const summitGroup = top ? top.place(bilinear) : null;
    if (summitGroup) v.group.add(summitGroup);
    const setPlaced = set ? set.place(bilinear) : null;
    if (setPlaced) v.group.add(setPlaced.group);
    const ringOf = (r: ArrayLike<number>) => Array.from({ length: r.length / 2 }, (_, k) => [r[2 * k]!, r[2 * k + 1]!] as [number, number]);
    // (The rubble kit, a fallen landmark's ruin and a big house's heap heaped from; without it, mounds alone, warned.)
    kit = await gltfLoader().loadAsync(RUBBLE_KIT).then(g => KIT.map(name => (g.scene.getObjectByName(name) as THREE.Mesh | undefined)?.geometry ?? (g.scene.getObjectByName(name)?.getObjectsByProperty('isMesh', true)[0] as THREE.Mesh | undefined)?.geometry).filter((q): q is THREE.BufferGeometry => !!q)).then(k => (k.length === KIT.length ? k : undefined)).catch(e => { console.warn(`the rubble kit did not load, the ruins left bare: ${String(e)}`); return undefined; });
    // The landmarks' falls (landmarkFall.ts; their own collapses where 3D Models baked one, landmarkBakes.ts): the
    // village's landmark (Geisa's church, its footprint the town's ring), each of the summit's structures (by its box) and
    // a patch's set (Sankt Andreasberg's). The battle fells them (lookView.ts); `window.__landmarks` fells one too.
    const mark = v.group.getObjectByName('landmark'), ring = town.landmark?.ring.map(([dx, dy]) => [town.landmark!.x + dx, town.landmark!.y + dy] as [number, number]);
    const fallable: Fallable[] = [...(mark ? [{ name: 'church', object: mark, ...(ring ? { ring } : {}) }] : []), ...(summitGroup?.children ?? []).filter(o => o.name && o.name !== 'wall' && !(o as THREE.InstancedMesh).isInstancedMesh).map(o => ({ name: `summit:${o.name}`, object: o })), ...(setPlaced?.placed ?? []).map(q => { const r = replaced.get(q.name); return { name: q.name, object: q.object, ...(r ? { ring: ringOf(r.ring) } : {}) }; })];
    if (fallable.length) {
      // (Their ruins heaped from the rubble kit loaded above; a mound alone if it did not load.)
      const core = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.36, 0.33, 0.3), roughness: 0.95, metalness: 0 });
      falls = landmarkFalls(fallable, bilinear, kit, { make: g => landmarkBakes(at.patch, LANDMARK_DIR, fallable, g, core), core });
      scene.add(falls.group);
      const f = falls;
      (globalThis as unknown as { __landmarks: unknown }).__landmarks = { names: f.names, fall: (name: string) => f.fall(name, lastTime), at: (t: number | null) => f.at(t), over: () => [...landmarkOf] };
      // (Each building of the area the village leaves out, a landmark standing in its place, is that landmark's: the
      // nearest of them, within 80 m. The rules' fallen name buildings by their index.)
      const kept = new Set(fp.flatMap(f2 => (f2.index === undefined ? [] : [f2.index]))), spots = fallable.map(q => { const w = new THREE.Vector3(); q.object.updateMatrixWorld(true); q.object.getWorldPosition(w); return { name: q.name, x: w.x, y: -w.z }; });
      for (const [k, n] of landmarksOver(buildings.json.offsets, buildings.bin, kept, spots, p.box)) landmarkOf.set(k, n);
      for (const [k, n] of under) if (fallable.some(q => q.name === n)) landmarkOf.set(k, n);
    }
    scene.add(v.group, hg, driveRibbons(drives, bilinear));
    parts.houses = [v.group];
    // The pieces the lowest rung leaves out (quality.ts): the wall-foot kit and the chimneys.
    parts.wallfoot = v.group.children.filter(o => o.name === 'wallfoot' || o.name === 'chimneys');
    // Each house mesh's material and its plain twin (houseMaterial.ts), for the picture settings.
    v.group.traverse(o => { const m = o as THREE.Mesh, mt = m.material as THREE.Material | undefined; if (m.isMesh && mt?.userData.plain) houseMats.push({ mesh: m, full: mt, plain: mt.userData.plain as THREE.Material }); });
    parts.hedges = [hg];
    Object.assign(info, { houses: v.counts, houseTriangles: v.triangles });
    roofTopAt = v.roofTopAt;
    hideHouse = v.hide;
    // The houses the battle brings down: the near village's, by their index in the area's buildings (their bakes loaded
    // behind the start; the houses stand, with a warning, if they do not load).
    const byIndex = new Map(fp.filter(f => f.index !== undefined).map(f => [f.index!, f]));
    damageHouse = v.damage;
    // (A house's middle and its roof's top over the ground, worked out once a house.)
    const middles = new Map<number, { x: number; y: number; roof: number } | null>();
    houseAt = k => {
      if (middles.has(k)) return middles.get(k)!;
      const f = byIndex.get(k);
      let at: { x: number; y: number; roof: number } | null = null;
      if (f) {
        let x = 0, y = 0;
        const n = f.ring.length / 2;
        for (let j = 0; j < f.ring.length; j += 2) { x += f.ring[j]!; y += f.ring[j + 1]!; }
        x /= n; y /= n;
        const top = v.roofTopAt(x, y), ground = bilinear(x, y);
        at = { x, y, roof: top === null ? Math.max(3, f.top - f.base) : Math.max(0, top - ground) };
      }
      middles.set(k, at);
      return at;
    };
    collapses = houseCollapses(COLLAPSE_DIR, collapseLook(v.trim, v.sheet, kit), k => byIndex.get(k) ?? null, v.hide, bilinear, v.paintOf);
    // The farm and village kits at their real densities (propPlan.ts): from the patch's fields, roads, houses and
    // gardens, the same every battle.
    if (!OFF_PROPS) {
      const fb = await bytesOf(patchFields), pb = await bytesOf(patchPlots), cell = (x: number, y: number) => 4 * (Math.min(en - 1, Math.max(0, Math.round((y - p.box.y0) / es))) * en + Math.min(en - 1, Math.max(0, Math.round((x - p.box.x0) / es))));
      const pf = (p as unknown as { fields: { step: number; n: number; list: number[][]; edgeUnit?: number } }).fields;
      // (The area's roads touching the patch only: the area has some eighteen thousand.)
      const inBox = ([x, y]: [number, number]) => x >= p.box.x0 && y >= p.box.y0 && x <= p.box.x0 + p.box.size && y <= p.box.y0 + p.box.size;
      const roads = ((await (await fetch(networkJson)).json()) as { roads: { pts: [number, number][]; width?: number }[] }).roads.filter(r => r.pts.some(inBox));
      const plan = propPlan({
        houses: fp.filter(f => f.index !== undefined).map(f => ({ index: f.index!, ring: f.ring, isBarn: v.paintOf(f.index!)?.wall === 'wall_barn_boards' })),
        fields: { x0: p.box.x0, y0: p.box.y0, step: pf.step, n: pf.n, cells: fb, list: pf.list, edgeUnit: pf.edgeUnit ?? 1 },
        roadAt: roadEdge, houseAt: (x, y) => eb[cell(x, y) + 3]! / 10 - 12.8, plotAt: (x, y) => pb[cell(x, y)]!, roads,
        hedges: hedgeRuns(hedgeBin), drives,
      });
      props = propsLayer(plan, PROPS_DIR, bilinear);
      scene.add(props.group);
      Object.assign(info, { props: plan.length });
    }
    scene.add(collapses.group);
    // (The bakes loaded and their warm-up stood in the scene before the build ends, so the view's warm-up behind the table
    // builds their pipelines with the world's: at most COLLAPSE_WAIT_MS.)
    await Promise.race([collapses.ready, new Promise(done => setTimeout(done, COLLAPSE_WAIT_MS))]);
    // (`?hideHouses=12,40`: those buildings left out from the start, the check of the hide.)
    for (const k of (new URLSearchParams(globalThis.location?.search ?? '').get('hideHouses') ?? '').split(',').filter(Boolean)) hideHouse(Number(k), true);
    await s.stage?.('houses', scene, camera, follow);
  }
  if (s.tanks) {
    // The primary road into Geisa from the south (network.json r5316), from its end at the village backwards.
    const net = (await (await fetch(networkJson)).json()) as { roads: { id: string; pts: [number, number][] }[] };
    const road = net.roads.find(r => r.id === 'r5316')!, line = [...road.pts].reverse();
    const size = new URLSearchParams(location.search).get('tanks') === 'real' ? 'real' : 'drawn';
    const c = await column(new URL('../../../packed/vehicles/t72.glb', import.meta.url).href, line.slice(1), { count: balance.column.types.length, gap: balance.column.gap, body: balance.column.body, size }, groundAt);
    scene.add(c.group);
    Object.assign(info, { tanks: { size, scale: c.scale, at: c.at.length } });
  }
  // The farm tracks' ruts and concrete strips, along their lines (tracks.ts).
  if (s.edges) {
    const net = (await (await fetch(networkJson)).json()) as { roads: { cls?: string; surface?: string; pts: [number, number][] }[] };
    scene.add(tracks(net.roads, p.box, bilinear));
    await s.step?.();
  }
  let near: NearGround | undefined;
  if (s.near && fields && edges) {
    near = nearGround({ p, heights, weights, colors: color, fields, edges, plots });
    await s.step?.();
    scene.add(near.mesh);
    parts.near = [near.mesh];
  }
  /** What changes with the camera before a frame from `cam`: the stands, the woods' bands, the hull's reach (past the
   * stand-ins'), the near grass. */
  const prepareFor = (cam: THREE.PerspectiveCamera) => { stands?.update(cam); if (woods) { woods.update(cam); hullFrom.value = woods.bands.standIn; } near?.update(cam); };
  const draw = { render: async () => { prepareFor(camera); await drawn.render(); } };
  const inset = async (from: THREE.Camera, target: THREE.RenderTarget) => {
    // No shadow pass of its own (the cascades follow the main camera; a second set doubled the frame): the subject is
    // lit, its own shadow on the ground left out at that size.
    const was = renderer.getRenderTarget(), shadows = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(target);
    await renderer.renderAsync(scene, from);
    renderer.setRenderTarget(was);
    renderer.shadowMap.enabled = shadows;
  };
  /** The ground drawn plain (the picture settings' low rungs): its colour baked once from above into a texture, then a
   * plain lit material reading it (on a weak device the full ground's eight layers, fields and edges were its largest
   * cost); `false` puts the full material back. */
  let full: THREE.Material | null = null, lite: THREE.MeshStandardNodeMaterial | null = null;
  const setGroundLite = (on: boolean, houses = on) => {
    full ??= ground.material as THREE.Material;
    if (on && !lite) { const b = groundBake(ground, full as THREE.MeshStandardNodeMaterial, p); drawBake(renderer, b); lite = b.material; }
    (ground as THREE.Mesh).material = on ? lite! : full;
    // (The water's detail by the rung's ground: the plain rungs' fewer waves, waterLook.ts.)
    waterDetail.value = on ? 0 : 1;
    for (const h of houseMats) h.mesh.material = houses ? h.plain : h.full;
  };
  const prepareGroundLite = async () => {
    full ??= ground.material as THREE.Material;
    if (lite) return;
    const b = groundBake(ground, full as THREE.MeshStandardNodeMaterial, p), was = renderer.getRenderTarget();
    renderer.setRenderTarget(b.target);
    try { await renderer.compileAsync(b.scene, b.camera); } finally { renderer.setRenderTarget(was); }
    await s.step?.();
    if (lite) return;
    drawBake(renderer, b);
    lite = b.material;
  };
  const dispose = () => {
    freeScene([scene, overlay.scene], [full, lite, ...houseMats.flatMap(h => [h.full, h.plain])].filter((m): m is THREE.Material => !!m));
    (drawn as { dispose?(): void }).dispose?.();
  };
  const footprint = (k: number) => {
    const o = buildings?.json.offsets;
    if (!buildings || !o || k < 0 || k + 1 >= o.length) return null;
    return { ring: buildings.bin.subarray(2 * o[k]!, 2 * o[k + 1]!), height: buildings.json.top[k]! - buildings.json.base[k]! };
  };
  return { hideHouse: (index: number, isHidden: boolean) => hideHouse(index, isHidden), damageHouse: (index: number, soot: number, heat: number) => damageHouse(index, soot, heat), houseAt: (index: number) => houseAt(index), get collapses() { return collapses; }, get props() { return props; }, scorch, landmarkDust: (now: number) => { lastTime = now; return falls?.update(now) ?? []; }, fellLandmark: (index: number, t: number) => { const n = landmarkOf.get(index); return n ? (falls?.fall(n, t) ?? false) : false; }, standLandmarks: () => falls?.stand(), footprint, reach: s.far ? reach : 0, marks, scene, camera, sun, ground, patch: p, setGroundLite, prepareGroundLite, prepareFor, groundAt, surfaceAt: bilinear, roofTopAt: (x: number, y: number) => roofTopAt(x, y), render: draw.render, renderAsIs: () => drawn.render(), woods, info, inset, overlay, near, parts, dispose, post: 'setMood' in drawn ? (drawn as unknown as NonNullable<LookScene['post']>) : undefined };
}

/** The plain ground's bake, to be drawn (drawBake): the ground's colour from above into a texture (GROUND_BAKE texels a
 * side over the patch), and a plain lit material reading it by the world's east and north. */
interface GroundBake { scene: THREE.Scene; camera: THREE.OrthographicCamera; target: THREE.RenderTarget; material: THREE.MeshStandardNodeMaterial }

/** `bake` drawn into its texture. */
function drawBake(renderer: THREE.WebGPURenderer, bake: GroundBake): void {
  const was = renderer.getRenderTarget(), tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(bake.target);
  // (The water baked with its plain sky, waterLook.ts.)
  const detail = waterDetail.value;
  waterDetail.value = 0;
  renderer.render(bake.scene, bake.camera);
  waterDetail.value = detail;
  renderer.setRenderTarget(was);
  renderer.toneMapping = tone;
}

/** The plain ground's bake of `ground` (its `full` material's colour) over patch `p`, not yet drawn. */
function groundBake(ground: THREE.Mesh, full: THREE.MeshStandardNodeMaterial, p: PatchFile): GroundBake {
  const { x0, y0, size } = p.box, target = new THREE.RenderTarget(GROUND_BAKE, GROUND_BAKE, { type: THREE.HalfFloatType });
  target.texture.generateMipmaps = true;
  target.texture.minFilter = THREE.LinearMipmapLinearFilter;
  const flat = new THREE.MeshBasicNodeMaterial();
  flat.colorNode = full.colorNode;
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(ground.geometry, flat), cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, -10000, 10000);
  scene.add(mesh);
  // Straight down over the patch's middle, north up the picture.
  cam.position.set(x0 + size / 2, 5000, -(y0 + size / 2));
  cam.up.set(0, 0, -1);
  cam.lookAt(x0 + size / 2, 0, -(y0 + size / 2));
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  // (A WebGPU render target's rows run from its top, the picture's north edge: north is v = 0. Read the other way the
  // ground came out mirrored north to south, fields and yards where they are not; seen as washed crops, pale blocks.)
  mat.colorNode = texture(target.texture, vec2(positionWorld.x.sub(x0).div(size), float(1).sub(positionWorld.z.negate().sub(y0).div(size)))).rgb;
  return { scene, camera: cam, target, material: mat };
}
