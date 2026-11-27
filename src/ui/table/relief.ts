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
import { decodeGrid, LAND, type AreaFile, type Grid } from '../../area/area';
import { paint } from './tableArt';

/** Each area's files, by the area's id. */
const filesOf = (name: string) => Object.fromEntries(Object.entries(import.meta.glob<string>('../../../areas/*/*.{json,bin}', { query: '?url', import: 'default', eager: true }))
  .filter(([path]) => path.endsWith(`/${name}`)).map(([path, url]) => [path.split('/').slice(-2)[0]!, url]));
const GROUND_JSON = filesOf('ground.json'), GROUND_BIN = filesOf('ground.bin'), NETWORK = filesOf('network.json'), WATER = filesOf('water.json');

/** How many times the heights are raised on the model. */
export const EXAGGERATION = 2.2;
/** The margin round what the cut must hold, m, its least size (m east, m north), and its shape (width over depth). */
const CUT = { margin: 900, least: [3600, 1800], aspect: 2.05 } as const;
/** The model's mesh, vertices east and north; the painted map's size, px. */
const MESH = { nx: 241, nz: 121 } as const, MAP = { w: 2048, h: 1000 } as const;
/** Land colours of the plaster model by class (sRGB 0-255). */
const LAND_RGB: Partial<Record<number, [number, number, number]>> = {
  [LAND.grass]: [126, 138, 78], [LAND.farm]: [176, 160, 104], [LAND.forest]: [58, 84, 50], [LAND.rock]: [140, 136, 126], [LAND.lake]: [70, 104, 130],
  [LAND.sea]: [62, 96, 124], [LAND.urban]: [150, 118, 102], [LAND.shrub]: [112, 128, 72], [LAND.bare]: [164, 152, 126], [LAND.wetland]: [104, 124, 86], [LAND.pond]: [70, 104, 130],
};
/** Where round a pixel the land's class is read (in grid cells). */
const OFFSETS = [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const;
/** How each road class is drawn: its width, px on the painted map, and colour; classes not named are left out. */
const ROAD_INK: Readonly<Record<string, [number, string]>> = {
  trunk: [4.2, '#f2ead0'], primary: [3.6, '#f2ead0'], secondary: [3, '#efe6c8'], tertiary: [2.2, 'rgba(239,230,200,.9)'], residential: [1.1, 'rgba(239,230,200,.6)'],
};

/** A road or a water line of an area's files. */
export interface Line { cls?: string; kind?: string; pts: [number, number][] }

/** The ground's box the model shows (m, the area's frame). */
export interface Cut { x0: number; y0: number; x1: number; y1: number }

/** The relief: its mesh (its middle at the origin, its lowest ground at y = 0), its width and depth (m on the table), its
 * highest point, its scale (table m a ground m), its cut, and the ground's places on it. */
export interface Relief {
  /** The area's roads (its network's), for the routes. */
  roads: readonly Line[];
  mesh: THREE.Mesh; w: number; d: number; top: number; scale: number; cut: Cut;
  /** A place of the ground (m east, m north) on the model, `lift` above its surface; `ex` the heights' raise
   * (EXAGGERATION as built). */
  at(x: number, y: number, lift?: number, ex?: number): THREE.Vector3;
}

/** The cut round `places` (m, the area's frame), kept inside `g`. */
export function cutRound(places: readonly [number, number][], g: Grid): Cut {
  const xs = places.map(p => p[0]), ys = places.map(p => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  let w = Math.max(CUT.least[0], Math.max(...xs) - Math.min(...xs) + 2 * CUT.margin), h = Math.max(CUT.least[1], Math.max(...ys) - Math.min(...ys) + 2 * CUT.margin);
  if (w / h < CUT.aspect) w = h * CUT.aspect; else h = w / CUT.aspect;
  const gx0 = g.x0, gy0 = g.y0, gx1 = g.x0 + (g.nx - 1) * g.step, gy1 = g.y0 + (g.ny - 1) * g.step;
  const x0 = Math.min(Math.max(gx0, cx - w / 2), gx1 - w), y0 = Math.min(Math.max(gy0, cy - h / 2), gy1 - h);
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

/** Gunzips bytes. */
async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** Area `id`'s grid and lines. */
async function readArea(id: string): Promise<{ grid: Grid; heights: Float32Array; classes: Uint8Array; roads: Line[]; water: Line[] }> {
  if (!GROUND_JSON[id] || !GROUND_BIN[id]) throw new Error(`the sand table has no area ${id}`);
  const file = (await (await fetch(GROUND_JSON[id])).json()) as AreaFile, raw = await gunzip(await (await fetch(GROUND_BIN[id])).arrayBuffer());
  const roads = NETWORK[id] ? ((await (await fetch(NETWORK[id])).json()) as { roads: Line[] }).roads : [];
  const water = WATER[id] ? ((await (await fetch(WATER[id])).json()) as { lines: Line[] }).lines : [];
  return { grid: file.grid, ...decodeGrid(file.grid, raw), roads, water };
}

/** The ground's height at (x, y), bilinear on `grid`. */
function heightOn(grid: Grid, heights: Float32Array, x: number, y: number): number {
  const gx = Math.min(grid.nx - 1.001, Math.max(0, (x - grid.x0) / grid.step)), gy = Math.min(grid.ny - 1.001, Math.max(0, (y - grid.y0) / grid.step));
  const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * grid.nx + i;
  return (heights[k]! * (1 - u) + heights[k + 1]! * u) * (1 - v) + (heights[k + grid.nx]! * (1 - u) + heights[k + grid.nx + 1]! * u) * v;
}

/** The painted map of `cut`: land colours under a hill shade, the roads and the water drawn over. */
function paintedMap(a: Awaited<ReturnType<typeof readArea>>, cut: Cut): THREE.CanvasTexture {
  const mw = cut.x1 - cut.x0, mh = cut.y1 - cut.y0, hAt = (x: number, y: number) => heightOn(a.grid, a.heights, x, y);
  const classAt = (x: number, y: number) => a.classes[Math.min(a.grid.ny - 1, Math.max(0, Math.round((y - a.grid.y0) / a.grid.step))) * a.grid.nx + Math.min(a.grid.nx - 1, Math.max(0, Math.round((x - a.grid.x0) / a.grid.step)))]!;
  const px = (x: number, y: number): [number, number] => [((x - cut.x0) / mw) * MAP.w, ((cut.y1 - y) / mh) * MAP.h];
  return paint(MAP.w, MAP.h, p => {
    const sw = 720, sh = Math.round((720 * mh) / mw), small = document.createElement('canvas'), q = small.getContext('2d')!;
    small.width = sw; small.height = sh;
    const img = q.createImageData(sw, sh), dx = mw / sw;
    for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
      const x = cut.x0 + ((i + 0.5) / sw) * mw, y = cut.y1 - ((j + 0.5) / sh) * mh, cls = classAt(x, y);
      const shade = Math.max(0.55, Math.min(1.35, 1 + ((hAt(x - dx, y + dx) - hAt(x + dx, y - dx)) / dx) * 1.5));
      // (Farmland in fields of a few hundred metres, each its own tone: the grid's farmland has no fields of its own.)
      const field = cls === LAND.farm ? 0.9 + 0.2 * (Math.abs(Math.sin(Math.floor(x / 220) * 127.1 + Math.floor(y / 160) * 311.7) * 43758.5) % 1) : 1;
      // (Four classes round the pixel averaged, so the grid's 30 m cells do not show as steps.)
      const c: [number, number, number] = [0, 0, 0];
      for (const [ox, oy] of OFFSETS) { const k = LAND_RGB[classAt(x + ox * a.grid.step, y + oy * a.grid.step)] ?? LAND_RGB[LAND.grass]!; c[0] += k[0] / 4; c[1] += k[1] / 4; c[2] += k[2] / 4; }
      img.data.set([c[0] * shade * field, c[1] * shade * field, c[2] * shade * field, 255], 4 * (j * sw + i));
    }
    q.putImageData(img, 0, 0);
    p.g.imageSmoothingQuality = 'high';
    p.g.drawImage(small, 0, 0, p.w, p.h);
    const g = p.g, inside = (l: Line) => l.pts.some(([x, y]) => x > cut.x0 - 50 && x < cut.x1 + 50 && y > cut.y0 - 50 && y < cut.y1 + 50);
    const stroke = (l: Line, width: number, color: string) => { g.strokeStyle = color; g.lineWidth = width; g.lineCap = g.lineJoin = 'round'; g.beginPath(); l.pts.forEach(([x, y], k) => (k ? g.lineTo(...px(x, y)) : g.moveTo(...px(x, y)))); g.stroke(); };
    for (const l of a.water) { const width = l.kind === 'river' ? 5 : l.cls === 'stream' || l.cls === 'canal' ? 2 : 0; if (width && inside(l)) stroke(l, width, '#3f6f8f'); }
    for (const cls of ['residential', 'tertiary', 'secondary', 'primary', 'trunk']) for (const r of a.roads) if (r.cls === cls && inside(r)) stroke(r, ROAD_INK[cls]![0], ROAD_INK[cls]![1]);
  }).texture;
}

/** The relief of area `id` round `places` (m, the area's frame), `w` m wide on the table, with its cut sides in `skirt`. */
export async function makeRelief(id: string, places: readonly [number, number][], w: number, skirt: number): Promise<Relief> {
  const a = await readArea(id), cut = cutRound(places, a.grid), mw = cut.x1 - cut.x0, mh = cut.y1 - cut.y0, scale = w / mw, d = mh * scale;
  const hAt = (x: number, y: number) => heightOn(a.grid, a.heights, x, y);
  let low = Infinity, high = -Infinity;
  for (let j = 0; j < MESH.nz; j++) for (let i = 0; i < MESH.nx; i++) { const h = hAt(cut.x0 + (i / (MESH.nx - 1)) * mw, cut.y1 - (j / (MESH.nz - 1)) * mh); low = Math.min(low, h); high = Math.max(high, h); }
  const yOf = (x: number, y: number) => (hAt(x, y) - low) * scale * EXAGGERATION;
  const n = MESH.nx * MESH.nz, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx: number[] = [];
  for (let j = 0; j < MESH.nz; j++) for (let i = 0; i < MESH.nx; i++) {
    const u = i / (MESH.nx - 1), v = j / (MESH.nz - 1), x = cut.x0 + u * mw, y = cut.y1 - v * mh, k = j * MESH.nx + i;
    pos.set([u * w - w / 2, yOf(x, y), v * d - d / 2], 3 * k);
    uv.set([u, 1 - v], 2 * k);
    if (i < MESH.nx - 1 && j < MESH.nz - 1) idx.push(k, k + MESH.nx, k + 1, k + 1, k + MESH.nx, k + MESH.nx + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: paintedMap(a, cut), roughness: 0.8, metalness: 0 }));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.add(sides(pos, skirt));
  return { roads: a.roads, mesh, w, d, top: (high - low) * scale * EXAGGERATION, scale, cut, at: (x, y, lift = 0, ex = EXAGGERATION) => new THREE.Vector3(((x - cut.x0) / mw) * w - w / 2, (hAt(x, y) - low) * scale * ex + lift, ((cut.y1 - y) / mh) * d - d / 2) };
}

/** The model's cut sides, from its edge down to its foot (y = 0), in `color`. */
function sides(pos: Float32Array, color: number): THREE.Mesh {
  const { nx, nz } = MESH, ring: number[] = [], sp: number[] = [], si: number[] = [];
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
