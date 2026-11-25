/**
 * The look trial's patch page (steps 1 on: look/step<N>.html): the patch round Geisa drawn with what each step has
 * added, at the three fixed heights every step is pictured from (about 1,500 m, 300 m and treetop). The patch (2 km) is drawn by
 * src/render/ground/patchGround.ts. Round it, out to the haze, the area's 30 m grid stands as a plain backdrop coloured
 * by land class. A development page; tools/look/measure.mjs takes its pictures and frame times.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { mrt, normalView, output, pass, uniform } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { decodeGrid, type AreaFile } from '../../area/area';
import { startReport } from './report';
import { arrayFromStrip, groundMaterial, patchMesh, weightTextures, type PatchFile } from '../ground/patchGround';
import { fieldTextures } from '../ground/fieldShading';
import { edgeTextures } from '../ground/hardEdges';
import { cascadeShadows, dayPost, lightTheDay } from './daylight';
import { treeStands, type TreeStands } from '../trees/treeStands';
import { ktx2Loader } from './ktx2';
import { nearGround, type NearGround } from '../ground/nearGround';
import { areaTrees, type Box } from '../trees/areaForest';
import { BANDS, forest, type Forest } from '../trees/forest';
import { canopyHull } from '../trees/canopyHull';
import { footprintsIn, village } from '../houses/village';
import { column } from '../units/column';
import { listenCamera } from '../../ui/camera';
import type { CameraState } from '../view';
import networkJson from '../../../areas/pointalpha-1985/network.json?url';
import balance from '../../balance.json';
import buildingsBin from '../../../areas/pointalpha-1985/buildings.bin?url';
import buildingsJson from '../../../areas/pointalpha-1985/buildings.json?url';
import patchPlots from '../../../areas/pointalpha-1985/patch-geisa/plots.bin?url';
import patchHedges from '../../../areas/pointalpha-1985/patch-geisa/hedges.bin?url';
import { hedges, plotTextures } from '../houses/gardens';
import groundJson from '../../../areas/pointalpha-1985/ground.json?url';
import groundBin from '../../../areas/pointalpha-1985/ground.bin?url';
import patchJson from '../../../areas/pointalpha-1985/patch-geisa/patch.json?url';
import patchHeights from '../../../areas/pointalpha-1985/patch-geisa/heights.bin?url';
import patchWeights from '../../../areas/pointalpha-1985/patch-geisa/weights.bin?url';
import patchFields from '../../../areas/pointalpha-1985/patch-geisa/fields.bin?url';
import patchEdges from '../../../areas/pointalpha-1985/patch-geisa/edges.bin?url';
import patchEdges2 from '../../../areas/pointalpha-1985/patch-geisa/edges2.bin?url';
import patchTrees from '../../../areas/pointalpha-1985/patch-geisa/trees.bin?url';
import colorStrip from '../../../assets/ground/ground-color.jpg?url';
import normalStrip from '../../../assets/ground/ground-normal.jpg?url';
import roughStrip from '../../../assets/ground/ground-roughness.jpg?url';

/** Geisa's middle in the area's frame, m (50.7155 N, 9.9524 E). */
const GEISA = { x: 900, y: -4376 };
/** The backdrop's half-width round the patch, m. */
let BACKDROP = 7000;
/** The haze's colour (the sky near the horizon). */
const HAZE = 0xb4c6d6;

/** The three heights every step is pictured from: the camera's distance from Geisa's middle along its line of sight,
 * m, its angle above the ground, °, and its bearing from Geisa, ° from north. */
export const VIEWS: Record<string, { dist: number; el: number; from: number; at?: { x: number; y: number } }> = {
  high: { dist: 1500, el: 35, from: 200 },
  mid: { dist: 300, el: 30, from: 210 },
  treetop: { dist: 260, el: 5, from: 225 },
  // From step 2: 300 m over the fields east of Geisa (the three views above are centred on the village).
  fields: { dist: 320, el: 32, from: 230, at: { x: 1620, y: -4700 } },
  // From the field proof: standing about 16 m over a field (treetop height over the farmland).
  fieldsLow: { dist: 95, el: 10, from: 230, at: { x: 1600, y: -4660 } },
  // From step 3: one edge close up, about 35 m over the village's main crossing (roads, verges, yards).
  edge: { dist: 60, el: 35, from: 200, at: { x: 900, y: -4376 } },
  // From step 5: a wood south-west of the village from about 60 m up, the sun behind the camera.
  wood: { dist: 380, el: 9, from: 200, at: { x: 600, y: -4800 } },
  // From step 4b: standing at a field's edge, about 3 m up (the near ground's grass and stalks).
  ground: { dist: 25, el: 7, from: 230, at: { x: 1600, y: -4660 } },
  // From step 6: Geisa's church and the old town round it, from about 40 m up.
  church: { dist: 150, el: 16, from: 150, at: { x: 705, y: -4459 } },
  // The roofs' forms: the newer streets west of the old town (cross gables, hips, roof windows), from about 40 m up.
  street: { dist: 150, el: 16, from: 200, at: { x: 345, y: -4165 } },
  // The walls' feet close up (wallFoot.ts): a garden's houses from about 25 m up.
  foot: { dist: 45, el: 34, from: 200, at: { x: 330, y: -4180 } },
  // The tank trial: the column on the road into Geisa from the south, from the play camera's 300 and 800 m.
  tank300: { dist: 424, el: 45, from: 250, at: { x: 1186, y: -4990 } },
  tank800: { dist: 1131, el: 45, from: 250, at: { x: 1186, y: -4990 } },
  tankLow: { dist: 120, el: 14, from: 250, at: { x: 1190, y: -4880 } },
};

/** The play area for the full-area measure: 16 × 12 km round Geisa (the area's frame, m). */
const PLAY: Box = { x0: GEISA.x - 8000, y0: GEISA.y - 6000, w: 16000, h: 12000 };
/** The views of the full-area measure: over the area's densest wood (95 % forest within 2 km), from treetop height
 * and from 500 m, and from the highest camera (about 3 km up). */
export const AREA_VIEWS: typeof VIEWS = {
  areaWood: { dist: 300, el: 12, from: 250, at: { x: 5900, y: -7876 } },
  areaHill: { dist: 1200, el: 25, from: 250, at: { x: 5900, y: -7876 } },
  areaHigh: { dist: 4000, el: 50, from: 200, at: { x: GEISA.x, y: GEISA.y } },
  // The play camera (the lead's typical frame: a wood's edge, fields and the village): 300, 800 and 1,500 m up, 45°,
  // the sun from the side (shadows across the view, not hidden behind the trees).
  play300: { dist: 424, el: 45, from: 110, at: { x: 1100, y: -4750 } },
  play800: { dist: 1131, el: 45, from: 110, at: { x: 1100, y: -4750 } },
  play1500: { dist: 2121, el: 45, from: 110, at: { x: 1100, y: -4750 } },
};

/** The tree files (3D MODELS' assets/trees, packed by tools/bake/pack.ts: a species' shapes as its file's scenes), in
 * trees.bin's variant order (tools/bake/trees.ts VARIANTS). */
const TREE_FILES = ['spruce#0', 'spruce#1', 'beech#0', 'beech#1', 'oak#0', 'oak#1', 'apple#0'].map(v => { const [f, n] = v.split('#'); return `${new URL(`../../../packed/trees/${f}.glb`, import.meta.url).href}#${n}`; });


/** The colour of each land class on the backdrop (the area's LAND codes). */
const BACKDROP_COLOR: Record<number, number> = { 0: 0x6b8a45, 1: 0x8a7552, 2: 0x2f4a2a, 3: 0x7d7a72, 5: 0x3c5a6e, 6: 0x3c5a6e, 7: 0x7a7a6c, 16: 0x3c5a6e };

/** The area's grid round the patch as a mesh coloured by class, out to BACKDROP: shared corners, so the colours blend
 * between cells, and 1.5 m below the grid, so the patch (on the same heights) covers it where they overlap with no gap
 * between them. */
function backdrop(file: AreaFile, raw: Uint8Array, p: PatchFile): THREE.Mesh {
  const g = file.grid, { heights, classes } = decodeGrid(g, raw), c = new THREE.Color();
  const cx = p.box.x0 + p.box.size / 2, cy = p.box.y0 + p.box.size / 2;
  const i0 = Math.max(0, Math.floor((cx - BACKDROP - g.x0) / g.step)), i1 = Math.min(g.nx - 1, Math.ceil((cx + BACKDROP - g.x0) / g.step));
  const j0 = Math.max(0, Math.floor((cy - BACKDROP - g.y0) / g.step)), j1 = Math.min(g.ny - 1, Math.ceil((cy + BACKDROP - g.y0) / g.step));
  const w = i1 - i0 + 1, h = j1 - j0 + 1, pos = new Float32Array(w * h * 3), col = new Float32Array(w * h * 3), idx: number[] = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = (j0 + j) * g.nx + i0 + i, v = j * w + i;
    pos.set([g.x0 + (i0 + i) * g.step, heights[k]! - 1.5, -(g.y0 + (j0 + j) * g.step)], 3 * v);
    c.setHex(BACKDROP_COLOR[classes[k]!] ?? 0x6b8a45).convertSRGBToLinear();
    col.set([c.r, c.g, c.b], 3 * v);
    if (i < w - 1 && j < h - 1) idx.push(v, v + 1, v + w, v + 1, v + w + 1, v + w);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 }));
}

/** The bytes of every buffer the scene's meshes hold (vertices, indices, instance lists): the GPU memory they take,
 * less the textures'. */
function bufferBytes(scene: THREE.Scene): number {
  const seen = new Set<unknown>();
  let bytes = 0;
  const add = (a: { array: ArrayLike<number> & { byteLength: number } } | null | undefined) => { if (a && !seen.has(a)) { seen.add(a); bytes += a.array.byteLength; } };
  scene.traverse(o => {
    const m = o as THREE.Mesh & Partial<THREE.InstancedMesh>;
    if (!m.isMesh) return;
    for (const a of Object.values(m.geometry.attributes)) add(a as never);
    add(m.geometry.index as never);
    add(m.instanceMatrix as never);
  });
  return bytes;
}

/** Gunzips bytes. */
async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
const bytesOf = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());

/** The camera put at view `v` round Geisa, on the patch's ground. */
function place(camera: THREE.PerspectiveCamera, v: (typeof VIEWS)[string] & object, groundAt: (x: number, y: number) => number): void {
  const c = v.at ?? GEISA, el = (v.el * Math.PI) / 180, az = (v.from * Math.PI) / 180, gz = groundAt(c.x, c.y);
  const x = c.x + Math.sin(az) * Math.cos(el) * v.dist, y = c.y + Math.cos(az) * Math.cos(el) * v.dist;
  const z = Math.max(groundAt(x, y) + Math.min(20, v.dist * 0.12), gz + Math.sin(el) * v.dist);
  camera.position.set(x, z, -y);
  camera.lookAt(c.x, gz, -c.y);
}

/** The field proof's light (a first part of step 4): a sun about 30° high from the south-west, so rows rake and
 * catch it; shadows over the patch; less fill, so the sun's side and the shade's side differ. */
function lightBySun(renderer: THREE.WebGPURenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, ground: THREE.Mesh): void {
  const el = (30 * Math.PI) / 180, az = (225 * Math.PI) / 180;
  sun.position.set(GEISA.x + Math.sin(az) * Math.cos(el) * 5000, 300 + Math.sin(el) * 5000, -(GEISA.y + Math.cos(az) * Math.cos(el) * 5000));
  sun.target.position.set(GEISA.x, 300, -GEISA.y);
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
}

/** The page: the ground made, lit and drawn with what step `s` has, its views and numbers handed to the report. */
async function start(s: PatchStep): Promise<void> {
  // No MSAA with the post chain: its ambient occlusion reads the depth buffer, which a multisampled one denies it
  // (step 4's TRAA antialiases).
  const renderer = new THREE.WebGPURenderer({ antialias: !s.sun && !s.day, trackTimestamp: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.AgXToneMapping;
  await renderer.init();
  if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) throw new Error('three chose a backend other than WebGPU');
  document.body.appendChild(renderer.domElement);
  ktx2Loader(renderer);
  const p = (await (await fetch(patchJson)).json()) as PatchFile, n = p.heights.n;
  const heights = new Float32Array((await bytesOf(patchHeights)).buffer);
  const [color, normal, roughness] = await Promise.all([arrayFromStrip(renderer, colorStrip, 8, true), arrayFromStrip(renderer, normalStrip, 8, false), arrayFromStrip(renderer, roughStrip, 8, false)]);
  const edges = s.edges ? edgeTextures(p, await bytesOf(patchEdges), await bytesOf(patchEdges2)) : undefined;
  const fields = s.fields ? fieldTextures(p as Parameters<typeof fieldTextures>[0], await bytesOf(patchFields)) : undefined;
  const weights = weightTextures(p, await bytesOf(patchWeights));
  const plots = s.houses ? plotTextures(p, await bytesOf(patchPlots)) : undefined;
  const ground = new THREE.Mesh(patchMesh(p, heights), groundMaterial(p, weights, { color, normal, roughness }, fields, edges, !!s.day, plots));
  const area = (await (await fetch(groundJson)).json()) as AreaFile;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HAZE);
  scene.fog = new THREE.Fog(HAZE, 3000, 12000);
  if (s.area) BACKDROP = 11000;
  const gridRaw = await gunzip(await (await fetch(groundBin)).arrayBuffer());
  scene.add(ground, backdrop(area, gridRaw, p));
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
  sun.position.set(-3000, 4200, 1500);
  scene.add(sun, new THREE.HemisphereLight(0xc4d8f0, 0x5a5040, 1.1));
  if (s.day) lightTheDay(renderer, scene, sun, ground, new THREE.Vector3(GEISA.x, 300, -GEISA.y));
  else if (s.sun) lightBySun(renderer, scene, sun, ground);
  const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 2, 40000);
  let stands: TreeStands | undefined, woods: Forest | undefined;
  const hullFrom = uniform(BANDS.standIn);
  const grid = { ...area.grid, ...decodeGrid(area.grid, gridRaw) };
  if (s.area) {
    const patchBox = { x0: p.box.x0, y0: p.box.y0, w: p.box.size, h: p.box.size };
    const t = areaTrees(grid, PLAY, new Float32Array((await bytesOf(patchTrees)).buffer), patchBox, 1.5);
    woods = await forest(renderer, t, TREE_FILES, (x, y) => groundAt(x, y));
    scene.add(woods.group, canopyHull(grid, PLAY, 1.5, hullFrom));
    window.__look.trees = woods.stats.total;
    if (s.day) cascadeShadows(scene, sun);
  } else if (s.trees) {
    stands = await treeStands(new Float32Array((await bytesOf(patchTrees)).buffer), TREE_FILES);
    scene.add(stands.group);
    window.__look.trees = stands.count;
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
  const views = s.area ? { ...AREA_VIEWS, mid: VIEWS.mid!, wood: VIEWS.wood! } : VIEWS;
  if (s.houses) {
    // The drawn ground under each outline (bilinear between the patch's heights), for the walls to stand on.
    const hs = p.heights.step, bilinear = (x: number, y: number) => {
      const gx = Math.min(n - 1.001, Math.max(0, (x - p.box.x0) / hs)), gy = Math.min(n - 1.001, Math.max(0, (y - p.box.y0) / hs));
      const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * n + i;
      return (heights[k]! * (1 - u) + heights[k + 1]! * u) * (1 - v) + (heights[k + n]! * (1 - u) + heights[k + n + 1]! * u) * v;
    };
    // The distance to the nearest road's edge (edges.bin R − G, tenths of a metre), for the houses' street sides.
    const eb = await bytesOf(patchEdges), en = p.weights.n, es = p.weights.step;
    const roadEdge = (x: number, y: number) => {
      const i = Math.min(en - 1, Math.max(0, Math.round((x - p.box.x0) / es))), j = Math.min(en - 1, Math.max(0, Math.round((y - p.box.y0) / es))), k = 4 * (j * en + i);
      return (eb[k]! - eb[k + 1]!) / 10;
    };
    const fp = footprintsIn(new Float32Array((await bytesOf(buildingsBin)).buffer), (await (await fetch(buildingsJson)).json()) as { offsets: number[]; base: number[]; top: number[] }, p.box, bilinear);
    const v = await village(renderer, fp, { trim: new URL('../../../assets/houses/trim.json', import.meta.url).href, packed: new URL('../../../packed', import.meta.url).href }, bilinear, roadEdge);
    scene.add(v.group, hedges(new Float32Array((await bytesOf(patchHedges)).buffer)));
    Object.assign(window.__look, { houses: v.counts, houseTriangles: v.triangles });
  }
  if (s.tanks) {
    // The primary road into Geisa from the south (network.json r5316), from its end at the village backwards.
    const net = (await (await fetch(networkJson)).json()) as { roads: { id: string; pts: [number, number][] }[] };
    const road = net.roads.find(r => r.id === 'r5316')!, line = [...road.pts].reverse();
    const size = new URLSearchParams(location.search).get('tanks') === 'real' ? 'real' : 'drawn';
    const c = await column(new URL('../../../packed/vehicles/t72.glb', import.meta.url).href, line.slice(1), { count: balance.column.vehicles, gap: balance.column.gap, body: balance.column.body, size }, groundAt);
    scene.add(c.group);
    Object.assign(window.__look, { tanks: { size, scale: c.scale, at: c.at.length } });
  }
  let near: NearGround | undefined;
  if (s.near && fields && edges) {
    near = nearGround({ p, heights, weights, colors: color, fields, edges, plots });
    scene.add(near.mesh);
  }
  const drawn = s.day ? dayPost(renderer, scene, camera) : s.sun ? postChain(renderer, scene, camera) : { render: () => renderer.renderAsync(scene, camera) };
  const draw = { render: async () => { stands?.update(camera); if (woods) { woods.update(camera); hullFrom.value = woods.bands.standIn; } near?.update(camera); await drawn.render(); } };
  Object.assign(window.__look, {
    views: Object.keys(views),
    setView: (v: string) => place(camera, views[v]!, groundAt),
    // The GPU time of each frame: every pass's timestamps summed (resolveTimestampsAsync's own return: the renderer's
    // info held only the last pass's, which under-read a post chain). cpuMs: the frame's own time on the page.
    frames: async (count: number) => {
      let cpu = 0, gpu = 0, gpuN = 0;
      for (let k = 0; k < count; k++) {
        const t0 = performance.now();
        await draw.render();
        cpu += performance.now() - t0;
        const ms = await renderer.resolveTimestampsAsync('render');
        if (typeof ms === 'number' && ms > 0) { gpu += ms; gpuN++; }
      }
      // The full-area measure also reports the trees drawn by band and the memory held.
      const extra = woods ? { drawn: { ...woods.stats }, bands: { ...woods.bands }, heapMB: Math.round(((performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 2 ** 20), buffersMB: Math.round(bufferBytes(scene) / 2 ** 20) } : {};
      return { cpuMs: cpu / count, gpuMs: gpuN ? gpu / gpuN : null, ...extra };
    },
  });
  place(camera, VIEWS.high!, groundAt);
  await draw.render();
  if (s.fly) fly(renderer, camera, draw, groundAt);
  window.__look.adapter = 'webgpu';
  window.__look.shortfall = [];
  window.__look.ready = true;
}

/** Where the preview starts: over the tank column on the road into Geisa from the south, as the play camera's 300 m
 * view (tank300), looking north-east. */
const FLY_START: CameraState = { at: { x: 1186, y: -4990 }, az: (70 * Math.PI) / 180, el: Math.PI / 4, dist: 424 };

/** The owner's preview: the game's camera input (src/ui/camera.ts: the wheel zooms, the right button turns and tilts,
 * the middle button and W A S D pan) placing the camera as the game's view does (src/render/view.ts), the look drawn
 * every frame, the frame time in a corner. */
function fly(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, draw: { render(): Promise<void> }, groundAt: (x: number, y: number) => number): void {
  const v: CameraState = { ...FLY_START, at: { ...FLY_START.at } }, input = listenCamera(renderer.domElement, v);
  const label = document.createElement('div');
  label.style.cssText = 'position:fixed;right:10px;bottom:8px;font:12px/1 monospace;color:#fff;opacity:.75;text-shadow:0 0 3px #000;pointer-events:none';
  document.body.appendChild(label);
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
  let last = performance.now(), mean = 16;
  const frame = async () => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    mean = mean * 0.95 + dt * 1000 * 0.05;
    input.keyPan(dt);
    const z = groundAt(v.at.x, v.at.y), h = Math.cos(v.el) * v.dist, x = v.at.x - Math.sin(v.az) * h, y = v.at.y - Math.cos(v.az) * h;
    camera.position.set(x, Math.max(z + Math.sin(v.el) * v.dist, groundAt(x, y) + 20), -y);
    camera.lookAt(v.at.x, z, -v.at.y);
    await draw.render();
    label.textContent = `${mean.toFixed(1)} ms`;
    requestAnimationFrame(() => void frame());
  };
  requestAnimationFrame(() => void frame());
}

/** Starts the patch page for step `s`. */
export function startPatchPage(s: PatchStep): void {
  startReport();
  start(s).catch(e => { window.__look.ready = true; window.__look.shortfall = [`failed: ${String(e)}`]; });
}
