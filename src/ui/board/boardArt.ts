/**
 * The projection board's acetate painted (in the strike video game; a draft behind `?panels=whiteboard`): a laid-out
 * slide (boardLayout.ts) on clear film: its writing in the sheets' two hands (boardLayout.ts HANDS: lettered on a Leroy
 * template, typed on a large typewriter element), the rules, underlines, ticks and stars in felt tip as the mission
 * slide's borders are (src/ui/table/missionSlide.ts, feltStroke.ts); the sheet itself is the board shader's (SHEET). The picture is the light the sheet
 * lets through (white clear, the inks' colours where they hold the rest back), multiplied over the board's light by
 * whiteboard.ts.
 *
 * Each mark (a word, a rule, a tick, a figure) is painted once into a small canvas of its own, its felt laid there, and
 * kept by what it is: a slide redrawn (a tick dragged, a figure changed, a setting rung) only lays the kept marks
 * again, so a drag's redraw costs a few image draws, not the felt's passes over the whole sheet.
 *
 * @module
 */
import { feltOn } from '../table/feltStroke';
import { canvasOf, seeded, type Picture } from '../table/canvasKit';
import { A4, ASPECT, FIGURE, HANDS, lettersAt, mmV, PEN_TIP, scaleU, SLIDE_H, UNDER_MM, type Box, type Hand, type Ink, type Item, type Slide } from './boardLayout';
import { briefJobPhase, briefMapCanvas, briefMapJob, type MapKit } from './briefArt';
import { drawingImage, isDrawingComing } from './upgradeArt';

/** The slide's texels across (SLIDE_H high). */
const SLIDE_W = Math.round(SLIDE_H * ASPECT);
/** The slide's size, texels (a picture painted for the screen is this size). */
export const SLIDE_SIZE = { w: SLIDE_W, h: SLIDE_H } as const;


/** The felt tips' light let through (RGB 0-255): STABILO OHPen black, the one pen of every mark on the sheets; and the
 * briefing map's five colours (the art director's colorsheet.py PENS, as the light each lets through on clear film),
 * each laid at BRIEF_INK of its full strength (the spec's 4b: out × (1 - a + a × ink), a = 0.86). */
const BRIEF_INK = 0.86;
const mixed = (rgb: readonly [number, number, number]) => rgb.map(c => Math.round(255 * (1 - BRIEF_INK) + BRIEF_INK * c)) as unknown as readonly [number, number, number];
const PEN: Readonly<Record<Ink, readonly [number, number, number]>> = { black: [3, 3, 4], red: mixed([186, 44, 36]), blue: mixed([32, 56, 138]), green: mixed([34, 98, 52]), brown: mixed([112, 70, 42]), cyan: mixed([46, 150, 192]) };
/** The briefing map's colour inks as laid for the wall: each one's optical density raised by its factor (the light it
 * lets through, linear, to that power), so that on the wall, through the board's exposure and tone map (which lift and
 * grey whatever light an ink lets through; black lets none), it reads as its sheet does. Measured against the sheet
 * scaled to the 1366x768 frame (the coordinator's check of 2026-12-13): with none, red, green, blue and brown read
 * pastel; one factor for all made green near black and left brown pale. The sheet picture (tableBrief.ts) keeps PEN. */
const WALL_DENSITY: Readonly<Record<Ink, number>> = { black: 1, red: 1.9, green: 1.5, blue: 1.8, brown: 2.1, cyan: 1.7 };
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const PEN_WALL = Object.fromEntries(Object.entries(PEN).map(([k, rgb]) => [k, rgb.map(c => Math.round(255 * toSrgb(toLinear(c / 255) ** WALL_DENSITY[k as Ink])))])) as unknown as Readonly<Record<Ink, readonly [number, number, number]>>;

/** The acetate sheet on the screen (the owner, 2026-12-13: "acetate sheets are A4 rectangles", square corners, and
 * "visible by a thin edge and a VERY VERY VERY SLIGHT darkening"), drawn by the board's shader (whiteboard.ts), not
 * painted: its half extents and the picture's share inside it (boardLayout.ts A4); its body's and its cut edge's light
 * let through (of 1), and its edge's width (slide texels). */
export const SHEET = { halfU: A4.halfU, halfV: A4.halfV, body: 0.985, edge: 0.47, edgePx: 3, content: A4.content } as const;

/** A form's printed rules (the loading sheet's table, src/ui/table/loadingSheet.ts; the mock-up's thin ruled form,
 * lighter than the typing): the light they let through and their width, mm. */
const PRINTED = { through: 0.47, widthMm: 0.37 } as const;

/** The slide's texels a millimetre of the sheet. */
const TEX_MM = SLIDE_H * mmV(1);

/** How much each hand's strokes are thickened, mm (a fresh ribbon's typing, the Leroy scriber's 0.8 mm pen): the
 * faces' stems are hairlines on the sheet's scale. */
const INK_MM: Readonly<Record<Hand, number>> = { typed: 0.4, lettered: 0.3 };

/** A mark painted: its picture (the felt laid, held in white: multiplied on; a bitmap when painted in the briefings'
 * worker, briefWorker.ts) and where its origin lies in it, px; a writing's also its width, px. */
export interface Painted { c: Picture; ox: number; oy: number; w?: number }

/** The marks painted, by what they are (a page's worth: the three panels' words, the figures a drag passes). */
const kept = new Map<string, Painted>();

/** A 2D context that reads back (the felt's passes read the pixels). */
const ctxOf = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

/** `src`, its felt laid on the CPU, copied into a canvas the page can draw from on the GPU (a read-back canvas drawn
 * into the slide each redraw was read from the CPU each time). */
function onGpu(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = canvasOf(src.width, src.height);
  c.getContext('2d')!.drawImage(src, 0, 0);
  return c;
}

/** The marks painted, by what they are, with their pictures (the briefings' worker hands them to the page:
 * briefWorker.ts). */
export const keptMarks = (): [string, Painted][] => [...kept];

/** Marks painted elsewhere (the briefings' worker: the very same marks) kept, where the page has none of its own yet. */
export function keepMarks(marks: readonly (readonly [string, Painted])[]): void {
  for (const [key, p] of marks) if (!kept.has(key)) kept.set(key, p);
}

/** Whether the sheets' two faces are in (a mark painted before them would be kept in the fallback face), and the urls
 * they came from (the briefings' worker loads the same). */
let faceReady = false, faceUrls: Readonly<Record<Hand, string>> | null = null;

/** The faces of the page or of the worker (a worker has no document: its own `fonts`). */
const fontSet = (): FontFaceSet => (typeof document !== 'undefined' ? document.fonts : (self as unknown as { fonts: FontFaceSet }).fonts);

/** A face named `name` made ready from `url` (once a page). */
async function faceIn(name: string, url: string, sample: string): Promise<void> {
  const fonts = fontSet();
  if (![...fonts].some(f => f.family.replace(/["']/g, '') === name && f.status === 'loaded')) fonts.add(await new FontFace(name, `url(${url})`).load());
  await fonts.load(`100px "${name}"`, sample);
}

/** A hand's face's name (its CSS family's first). */
const faceOf = (hand: Hand): string => HANDS[hand].family.split(',')[0]!.replace(/"/g, '').trim();

/** The sheets' faces (boardLayout.ts HANDS: Special Elite, Apache 2.0, typed; Leroy Lettering, OFL 1.1, lettered)
 * made ready from their urls, before any slide is painted. */
export async function slideFaceIn(urls: Readonly<Record<Hand, string>>): Promise<void> {
  await Promise.all([faceIn(faceOf('typed'), urls.typed, 'ABC 0123'), faceIn(faceOf('lettered'), urls.lettered, 'POINT ALPHA 1985')]);
  faceReady = true; faceUrls = urls;
}

/** The urls the slides' faces came from (null: not in yet). */
export const slideFaceUrls = (): Readonly<Record<Hand, string>> | null => faceUrls;

/** Whether the slides' faces are ready to paint with. */
export const isFaceReady = (): boolean => faceReady;

/** A hand's face at `px`. */
const fontAt = (hand: Hand, px: number) => `${Math.round(px)}px ${HANDS[hand].family}`;

/** Writing `text` in `hand` and `ink` painted (its origin its capitals' middle line at its left end; its width, px):
 * typed, each character in the middle of its cell on the pitch, its wear the face's own; lettered, each at its place
 * from the face's own advances and the template's spacing (boardLayout.ts lettersAt: the layout and the painting
 * agree). No felt pass: type and template lettering are not a felt tip's. */
function paintText(typed: string, hand: Hand, ink: Ink, pen: Readonly<Record<Ink, readonly [number, number, number]>> = PEN): Painted & { w: number } {
  // (Capitals only, as the owner's sample: a figure's unit too, "124 S".)
  const text = typed.toUpperCase(), key = `t ${hand} ${text} ${ink}${pen === PEN ? '' : ' wall'}`, had = kept.get(key) as (Painted & { w: number }) | undefined;
  if (had) return had;
  const H = HANDS[hand], cap = H.capMm * TEX_MM, px = cap / H.capOfSize, lay = lettersAt(text, hand), w = Math.ceil(lay.w * SLIDE_W);
  // (Typed with the ribbon's traces: painted on a canvas that reads back (the CPU's), then copied to one drawn on the GPU
  // once: a read-back of a GPU canvas while the battle draws took frames of 100-160 ms.)
  const isRibbon = hand === 'typed' && TRACES.on;
  const pad = Math.ceil(px * 0.4), c = canvasOf(w + pad * 2, Math.ceil(px * 1.7)), g = isRibbon ? ctxOf(c) : c.getContext('2d')!, mid = c.height / 2, base = mid + cap / 2;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.font = fontAt(hand, px); g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
  g.fillStyle = g.strokeStyle = `rgb(${pen[ink].join(',')})`;
  // (Each character filled and gone round with its hand's weight (INK_MM): the face's own hairline stems read as a
  // grey ghost once the board's picture is drawn three times smaller on the laptop's screen.)
  const ink1 = (ch: string, x: number, y: number) => { g.lineWidth = INK_MM[hand] * TEX_MM; g.strokeText(ch, x, y); g.fillText(ch, x, y); };
  const chars = [...text], cell = HANDS.typed.pitchMm * TEX_MM;
  chars.forEach((ch, k) => {
    const x0 = pad + lay.at[k]! * SLIDE_W;
    if (hand === 'lettered') { g.textAlign = 'left'; ink1(ch, x0, base); return; }
    // (The signs the face has no glyph for (the sample's ↑ and →, ≤ and ≥) drawn by hand in its stem's weight, each in
    // its cell; the rest typed in the middle of theirs.)
    if (DRAWN.has(ch)) { drawSign(g, ch, x0, mid, cell, px); return; }
    g.textAlign = 'center'; ink1(ch, x0 + cell / 2, base);
    // (The sample's slashed zero, where the face's own is plain: a stroke across the zero's oval, foot left to head
    // right, inside it, the face's stem weight; a zero stays a zero, never an O.)
    if (ch === '0' && HANDS.typed.slashedZero) {
      g.lineWidth = px * 0.075 + INK_MM.typed * TEX_MM * 0.5; g.lineCap = 'butt';
      g.beginPath(); g.moveTo(x0 + cell * 0.36, mid + cap * 0.4); g.lineTo(x0 + cell * 0.64, mid - cap * 0.4); g.stroke();
    }
  });
  if (isRibbon) ribbonOn(c, pad, lay.at.map(a => a * SLIDE_W), cell, text);
  const made = { c: isRibbon ? onGpu(c) : c, ox: pad, oy: mid, w };
  kept.set(key, made);
  return made;
}

/** A whole number from `text` (a seed: the same writing is inked the same way every time). */
const seedOf = (text: string): number => [...text].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7) >>> 0;

/** The fabric ribbon's uneven density laid over typed writing on `c` (a canvas that reads back: ctxOf; white, its ink multiplied on: the light let
 * through), each character's cell from `pad` + `at[k]`, `cell` px wide (TRACES): each letter inked a little more or
 * less than the last, and soft patches within a letter thinner, in the ink's optical density (a dense letter stays
 * dark; nothing is added where there is no ink: no specks). */
function ribbonOn(c: HTMLCanvasElement, pad: number, at: readonly number[], cell: number, text: string): void {
  const w = c.width, h = c.height, g = ctxOf(c), img = g.getImageData(0, 0, w, h), d = img.data, rnd = seeded(seedOf(text));
  const letter = at.map(() => TRACES.letter + (1 - TRACES.letter) * rnd());
  // (The patches: a coarse grid of random values, eased between, a patch about TRACES.patchMm across.)
  const step = Math.max(2, TRACES.patchMm * TEX_MM), gw = Math.ceil(w / step) + 2, gh = Math.ceil(h / step) + 2, grid = Float32Array.from({ length: gw * gh }, () => rnd());
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) {
    const gy = y / step, y0 = Math.floor(gy), ty = ease(gy - y0), r0 = y0 * gw, r1 = r0 + gw;
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      if (d[k]! > 250) continue;
      const gx = x / step, x0 = Math.floor(gx), tx = ease(gx - x0);
      const patch = (grid[r0 + x0]! * (1 - tx) + grid[r0 + x0 + 1]! * tx) * (1 - ty) + (grid[r1 + x0]! * (1 - tx) + grid[r1 + x0 + 1]! * tx) * ty;
      const n = Math.min(at.length - 1, Math.max(0, Math.floor((x - pad) / cell))), dens = letter[n]! * (1 - TRACES.within * patch * patch);
      for (let ch = 0; ch < 3; ch++) d[k + ch] = Math.round(255 * Math.max(d[k + ch]! / 255, 0.012) ** dens);
    }
  }
  g.putImageData(img, 0, 0);
}

/** The felt tip's ink dried slightly darker at its stroke's edges (TRACES): its core, `tip` px wide strokes drawn again
 * by `again` at TRACES.coreOf of the width, let a little more light through, in two passes (the wider at half, the
 * narrower at half again) so it fades toward the edges. No canvas blur filter: on these read-back canvases it ran on
 * the CPU and took frames of 280 ms while the sheets were painted ahead. */
function feltEdgesOn(g: CanvasRenderingContext2D, tip: number, again: (q: CanvasRenderingContext2D) => void): void {
  if (!TRACES.on) return;
  for (const [width, share] of [[TRACES.coreOf, 0.5], [TRACES.coreOf * 0.55, 0.5]] as const) {
    g.save();
    g.globalCompositeOperation = 'screen';
    g.strokeStyle = g.fillStyle = `rgba(255,255,255,${TRACES.feltCore * share})`; g.lineWidth = tip * width;
    again(g);
    g.restore();
  }
}

/** The dust on the wall projector's glass (the owner, 2026-12-13: "Yes, build it"; the art director's mock-up
 * art-direction/projector-dust/): about nine soft, out-of-focus specks and one curled hair, the light let through
 * (0.955 to 0.985: found rather than seen, far fainter than the battle's stage-glass dust), over the light's pool (u
 * across, v down). One picture, painted once. */
export function glassDust(): HTMLCanvasElement {
  const W = 512, H = 384, c = canvasOf(W, H), g = c.getContext('2d')!, rnd = seeded(7);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.filter = 'blur(2px)';
  for (let k = 0; k < 9; k++) {
    const x = W * (0.06 + 0.88 * rnd()), y = H * (0.08 + 0.84 * rnd()), r = W * (0.006 + 0.01 * rnd()), v = Math.round(255 * (0.955 + 0.03 * rnd()));
    g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // (The hair: a slow curl, its ink as faint as the faintest speck.)
  const v = Math.round(255 * 0.955), x0 = W * 0.62, y0 = H * 0.7;
  g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath();
  for (let t = 0; t <= 90; t++) { const x = x0 + W * 0.04 * Math.sin(t / 9) + t * 0.65, y = y0 - t * 0.85 + H * 0.007 * Math.sin(t / 5); if (t) g.lineTo(x, y); else g.moveTo(x, y); }
  g.stroke();
  g.filter = 'none';
  return c;
}

/** The signs the face lacks, drawn by hand (drawSign). */
const DRAWN = new Set(['↑', '→', '≤', '≥']);

/** Sign `ch` drawn by hand in a character's cell from (x0, middle line y), `cell` wide, at `px`: strokes of the face's
 * stem weight, slightly rough-ended as its type is. */
function drawSign(g: CanvasRenderingContext2D, ch: string, x0: number, y: number, cell: number, px: number): void {
  const w = px * 0.085, m = x0 + cell / 2, h = px * 0.32;
  g.save(); g.lineWidth = w; g.lineCap = 'square'; g.lineJoin = 'miter'; g.beginPath();
  if (ch === '↑') { g.moveTo(m, y + h); g.lineTo(m, y - h); g.moveTo(m - cell * 0.32, y - h + cell * 0.32); g.lineTo(m, y - h); g.lineTo(m + cell * 0.32, y - h + cell * 0.32); }
  else if (ch === '→') { g.moveTo(x0 + cell * 0.08, y); g.lineTo(x0 + cell * 0.92, y); g.moveTo(x0 + cell * 0.6, y - cell * 0.3); g.lineTo(x0 + cell * 0.92, y); g.lineTo(x0 + cell * 0.6, y + cell * 0.3); }
  else {
    // (≤ and ≥: the face's < or > and a bar under it.)
    const l = x0 + cell * 0.15, r = x0 + cell * 0.85, t = y - h * 0.85, b = y + h * 0.35, mid = (t + b) / 2;
    if (ch === '≤') { g.moveTo(r, t); g.lineTo(l, mid); g.lineTo(r, b); } else { g.moveTo(l, t); g.lineTo(r, mid); g.lineTo(l, b); }
    g.moveTo(l, y + h * 0.75); g.lineTo(r, y + h * 0.75);
  }
  g.stroke(); g.restore();
}

/** Typed figures `text` in `ink` (a scale's figure, the live numbers, the pay counted up: they change as a tick is
 * dragged and four times a second): laid from each character's own kept picture on the pitch, so a new figure costs
 * only image draws. Kept by the text too (the slide's redraws lay the same figure again). */
function paintFigures(typed: string, ink: Ink): Painted & { w: number } {
  const text = typed.toUpperCase(), key = `f ${text} ${ink}`, had = kept.get(key) as (Painted & { w: number }) | undefined;
  if (had) return had;
  const lay = lettersAt(text, 'typed'), w = Math.ceil(lay.w * SLIDE_W), px = (HANDS.typed.capMm * TEX_MM) / HANDS.typed.capOfSize, pad = Math.ceil(px * 0.4);
  const c = canvasOf(w + pad * 2, Math.ceil(px * 1.7)), g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'multiply';
  [...text].forEach((ch, k) => {
    if (ch === ' ') return;
    const p = paintText(ch, 'typed', ink);
    g.drawImage(p.c, Math.round(pad + lay.at[k]! * SLIDE_W - p.ox), Math.round(c.height / 2 - p.oy));
  });
  const made = { c, ox: pad, oy: c.height / 2, w };
  // (Kept a page at most a few hundred: the live numbers' every reading would grow it without end.)
  if (kept.size > 600) for (const k of kept.keys()) if (k.startsWith('f ')) { kept.delete(k); break; }
  kept.set(key, made);
  return made;
}

/** The briefing map's painter's kit (briefArt.ts): the inks, the one pen (boardLayout.ts PEN_TIP: every ring, rule,
 * scale, graduation, tick, star, cross and map stroke is drawn with it; the typed text is the typewriter's face, not a
 * pen), the texels a millimetre, the typed labels. */
const MAP_KIT: MapKit = { name: 'wall', pen: PEN_WALL, tip: PEN_TIP, texMm: TEX_MM, typed: (text, ink) => paintText(text, 'typed', ink, PEN_WALL) };
/** The same, in the sheet's own inks (the sheet picture: PEN, the approved palette). */
const SHEET_KIT: MapKit = { name: 'sheet', pen: PEN, tip: PEN_TIP, texMm: TEX_MM, typed: (text, ink) => paintText(text, 'typed', ink) };
/** The kit a slide's map is laid with now (the wall's, but while the sheet picture is painted). */
let mapKit = MAP_KIT;

/** The hovered word's underline as the board's shader draws it (whiteboard.ts): the one black felt tip's light let
 * through, its width (a share of the slide's height), and its density: a light pass (the lead, 2026-12-13: "pointing
 * at"). 0.6 of the light held back read too faint at 1:1 (the art director, 2026-12-13): 0.84 is about twice the ink
 * (its optical density doubled), clearly seen, still clearly lighter than the chosen line's full black. */
export const HOVER_PEN = { rgb: PEN.black.map(c => c / 255) as [number, number, number], width: PEN_TIP / SLIDE_H, density: 0.84 } as const;

/** The strokes' traces (the owner, 2026-12-13: "Yes, both", barely there): the typewriter's fabric ribbon's uneven
 * density, letter to letter (`letter`: the least a letter is inked, of its full density) and within a letter (`within`:
 * the most a soft patch thins it; `patchMm` its size); the felt tip's ink dried slightly darker at its stroke's edges
 * (`feltCore`: the light its core lets through more, of the whole; `coreOf` its width, of the tip). No toner specks, no
 * blots at a stroke's ends. `?traces=off` leaves them out (the before-and-after pictures only). */
export const TRACES = { on: typeof location === 'undefined' || new URLSearchParams(location.search).get('traces') !== 'off', letter: 0.8, within: 0.22, patchMm: 1.1, feltCore: 0.075, coreOf: 0.45 } as const;

/** A ruled line `len` px long, `tip` px wide, in `ink`, along x (origin its left end's middle): one straight stroke
 * along a ruler, square-ended (no pen-down blot at either end: the owner, 2026-12-13), its pressure swelling slowly
 * along it (`seed`). */
function paintRuled(len: number, tip: number, ink: Ink, seed: number): Painted {
  for (const step of ruledSteps(len, tip, ink, seed)) step();
  return kept.get(ruledKey(len, tip, ink, seed))!;
}

/** A ruled line's key among the kept marks. */
const ruledKey = (len: number, tip: number, ink: Ink, seed: number) => `r ${Math.round(len)} ${tip} ${ink} ${seed}`;

/** How long a piece of a ruled line is painted at a time, px: its felt about 2 ms (a whole 1700 px rule's was 12-14 ms,
 * one step of the marks painted ahead during a battle, a 15-20 ms frame). */
const RULED_PIECE = 320;

/** The steps that paint the ruled line `paintRuled` returns, a piece each (RULED_PIECE), the last keeping it (none if
 * kept already). Each piece is painted with the line running on past its ends (its felt finds no end there) and its
 * grain carried on from where it lies (`feltOn` grainX), so the pieces join with no seam. */
function ruledSteps(len: number, tip: number, ink: Ink, seed: number): (() => void)[] {
  const key = ruledKey(len, tip, ink, seed);
  if (kept.has(key)) return [];
  const pad = Math.ceil(tip * 1.5), W = Math.ceil(len) + pad * 2, H = Math.ceil(tip) + pad * 2, y = H / 2, over = Math.ceil(tip * 2);
  // (The pen's swell along the ruler: its ink's strength eased from point to point, every few tips.)
  const rnd = seeded(seed), n = Math.max(2, Math.round(len / (tip * 6))), stops = Array.from({ length: n + 1 }, () => (0.86 + 0.14 * rnd()).toFixed(3));
  const line = (q: CanvasRenderingContext2D) => { q.beginPath(); q.moveTo(pad, y); q.lineTo(pad + len, y); q.stroke(); };
  const pieces = Math.max(1, Math.ceil(W / RULED_PIECE));
  let whole: HTMLCanvasElement | null = null;
  return Array.from({ length: pieces }, (_, k) => () => {
    if (kept.has(key)) return;
    if (!whole) { whole = canvasOf(W, H); const w = whole.getContext('2d')!; w.fillStyle = '#fff'; w.fillRect(0, 0, W, H); }
    const x0 = k * RULED_PIECE, x1 = Math.min(W, x0 + RULED_PIECE), from = Math.max(0, x0 - over), to = Math.min(W, x1 + over);
    const c = canvasOf(to - from, H), g = ctxOf(c);
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, H);
    g.translate(-from, 0);
    const swell = g.createLinearGradient(pad, 0, pad + len, 0);
    stops.forEach((a, j) => swell.addColorStop(j / n, `rgba(${PEN[ink].join(',')},${a})`));
    g.strokeStyle = swell; g.lineWidth = tip; g.lineCap = 'butt';
    line(g);
    g.setTransform(1, 0, 0, 1, 0, 0);
    // (Its way given, along x (a rule is painted level and turned when laid): the felt need not find it.)
    feltOn(c, 'white', tip, 0, from);
    g.translate(-from, 0);
    feltEdgesOn(g, tip, line);
    g.setTransform(1, 0, 0, 1, 0, 0);
    whole.getContext('2d')!.drawImage(c, x0 - from, 0, x1 - x0, H, x0, 0, x1 - x0, H);
    if (k === pieces - 1) kept.set(key, { c: onGpu(whole), ox: pad, oy: y });
  });
}

/** A free stroke shape painted by `draw` into a box `w` x `h` px (origin its middle), in `ink`, a `tip` px felt tip,
 * kept by `key`. */
function paintShape(key: string, w: number, h: number, tip: number, ink: Ink, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): Painted {
  const had = kept.get(key);
  if (had) return had;
  const pad = Math.ceil(tip * 2), c = canvasOf(Math.ceil(w) + pad * 2, Math.ceil(h) + pad * 2), g = ctxOf(c);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.save(); g.translate(pad, pad);
  g.fillStyle = g.strokeStyle = `rgb(${PEN[ink].join(',')})`; g.lineWidth = tip; g.lineCap = 'round'; g.lineJoin = 'round';
  draw(g, w, h);
  g.restore();
  feltOn(c, 'white', tip);
  feltEdgesOn(g, tip, q => { q.translate(pad, pad); q.lineCap = 'round'; q.lineJoin = 'round'; draw(q, w, h); });
  const made = { c: onGpu(c), ox: pad + w / 2, oy: pad + h / 2 };
  kept.set(key, made);
  return made;
}

/** A star's outline round (x, y), outer radius `r`. */
function starPath(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  for (let a = 0; a < 10; a++) { const rr = a % 2 ? r * 0.42 : r, t = -Math.PI / 2 + (a * Math.PI) / 5; g.lineTo(x + Math.cos(t) * rr, y + Math.sin(t) * rr); }
  g.closePath();
}

/** The studio's fez B (the owner's pick of 2026-12-09, its proportions as the old logo's) in one felt-tip outline,
 * the owner's "A, outlined fez" of 2026-12-13: its foot's middle at (cx, foot), `h` high; its foot 0.92 of its height
 * wide, its top 74 % of its foot with gently rounded corners, a small button on the top's middle; the tassel from the
 * top's right corner, a wedge flaring along the side to 62 % of the height, its wide end fringed. */
function fezOutline(q: CanvasRenderingContext2D, cx: number, foot: number, h: number): void {
  const fw = 0.92 * h, tw = 0.74 * fw, top = foot - h, r = 0.045 * h, lx0 = cx - fw / 2, lx1 = cx - tw / 2, rx0 = cx + fw / 2, rx1 = cx + tw / 2;
  // (The body: up the left side, round the top's corners, down the right side, along the foot.)
  q.beginPath(); q.moveTo(lx0, foot); q.lineTo(lx1, top + r);
  q.arcTo(lx1, top, lx1 + r, top, r); q.lineTo(rx1 - r, top); q.arcTo(rx1, top, rx1, top + r, r);
  q.lineTo(rx0, foot); q.closePath(); q.stroke();
  // (The button.)
  const b = 0.04 * h;
  q.beginPath(); q.moveTo(cx - b * 1.4, top); q.lineTo(cx - b, top - b * 1.6); q.lineTo(cx + b, top - b * 1.6); q.lineTo(cx + b * 1.4, top); q.stroke();
  // (The tassel: a wedge from the top's right corner out along the side, its wide end fringed.)
  const end = top + 0.62 * h, sideAt = (y: number) => rx1 + ((rx0 - rx1) * (y - top)) / h, tipX = rx1 - r * 0.3, tipY = top + r * 0.4;
  const outer = sideAt(end) + 0.24 * h, inner = sideAt(end) + 0.02 * h;
  q.beginPath(); q.moveTo(tipX, tipY); q.lineTo(outer - 0.05 * h, top + 0.3 * h); q.lineTo(outer, end); q.stroke();
  q.beginPath(); q.moveTo(tipX, tipY); q.lineTo(sideAt(top + 0.3 * h) + 0.01 * h, top + 0.3 * h); q.lineTo(inner, end); q.stroke();
  q.beginPath(); q.moveTo(inner, end);
  for (let k = 1; k <= 9; k++) q.lineTo(inner + ((outer - inner) * k) / 9, end + (k % 2 ? 0.055 * h : 0));
  q.stroke();
}

/** The slide painted: its picture, and each word's written box (u, v) by its id (where a press lands). */
interface PaintedSlide { canvas: HTMLCanvasElement; boxes: Map<string, Box> }

/** A fresh slide's canvas: clear (the sheet is drawn by the board's shader). */
export function newBoardSlide(): HTMLCanvasElement {
  const c = canvasOf(SLIDE_W, SLIDE_H), g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, SLIDE_W, SLIDE_H);
  return c;
}

/** Item `it` laid onto `g` (multiplied; none: its marks only painted and kept, the warming),
 * each word's written box put in `boxes`. */
function drawItem(g: CanvasRenderingContext2D | null, it: Item, boxes: Map<string, Box>): void {
  const H = SLIDE_H, W = SLIDE_W;
  const lay = (p: Painted, x: number, y: number) => g?.drawImage(p.c, Math.round(x - p.ox), Math.round(y - p.oy));
  if (it.kind === 'text' || it.kind === 'word') {
    const t = it.kind === 'text' && it.isFigure ? paintFigures(it.text, it.ink) : paintText(it.text, it.hand, it.ink), x = it.u * W - (it.align === 'center' ? t.w / 2 : it.align === 'right' ? t.w : 0), y = it.v * H;
    lay(t, x, y);
    if (it.kind === 'word') {
      const cap = HANDS[it.hand].capMm * TEX_MM, under = y + cap / 2 + UNDER_MM[it.hand] * TEX_MM;
      boxes.set(it.id, { u0: x / W, v0: (y - cap / 2) / H, u1: (x + t.w) / W, v1: (y + cap / 2) / H, under: under / H });
      // (Chosen: the word underlined, one straight felt-tip line under it, ruled (the owner, 2026-12-13: "Try underlining
      // the selection instead" of the hand-drawn ring).)
      if (it.chosen) lay(paintRuled(t.w, PEN_TIP, 'black', 5), x, under);
    }
  } else if (it.kind === 'rule' && it.printed) {
    // (A form's printed rule: one thin even line, no felt.)
    if (g) {
      const c = Math.round(255 * PRINTED.through);
      g.save(); g.strokeStyle = `rgb(${c},${c},${c})`; g.lineWidth = PRINTED.widthMm * TEX_MM; g.lineCap = 'square';
      g.beginPath(); g.moveTo(it.u0 * W, it.v0 * H); g.lineTo(it.u1 * W, it.v1 * H); g.stroke(); g.restore();
    }
  } else if (it.kind === 'stroke') {
    // (A free felt stroke, painted once in its box and kept by its key.)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [u, v] of it.pts) { x0 = Math.min(x0, u * W); y0 = Math.min(y0, v * H); x1 = Math.max(x1, u * W); y1 = Math.max(y1, v * H); }
    lay(paintShape(`stroke ${it.key}`, x1 - x0, y1 - y0, PEN_TIP, it.ink, q => {
      q.beginPath();
      it.pts.forEach(([u, v], k) => (k ? q.lineTo(u * W - x0, v * H - y0) : q.moveTo(u * W - x0, v * H - y0)));
      q.stroke();
    }), (x0 + x1) / 2, (y0 + y1) / 2);
  } else if (it.kind === 'rule') {
    // (One seed for every rule: a rule of the same length on another sheet (margin to margin, most of them) is the one
    // painted already, not another felt pass of 20-30 ms while the sheets are painted ahead in the battle.)
    const x0 = it.u0 * W, y0 = it.v0 * H, x1 = it.u1 * W, y1 = it.v1 * H, len = Math.hypot(x1 - x0, y1 - y0), p = paintRuled(len, PEN_TIP, it.ink, 3);
    if (g) { g.save(); g.translate(x0, y0); g.rotate(Math.atan2(y1 - y0, x1 - x0)); g.drawImage(p.c, -p.ox, -p.oy); g.restore(); }
  } else if (it.kind === 'scale') {
    const x0 = it.u0 * W, x1 = it.u1 * W, y = it.v * H, line = paintRuled(x1 - x0, PEN_TIP, 'black', 11);
    lay(line, x0, y);
    // (Its graduations: a short mark up from the line at each value marked, the ends longer; ruled, square-ended.)
    for (const m of it.marks) {
      const isEnd = m === it.min || m === it.max, mh = mmV(isEnd ? 4.2 : 2.4) * H;
      lay(paintShape(`grad ${Math.round(mh)}`, 2, mh, PEN_TIP, 'black', (q, w, h) => { q.lineCap = 'butt'; q.beginPath(); q.moveTo(w / 2, 0); q.lineTo(w / 2, h); q.stroke(); }), scaleU(it, m) * W, y - mh / 2);
    }
    // (The tick: a bold stroke across the line with a little head, as a hand marks a value; the one black pen.)
    const th = mmV(8) * H;
    lay(paintShape(`tick ${Math.round(th)}`, th * 0.36, th, PEN_TIP, 'black', (q, w, h) => {
      q.beginPath(); q.moveTo(w / 2, h * 0.08); q.lineTo(w / 2, h); q.stroke();
      q.beginPath(); q.moveTo(w * 0.05, h * 0.02); q.lineTo(w / 2, h * 0.3); q.lineTo(w * 0.95, h * 0.02); q.stroke();
    }), scaleU(it, it.value) * W, y - th * 0.3);
    const fig = paintFigures(it.figure, 'black');
    lay(fig, x1 + FIGURE.gap * W, y);
  } else if (it.kind === 'star') {
    const r = (it.size * H) / 2;
    lay(paintShape(`star ${Math.round(r)} ${it.isFilled}`, r * 2, r * 2, PEN_TIP, it.ink, (q, w, h) => {
      starPath(q, w / 2, h / 2 + r * 0.08, r); q.stroke();
      if (it.isFilled) { starPath(q, w / 2, h / 2 + r * 0.08, r * 0.92); q.fill(); }
    }), it.u * W, it.v * H);
  } else if (it.kind === 'map') {
    // (The briefing's map, painted ahead in its steps (warmSteps); laid with one draw.)
    const c = briefMapCanvas(it.key, mapKit);
    if (g && c) g.drawImage(c, Math.round(it.u0 * W), Math.round(it.v0 * H));
  } else if (it.kind === 'drawing') {
    // (An upgrade's drawing, its toner's darkness in alpha: drawn in the multiply the slide is laid with, it darkens the
    // film by its toner where it has some, and leaves it clear elsewhere.)
    const img = drawingImage(it.key);
    if (g && img) g.drawImage(img, Math.round(it.u0 * W), Math.round(it.v0 * H), Math.round((it.u1 - it.u0) * W), Math.round((it.v1 - it.v0) * H));
  } else if (it.kind === 'fez') {
    // (Its box: the fez with its tassel flaring past its right side, the button over it; its foot's middle 0.7 of its
    // height across and 1.1 down.)
    const h = it.size * H;
    lay(paintShape(`fez ${Math.round(h)}`, h * 1.4, h * 1.2, PEN_TIP, it.ink, q => fezOutline(q, h * 0.7, h * 1.1, h)), it.u * W, it.v * H - h * 0.5);
  } else {
    const s = it.size * H;
    lay(paintShape(`${it.kind} ${Math.round(s)}`, s, s, PEN_TIP, it.ink, (q, w, h) => {
      q.beginPath();
      if (it.kind === 'tick') { q.moveTo(w * 0.05, h * 0.55); q.lineTo(w * 0.38, h * 0.92); q.lineTo(w * 0.98, h * 0.05); }
      else { q.moveTo(w * 0.08, h * 0.08); q.lineTo(w * 0.92, h * 0.92); q.moveTo(w * 0.9, h * 0.1); q.lineTo(w * 0.1, h * 0.94); }
      q.stroke();
    }), it.u * W, it.v * H);
  }
}

/** `slide` painted onto `canvas` (laid afresh: clear, then every mark multiplied on; the sheet is the shader's); the
 * words' boxes returned. */
export function paintBoardSlide(canvas: HTMLCanvasElement, slide: Slide): PaintedSlide {
  const g = canvas.getContext('2d')!, boxes = new Map<string, Box>();
  g.save();
  g.globalCompositeOperation = 'source-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, SLIDE_W, SLIDE_H);
  g.globalCompositeOperation = 'multiply';
  slide.items.forEach(it => drawItem(g, it, boxes));
  g.restore();
  return { canvas, boxes };
}

/** `slide` painted onto `canvas` as paintBoardSlide does, its briefing's map in the sheet's own inks (the sheet picture
 * of the shots, tableBrief.ts), not the wall's. */
export function paintSheetSlide(canvas: HTMLCanvasElement, slide: Slide): PaintedSlide {
  mapKit = SHEET_KIT;
  try { return paintBoardSlide(canvas, slide); } finally { mapKit = MAP_KIT; }
}

/** The marks of `slides` painted and kept ahead, one item a step (`steps`: each a few ms of the main thread), so a
 * panel's first showing lays kept marks only: the felt's passes over the graphics panel's words took a 230 ms frame. */
export function warmSteps(slides: readonly Slide[]): (() => void | boolean)[] {
  const scratch = new Map<string, Box>();
  // (Each step timed as a `board-warm` performance measure, what it paints its detail: the checks' and the measures'.)
  // (A rule's or a scale's line painted ahead in pieces first, each a step: a whole one was 12-14 ms.)
  const timed = (what: string, run: () => void) => () => { const at = performance.now(); run(); performance.measure('board-warm', { start: at, detail: what }); };
  return slides.flatMap(s => s.items.flatMap(it => {
    // (A briefing's map: its one job, a slice a call, called again while it has more: true.)
    if (it.kind === 'map') { const job = briefMapJob(it.key, MAP_KIT); return job ? [() => { const at = performance.now(), more = job(); performance.measure('board-warm', { start: at, detail: `brief ${it.key} ${briefJobPhase()}` }); return more; }] : []; }
    // (An upgrade's drawing: decoded off the frame by the browser; the step only asks again while it is on its way.)
    if (it.kind === 'drawing') return isDrawingComing(it.key) ? [() => isDrawingComing(it.key)] : [];
    const len = it.kind === 'rule' && !it.printed ? Math.hypot((it.u1 - it.u0) * SLIDE_W, (it.v1 - it.v0) * SLIDE_H) : it.kind === 'scale' ? (it.u1 - it.u0) * SLIDE_W : 0;
    const pieces = len ? ruledSteps(len, PEN_TIP, 'black', it.kind === 'rule' ? 3 : 11).map((p, k) => timed(`${it.kind} piece ${k}`, p)) : [];
    return [...pieces, timed(`${it.kind} ${'text' in it ? it.text : 'id' in it ? it.id : ''}`, () => drawItem(null, it, scratch))];
  }));
}
