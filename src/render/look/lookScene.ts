/**
 * The look's scene (a video game: the look pages, the owner's preview, the game's look view (lookView.ts) and the map
 * room's relief bake draw the same picture): the patch's ground (src/render/ground/patchGround.ts), the area's 30 m
 * grid round it as a plain backdrop coloured by land class out to the haze (world/backdrop.ts), the day's light, the
 * marks' layer and the post chain; then the world parts the step asks for, in order (world/worldPart.ts): the woods, the
 * far ground, the village, the tank column, the farm tracks and the near ground.
 *
 * @module
 */
import { loadFaces } from '../marks/faces';
import { markLayer, type MarkLayer } from '../marks/markLayer';
import { markUniforms, type MarkUniforms } from '../marks/markNode';
import { paced, type Step } from '../core/paced';
import { freeScene } from './freeScene';

import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { decodeGrid, type AreaFile } from '../../area/area';
import { arrayFromStrip, groundMaterial, patchMeshInPieces, patchOf, weightTextures, type PatchFile, type PatchJson } from '../ground/patchGround';
import { fieldTextures } from '../ground/fieldShading';
import { edgeTextures } from '../ground/hardEdges';
import { lightTheDay } from './daylight';
import { dayPost } from './postChain';
import { depthHaze } from './depthHaze';
import { REACH as FAR_REACH } from '../ground/farGround';
import type { NearGround } from '../ground/nearGround';
import type { Box } from '../trees/areaForest';
import { noScorch, type Scorch } from '../trees/scorch';
import { BANDS, type Forest } from '../trees/forest';
import type { HouseCollapses } from '../destruction/collapse';
import type { Props } from '../props/props';
import type { LoosePuff } from '../units/smoke';
import { steadyShadowPass } from '../core/steadyShadowPass';
import { DEFAULT_PLACE, type Place } from '../core/patchFiles';
import { textFlag } from '../core/flags';
import { plotTextures } from '../houses/gardens';
import colorStrip from '../../../assets/ground/ground-color.jpg?url';
import normalStrip from '../../../assets/ground/ground-normal.jpg?url';
import roughStrip from '../../../assets/ground/ground-roughness.jpg?url';
import { bytesOf, gunzip, jsonOf, patchUrls } from './world/patchData';
import { backdrop } from './world/backdrop';
import { plainGround, startGroundBake } from './world/groundBake';
import type { GroundDrawn } from '../ground/nearFar';
import { fieldProofPost, lightBySun } from './world/fieldProofLight';
import { noVillage } from './world/villagePart';
import type { WorldContext, WorldPart, WorldState } from './world/worldPart';
import { woodsPart } from './world/woodsPart';
import { farPart } from './world/farPart';
import { villagePart } from './world/villagePart';
import { nearPart, tanksPart, tracksPart } from './world/minorParts';
import { riverPart } from './world/riverPart';
import { deckHeight } from '../bridges/bridgeKit';
import { riverBanks } from '../ground/hardEdges';
import { BATTLE_NEAR } from '../ground/groundBias';
import type { PatchBox } from '../../area/patchBox';

/** Geisa's middle in the area's frame, m (50.7155 N, 9.9524 E): its patch's middle (the look pages' views are set
 * round it). */
export const GEISA = { x: 900, y: -4376 };
/** The backdrop's half-width round the patch, m (the full-area measure's reaches further: lookScene). */
const BACKDROP_M = 7000;
/** The haze's colour (the sky near the horizon). */
const HAZE = 0xb4c6d6;

/** The play area for the full-area measure: 16 × 12 km round the patch's middle `mid` (the area's frame, m). */
const playBox = (mid: { x: number; y: number }): Box => ({ x0: mid.x - 8000, y0: mid.y - 6000, w: 16000, h: 12000 });

/** The world's parts, in the order they are built (each where the step asks for it): a new kind of world part is its
 * own file and one entry here. */
const WORLD_PARTS: readonly WorldPart[] = [woodsPart, farPart, villagePart, riverPart, tanksPart, tracksPart, nearPart];

/** What a scene draws over the patch's ground (the look pages' steps ask for a few, the game's view for most). */
export interface PatchStep {
  fields: boolean; sun?: boolean; edges?: boolean; day?: boolean; trees?: boolean; near?: boolean;
  /** The full-area measure: the whole play area's trees (areaForest.ts, forest.ts) and the canopy hull. */
  area?: boolean;
  /** The village: the houses, their chimneys and the landmarks (src/render/houses; world/villagePart.ts). */
  houses?: boolean;
  /** The look pages' tank column on the road into Geisa from the south, drawn (the rules' size) or real (?tanks=). */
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
  /** The ground's bake started with the ground (its shader compiled while the rest is built): where the first settings
   * draw with it (groundBake.ts startGroundBake). */
  bakeEarly?: boolean;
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
  /** Building `k` of the area package (buildings.json's order, as a building place names it): its outline (x, y
   * pairs, m) and its height over its base, m; null when the patch's buildings are not loaded or it has none. */
  footprint?(k: number): { ring: Float32Array; height: number } | null;
  surfaceAt(x: number, y: number): number;
  /** The driving surface of the world's own bridges at (x, y) (riverPart.ts), or null off them. */
  deckAt(x: number, y: number): number | null;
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
  /** The ground drawn in full, full near and baked far (G5), or plain (baked from above), and the houses plain or in
   * full: the picture settings' ground (groundBake.ts). */
  setGround(drawn: GroundDrawn, plainHouses: boolean): void;
  /** The ground's bake made ahead, its shader built by the GPU's compiler in the background (else baked at the first
   * setGround that needs it, in one frame: 1.4 s at a laptop rung on the 5080, its pipeline made at once). */
  prepareBake(): Promise<void>;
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

/** The marks' square (src/render/marks: its grids are square): round the patch's middle, the patch's longer side and
 * MARK_MARGIN beyond it each way. */
function marksSquare(box: PatchBox): { x0: number; y0: number; size: number } {
  const size = Math.max(box.w, box.h) + 2 * MARK_MARGIN;
  return { x0: box.x0 + box.w / 2 - size / 2, y0: box.y0 + box.h / 2 - size / 2, size };
}

/** The look's scene for step `s`, drawn by `renderer` (WebGPU, its KTX2 loader made). */
export async function createLookScene(renderer: THREE.WebGPURenderer, s: PatchStep): Promise<LookScene> {
  const at = s.place ?? DEFAULT_PLACE, urls = patchUrls(at);
  const p = patchOf(await jsonOf<PatchJson>(urls.patchJson)), { nx: n, ny: rows } = p.heights;
  // (The banks' damp paint only where the patch's rivers are courses carved by the bake: set before the ground's
  // material is made or baked, hardEdges.ts.)
  riverBanks.value = p.rivers?.list.length ? 1 : 0;
  // The patch's middle: the sun's and the haze's centre, and the full-area measure's play box.
  const mid = { x: p.box.x0 + p.box.w / 2, y: p.box.y0 + p.box.h / 2 }, given = s.reach ?? (Number(textFlag('farReach')) || null);
  const play = s.reach ? { x0: mid.x - s.reach, y0: mid.y - s.reach, w: 2 * s.reach, h: 2 * s.reach } : playBox(mid);
  const heights = new Float32Array((await bytesOf(urls.heights)).buffer);
  // (One after another behind the sand table, `step` given, so their uploads fall in different frames; at once else.)
  const strips = [[colorStrip, true], [normalStrip, false], [roughStrip, false]] as const, made: THREE.DataArrayTexture[] = [];
  if (s.step) for (const [url, isColor] of strips) made.push(await arrayFromStrip(renderer, url, 8, isColor, s.step));
  else made.push(...await Promise.all(strips.map(([url, isColor]) => arrayFromStrip(renderer, url, 8, isColor))));
  const [color, normal, roughness] = made as [THREE.DataArrayTexture, THREE.DataArrayTexture, THREE.DataArrayTexture];
  const edges = s.edges ? edgeTextures(p, await bytesOf(urls.edges), await bytesOf(urls.edges2)) : undefined;
  const fields = s.fields ? fieldTextures(p as Parameters<typeof fieldTextures>[0], await bytesOf(urls.fields)) : undefined;
  const weights = weightTextures(p, await bytesOf(urls.weights));
  const plots = s.houses ? plotTextures(p, await bytesOf(urls.plots)) : undefined;
  await s.step?.();
  const ground = new THREE.Mesh(await paced(patchMeshInPieces(p, heights), s.step), groundMaterial(p, weights, { color, normal, roughness }, fields, edges, !!s.day, plots));
  // (The ground's bake sent to the GPU's compiler now, where the first settings draw with it: compiled while the rest is
  // built, not waited for at its end, groundBake.ts startGroundBake.)
  const early = s.bakeEarly ? startGroundBake(renderer, ground, p) : undefined;
  await s.step?.();
  const area = await jsonOf<AreaFile>(urls.groundJson);
  const scene = new THREE.Scene();
  // (Its shadow pass's material keeps its version: steadyShadowPass.ts.)
  steadyShadowPass(scene);
  scene.background = new THREE.Color(HAZE);
  scene.fog = new THREE.Fog(HAZE, 3000, 12000);
  // The far ground (its paint, roads, woods' line) over the whole area: the sand table shows the world laid in over all of
  // it, at one detail (full detail over the whole map on the table); out to FAR_REACH only, the Harz's and Lubeck's
  // tables showed the world round the mission as a block in a plainer map. Its villages' houses stay within FAR_REACH (a
  // merged mesh over Lubeck's whole area passed the GPU's buffer limit). `?farReach=` holds it at a reach (the
  // measures').
  const ag = area.grid, corners = [ag.x0 - mid.x, ag.x0 + (ag.nx - 1) * ag.step - mid.x, ag.y0 - mid.y, ag.y0 + (ag.ny - 1) * ag.step - mid.y];
  const reach = given ?? Math.max(FAR_REACH, ...corners.map(Math.abs)) + 30;
  const gridRaw = await gunzip(await (await fetch(urls.groundBin)).arrayBuffer());
  // (With the far ground, the backdrop only beyond its reach: under it, it showed through along long strips. With the
  // whole area's trees, out past the far ground's reach.)
  scene.add(ground, await paced(backdrop(area, gridRaw, p, s.far ? reach - 120 : 0, s.area ? Math.max(11000, reach + 500) : BACKDROP_M), s.step));
  await s.step?.();
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
  sun.position.set(-3000, 4200, 1500);
  scene.add(sun, new THREE.HemisphereLight(0xc4d8f0, 0x5a5040, 1.1));
  if (s.day) lightTheDay(renderer, scene, sun, ground, new THREE.Vector3(mid.x, 300, -mid.y));
  if (s.day && s.far) depthHaze(scene);
  else if (s.sun) lightBySun(renderer, scene, sun, ground, mid);
  const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, BATTLE_NEAR, 40000), info: Record<string, unknown> = {};
  const hullFrom = uniform(BANDS.standIn);
  const grid = { ...area.grid, ...decodeGrid(area.grid, gridRaw) };
  await s.step?.();
  /** The scene's parts by name (the picture settings' measure hides them one by one: ?hide=). */
  const parts: Record<string, THREE.Object3D[]> = { ground: [ground] };
  /** What the world parts leave for the scene. */
  const world: WorldState = { scorch: null, village: noVillage(), houseMats: [] };
  const overlay = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 50) };
  // The marks in the world (src/render/marks), over the patch and MARK_MARGIN round it, laid on by the day's chain.
  const marks = s.day ? { layer: markLayer(marksSquare(p.box)), u: markUniforms() } : undefined;
  // (?marksWorld=0 to 1: how far the marks are matched to the world; ?marksFaint: a hidden mark's strength.)
  // (The marks' text from the faces' atlas, drawn as the fonts arrive: text waits for it, nothing else does.)
  if (marks) void loadFaces();
  if (marks) { marks.u.world.value = Number(textFlag('marksWorld') ?? 0); marks.u.faint.value = Number(textFlag('marksFaint') ?? 0.3); }
  const drawn = s.day ? dayPost(renderer, scene, camera, overlay, marks ? { gpu: marks.layer.gpu, u: marks.u } : undefined) : s.sun ? fieldProofPost(renderer, scene, camera) : { render: () => renderer.renderAsync(scene, camera) };
  // (Plain, not through the post chain: drawn through it they cost about a second more and did not shorten the first
  // frame of the game.)
  // The trees' own meshes are left out of these pictures (the canopy hull still shows the woods): drawn once outside the
  // post chain, the near and middle trees never drew in it afterwards (the woods were found bare in the game).
  const follow = async () => {
    const trees = [world.woods?.group, world.stands?.group].filter((g): g is THREE.Group => !!g);
    // (The hull drawn from the camera out, so the woods show in them whole.)
    const from = hullFrom.value;
    hullFrom.value = 0;
    for (const g of trees) g.visible = false;
    renderer.render(scene, camera);
    for (const g of trees) g.visible = true;
    hullFrom.value = from;
  };
  await s.stage?.('ground', scene, camera, follow);
  noScorch();
  const groundAt = (x: number, y: number) => {
    const i = Math.round((x - p.box.x0) / p.heights.step), j = Math.round((y - p.box.y0) / p.heights.step);
    if (i < 0 || j < 0 || i >= n || j >= rows) {
      // Outside the patch: the area's 30 m grid.
      const gi = Math.min(grid.nx - 1, Math.max(0, Math.round((x - grid.x0) / grid.step))), gj = Math.min(grid.ny - 1, Math.max(0, Math.round((y - grid.y0) / grid.step)));
      return grid.heights[gj * grid.nx + gi]!;
    }
    return heights[j * n + i]!;
  };
  // The drawn ground, bilinear between the patch's heights (as the ground's mesh lies, to a centimetre): the houses'
  // walls stand on it, the game's vehicles are draped on it.
  const hs = p.heights.step, bilinear = (x: number, y: number) => {
    const gx = Math.min(n - 1.001, Math.max(0, (x - p.box.x0) / hs)), gy = Math.min(rows - 1.001, Math.max(0, (y - p.box.y0) / hs));
    const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * n + i;
    return (heights[k]! * (1 - u) + heights[k + 1]! * u) * (1 - v) + (heights[k + n]! * (1 - u) + heights[k + n + 1]! * u) * v;
  };
  // The world's parts, each where the step asks for it, a picture of the world so far at the end of each stage.
  const context: WorldContext = { renderer, s, at, p, urls, heights, grid, groundAt, bilinear, scene, sun, play, reach, textures: { color, weights, fields, edges, plots }, hullFrom, ...(s.step ? { step: s.step } : {}), ...(marks ? { treesMade: (trees: Float32Array) => marks.layer.startWoods(trees) } : {}), parts, info, world };
  for (const part of WORLD_PARTS) {
    if (!part.isIn(s)) continue;
    await part.build(context);
    const stage = part.stage?.(s);
    if (stage) await s.stage?.(stage, scene, camera, follow);
  }
  const { woods, stands, near, scorch, village } = world;
  // (The marks' closed woods, where the projector's ink lies on one canopy: markNode.ts.)
  if (marks && world.areaTrees) await marks.layer.setWoods(world.areaTrees.trees, s.step);
  // (And its buildings, whose roofs take the ink on their own plane: the patch's, and those beyond it that join the
  // battle, villagePart.ts.)
  if (marks) await marks.layer.setRoofs((x, y) => village.roofTopAt(x, y), village.within ?? p.box, s.step);
  /** What changes with the camera before a frame from `viewer`: the stands, the woods' bands, the hull's reach (past the
   * stand-ins'), the near grass. */
  const prepareFor = (viewer: THREE.PerspectiveCamera) => { stands?.update(viewer); if (woods) { woods.update(viewer); hullFrom.value = woods.bands.standIn; } near?.update(viewer); };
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
  /** The ground drawn plain (the picture settings' low rungs), and the houses' plain twins (world/groundBake.ts). */
  const plain = plainGround(renderer, ground, p, world.houseMats, s.step, early);
  const dispose = () => {
    freeScene([scene, overlay.scene], [...plain.materials(), ...world.houseMats.flatMap(h => [h.full, h.plain])]);
    (drawn as { dispose?(): void }).dispose?.();
  };
  const footprint = (k: number) => {
    const b = village.buildings, o = b?.json.offsets;
    if (!b || !o || k < 0 || k + 1 >= o.length) return null;
    return { ring: b.bin.subarray(2 * o[k]!, 2 * o[k + 1]!), height: b.json.top[k]! - b.json.base[k]! };
  };
  return {
    hideHouse: (index, isHidden) => village.hideHouse(index, isHidden),
    damageHouse: (index, soot, heat) => village.damageHouse(index, soot, heat),
    houseAt: index => village.houseAt(index),
    collapses: village.collapses,
    props: village.props,
    scorch,
    landmarkDust: now => village.landmarkDust(now),
    fellLandmark: (index, t) => village.fellLandmark(index, t),
    standLandmarks: () => village.standLandmarks(),
    footprint,
    reach: s.far ? reach : 0,
    marks, scene, camera, sun, ground, patch: p,
    setGround: (drawn, plainHouses) => plain.setGround(drawn, plainHouses),
    prepareBake: () => plain.prepareBake(),
    prepareFor, groundAt, surfaceAt: bilinear,
    deckAt: (x, y) => (world.decks?.length ? deckHeight(world.decks, x, y) : null),
    roofTopAt: (x, y) => village.roofTopAt(x, y),
    render: draw.render,
    renderAsIs: () => drawn.render(),
    woods, info, inset, overlay, near, parts, dispose,
    post: 'setMood' in drawn ? (drawn as unknown as NonNullable<LookScene['post']>) : undefined,
  };
}
