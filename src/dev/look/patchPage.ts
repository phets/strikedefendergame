/**
 * The look trial's patch page (steps 1 on: look/step<N>.html): the patch round Geisa drawn with what each step has
 * added, at the three fixed heights every step is pictured from (about 1,500 m, 300 m and treetop). The patch (2 km) is drawn by
 * src/render/ground/patchGround.ts. Round it, out to the haze, the area's 30 m grid stands as a plain backdrop coloured
 * by land class. A development page; tools/look/measure.mjs takes its pictures and frame times.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { startReport } from './report';
import { ktx2Loader } from '../../render/core/ktx2';
import { GEISA, createLookScene, type PatchStep } from '../../render/look/lookScene';
import { listenCamera } from '../../ui/camera';
import type { CameraState } from '../../render/view';
import type { Place } from '../../render/core/patchFiles';

/** The three heights every step is pictured from: the camera's distance from Geisa's middle along its line of sight,
 * m, its angle above the ground, °, and its bearing from Geisa, ° from north. */
const VIEWS: Record<string, { dist: number; el: number; from: number; at?: { x: number; y: number } }> = {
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

/** The views of the full-area measure: over the area's densest wood (95 % forest within 2 km), from treetop height
 * and from 500 m, and from the highest camera (about 3 km up). */
const AREA_VIEWS: typeof VIEWS = {
  areaWood: { dist: 300, el: 12, from: 250, at: { x: 5900, y: -7876 } },
  areaHill: { dist: 1200, el: 25, from: 250, at: { x: 5900, y: -7876 } },
  areaHigh: { dist: 4000, el: 50, from: 200, at: { x: GEISA.x, y: GEISA.y } },
  // The play camera (the lead's typical frame: a wood's edge, fields and the village): 300, 800 and 1,500 m up, 45°,
  // the sun from the side (shadows across the view, not hidden behind the trees).
  play300: { dist: 424, el: 45, from: 110, at: { x: 1100, y: -4750 } },
  play800: { dist: 1131, el: 45, from: 110, at: { x: 1100, y: -4750 } },
  play1500: { dist: 2121, el: 45, from: 110, at: { x: 1100, y: -4750 } },
};

/** The views of another chapter's area (`?place=<area>/<patch>`), by area: the Harz's (chapter 3, the mountain relief's
 * check, 2026-11-30) round the Brocken's summit (the area frame's m: tools/bake/areas/harz-1985.json, named.json): the
 * play camera at 300, 800 and 1,500 m up over the summit, the summit road's hairpins down to Schierke from 300 m, the
 * Ecker valley up from below its dam, and Torfhaus's view east over the moor to the summit. */
const PLACE_VIEWS: Readonly<Record<string, typeof VIEWS>> = {
  // Point Alpha's area (the Geisa campaign's big table, patch-geisa-wide, against the first table, patch-geisa): the camp
  // at Point Alpha low from the east-south-east, the road cut at the border looking east to Geisa, the table's west edge
  // behind Rasdorf's stream (low, and from the play camera), the Ulster bridge on the south road, the play camera over
  // the road cut and over Geisa (AREA_VIEWS' frame), and the whole table from past the highest camera.
  'pointalpha-1985': {
    alphaLow: { dist: 420, el: 22, from: 120, at: { x: -540, y: -3420 } },
    borderRoad: { dist: 750, el: 20, from: 265, at: { x: -934, y: -3986 } },
    rasdorfEdge: { dist: 700, el: 26, from: 120, at: { x: -3180, y: -4250 } },
    rasdorf800: { dist: 1131, el: 45, from: 110, at: { x: -3100, y: -4300 } },
    southBridge: { dist: 380, el: 30, from: 310, at: { x: 620, y: -5400 } },
    border800: { dist: 1131, el: 45, from: 200, at: { x: -934, y: -3986 } },
    border1500: { dist: 2121, el: 45, from: 200, at: { x: -934, y: -3986 } },
    geisa800: { dist: 1131, el: 45, from: 110, at: { x: 1100, y: -4750 } },
    geisa1500: { dist: 2121, el: 45, from: 110, at: { x: 1100, y: -4750 } },
    tableHigh: { dist: 5200, el: 55, from: 190, at: { x: -680, y: -4176 } },
  },
  'harz-1985': {
    play300: { dist: 424, el: 45, from: 200, at: { x: 1766, y: 2129 } },
    play800: { dist: 1131, el: 45, from: 200, at: { x: 1766, y: 2129 } },
    play1500: { dist: 2121, el: 45, from: 200, at: { x: 1766, y: 2129 } },
    // (The summit's station of 1985 low and near: its towers' and wall's look, summit.ts.)
    summit: { dist: 650, el: 20, from: 160, at: { x: 1763, y: 2140 } },
    hairpins: { dist: 1100, el: 16, from: 130, at: { x: 2300, y: 1500 } },
    eckerValley: { dist: 1400, el: 9, from: 10, at: { x: -200, y: 5200 } },
    torfhausEast: { dist: 2600, el: 7, from: 275, at: { x: 1000, y: 2200 } },
  },
};

/** The place `?place=<area>/<patch>` names, or none. */
function placeAsked(): Place | undefined {
  const q = new URLSearchParams(location.search).get('place');
  const [area, patch] = q ? q.split('/') : [];
  return area && patch ? { area, patch } : undefined;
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

/** The camera put at view `v` round Geisa, on the patch's ground. */
function place(camera: THREE.PerspectiveCamera, v: (typeof VIEWS)[string] & object, groundAt: (x: number, y: number) => number): void {
  const c = v.at ?? GEISA, el = (v.el * Math.PI) / 180, az = (v.from * Math.PI) / 180, gz = groundAt(c.x, c.y);
  const x = c.x + Math.sin(az) * Math.cos(el) * v.dist, y = c.y + Math.cos(az) * Math.cos(el) * v.dist;
  const z = Math.max(groundAt(x, y) + Math.min(20, v.dist * 0.12), gz + Math.sin(el) * v.dist);
  camera.position.set(x, z, -y);
  camera.lookAt(c.x, gz, -c.y);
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
  // (Another area's place drawn as the battle draws it: its far ground, water and houses too (lookView.ts's flags); the
  // full-area page alone leaves them out, and showed the Harz's far woods and lakes as its plain backdrop.)
  const at = placeAsked();
  const look = await createLookScene(renderer, at ? { ...s, place: at, far: true, houses: true } : s), { scene, camera, groundAt, woods } = look;
  Object.assign(window.__look, look.info);
  const views = at ? PLACE_VIEWS[at.area] ?? {} : s.area ? { ...AREA_VIEWS, mid: VIEWS.mid!, wood: VIEWS.wood! } : VIEWS;
  const draw = { render: look.render };
  Object.assign(window.__look, {
    // (`?only=a,b` pictures only those views.)
    views: Object.keys(views).filter(v => !new URLSearchParams(location.search).get('only') || new URLSearchParams(location.search).get('only')!.split(',').includes(v)),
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
  place(camera, at ? Object.values(views)[0]! : VIEWS.high!, groundAt);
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
    const now = performance.now(), dtS = Math.min(0.1, (now - last) / 1000);
    last = now;
    mean = mean * 0.95 + dtS * 1000 * 0.05;
    input.keyPan(dtS);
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
