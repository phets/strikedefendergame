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
/** How finely a relief is made: its mesh's vertices east and north, its painted map's size (px), the land's painting
 * across the cut (px), how many times finer than the area's grid its land colours are blurred, and the road classes
 * drawn (the small water left out where they are few). */
export interface Detail { nx: number; nz: number; mapW: number; mapH: number; px: number; up: number; roads: readonly string[] }
/** The full table's (the chapter played) and a far table's (the map room's others: a fifth of the vertices, a ninth of
 * the paint; about 1.4 MB on the GPU). */
export const FULL: Detail = { nx: 241, nz: 121, mapW: 3072, mapH: 1500, px: 1400, up: 4, roads: ['residential', 'tertiary', 'secondary', 'primary', 'trunk'] };
/** (A far table's painting in about a tenth of the full one's time: Lübeck Bay's took 918 ms in one piece, a frozen
 * room, with the full table's blur and every road.) */
export const FAR: Detail = { nx: 121, nz: 61, mapW: 1024, mapH: 500, px: 520, up: 1, roads: ['secondary', 'primary', 'trunk'] };
/** Land colours of the plaster model by class (sRGB 0-255). */
const LAND_RGB: Partial<Record<number, [number, number, number]>> = {
  [LAND.grass]: [126, 138, 78], [LAND.farm]: [176, 160, 104], [LAND.forest]: [58, 84, 50], [LAND.rock]: [140, 136, 126], [LAND.lake]: [70, 104, 130],
  [LAND.sea]: [62, 96, 124], [LAND.urban]: [150, 118, 102], [LAND.shrub]: [112, 128, 72], [LAND.bare]: [164, 152, 126], [LAND.wetland]: [104, 124, 86], [LAND.pond]: [70, 104, 130],
};
/** The painting of the land: its resolution (px across the cut), how far a class's edge wanders (m) and the brush
 * grain's strength, and the blur of the land's colours (grid cells). */
const PAINT = { wobble: 34, grain: 0.07, blur: 1.5 } as const;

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
  /** The lowest ground of the cut, m (the model's foot). */
  low: number;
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

/** One box blur of radius `r` over the RGB of `d` (`w` × `h` RGBA), along its rows (`isRows`) or its columns; the edges
 * held. */
function boxBlur(d: Uint8ClampedArray, w: number, h: number, r: number, isRows: boolean): void {
  const n = isRows ? w : h, lines = isRows ? h : w, line = new Float32Array(n * 3), span = 2 * r + 1;
  for (let l = 0; l < lines; l++) {
    const at = (i: number) => 4 * (isRows ? l * w + i : i * w + l);
    for (let i = 0; i < n; i++) { const k = at(i); line[3 * i] = d[k]!; line[3 * i + 1] = d[k + 1]!; line[3 * i + 2] = d[k + 2]!; }
    for (let ch = 0; ch < 3; ch++) {
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += line[3 * Math.min(n - 1, Math.max(0, i)) + ch]!;
      for (let i = 0; i < n; i++) {
        d[at(i) + ch] = sum / span;
        sum += line[3 * Math.min(n - 1, i + r + 1) + ch]! - line[3 * Math.max(0, i - r) + ch]!;
      }
    }
  }
}

/** The painted map of `cut`: land colours under a hill shade, the roads and the water drawn over. */
/** The longest the painting works before it lets the page draw a frame, ms (built behind the result screen, the table
 * must not hold its frames: TableScreen.prepare). */
const SLICE_MS = 4;
/** A frame's wait: the page draws, then the work goes on. */
export const nextFrame = (): Promise<void> => new Promise(r => requestAnimationFrame(() => r()));

async function paintedMap(a: Awaited<ReturnType<typeof readArea>>, cut: Cut, q: Detail): Promise<HTMLCanvasElement> {
  const mw = cut.x1 - cut.x0, mh = cut.y1 - cut.y0, hAt = (x: number, y: number) => heightOn(a.grid, a.heights, x, y);
  const px = (x: number, y: number): [number, number] => [((x - cut.x0) / mw) * q.mapW, ((cut.y1 - y) / mh) * q.mapH];
  // The land's colours at the grid's own resolution (a cell a pixel), and the farmland's share, both blurred over about
  // a cell and a half: the classes' squares become soft painted shapes.
  const g = a.grid, i0 = Math.floor((cut.x0 - g.x0) / g.step) - 2, j0 = Math.floor((cut.y0 - g.y0) / g.step) - 2;
  const cw = Math.ceil(mw / g.step) + 5, ch = Math.ceil(mh / g.step) + 5, up = q.up;
  const blurred = (fill: (cls: number) => [number, number, number]) => {
    // The cells' colours, each cell `up` × `up` pixels (each class's colour looked up once, written byte by byte), then
    // blurred over about a cell and a half by three box blurs (a Gaussian's stand-in) in plain code: the canvas's blur
    // filter took 654 ms over Lübeck Bay's 654 × 322 cells, a frozen room.
    const lut = new Uint8Array(256 * 3);
    for (let c = 0; c < 256; c++) lut.set(fill(c), 3 * c);
    const w = cw * up, h = ch * up, d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const gj = Math.min(g.ny - 1, Math.max(0, j0 + ch - 1 - Math.floor(y / up))), row = gj * g.nx;
      for (let x = 0; x < w; x++) {
        const c = 3 * a.classes[row + Math.min(g.nx - 1, Math.max(0, i0 + Math.floor(x / up)))]!, k = 4 * (y * w + x);
        d[k] = lut[c]!; d[k + 1] = lut[c + 1]!; d[k + 2] = lut[c + 2]!; d[k + 3] = 255;
      }
    }
    const sigma = PAINT.blur * up, r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
    for (let pass = 0; pass < 3; pass++) { boxBlur(d, w, h, r, true); boxBlur(d, w, h, r, false); }
    return d;
  };
  const colours = blurred(cls => LAND_RGB[cls] ?? LAND_RGB[LAND.grass]!);
  await nextFrame();
  const farms = blurred(cls => (cls === LAND.farm ? [255, 255, 255] : [0, 0, 0]));
  await nextFrame();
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
  // (The roads' and rivers' widths are for the full map's size: a smaller map draws them narrower.)
  const ink = q.mapW / FULL.mapW;
  // The land painted a row at a time, the page let draw every SLICE_MS.
  const sw = q.px, sh = Math.round((q.px * mh) / mw), img = new ImageData(sw, sh), data = img.data;
  // (The slope read over a cell and a half: over a pixel, the 30 m grid's cells showed as terraces.)
  const dx = Math.max(mw / sw, a.grid.step * 1.5), c: [number, number, number] = [0, 0, 0];
  let since = performance.now();
  for (let j = 0; j < sh; j++) {
    if (performance.now() - since > SLICE_MS) { await nextFrame(); since = performance.now(); }
    for (let i = 0; i < sw; i++) {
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
      const k = shade * (1 + (field - 1) * farmShare) * grain, at = 4 * (j * sw + i);
      data[at] = c[0] * k; data[at + 1] = c[1] * k; data[at + 2] = c[2] * k; data[at + 3] = 255;
    }
  }
  return paint(q.mapW, q.mapH, p => {
    const small = document.createElement('canvas'), sq = small.getContext('2d')!;
    small.width = sw; small.height = sh;
    sq.putImageData(img, 0, 0);
    p.g.imageSmoothingQuality = 'high';
    p.g.drawImage(small, 0, 0, p.w, p.h);
    const g = p.g, inside = (l: Line) => l.pts.some(([x, y]) => x > cut.x0 - 50 && x < cut.x1 + 50 && y > cut.y0 - 50 && y < cut.y1 + 50);
    const stroke = (l: Line, width: number, color: string) => { g.strokeStyle = color; g.lineWidth = Math.max(0.6, width * ink); g.lineCap = g.lineJoin = 'round'; g.beginPath(); l.pts.forEach(([x, y], k) => (k ? g.lineTo(...px(x, y)) : g.moveTo(...px(x, y)))); g.stroke(); };
    const isFar = q.roads.length < 5;
    for (const l of a.water) { const width = l.kind === 'river' ? 5 : !isFar && (l.cls === 'stream' || l.cls === 'canal') ? 2 : 0; if (width && inside(l)) stroke(l, width, '#3f6f8f'); }
    for (const cls of q.roads) for (const r of a.roads) if (r.cls === cls && inside(r)) stroke(r, ROAD_INK[cls]![0], ROAD_INK[cls]![1]);
  }).texture.image as HTMLCanvasElement;
}

/** A relief as worked out on the CPU: its cut, its heights' range, its mesh's arrays, its painted map. */
interface Made { cut: Cut; low: number; high: number; pos: Float32Array; uv: Float32Array; idx: Uint32Array; normal: Float32Array; map: HTMLCanvasElement }

/** The reliefs worked out on this page, by area, places, width and detail: the table rebuilt behind a battle's result
 * makes the same ones again, and their painting (its blur alone about 50 ms in one go) and arrays are kept, not done
 * again; only their GPU side is made anew (and freed with the table). */
const MADE = new Map<string, Promise<Made>>();

/** Relief `id` round `places`, `w` m wide, at detail `q`, worked out once per page (MADE). */
function madeOf(id: string, places: readonly [number, number][], w: number, q: Detail): Promise<Made> {
  const key = `${id} ${w} ${q.nx}x${q.nz} ${places.map(p => p.join(',')).join(' ')}`;
  let made = MADE.get(key);
  if (!made) {
    made = work(id, places, w, q);
    MADE.set(key, made);
    made.catch(() => MADE.delete(key));
  }
  return made;
}

/** Relief `id`'s arrays and painting (madeOf). */
async function work(id: string, places: readonly [number, number][], w: number, q: Detail): Promise<Made> {
  const a = await areaOf(id), cut = cutRound(places, a.grid), mw = cut.x1 - cut.x0, mh = cut.y1 - cut.y0, scale = w / mw, d = mh * scale;
  const hAt = (x: number, y: number) => heightOn(a.grid, a.heights, x, y);
  let low = Infinity, high = -Infinity;
  for (let j = 0; j < q.nz; j++) for (let i = 0; i < q.nx; i++) { const h = hAt(cut.x0 + (i / (q.nx - 1)) * mw, cut.y1 - (j / (q.nz - 1)) * mh); low = Math.min(low, h); high = Math.max(high, h); }
  const n = q.nx * q.nz, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Uint32Array((q.nx - 1) * (q.nz - 1) * 6);
  let m = 0;
  for (let j = 0; j < q.nz; j++) for (let i = 0; i < q.nx; i++) {
    const u = i / (q.nx - 1), v = j / (q.nz - 1), x = cut.x0 + u * mw, y = cut.y1 - v * mh, k = j * q.nx + i;
    pos[3 * k] = u * w - w / 2; pos[3 * k + 1] = (hAt(x, y) - low) * scale * EXAGGERATION; pos[3 * k + 2] = v * d - d / 2;
    uv[2 * k] = u; uv[2 * k + 1] = 1 - v;
    if (i < q.nx - 1 && j < q.nz - 1) { idx.set([k, k + q.nx, k + 1, k + 1, k + q.nx, k + q.nx + 1], m); m += 6; }
  }
  // (The normals worked out on a geometry of its own once, kept with the rest.)
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  const normal = (geo.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array;
  await nextFrame();
  return { cut, low, high, pos, uv, idx, normal, map: await paintedMap(a, cut, q) };
}

/** The relief of area `id` round `places` (m, the area's frame), `w` m wide on the table, with its cut sides in `skirt`,
 * made as finely as `q` says. */
export async function makeRelief(id: string, places: readonly [number, number][], w: number, skirt: number, q: Detail = FULL): Promise<Relief> {
  const a = await areaOf(id), { cut, low, high, pos, uv, idx, normal, map: canvas } = await madeOf(id, places, w, q);
  const mw = cut.x1 - cut.x0, mh = cut.y1 - cut.y0, scale = w / mw, d = mh * scale;
  const hAt = (x: number, y: number) => heightOn(a.grid, a.heights, x, y);
  // (The kept arrays shared, never written: only the GPU's copies are made again.)
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const top = new THREE.MeshStandardNodeMaterial({ map, roughness: 0.8, metalness: 0 });
  // (Its top marked in the table's albedo target (RELIEF_MARK in the alpha, every other surface's is its opacity): the
  // world laid in is drawn only where the room sees the top, never over the frame round it (tableScreen.ts).)
  markTop(top);
  const mesh = new THREE.Mesh(geo, top);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.add(sides(pos, skirt, q));
  return { roads: a.roads, mesh, w, d, low, top: (high - low) * scale * EXAGGERATION, scale, cut, at: (x, y, lift = 0, ex = EXAGGERATION) => new THREE.Vector3(((x - cut.x0) / mw) * w - w / 2, (hAt(x, y) - low) * scale * ex + lift, ((cut.y1 - y) / mh) * d - d / 2) };
}

/** The relief's top's mark in the table chain's albedo target's alpha: halfway (an opaque surface writes its opacity, 1,
 * and nothing drawn leaves 0; the target may hold eight bits, so a mark past 1 read as 1). */
export const RELIEF_MARK = 0.5;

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

/** Each area's baked look (the Architect's bake, packed/relief/<area>.ktx2 and .json): the look world drawn straight
 * down, lit as the day is, over the whole area, the far tables' paint and the main table's round the world laid in. None yet for an area:
 * the far table keeps its painted map. */
// (Two plain globs: the look build's check of packed names, tools/packedNames.mjs, reads no braces.)
const BAKED_FILES = {
  ...import.meta.glob<string>('../../../packed/relief/*.json', { query: '?url', import: 'default', eager: true }),
  ...import.meta.glob<string>('../../../packed/relief/*.ktx2', { query: '?url', import: 'default', eager: true }),
};
const bakedFile = (id: string, ext: 'json' | 'ktx2') => Object.entries(BAKED_FILES).find(([path]) => path.endsWith(`/${id}.${ext}`))?.[1];

/** A baked look: its picture, the box it covers (m in the area's frame), and its paint: what its picture is multiplied
 * by to be the table's albedo (a bake lit as the day is, at `lit` of its light: lifted back to the world laid in, its
 * light times WORLD_GAIN; an unlit one, the old paint's tone). */
export interface Baked { map: THREE.Texture; box: { x0: number; y0: number; x1: number; y1: number }; paint: number; isLit: boolean }

/** The share of the world's own light it keeps on the sand table, under the lamp's (tableScreen.ts's world laid in, and a
 * lit bake's paint round it). */
export const WORLD_GAIN = 0.55;
/** A lit bake's paint over its lift (WORLD_GAIN / lit): the world's own tone on the table, as the world laid in showed
 * it (the bake 4 to 13 % brighter on the screen than the world over the same ground, measured on the three chapters'
 * tables, 2026-12-01; the table now shows the bake alone, tableScreen.ts DIVE_IN). */
const BAKE_TONE = 0.8;
/** An unlit bake's paint (the old far tables' tone). */
const UNLIT_PAINT = 0.72;

/** The baked looks loaded on this page, by area. */
const BAKED = new Map<string, Promise<Baked | null>>();

/** Area `id`'s baked look, read with `ktx2` once a page; null where the area has none (or it could not be read). */
export function bakedLook(id: string, ktx2: { loadAsync(url: string): Promise<THREE.Texture> }): Promise<Baked | null> {
  let q = BAKED.get(id);
  if (!q) {
    const json = bakedFile(id, 'json'), pic = bakedFile(id, 'ktx2');
    q = !json || !pic ? Promise.resolve(null) : (async () => {
      // (Its file: { box, width, height, patch, lit }; the box m in the area's frame, the picture's first row its north edge.)
      const { box, lit } = (await (await fetch(json)).json()) as { box: Baked['box']; lit?: number };
      const map = await ktx2.loadAsync(pic);
      map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
      return { map, box, paint: lit ? (BAKE_TONE * WORLD_GAIN) / lit : UNLIT_PAINT, isLit: !!lit };
    })().catch(e => { console.error(e); return null; });
    BAKED.set(id, q);
  }
  return q;
}

/** Where on baked look `b` a relief cut to `cut` reads its paint: the relief's uv (u east, v north: makeRelief) scaled
 * and moved onto the bake's box, its picture's first row its north edge. */
export function bakedUv(b: Baked, cut: Cut): { scale: [number, number]; offset: [number, number] } {
  const bw = b.box.x1 - b.box.x0, bh = b.box.y1 - b.box.y0, mw = cut.x1 - cut.x0, mh = cut.y1 - cut.y0;
  return { scale: [mw / bw, -mh / bh], offset: [(cut.x0 - b.box.x0) / bw, (b.box.y1 - cut.y0) / bh] };
}

/** A far table's relief of area `id` round `places`, `w` m wide (the map room's other chapters): today made from the
 * area's own files at the far detail; the seam where a small relief baked into each area's package takes over (the
 * Architect's, after the one-page work), the room unchanged. */
export const reliefOf = (id: string, places: readonly [number, number][], w: number, skirt: number): Promise<Relief> => makeRelief(id, places, w, skirt, FAR);
