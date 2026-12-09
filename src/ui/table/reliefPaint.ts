/**
 * The sand table's relief's painting (a video game's chapter screen): its land colours from the area's classes, blurred
 * into soft painted shapes, wobbled like a brush's edge, under a hill shade lit from the north-west, with the roads and
 * rivers drawn over; worked a slice at a time so the page keeps drawing its frames.
 *
 * @module
 */
import { LAND, type Grid } from '../../area/area';
import { paint } from './tableArt';
import type { Cut } from './cut';
import type { Line } from './relief';

/** An area's grid and lines as read (relief.ts readArea). */
export interface AreaRead { grid: Grid; heights: Float32Array; classes: Uint8Array; roads: Line[]; water: Line[] }

/** How finely a relief is made: its mesh's vertices east and north, its painted map's size (px), the land's painting
 * across the cut (px), how many times finer than the area's grid its land colours are blurred, and the road classes
 * drawn (the small water left out where they are few). */
export interface Detail { nx: number; nz: number; mapW: number; mapH: number; px: number; up: number; roads: readonly string[] }
/** The full table's (the chapter played) and a far table's (the map room's others: a fifth of the vertices, a ninth of
 * the paint; about 1.4 MB on the GPU). */
export const FULL: Detail = { nx: 241, nz: 121, mapW: 3072, mapH: 1500, px: 1400, up: 4, roads: ['residential', 'tertiary', 'secondary', 'primary', 'trunk'] };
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

/** The ground's height at (x, y), bilinear on `grid`. */
export function heightOn(grid: Grid, heights: Float32Array, x: number, y: number): number {
  const gx = Math.min(grid.nx - 1.001, Math.max(0, (x - grid.x0) / grid.step)), gy = Math.min(grid.ny - 1.001, Math.max(0, (y - grid.y0) / grid.step));
  const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * grid.nx + i;
  return (heights[k]! * (1 - u) + heights[k + 1]! * u) * (1 - v) + (heights[k + grid.nx]! * (1 - u) + heights[k + grid.nx + 1]! * u) * v;
}

/** One box blur of radius `r` over the RGB of `d` (`w` × `h` RGBA), along its rows (`isRows`) or its columns, of
 * lines `from` to `to` (not included); the edges held. `line` is the scratch space, 3 floats a pixel of a line. */
export function boxBlur(d: Uint8ClampedArray, w: number, h: number, r: number, isRows: boolean, from = 0, to = isRows ? h : w, line = new Float32Array(3 * (isRows ? w : h))): void {
  const n = isRows ? w : h, span = 2 * r + 1;
  for (let l = from; l < to; l++) {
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

/** The longest the painting works before it lets the page draw a frame, ms (built behind the result screen, the table
 * must not hold its frames: TableScreen.prepare). */
const SLICE_MS = 4;
/** A frame's wait: the page draws, then the work goes on. */
export const waitNextFrame = (): Promise<void> => new Promise(r => requestAnimationFrame(() => r()));

/** The painted map of `cut`: land colours under a hill shade, the roads and the water drawn over. */
export async function paintedMap(a: AreaRead, cut: Cut, q: Detail): Promise<HTMLCanvasElement> {
  const mw = cut.x1 - cut.x0, mh = cut.y1 - cut.y0, hAt = (x: number, y: number) => heightOn(a.grid, a.heights, x, y);
  const px = (x: number, y: number): [number, number] => [((x - cut.x0) / mw) * q.mapW, ((cut.y1 - y) / mh) * q.mapH];
  // The land's colours at the grid's own resolution (a cell a pixel), and the farmland's share, both blurred over about
  // a cell and a half: the classes' squares become soft painted shapes.
  const g = a.grid, i0 = Math.floor((cut.x0 - g.x0) / g.step) - 2, j0 = Math.floor((cut.y0 - g.y0) / g.step) - 2;
  const cw = Math.ceil(mw / g.step) + 5, ch = Math.ceil(mh / g.step) + 5, up = q.up;
  const blurred = async (fill: (cls: number) => [number, number, number]) => {
    // The cells' colours, each cell `up` × `up` pixels (each class's colour looked up once, written byte by byte), then
    // blurred over about a cell and a half by three box blurs (a Gaussian's stand-in) in plain code: the canvas's blur
    // filter took 654 ms over Lübeck Bay's 654 × 322 cells, a frozen room.
    const lut = new Uint8Array(256 * 3);
    for (let c = 0; c < 256; c++) lut.set(fill(c), 3 * c);
    const w = cw * up, h = ch * up, d = new Uint8ClampedArray(w * h * 4);
    let since = performance.now();
    const pace = async () => { if (performance.now() - since > SLICE_MS) { await waitNextFrame(); since = performance.now(); } };
    for (let y = 0; y < h; y++) {
      if ((y & 15) === 0) await pace();
      const gj = Math.min(g.ny - 1, Math.max(0, j0 + ch - 1 - Math.floor(y / up))), row = gj * g.nx;
      for (let x = 0; x < w; x++) {
        const c = 3 * a.classes[row + Math.min(g.nx - 1, Math.max(0, i0 + Math.floor(x / up)))]!, k = 4 * (y * w + x);
        d[k] = lut[c]!; d[k + 1] = lut[c + 1]!; d[k + 2] = lut[c + 2]!; d[k + 3] = 255;
      }
    }
    const sigma = PAINT.blur * up, r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
    // (A few lines at a time, the page let draw every SLICE_MS: done at once, the two pictures held the room's frames
    // 340-610 ms each on the 3070 as the chooser came up (2026-12-09). The same sums in the same order: the same bytes.)
    const line = new Float32Array(3 * Math.max(w, h));
    for (let pass = 0; pass < 3; pass++) for (const isRows of [true, false]) {
      const lines = isRows ? h : w;
      for (let l = 0; l < lines; l += 8) { await pace(); boxBlur(d, w, h, r, isRows, l, Math.min(lines, l + 8), line); }
    }
    return d;
  };
  const colours = await blurred(cls => LAND_RGB[cls] ?? LAND_RGB[LAND.grass]!);
  await waitNextFrame();
  const farms = await blurred(cls => (cls === LAND.farm ? [255, 255, 255] : [0, 0, 0]));
  await waitNextFrame();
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
    if (performance.now() - since > SLICE_MS) { await waitNextFrame(); since = performance.now(); }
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
