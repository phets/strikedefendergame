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
import { cutRound, type Cut } from './cut';

export type { Cut };

/** Each area's files, by the area's id. */
const filesOf = (name: string) => Object.fromEntries(Object.entries(import.meta.glob<string>('../../../areas/*/*.{json,bin}', { query: '?url', import: 'default', eager: true }))
  .filter(([path]) => path.endsWith(`/${name}`)).map(([path, url]) => [path.split('/').slice(-2)[0]!, url]));
const GROUND_JSON = filesOf('ground.json'), GROUND_BIN = filesOf('ground.bin'), NETWORK = filesOf('network.json'), WATER = filesOf('water.json');

/** How many times the heights are raised on the model. */
export const EXAGGERATION = 2.2;
/** The model's mesh, vertices east and north; the painted map's size, px. */
const MESH = { nx: 241, nz: 121 } as const, MAP = { w: 3072, h: 1500 } as const;
/** Land colours of the plaster model by class (sRGB 0-255). */
const LAND_RGB: Partial<Record<number, [number, number, number]>> = {
  [LAND.grass]: [126, 138, 78], [LAND.farm]: [176, 160, 104], [LAND.forest]: [58, 84, 50], [LAND.rock]: [140, 136, 126], [LAND.lake]: [70, 104, 130],
  [LAND.sea]: [62, 96, 124], [LAND.urban]: [150, 118, 102], [LAND.shrub]: [112, 128, 72], [LAND.bare]: [164, 152, 126], [LAND.wetland]: [104, 124, 86], [LAND.pond]: [70, 104, 130],
};
/** The painting of the land: its resolution (px across the cut), how far a class's edge wanders (m) and the brush
 * grain's strength, and the blur of the land's colours (grid cells). */
const PAINT = { px: 1400, wobble: 34, grain: 0.07, blur: 1.5 } as const;

/** A smooth value noise, 0 to 1, at (x, y) (one cell a unit). */
function noise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const h = (a: number, b: number) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
  return (h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv;
}

/** How each road class is drawn: its width, px on the painted map, and colour; classes not named are left out. */
const ROAD_INK: Readonly<Record<string, [number, string]>> = {
  trunk: [4.2, '#f2ead0'], primary: [3.6, '#f2ead0'], secondary: [3, '#efe6c8'], tertiary: [2.2, 'rgba(239,230,200,.9)'], residential: [1.1, 'rgba(239,230,200,.6)'],
};

/** A road or a water line of an area's files. */
export interface Line { cls?: string; kind?: string; pts: [number, number][] }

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
  const px = (x: number, y: number): [number, number] => [((x - cut.x0) / mw) * MAP.w, ((cut.y1 - y) / mh) * MAP.h];
  // The land's colours at the grid's own resolution (a cell a pixel), and the farmland's share, both blurred over about
  // a cell and a half: the classes' squares become soft painted shapes.
  const g = a.grid, i0 = Math.floor((cut.x0 - g.x0) / g.step) - 2, j0 = Math.floor((cut.y0 - g.y0) / g.step) - 2;
  const cw = Math.ceil(mw / g.step) + 5, ch = Math.ceil(mh / g.step) + 5, up = 4;
  const blurred = (fill: (cls: number) => [number, number, number]) => {
    const cells = Object.assign(document.createElement('canvas'), { width: cw, height: ch }), cq = cells.getContext('2d')!, im = cq.createImageData(cw, ch);
    for (let jj = 0; jj < ch; jj++) for (let ii = 0; ii < cw; ii++) {
      const gi = Math.min(g.nx - 1, Math.max(0, i0 + ii)), gj = Math.min(g.ny - 1, Math.max(0, j0 + ch - 1 - jj));
      im.data.set([...fill(a.classes[gj * g.nx + gi]!), 255], 4 * (jj * cw + ii));
    }
    cq.putImageData(im, 0, 0);
    const big = Object.assign(document.createElement('canvas'), { width: cw * up, height: ch * up }), bq = big.getContext('2d', { willReadFrequently: true })!;
    bq.filter = `blur(${PAINT.blur * up}px)`; bq.imageSmoothingQuality = 'high';
    bq.drawImage(cells, 0, 0, cw * up, ch * up);
    return bq.getImageData(0, 0, cw * up, ch * up).data;
  };
  const colours = blurred(cls => LAND_RGB[cls] ?? LAND_RGB[LAND.grass]!), farms = blurred(cls => (cls === LAND.farm ? [255, 255, 255] : [0, 0, 0]));
  /** How much of the last colour painted was farmland (0 to 1). */
  let farmShare = 0;
  /** The painted land's colour at (x, y) into `out`, bilinear on the blurred picture. */
  const paintedColour = (x: number, y: number, out: [number, number, number]) => {
    const px = Math.min(cw * up - 1.001, Math.max(0, ((x - g.x0) / g.step - i0) * up)), py = Math.min(ch * up - 1.001, Math.max(0, (ch - 1 - ((y - g.y0) / g.step - j0)) * up));
    const ii = Math.floor(px), jj = Math.floor(py), u = px - ii, v = py - jj, w = cw * up;
    out[0] = out[1] = out[2] = 0; farmShare = 0;
    for (const [di, dj, k] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]] as const) {
      const at = 4 * ((jj + dj) * w + ii + di);
      out[0] += colours[at]! * k; out[1] += colours[at + 1]! * k; out[2] += colours[at + 2]! * k; farmShare += (farms[at]! / 255) * k;
    }
  };
  return paint(MAP.w, MAP.h, p => {
    const sw = PAINT.px, sh = Math.round((PAINT.px * mh) / mw), small = document.createElement('canvas'), q = small.getContext('2d')!;
    small.width = sw; small.height = sh;
    // (The slope read over a cell and a half: over a pixel, the 30 m grid's cells showed as terraces.)
    const img = q.createImageData(sw, sh), dx = Math.max(mw / sw, a.grid.step * 1.5), c: [number, number, number] = [0, 0, 0];
    for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
      const x = cut.x0 + ((i + 0.5) / sw) * mw, y = cut.y1 - ((j + 0.5) / sh) * mh;
      const shade = Math.max(0.55, Math.min(1.35, 1 + ((hAt(x - dx, y + dx) - hAt(x + dx, y - dx)) / dx) * 1.5));
      // The land's colour painted, not sampled: read at a place wobbled by a slow noise (so a class's edge wanders like
      // a brush's), blended between the four cells round it with a softened step (soft edges, no 30 m squares).
      const wx = x + PAINT.wobble * (noise(x / 140, y / 140) - 0.5) + PAINT.wobble * 0.4 * (noise(x / 45 + 7, y / 45) - 0.5);
      const wy = y + PAINT.wobble * (noise(x / 140 + 31, y / 140 + 17) - 0.5) + PAINT.wobble * 0.4 * (noise(x / 45, y / 45 + 7) - 0.5);
      paintedColour(wx, wy, c);
      // (Farmland in fields of a few hundred metres, each its own tone: the grid's farmland has no fields of its own.)
      const field = 0.92 + 0.16 * (Math.abs(Math.sin(Math.floor(wx / 220) * 127.1 + Math.floor(wy / 160) * 311.7) * 43758.5) % 1);
      // A fine brush grain: short strokes, longer east to west.
      const grain = 1 + PAINT.grain * (noise(x / 7, y / 22 + 3) - 0.5);
      const k = shade * (1 + (field - 1) * farmShare) * grain;
      img.data.set([c[0] * k, c[1] * k, c[2] * k, 255], 4 * (j * sw + i));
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
  const a = await areaOf(id), cut = cutRound(places, a.grid), mw = cut.x1 - cut.x0, mh = cut.y1 - cut.y0, scale = w / mw, d = mh * scale;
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
