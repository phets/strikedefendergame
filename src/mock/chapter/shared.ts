/**
 * Mock-ups of the chapter screen in 3D (a video game; four rival concepts on the same content, for the owner to pick
 * from; nothing here is the game's own code path). What they share: the content shown, the pens for names, numbers
 * and pictograms on a canvas, the Geisa relief from the area's own heights, the packed models, cockpit-style parts,
 * and a camera that eases between set views.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { decodeGrid, type AreaFile } from '../../area/area';
import { gltfLoader } from '../../render/look/ktx2';
import groundBin from '../../../areas/pointalpha-1985/ground.bin?url';
import groundJson from '../../../areas/pointalpha-1985/ground.json?url';
import mapMeta from '../../ui/outer/maps/geisa.json';
import mapSvg from '../../ui/outer/maps/geisa.svg?raw';
import digitsFont from '../../ui/fonts/kit-digits.ttf?url';
import monoFont from '../../ui/fonts/kit-mono.ttf?url';
import segFont from '../../ui/fonts/kit-segments.ttf?url';
import stencilFont from '../../ui/fonts/kit-stencil.ttf?url';

/** The same content on every concept. */
export const CONTENT = {
  place: 'GEISA', year: 1985, funds: 690, stars: 7, gate: 8, slots: 12, picked: 3,
  missions: [
    { n: 1, name: 'GATE', stars: [1, 1, 1], at: [603, -5218], hour: 10 },
    { n: 2, name: 'CROSSROADS', stars: [1, 1, 0], at: [86, -3747], hour: 15 },
    { n: 3, name: 'FARM', stars: [1, 0, 1], at: [1837, -4909], hour: 7 },
    { n: 4, name: 'NIGHTFALL', stars: [0, 0, 0], at: [1259, -3540], hour: 19 },
  ],
  aims: [
    { picto: 'cond-position', label: 'HOLD', target: 'TO END' },
    { picto: 'cond-thrift', label: 'SPEND', target: '≤ $4100' },
    { picto: 'cond-position', label: 'HOLD', target: '≥ 95 %' },
  ],
  offers: [
    { id: 'viper', name: 'VIPER', model: 'f16', price: 200, own: true, extra: '' },
    { id: 'heavy', name: 'HEAVY', model: 'm110', price: 150, own: true, extra: '' },
    { id: 'pig', name: 'PIG', model: 'f111', price: 400, own: false, extra: '' },
    { id: 'cobra', name: 'COBRA', model: 'ah1', price: 300, own: false, extra: '' },
    { id: 'weasel', name: 'WEASEL', model: 'f4g', price: 250, own: false, extra: '' },
    { id: 'buff', name: 'BUFF', model: 'b52', price: 500, own: false, extra: '' },
    { id: 'hog-rounds', name: 'HOG', model: 'a10', price: 400, own: false, extra: 'ammo' },
    { id: 'second-hog', name: 'HOG', model: 'a10', price: 500, own: false, extra: '+1' },
  ],
  home: [1287, -4564], entries: [[603, -5218], [86, -3747], [1837, -4909], [1259, -3540]],
} as const;

/** The kit's colours. */
export const INK = { dark: '#23201a', light: '#ebe6d0', phos: '#7dff7a', red: '#c8302a', green: '#2f8a3c', cerise: '#ee3a86', blue: '#1f6fd0', gold: '#e2b23a', amber: '#ffab2e', crt: '#35f58a' } as const;

/** The faces: names (stencil), figures (mono), lamp windows (segments). */
export const FACE = { name: 'kit-stencil', num: 'kit-mono', seg: 'kit-segments', digits: 'kit-digits' } as const;

const GLYPH_FILES = import.meta.glob<string>('../../ui/glyphs/*.svg', { query: '?raw', import: 'default', eager: true });
const GLYPHS: Record<string, HTMLCanvasElement> = {};
/** The ammunition pictogram of the offers (the chapter screen's own drawing). */
const AMMO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 21V10c0-3 1-5 2-7 1 2 2 4 2 7v11zM14 21V10c0-3 1-5 2-7 1 2 2 4 2 7v11zM6 16h4M14 16h4"/></svg>';

/** An SVG text as a picture `w` by `h` px. */
async function svgImage(svg: string, w: number, h: number): Promise<HTMLImageElement> {
  const sized = svg.replace('<svg ', `<svg width="${w}" height="${h}" `);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`;
  await img.decode();
  return img;
}

/** The fonts and the pictograms made ready (before any pen draws). */
export async function loadKit(): Promise<void> {
  const fonts = [[FACE.name, stencilFont], [FACE.num, monoFont], [FACE.seg, segFont], [FACE.digits, digitsFont]] as const;
  for (const [name, url] of fonts) { const f = new FontFace(name, `url(${url})`); document.fonts.add(await f.load()); }
  const all: [string, string][] = Object.entries(GLYPH_FILES).map(([path, text]) => [path.replace(/^.*\/|\.svg$/g, ''), text]);
  all.push(['ammo', AMMO]);
  for (const [name, text] of all) {
    const img = await svgImage(text.replace(/currentColor/g, '#fff'), 192, 192), c = document.createElement('canvas');
    c.width = c.height = 192;
    c.getContext('2d')!.drawImage(img, 0, 0);
    GLYPHS[name] = c;
  }
}

/** A pen on a canvas: names, figures, pictograms, stars, lamps. Lengths in the canvas's px. */
export class Pen {
  readonly g: CanvasRenderingContext2D;
  constructor(readonly canvas: HTMLCanvasElement) { this.g = canvas.getContext('2d')!; }
  get w(): number { return this.canvas.width; }
  get h(): number { return this.canvas.height; }
  fill(color: string): this { this.g.fillStyle = color; this.g.fillRect(0, 0, this.w, this.h); return this; }
  rect(x: number, y: number, w: number, h: number, color: string, r = 0): this {
    this.g.fillStyle = color; this.g.beginPath(); this.g.roundRect(x, y, w, h, r); this.g.fill(); return this;
  }
  line(x0: number, y0: number, x1: number, y1: number, color: string, width: number): this {
    const g = this.g; g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); return this;
  }
  /** Text with its left, middle or right at x and its middle at y; `glow` a halo of its own colour. */
  text(s: string, x: number, y: number, size: number, color: string, face: string = FACE.name, align: CanvasTextAlign = 'left', glow = 0, spacing = 0): this {
    const g = this.g;
    g.font = `${size}px "${face}"`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color;
    (g as unknown as { letterSpacing: string }).letterSpacing = `${spacing}px`;
    g.shadowColor = color; g.shadowBlur = glow;
    g.fillText(s, x, y);
    if (glow) g.fillText(s, x, y);
    g.shadowBlur = 0;
    return this;
  }
  /** The width of `s` at `size`. */
  measure(s: string, size: number, face: string = FACE.name): number { this.g.font = `${size}px "${face}"`; return this.g.measureText(s).width; }
  /** Pictogram `name`, its middle at (x, y). */
  glyph(name: string, x: number, y: number, size: number, color: string, glow = 0): this {
    const src = GLYPHS[name];
    if (!src) return this;
    const c = document.createElement('canvas'), q = c.getContext('2d')!;
    c.width = c.height = 192;
    q.drawImage(src, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = color; q.fillRect(0, 0, 192, 192);
    this.g.shadowColor = color; this.g.shadowBlur = glow;
    this.g.drawImage(c, x - size / 2, y - size / 2, size, size);
    this.g.shadowBlur = 0;
    return this;
  }
  /** A five-point star, its middle at (x, y): filled when `on`, else an outline. */
  star(x: number, y: number, r: number, on: boolean, color: string, off: string = color, glow = 0): this {
    const g = this.g;
    g.beginPath();
    for (let k = 0; k < 10; k++) { const a = (Math.PI * k) / 5, q = k % 2 ? r * 0.42 : r; g.lineTo(x + q * Math.sin(a), y - q * Math.cos(a)); }
    g.closePath();
    g.shadowColor = color; g.shadowBlur = on ? glow : 0;
    if (on) { g.fillStyle = color; g.fill(); } else { g.strokeStyle = off; g.lineWidth = Math.max(1.5, r * 0.14); g.lineJoin = 'round'; g.stroke(); }
    g.shadowBlur = 0;
    return this;
  }
  /** A round lamp, lit or dark. */
  lamp(x: number, y: number, r: number, color: string, on: boolean): this {
    const g = this.g, grad = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
    if (on) { grad.addColorStop(0, '#fff'); grad.addColorStop(0.35, color); grad.addColorStop(1, color); } else { grad.addColorStop(0, '#565a55'); grad.addColorStop(1, '#161815'); }
    g.shadowColor = color; g.shadowBlur = on ? r * 1.6 : 0;
    g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = '#0a0b0a'; g.lineWidth = r * 0.22; g.stroke();
    return this;
  }
  /** Fine grain over what is drawn (paint, paper), `strength` 0 to 1. */
  grain(strength: number, seed = 1): this {
    const d = this.g.getImageData(0, 0, this.w, this.h), a = d.data;
    let s = seed * 9301 + 49297;
    for (let k = 0; k < a.length; k += 4) {
      s = (s * 9301 + 49297) % 233280;
      const n = 1 + (s / 233280 - 0.5) * strength;
      a[k] = Math.min(255, a[k]! * n); a[k + 1] = Math.min(255, a[k + 1]! * n); a[k + 2] = Math.min(255, a[k + 2]! * n);
    }
    this.g.putImageData(d, 0, 0);
    return this;
  }
}

/** A texture `w` by `h` px drawn by `draw`. */
export function paint(w: number, h: number, draw: (p: Pen) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(new Pen(c));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** A flat face `w` by `h` (world) carrying `map`: lit like paint (`glow` 0) or shining by itself (a lamp window, a
 * screen: `glow` its strength). */
export function face(w: number, h: number, map: THREE.Texture, glow = 0, opaque = false): THREE.Mesh {
  const mat = glow ? new THREE.MeshBasicMaterial({ map, transparent: !opaque, toneMapped: false, color: new THREE.Color(glow, glow, glow) })
    : new THREE.MeshStandardMaterial({ map, transparent: !opaque, roughness: 0.85, metalness: 0, alphaTest: opaque ? 0 : 0.02 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.receiveShadow = !glow;
  return m;
}

/** A box with rounded edges. */
export function box(w: number, h: number, d: number, color: number, o: { r?: number; rough?: number; metal?: number; map?: THREE.Texture; emissive?: number } = {}): THREE.Mesh {
  const r = Math.min(o.r ?? Math.min(w, h, d) * 0.12, Math.min(w, h, d) / 2 - 1e-4);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.75, metalness: o.metal ?? 0, map: o.map ?? null, emissive: o.emissive ?? 0 });
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** A square push-button lying flat (its face up, +Y): a dark bezel and a moulded cap carrying `legend`; `lit` a lamp
 * colour under the legend. Every button of every concept is this one part at one size per concept. */
export function pushButton(size: number, legend: THREE.Texture | null, o: { cap?: number; lit?: number; down?: boolean } = {}): THREE.Group {
  const g = new THREE.Group(), bezel = box(size * 1.22, size * 0.16, size * 1.22, 0x0c0d0e, { rough: 0.6, r: size * 0.05 });
  const cap = box(size, size * 0.3, size, o.cap ?? 0x3b3e44, { rough: 0.55, r: size * 0.07, emissive: o.lit ?? 0 });
  (cap.material as THREE.MeshStandardMaterial).emissiveIntensity = o.lit ? 0.5 : 0;
  bezel.position.y = size * 0.08; cap.position.y = size * (o.down ? 0.2 : 0.27); cap.name = 'cap';
  g.add(bezel, cap);
  if (legend) { const f = face(size * 0.86, size * 0.86, legend, o.lit ? 1.2 : 0); f.rotation.x = -Math.PI / 2; f.position.y = cap.position.y + size * 0.152; g.add(f); }
  return g;
}

/** A legend for a push-button: a pictogram or a short figure in `color`. */
export function legend(what: string, color: string, isGlyph = true): THREE.CanvasTexture {
  return paint(128, 128, p => { if (isGlyph) p.glyph(what, 64, 64, 92, color, 6); else p.text(what, 64, 68, 84, color, FACE.num, 'center', 6); });
}

/** A star cut from sheet metal, lying in the XY plane, radius `r`. */
export function starShape(r: number, depth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  for (let k = 0; k < 10; k++) { const a = (Math.PI * k) / 5, q = k % 2 ? r * 0.42 : r; if (k) s.lineTo(q * Math.sin(a), q * Math.cos(a)); else s.moveTo(q * Math.sin(a), q * Math.cos(a)); }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: r * 0.06, bevelThickness: depth * 0.4, bevelSegments: 1 });
}

/** The Geisa relief: a model of the chapter map's cut (4800 by 2334 m), `w` wide, from the area's own heights. */
export interface Relief {
  mesh: THREE.Mesh; w: number; d: number; top: number;
  /** A place of the ground (m east, m north) on the model, `lift` above its surface (the model's own frame). */
  at(x: number, y: number, lift?: number): THREE.Vector3;
  /** The road from entry `k` (CONTENT.entries) to the position, on the surface. */
  route(k: number, lift?: number): THREE.Vector3[];
}

/** How the relief is painted: a plaster model in land colours, a paper map, or green vectors on dark glass. */
export type ReliefStyle = 'model' | 'paper' | 'crt';

const LINES: Record<ReliefStyle, string> = {
  model: '.contour{stroke:#3a2c18;stroke-width:.5;opacity:.28}.contour.index{stroke-width:.9;opacity:.4}.road{stroke:#efe6c8;stroke-width:1.1;opacity:.75}.road.minor{stroke-width:1.9;opacity:.9}.road.major{stroke-width:3;opacity:1}.town{stroke:#7a3b2c;stroke-width:1.6;opacity:.75}.water{stroke:#3f6f8f;stroke-width:1.4;opacity:.9}.water.river{stroke-width:3.4}',
  paper: '.contour{stroke:#8a5a2c;stroke-width:.6;opacity:.55}.contour.index{stroke-width:1.1;opacity:.75}.road{stroke:#23201a;stroke-width:.9;opacity:.6}.road.minor{stroke-width:1.6;opacity:.8}.road.major{stroke:#a3261f;stroke-width:2.6;opacity:.9}.town{stroke:#23201a;stroke-width:1.5;opacity:.55}.water{stroke:#2f6fa8;stroke-width:1.3;opacity:.85}.water.river{stroke-width:3.2}',
  crt: '.contour{stroke:#1c7a4c;stroke-width:.8;opacity:.75}.contour.index{stroke:#2aa468;stroke-width:1.3;opacity:.9}.road{stroke:#7dffb6;stroke-width:.9;opacity:.4}.road.minor{stroke-width:1.4;opacity:.6}.road.major{stroke:#c4ffdc;stroke-width:2.2;opacity:.85}.town{stroke:#35f58a;stroke-width:1.4;opacity:.3}.water{stroke:#3fd0c0;stroke-width:1;opacity:.55}.water.river{stroke-width:3;opacity:.8}',
};
/** Land colours of the plaster model, by the area's class codes. */
const LAND: Record<number, [number, number, number]> = { 0: [126, 138, 78], 1: [176, 160, 104], 2: [58, 84, 50], 3: [140, 136, 126], 5: [70, 104, 130], 7: [150, 118, 102], 10: [112, 128, 72], 11: [164, 152, 126], 12: [104, 124, 86], 16: [70, 104, 130] };

/** The area's grid, read once. */
let gridOnce: Promise<{ grid: AreaFile['grid']; heights: Float32Array; classes: Uint8Array }> | null = null;
function areaGrid() {
  gridOnce ??= (async () => {
    const file = (await (await fetch(groundJson)).json()) as AreaFile;
    const raw = new Uint8Array(await new Response(new Blob([await (await fetch(groundBin)).arrayBuffer()]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    return { grid: file.grid, ...decodeGrid(file.grid, raw) };
  })();
  return gridOnce;
}

/** The chapter map's lines as a picture `w` px wide, in `style`'s strokes. */
export async function mapLines(style: ReliefStyle, w: number): Promise<HTMLImageElement> {
  const svg = mapSvg.replace(/(<svg[^>]*>)/, `$1<style>path{fill:none}${LINES[style]}</style>`);
  return svgImage(svg, w, Math.round((w * mapMeta.cut.h) / mapMeta.cut.w));
}

/** The relief, `w` wide (world), its heights times `exaggeration`. */
export async function makeRelief(w: number, exaggeration: number, style: ReliefStyle, o: { glow?: number; skirt?: number } = {}): Promise<Relief> {
  const { grid, heights, classes } = await areaGrid(), cut = mapMeta.cut;
  const mw = cut.w * cut.mPerUnit, mh = cut.h * cut.mPerUnit, d = (w * mh) / mw, scale = w / mw;
  const hAt = (x: number, y: number) => {
    const gx = Math.min(grid.nx - 1.001, Math.max(0, (x - grid.x0) / grid.step)), gy = Math.min(grid.ny - 1.001, Math.max(0, (y - grid.y0) / grid.step));
    const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * grid.nx + i;
    return (heights[k]! * (1 - u) + heights[k + 1]! * u) * (1 - v) + (heights[k + grid.nx]! * (1 - u) + heights[k + grid.nx + 1]! * u) * v;
  };
  const classAt = (x: number, y: number) => classes[Math.min(grid.ny - 1, Math.max(0, Math.round((y - grid.y0) / grid.step))) * grid.nx + Math.min(grid.nx - 1, Math.max(0, Math.round((x - grid.x0) / grid.step)))]!;
  const nx = 241, nz = 118, pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2), idx: number[] = [];
  let low = Infinity, high = -Infinity;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const h = hAt(cut.x0 + (i / (nx - 1)) * mw, cut.y1 - (j / (nz - 1)) * mh); low = Math.min(low, h); high = Math.max(high, h); }
  const yOf = (x: number, y: number) => (hAt(x, y) - low) * scale * exaggeration;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const u = i / (nx - 1), v = j / (nz - 1), x = cut.x0 + u * mw, y = cut.y1 - v * mh, k = j * nx + i;
    // (Woods stand a little proud of the fields on the plaster model.)
    const wood = style === 'model' && classAt(x, y) === 2 ? 14 * scale * exaggeration : 0;
    pos.set([u * w - w / 2, yOf(x, y) + wood, v * d - d / 2], 3 * k);
    uv.set([u, 1 - v], 2 * k);
    if (i < nx - 1 && j < nz - 1) idx.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const lines = await mapLines(style, 2344);
  const map = paint(2344, 1140, p => {
    if (style === 'crt') p.fill('#02110a');
    else {
      // The land's colours and the hills' shade, a cell a pixel, drawn up smoothed.
      const sw = 320, sh = 156, small = document.createElement('canvas'), q = small.getContext('2d')!;
      small.width = sw; small.height = sh;
      const img = q.createImageData(sw, sh), dx = mw / sw;
      for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
        const x = cut.x0 + ((i + 0.5) / sw) * mw, y = cut.y1 - ((j + 0.5) / sh) * mh;
        // Lit from the north-west.
        const shade = Math.max(0.55, Math.min(1.35, 1 + ((hAt(x - dx, y + dx) - hAt(x + dx, y - dx)) / dx) * 1.5));
        const c = style === 'paper' ? [236, 226, 196] : LAND[classAt(x, y)] ?? LAND[0]!;
        const f = style === 'paper' ? 0.6 + 0.4 * shade : shade, hash = style === 'model' && classAt(x, y) === 1 ? 0.9 + 0.2 * (Math.abs(Math.sin(Math.floor(x / 220) * 127.1 + Math.floor(y / 160) * 311.7) * 43758.5) % 1) : 1;
        img.data.set([c[0]! * f * hash, c[1]! * f * hash, c[2]! * f * hash, 255], 4 * (j * sw + i));
      }
      q.putImageData(img, 0, 0);
      p.g.imageSmoothingQuality = 'high';
      p.g.drawImage(small, 0, 0, p.w, p.h);
    }
    p.g.drawImage(lines, 0, 0, p.w, p.h);
  });
  const mat = style === 'crt' ? new THREE.MeshBasicMaterial({ map, toneMapped: false, color: new THREE.Color(o.glow ?? 1, o.glow ?? 1, o.glow ?? 1) }) : new THREE.MeshStandardMaterial({ map, roughness: style === 'paper' ? 0.9 : 0.8, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = mesh.receiveShadow = style !== 'crt';
  if (o.skirt !== undefined) {
    // The model's cut sides, down to its foot.
    const ring: number[] = [], sp: number[] = [], si: number[] = [];
    for (let i = 0; i < nx; i++) ring.push(i);
    for (let j = 1; j < nz; j++) ring.push(j * nx + nx - 1);
    for (let i = nx - 2; i >= 0; i--) ring.push((nz - 1) * nx + i);
    for (let j = nz - 2; j >= 0; j--) ring.push(j * nx);
    ring.forEach((k, n) => { sp.push(pos[3 * k]!, pos[3 * k + 1]!, pos[3 * k + 2]!, pos[3 * k]!, -0.002, pos[3 * k + 2]!); if (n < ring.length - 1) si.push(2 * n, 2 * n + 2, 2 * n + 1, 2 * n + 1, 2 * n + 2, 2 * n + 3); });
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sp), 3));
    sg.setIndex(si);
    sg.computeVertexNormals();
    mesh.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: o.skirt, side: THREE.DoubleSide })));
  }
  const at = (x: number, y: number, lift = 0) => new THREE.Vector3(((x - cut.x0) / mw) * w - w / 2, yOf(x, y) + lift, ((cut.y1 - y) / mh) * d - d / 2);
  const route = (k: number, lift = 0) => {
    const text = (mapMeta.routes as Record<string, string>)[CONTENT.entries[k]!.join()] ?? '', nums = (text.match(/-?\d+/g) ?? []).map(Number), pts: THREE.Vector3[] = [];
    let u = 0, v = 0;
    for (let n = 0; n + 1 < nums.length; n += 2) { u = n ? u + nums[n]! : nums[n]!; v = n ? v + nums[n + 1]! : nums[n + 1]!; pts.push(at(cut.x0 + u * cut.mPerUnit, cut.y1 - v * cut.mPerUnit, lift)); }
    return pts;
  };
  return { mesh, w, d, top: (high - low) * scale * exaggeration, at, route };
}

/** A line of points as a thin cord (a yarn on a model, a pencil line). */
export function cord(pts: THREE.Vector3[], radius: number, color: number, emissive = 0): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, pts.length * 3), radius, 5), new THREE.MeshStandardMaterial({ color, roughness: 0.9, emissive, emissiveIntensity: emissive ? 1 : 0 }));
  m.castShadow = true;
  (m.userData as { curve: THREE.Curve<THREE.Vector3> }).curve = curve;
  return m;
}

const MODEL_FILES: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(import.meta.glob<string>(['../../../packed/aircraft/*.glb', '../../../packed/vehicles/*.glb'], { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.glb$/g, ''), url]));
const sources = new Map<string, Promise<THREE.Object3D>>();

/** Packed model `id` (an aircraft or a vehicle of the game), its longest side `length` (world; 0 keeps its real size,
 * m), standing on y = 0 with its middle over the origin, its nose to −Z; `gearUp` as it flies. A copy each call. */
export async function model(id: string, length: number, gearUp = true): Promise<THREE.Group> {
  const key = `${id}:${gearUp}`;
  if (!sources.has(key)) sources.set(key, gltfLoader().loadAsync(MODEL_FILES[id]!).then(g => {
    const root = g.scene;
    for (const name of ['middle', 'far']) { const l = root.getObjectByName(name); if (l) l.visible = false; }
    root.traverse(o => {
      if ((o.userData as { hiddenByDefault?: boolean }).hiddenByDefault) o.visible = false;
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) { mesh.castShadow = true; if ((mesh.material as THREE.Material).name.endsWith('muzzle_flash')) o.visible = false; }
      const limits = (o.userData as { hingeLimits?: readonly number[] }).hingeLimits;
      if (gearUp && o.name.startsWith('gear_') && limits) o.rotateX(THREE.MathUtils.degToRad(limits[1]!));
    });
    return root;
  }));
  const copy = (await sources.get(key)!).clone(true), g = new THREE.Group();
  copy.updateMatrixWorld(true);
  const b = new THREE.Box3();
  copy.traverse(o => { const m = o as THREE.Mesh; let shown: boolean = !!m.isMesh; for (let q: THREE.Object3D | null = o; q && shown; q = q.parent) shown = q.visible; if (shown) b.expandByObject(m); });
  const size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), k = length ? length / Math.max(size.x, size.z) : 1;
  copy.position.set(-c.x * k, -b.min.y * k, -c.z * k);
  copy.scale.setScalar(k);
  g.add(copy);
  (g.userData as { height: number }).height = size.y * k;
  return g;
}

/** A camera's set view: when (s), from where, at what, its field of view (deg). */
export interface Shot { t: number; pos: [number, number, number]; look: [number, number, number]; fov?: number }

const a3 = new THREE.Vector3(), b3 = new THREE.Vector3();
/** The camera at time `t` between `shots` (eased from each to the next, held before the first and after the last),
 * with a slow drift of `sway` round its place so a held view is never still. */
export function follow(cam: THREE.PerspectiveCamera, shots: readonly Shot[], t: number, sway = 0.02): void {
  let k = 0;
  while (k < shots.length - 2 && t > shots[k + 1]!.t) k++;
  const a = shots[k]!, b = shots[Math.min(shots.length - 1, k + 1)]!, u = Math.min(1, Math.max(0, (t - a.t) / Math.max(1e-6, b.t - a.t))), e = u * u * u * (u * (6 * u - 15) + 10);
  a3.fromArray(a.pos).lerp(b3.fromArray(b.pos), e);
  a3.x += Math.sin(t * 0.7) * sway; a3.y += Math.sin(t * 0.53 + 1) * sway * 0.5;
  cam.position.copy(a3);
  a3.fromArray(a.look).lerp(b3.fromArray(b.look), e);
  cam.lookAt(a3);
  cam.fov = (a.fov ?? 35) + ((b.fov ?? 35) - (a.fov ?? 35)) * e;
  cam.updateProjectionMatrix();
}

/** One concept: its scene and camera, how long its loop lasts (s), the times of its stills by name, what moves at
 * time `t`, and its own way of drawing a frame if it has one. */
export interface Concept {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; loop: number; stills: Record<string, number>;
  update(t: number): void;
  render?(): Promise<void>;
}

/** A mission's plate as a picture: its number, its name, its three stars (`ink` the text, `gold` the stars got). */
export function missionArt(p: Pen, m: (typeof CONTENT.missions)[number], ink: string, gold: string, glow = 0, x = 0, y = 0, w = p.w, h = p.h): void {
  p.text(`${m.n}`, x + h * 0.12, y + h * 0.5, h * 0.78, ink, FACE.num, 'left', glow);
  const size = Math.min(h * 0.4, ((w - h * 0.74) / p.measure(m.name, 100)) * 100);
  p.text(m.name, x + h * 0.64, y + h * 0.3, size, ink, FACE.name, 'left', glow);
  m.stars.forEach((s, k) => p.star(x + h * 0.82 + k * h * 0.44, y + h * 0.73, h * 0.17, !!s, gold, ink, glow));
}

/** The three objectives as rows on a picture: a lamp (dark: still open), the pictogram, the label, what it needs. */
export function aimsArt(p: Pen, x: number, y: number, w: number, row: number, ink: string, lampColor: string, glow = 0): void {
  CONTENT.aims.forEach((a, k) => {
    const cy = y + row * (k + 0.5);
    p.lamp(x + row * 0.3, cy, row * 0.17, lampColor, false);
    p.glyph(a.picto, x + row * 0.95, cy, row * 0.72, ink, glow);
    p.text(a.label, x + row * 1.5, cy + row * 0.03, row * 0.46, ink, FACE.name, 'left', glow);
    p.text(a.target, x + w, cy + row * 0.03, row * 0.44, ink, FACE.num, 'right', glow);
  });
}
