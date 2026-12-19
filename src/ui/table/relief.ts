/**
 * The sand table's relief (a video game's chapter screen): a painted plaster model of a chapter's ground, made from
 * its area's own files (areas/<id>: the height and land-class grid, the road network, the water), so every chapter
 * gets its own (Geisa, Lübeck Bay) with nothing drawn by hand. The cut is the box round the chapter's entries and
 * positions with a margin, about twice as wide as deep; the heights are raised EXAGGERATION times so the hills read.
 * Painted in land colours under a hill shade lit from the north-west, with the roads and rivers drawn over.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { diffuseColor, mrt, vec4 } from 'three/tsl';
import { decodeGrid, type AreaFile } from '../../area/area';
import { CUT, cutRound, type Cut } from './cut';
import { FULL, heightOn, waitNextFrame, paintedMap, type AreaRead, type Detail } from './reliefPaint';

/** The names the table's other files take from here: the frame's wait (reliefPaint.ts) and the baked look
 * (reliefBake.ts). */
export { waitNextFrame } from './reliefPaint';
export { bakedLook, bakedUv, WORLD_GAIN } from './reliefBake';

/** Each area's files, by the area's id. */
const filesOf = (name: string) => Object.fromEntries(Object.entries(import.meta.glob<string>('../../../areas/*/*.{json,bin}', { query: '?url', import: 'default', eager: true }))
  .filter(([path]) => path.endsWith(`/${name}`)).map(([path, url]) => [path.split('/').slice(-2)[0]!, url]));
const GROUND_JSON = filesOf('ground.json'), GROUND_BIN = filesOf('ground.bin'), NETWORK = filesOf('network.json'), WATER = filesOf('water.json'), BORDER = filesOf('border.json');

/** Area `id`'s natural lines for the mission slide (missionSlide.ts): its 1985 border's lines and its water's (rivers
 * and canals, streams), m in the area's frame; none where it has no such file. */
export async function featuresOf(id: string): Promise<{ border: [number, number][][]; water: Line[] }> {
  const read = async <T>(url: string | undefined, none: T): Promise<T> => (url ? ((await (await fetch(url)).json()) as T) : none);
  const [b, w] = await Promise.all([read<{ lines: [number, number][][] }>(BORDER[id], { lines: [] }), read<{ lines: Line[] }>(WATER[id], { lines: [] })]);
  return { border: b.lines, water: w.lines };
}

/** How many times the heights are raised on the model. */
export const EXAGGERATION = 2.2;

/** A road or a water line of an area's files. */
export interface Line { cls?: string; kind?: string; pts: [number, number][] }

/** The relief: its mesh (its middle at the origin, its lowest ground at y = 0), its width and depth (m on the table), its
 * highest point, its scale (table m a ground m), its cut, and the ground's places on it. */
export interface Relief {
  /** The area's roads (its network's), for the routes. */
  roads: readonly Line[];
  mesh: THREE.Mesh; w: number; d: number; top: number; scale: number; cut: Cut;
  /** The lowest ground of the cut, m (the model's foot). */
  low: number;
  /** A place of the ground (m east, m north) on the model, `lift` above its surface; `exaggeration` the heights' raise
   * (EXAGGERATION as built). */
  at(x: number, y: number, lift?: number, exaggeration?: number): THREE.Vector3;
}

/** Gunzips bytes. */
async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** Each area's grid and lines as read, kept for the page (the table is built again after every battle). */
const READ = new Map<string, ReturnType<typeof readArea>>();
/** Area `id`'s grid and lines, read once a page. */
function areaOf(id: string): ReturnType<typeof readArea> {
  let a = READ.get(id);
  if (!a) { a = readArea(id); READ.set(id, a); a.catch(() => READ.delete(id)); }
  return a;
}

/** Area `id`'s grid and lines. */
async function readArea(id: string): Promise<AreaRead> {
  if (!GROUND_JSON[id] || !GROUND_BIN[id]) throw new Error(`the sand table has no area ${id}`);
  const file = (await (await fetch(GROUND_JSON[id])).json()) as AreaFile, raw = await gunzip(await (await fetch(GROUND_BIN[id])).arrayBuffer());
  const roads = NETWORK[id] ? ((await (await fetch(NETWORK[id])).json()) as { roads: Line[] }).roads : [];
  const water = WATER[id] ? ((await (await fetch(WATER[id])).json()) as { lines: Line[] }).lines : [];
  return { grid: file.grid, ...decodeGrid(file.grid, raw), roads, water };
}

/** A relief as worked out on the CPU: its cut, its heights' range, its mesh's arrays, its painted map. */
interface Made { cut: Cut; low: number; high: number; pos: Float32Array; uv: Float32Array; index: Uint32Array; normal: Float32Array; map: HTMLCanvasElement }

/** The reliefs worked out on this page, by area, places, width and detail: the table rebuilt behind a battle's result
 * makes the same ones again, and their painting (its blur alone about 50 ms in one go) and arrays are kept, not done
 * again; only their GPU side is made anew (and freed with the table). */
const MADE = new Map<string, Promise<Made>>();

/** Relief `id` round `places`, `w` m wide, at detail `q`, its cut `aspect` wide over deep, worked out once per page
 * (MADE). */
function madeOf(id: string, places: readonly [number, number][], w: number, q: Detail, aspect: number): Promise<Made> {
  const key = `${id} ${w} ${aspect} ${q.nx}x${q.nz} ${places.map(p => p.join(',')).join(' ')}`;
  let made = MADE.get(key);
  if (!made) {
    made = work(id, places, w, q, aspect);
    MADE.set(key, made);
    made.catch(() => MADE.delete(key));
  }
  return made;
}

/** Relief `id`'s arrays and painting (madeOf). */
async function work(id: string, places: readonly [number, number][], w: number, q: Detail, aspect: number): Promise<Made> {
  const a = await areaOf(id), cut = cutRound(places, a.grid, aspect), mw = cut.x1 - cut.x0, mh = cut.y1 - cut.y0, scale = w / mw, d = mh * scale;
  const hAt = (x: number, y: number) => heightOn(a.grid, a.heights, x, y);
  let low = Infinity, high = -Infinity;
  for (let j = 0; j < q.nz; j++) for (let i = 0; i < q.nx; i++) { const h = hAt(cut.x0 + (i / (q.nx - 1)) * mw, cut.y1 - (j / (q.nz - 1)) * mh); low = Math.min(low, h); high = Math.max(high, h); }
  const n = q.nx * q.nz, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), index = new Uint32Array((q.nx - 1) * (q.nz - 1) * 6);
  let m = 0;
  for (let j = 0; j < q.nz; j++) for (let i = 0; i < q.nx; i++) {
    const u = i / (q.nx - 1), v = j / (q.nz - 1), x = cut.x0 + u * mw, y = cut.y1 - v * mh, k = j * q.nx + i;
    pos[3 * k] = u * w - w / 2; pos[3 * k + 1] = (hAt(x, y) - low) * scale * EXAGGERATION; pos[3 * k + 2] = v * d - d / 2;
    uv[2 * k] = u; uv[2 * k + 1] = 1 - v;
    if (i < q.nx - 1 && j < q.nz - 1) { index.set([k, k + q.nx, k + 1, k + 1, k + q.nx, k + q.nx + 1], m); m += 6; }
  }
  // (The normals worked out on a geometry of its own once, kept with the rest.)
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  const normal = (geometry.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array;
  await waitNextFrame();
  return { cut, low, high, pos, uv, index, normal, map: await paintedMap(a, cut, q) };
}

/** The relief of area `id` round `places` (m, the area's frame), `w` m wide on the table, with its cut sides in `skirt`,
 * made as finely as `q` says, its cut `aspect` wide over deep. */
export async function makeRelief(id: string, places: readonly [number, number][], w: number, skirt: number, q: Detail = FULL, aspect: number = CUT.aspect): Promise<Relief> {
  const a = await areaOf(id), { cut, low, high, pos, uv, index, normal, map: canvas } = await madeOf(id, places, w, q, aspect);
  const mw = cut.x1 - cut.x0, mh = cut.y1 - cut.y0, scale = w / mw, d = mh * scale;
  const hAt = (x: number, y: number) => heightOn(a.grid, a.heights, x, y);
  // (The kept arrays shared, never written: only the GPU's copies are made again.)
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const top = new THREE.MeshStandardNodeMaterial({ map, roughness: 0.8, metalness: 0 });
  // (Its top marked in the table's albedo target (RELIEF_MARK in the alpha, every other surface's is its opacity): the
  // world laid in is drawn only where the room sees the top, never over the frame round it (tableScreen.ts).)
  markTop(top);
  const mesh = new THREE.Mesh(geometry, top);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.add(sides(pos, skirt, q));
  return { roads: a.roads, mesh, w, d, low, top: (high - low) * scale * EXAGGERATION, scale, cut, at: (x, y, lift = 0, exaggeration = EXAGGERATION) => new THREE.Vector3(((x - cut.x0) / mw) * w - w / 2, (hAt(x, y) - low) * scale * exaggeration + lift, ((cut.y1 - y) / mh) * d - d / 2) };
}

/** The relief's top's mark in the table chain's albedo target's alpha: halfway (an opaque surface writes its opacity, 1,
 * and nothing drawn leaves 0; the target may hold eight bits, so a mark past 1 read as 1). */
export const RELIEF_MARK = 0.5;

/** The operations room's own surfaces' mark in the same alpha (src/ui/room/roomLights.ts): the chain keeps their hue
 * through the tone map (tableChain.ts roomToned); a screen's face drawn over one writes 1 there again. */
export const ROOM_MARK = 0.25;

/** The operations room's air's mark in the same alpha (src/ui/room/roomAir.ts: the dust, the smoke, the steam): drawn
 * see-through, they cannot blend into the chain's albedo and normal targets (only its picture blends), so they write
 * this mark there instead, and the chain neither darkens them by the occlusion (read from their own normal) nor tones
 * them apart from the room behind them (tableChain.ts). */
export const AIR_MARK = 0.875;

/** Marks `material` as the operations room's air (AIR_MARK in the table chain's albedo alpha). */
export function markAir(material: THREE.NodeMaterial): void {
  material.mrtNode = mrt({ albedo: vec4(0, 0, 0, AIR_MARK) });
}

/** Marks `material` as one of the operations room's own surfaces (ROOM_MARK in the table chain's albedo alpha). */
export function markRoom(material: THREE.NodeMaterial): void {
  material.mrtNode = mrt({ albedo: vec4(diffuseColor.rgb, ROOM_MARK) });
}

/** Marks `material` as a relief's top (RELIEF_MARK in the table chain's albedo alpha): every material the top is given
 * (the build's sweep, buildSweep.ts) carries it. */
export function markTop(material: THREE.NodeMaterial): void {
  material.mrtNode = mrt({ albedo: vec4(diffuseColor.rgb, RELIEF_MARK) });
}

/** The model's cut sides, from its edge down to its foot (y = 0), in `color`. */
function sides(pos: Float32Array, color: number, q: Detail): THREE.Mesh {
  const { nx, nz } = q, ring: number[] = [], sp: number[] = [], si: number[] = [];
  for (let i = 0; i < nx; i++) ring.push(i);
  for (let j = 1; j < nz; j++) ring.push(j * nx + nx - 1);
  for (let i = nx - 2; i >= 0; i--) ring.push((nz - 1) * nx + i);
  for (let j = nz - 2; j >= 0; j--) ring.push(j * nx);
  ring.forEach((k, m) => {
    sp.push(pos[3 * k]!, pos[3 * k + 1]!, pos[3 * k + 2]!, pos[3 * k]!, -0.002, pos[3 * k + 2]!);
    if (m < ring.length - 1) si.push(2 * m, 2 * m + 2, 2 * m + 1, 2 * m + 1, 2 * m + 2, 2 * m + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sp), 3));
  g.setIndex(si);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
}
