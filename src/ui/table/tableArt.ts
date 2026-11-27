/**
 * The sand table's drawing kit (a video game's chapter screen): the field kit's faces and pictograms on canvases made
 * into textures (names in the stencil face, figures in the mono face, lamp windows in the segments), and the table's
 * solid parts: rounded boxes, painted faces, the square push-button (every control on the table is this one part).
 * No text is baked into an image file: everything written is drawn from the game's data when the table is built.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import digitsFont from '../fonts/kit-digits.ttf?url';
import monoFont from '../fonts/kit-mono.ttf?url';
import segFont from '../fonts/kit-segments.ttf?url';
import stencilFont from '../fonts/kit-stencil.ttf?url';

/** The kit's colours. */
export const INK = { dark: '#23201a', light: '#ebe6d0', phos: '#7dff7a', red: '#c8302a', green: '#2f8a3c', cerise: '#ee3a86', blue: '#1f6fd0', gold: '#e2b23a', grey: '#8a8a80' } as const;

/** The faces: names (stencil), figures (mono), lamp windows (segments). */
export const FACE = { name: 'kit-stencil', num: 'kit-mono', seg: 'kit-segments', digits: 'kit-digits' } as const;

const GLYPH_FILES = import.meta.glob<string>('../glyphs/*.svg', { query: '?raw', import: 'default', eager: true });
/** The upgrades' own pictograms (the chapter screen's: src/ui/outer/outerScreens.ts), and the plain upgrade's. */
const UPGRADES: Readonly<Record<string, string>> = {
  ammo: '<path d="M6 21V10c0-3 1-5 2-7 1 2 2 4 2 7v11zM14 21V10c0-3 1-5 2-7 1 2 2 4 2 7v11zM6 16h4M14 16h4"/>',
  blast: '<circle cx="12" cy="12" r="2.2" fill="currentColor"/><circle cx="12" cy="12" r="5.6"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>',
  bomb: '<path d="M12 21c-2.6-2.4-4-5.4-4-9 0-2.4 1.4-4.6 4-6 2.6 1.4 4 3.6 4 6 0 3.6-1.4 6.6-4 9zM9 6l-1.6-3.2h9.2L15 6M8.4 13.5h7.2"/>',
  upgrade: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M12 8v8M8 12h8"/>',
};
/** Each pictogram drawn white at 192 px, by name. */
const GLYPHS: Record<string, HTMLCanvasElement> = {};
/** A pictogram's side when drawn, px. */
const GLYPH_PX = 192;

/** An SVG text as a picture `size` px square. */
async function svgImage(svg: string, size: number): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace('<svg ', `<svg width="${size}" height="${size}" `))}`;
  await img.decode();
  return img;
}

/** The faces and the pictograms made ready (once, before anything is drawn). */
export async function loadTableKit(): Promise<void> {
  if (Object.keys(GLYPHS).length) return;
  const fonts = [[FACE.name, stencilFont], [FACE.num, monoFont], [FACE.seg, segFont], [FACE.digits, digitsFont]] as const;
  await Promise.all(fonts.map(async ([name, url]) => document.fonts.add(await new FontFace(name, `url(${url})`).load())));
  const files: [string, string][] = Object.entries(GLYPH_FILES).map(([path, text]) => [path.replace(/^.*\/|\.svg$/g, ''), text]);
  for (const [name, body] of Object.entries(UPGRADES)) files.push([name, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`]);
  await Promise.all(files.map(async ([name, text]) => {
    const img = await svgImage(text.replace(/currentColor/g, '#fff'), GLYPH_PX), c = document.createElement('canvas');
    c.width = c.height = GLYPH_PX;
    c.getContext('2d')!.drawImage(img, 0, 0);
    GLYPHS[name] = c;
  }));
}

/** Whether pictogram `name` exists. */
export const hasGlyph = (name: string): boolean => name in GLYPHS;

/** A pen on a canvas: names, figures, pictograms, stars, lamps. Lengths in the canvas's px. */
export class Pen {
  readonly g: CanvasRenderingContext2D;
  // (Kept in memory, not on the GPU: the grain reads its canvas back, which from the GPU cost a waiting frame, 12.7 ms
  // in the table's open(); a painting is sent to the GPU as a texture anyway.)
  constructor(readonly canvas: HTMLCanvasElement) { this.g = canvas.getContext('2d', { willReadFrequently: true })!; }
  get w(): number { return this.canvas.width; }
  get h(): number { return this.canvas.height; }
  /** Fills the whole canvas. */
  fill(color: string): this { this.g.fillStyle = color; this.g.fillRect(0, 0, this.w, this.h); return this; }
  /** A filled rectangle, its corners rounded by `r`. */
  rect(x: number, y: number, w: number, h: number, color: string, r = 0): this {
    this.g.fillStyle = color; this.g.beginPath(); this.g.roundRect(x, y, w, h, r); this.g.fill(); return this;
  }
  /** A straight stroke. */
  line(x0: number, y0: number, x1: number, y1: number, color: string, width: number): this {
    const g = this.g; g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); return this;
  }
  /** Text with its left, middle or right at x and its middle at y, shrunk to `most` px wide if given; `glow` a halo. */
  text(s: string, x: number, y: number, size: number, color: string, face: string = FACE.name, align: CanvasTextAlign = 'left', o: { glow?: number; most?: number } = {}): this {
    const g = this.g, fit = o.most ? Math.min(size, (o.most / Math.max(1, this.measure(s, 100, face))) * 100) : size;
    g.font = `${fit}px "${face}"`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color;
    g.shadowColor = color; g.shadowBlur = o.glow ?? 0;
    g.fillText(s, x, y);
    g.shadowBlur = 0;
    return this;
  }
  /** The width of `s` at `size` px. */
  measure(s: string, size: number, face: string = FACE.name): number { this.g.font = `${size}px "${face}"`; return this.g.measureText(s).width; }
  /** Pictogram `name`, its middle at (x, y), `size` px. */
  glyph(name: string, x: number, y: number, size: number, color: string, glow = 0): this {
    const src = GLYPHS[name];
    if (!src) return this;
    const c = document.createElement('canvas'), q = c.getContext('2d')!;
    c.width = c.height = GLYPH_PX;
    q.drawImage(src, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = color; q.fillRect(0, 0, GLYPH_PX, GLYPH_PX);
    this.g.shadowColor = color; this.g.shadowBlur = glow;
    this.g.drawImage(c, x - size / 2, y - size / 2, size, size);
    this.g.shadowBlur = 0;
    return this;
  }
  /** A five-point star, its middle at (x, y): filled when `on`, else an outline in `off`. */
  star(x: number, y: number, r: number, on: boolean, color: string, off: string = color): this {
    const g = this.g;
    g.beginPath();
    for (let k = 0; k < 10; k++) { const a = (Math.PI * k) / 5, q = k % 2 ? r * 0.42 : r; g.lineTo(x + q * Math.sin(a), y - q * Math.cos(a)); }
    g.closePath();
    if (on) { g.fillStyle = color; g.fill(); } else { g.strokeStyle = off; g.lineWidth = Math.max(1.5, r * 0.14); g.lineJoin = 'round'; g.stroke(); }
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
  /** Fine grain over what is drawn (paint, paper), `strength` 0 to 1, the same for the same `seed`. */
  grain(strength: number, seed = 1): this {
    const d = this.g.getImageData(0, 0, this.w, this.h), a = d.data;
    let s = seed * 9301 + 49297;
    for (let k = 0; k < a.length; k += 4) {
      s = (s * 9301 + 49297) % 233280;
      const n = 1 + (s / 233280 - 0.5) * strength;
      // (The image's bytes are clamped as they are written: no Math.min needed.)
      a[k] = a[k]! * n; a[k + 1] = a[k + 1]! * n; a[k + 2] = a[k + 2]! * n;
    }
    this.g.putImageData(d, 0, 0);
    return this;
  }
  /** The whole canvas filled with `color` and grained (`strength`, `seed`): fill() then grain(), the same pixels, but
   * painted once per page for each size, colour and grain (GROUNDS) and copied after: the paintings drawn again on every
   * pick, and the table rebuilt behind each result, ground their grain anew each time, up to 85 ms in one go. */
  ground(color: string, strength: number, seed = 1): this {
    const key = `${this.w}x${this.h} ${color} ${strength} ${seed}`;
    let made = GROUNDS.get(key);
    if (!made) {
      made = Object.assign(document.createElement('canvas'), { width: this.w, height: this.h });
      new Pen(made).fill(color).grain(strength, seed);
      GROUNDS.set(key, made);
    }
    this.g.clearRect(0, 0, this.w, this.h);
    this.g.drawImage(made, 0, 0);
    return this;
  }
}

/** The rounded boxes made on this page (box), by size and rounding: never drawn themselves, only copied. */
const BOXES = new Map<string, THREE.BufferGeometry>();

/** The grained grounds painted on this page (Pen.ground), by size, colour and grain. */
const GROUNDS = new Map<string, HTMLCanvasElement>();

/** A texture `w` by `h` px drawn by `draw`, which can be drawn again (`redraw`). */
export interface Painted { texture: THREE.CanvasTexture; redraw(draw: (p: Pen) => void): void }

/** A texture `w` by `h` px drawn by `draw`. */
export function paint(w: number, h: number, draw: (p: Pen) => void): Painted {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const pen = new Pen(c), texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  const redraw = (d: (p: Pen) => void) => { pen.g.clearRect(0, 0, w, h); d(pen); texture.needsUpdate = true; };
  redraw(draw);
  return { texture, redraw };
}

/** A flat face `w` by `h` (m) carrying `map`: lit like paint, or shining by itself at `glow`. */
export function face(w: number, h: number, map: THREE.Texture, glow = 0): THREE.Mesh {
  const mat = glow ? new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false, color: new THREE.Color(glow, glow, glow) })
    : new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.85, metalness: 0, alphaTest: 0.02 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.receiveShadow = !glow;
  return m;
}

/** A box with rounded edges, casting and taking shadows. */
export function box(w: number, h: number, d: number, color: number, o: { r?: number; rough?: number; metal?: number; map?: THREE.Texture; emissive?: number } = {}): THREE.Mesh {
  const r = Math.min(o.r ?? Math.min(w, h, d) * 0.12, Math.min(w, h, d) / 2 - 1e-4);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.75, metalness: o.metal ?? 0, map: o.map ?? null, emissive: o.emissive ?? 0 });
  // (Each size's rounded box made once per page and copied after (BOXES): made anew, the room's furniture held one
  // frame for 20 ms when the table was rebuilt behind a result.)
  const key = `${w} ${h} ${d} ${r}`;
  let made = BOXES.get(key);
  if (!made) { made = new RoundedBoxGeometry(w, h, d, 3, r); BOXES.set(key, made); }
  const m = new THREE.Mesh(made.clone(), mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** A square push-button lying flat (its face up, +Y), `size` m: a dark bezel and a moulded cap carrying `legend`.
 * Its cap is the child named `cap` (pressed by lowering it). */
export function pushButton(size: number, legend: THREE.Texture | null, cap = 0x3b3e44): THREE.Group {
  const g = new THREE.Group(), bezel = box(size * 1.22, size * 0.16, size * 1.22, 0x0c0d0e, { rough: 0.6, r: size * 0.05 });
  const top = new THREE.Group(), body = box(size, size * 0.3, size, cap, { rough: 0.55, r: size * 0.07 });
  bezel.position.y = size * 0.08;
  top.position.y = size * 0.27; top.name = 'cap';
  top.add(body);
  if (legend) { const f = face(size * 0.86, size * 0.86, legend); f.rotation.x = -Math.PI / 2; f.position.y = size * 0.152; top.add(f); }
  g.add(bezel, top);
  return g;
}

/** A legend for a push-button: a pictogram, or a short figure, in `color`. */
export function legend(what: string, color: string, isGlyph = true): THREE.CanvasTexture {
  return paint(128, 128, p => { if (isGlyph) p.glyph(what, 64, 64, 92, color, 4); else p.text(what, 64, 68, 84, color, FACE.num, 'center'); }).texture;
}
