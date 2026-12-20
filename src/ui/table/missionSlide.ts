/**
 * The mission slide (a video game's mission chooser; the owner, 2026-12-11): one acetate on the projector over the
 * map in the open case. Each mission's area bounded by a hand-drawn felt-tip border: the owner's own lines where he drew
 * them (missionBorders.ts, the line's felt stroke itself drawn), else one that follows the ground's own lines (the 1985
 * border, the rivers, the main roads: missionAreas.ts grows the areas), its number circled, its name and its
 * stars written inside; a locked mission's faint and crossed through. The hover's bolder border, the friendly blue
 * hatching of the picked area and the won stars' fill are the projector's (projector.ts), read from this slide's
 * codes.
 *
 * @module
 */
import type { MissionTile } from '../../game/outerModel';
import { areaMiddle, areasOf, boxIn, isBorder } from './missionAreas';
import { AREAS, SLIDE_ABERRATION, SLIDE_PX } from './projector';
import { canvasOf, newSlide, seeded, sheetBody, SHEET_RECT, type SlidePaint } from './slideArt';
import { feltOn } from './feltStroke';
import { HANDS } from '../board/boardLayout';
import { isOpsRoom } from '../room/opsRoom';
import { runOnPast } from './missionBorders';

/** The writing's face (the owner, 2026-12-13: "Keep all text on proctor slides in one of the two accepted fonts"):
 * the wall sheets' lettered hand (src/ui/board/boardLayout.ts HANDS: Leroy Lettering, made ready by slideFaceIn before
 * the slide is painted), its size a share of the writing's pen (`pen`: the unit the circle, the lines and the stars are
 * laid in), its stems' share of its size (the face's own, 96 of 1024), and the template's spacing between letters and
 * between words (of a capital's height, as on the A4 sheet). */
const LETTERED = { family: HANDS.lettered.family, ofPen: 0.86, digitOfPen: 0.8, stem: 96 / 1024, cap: HANDS.lettered.capOfSize, track: HANDS.lettered.trackMm / HANDS.lettered.capMm, word: HANDS.lettered.wordMm / HANDS.lettered.capMm } as const;

/** Where the name starts, of the pen right of its number's middle (the circle's radius 0.62 and a clear gap). */
const NAME_AT = 1.0;

/** The black felt tip's light let through, and the faint ink of a locked mission's writing. */
const BLACK = 'rgba(2,2,3,1)', FAINT = 'rgba(24,24,30,0.42)';

/** The writing's marks: the circled number's and the stars' size (of the pen's own) and a locked mission's ink. */
interface WritingMarks { mark: number; faint: string }

/** The writing's marks on the table (`inRoom` false) or in the operations room (`?room=ops`, read from the gallery,
 * some 5 m off: the circled numbers and the stars half as large again, a locked mission's ink darker, still crossed). */
export function marksOf(inRoom: boolean): WritingMarks {
  return inRoom ? { mark: 1.5, faint: 'rgba(24,24,30,0.72)' } : { mark: 1, faint: FAINT };
}

/** The grid the areas grow over (cells across the map's slide width), and each line's crossing cost by kind (a cell a
 * line runs through costs 1 + this). */
const GRID_W = 380;
const COST = { border: 160, river: 120, main: 90, minor: 36, stream: 30 } as const;

/** A drawn border's crossing cost (a cell under its line): a wall, never crossed while a way round is open. */
const WALL = 1e6;

/** A line of the ground (the area's frame, m) with its kind. */
export interface GroundLine { kind: keyof typeof COST; pts: readonly (readonly [number, number])[] }

/** A line on the slide: its u v points. */
type UvLine = readonly (readonly [number, number])[];

/** What the slide is painted from: the missions (in order), each one's place on the slide (u, v; a point inside its
 * drawn area where the borders are drawn), the map's corners on the slide (u, v; from, to), the ground's lines on the
 * slide, and the owner's drawn borders on the slide where the chapter has them (missionBorders.ts: the areas are cut
 * by them, not grown over the ground's lines). */
interface SlideInput {
  missions: readonly MissionTile[];
  sites: readonly (readonly [number, number])[];
  map: { u0: number; v0: number; u1: number; v1: number };
  lines: readonly { kind: GroundLine['kind']; uv: UvLine }[];
  drawn?: readonly UvLine[];
}

/** The slide painted: its picture, each mission's area at a slide point (`areaAt(u, v)`, -1 none) and where its writing
 * (number) stands (u, v). */
export interface MissionSlide { paint: SlidePaint; areaAt(u: number, v: number): number; labels: [number, number][] }

/** The areas' grids by the map and sites they were grown for (the table is built again after every battle). */
const GROWN = new Map<string, { ids: Int16Array; gw: number; gh: number }>();

/** The areas grown over the map's grid from the sites, the lines dear to cross, or walled in by the drawn borders where
 * there are some (GROWN keeps them). */
function grow(i: SlideInput): { ids: Int16Array; gw: number; gh: number } {
  const key = JSON.stringify([i.map, i.sites, i.drawn ?? null]);
  const kept = GROWN.get(key);
  if (kept) return kept;
  const { u0, v0, u1, v1 } = i.map, gw = GRID_W, gh = Math.max(8, Math.round((gw * (v1 - v0)) / (u1 - u0)));
  const feat = canvasOf(gw, gh), g = feat.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000'; g.fillRect(0, 0, gw, gh);
  g.globalCompositeOperation = 'lighten'; g.lineCap = 'round'; g.lineJoin = 'round';
  const toGrid = ([u, v]: readonly [number, number]) => [((u - u0) / (u1 - u0)) * gw, ((v - v0) / (v1 - v0)) * gh] as const;
  // (Each kind its own byte: the dearest line through a cell sets its cost.)
  const byteOf = (k: GroundLine['kind']) => Math.round((COST[k] / COST.border) * 255);
  // (Drawn borders: their lines walls two cells wide, no gap a diagonal step could slip through; each area grown from
  // its site up to them, the walls' own cells shared out between the two sides.)
  const walls = i.drawn?.map(uv => ({ kind: 'border' as const, uv })), top = walls ? WALL : COST.border;
  for (const l of walls ?? [...i.lines].sort((a, b) => COST[a.kind] - COST[b.kind])) {
    g.strokeStyle = walls ? '#f00' : `rgb(${byteOf(l.kind)},0,0)`; g.lineWidth = walls ? 2 : l.kind === 'border' ? 2.4 : l.kind === 'river' || l.kind === 'main' ? 1.8 : 1.2;
    g.beginPath();
    l.uv.forEach((p, k) => { const [x, y] = toGrid(p); if (k) g.lineTo(x, y); else g.moveTo(x, y); });
    g.stroke();
  }
  const d = g.getImageData(0, 0, gw, gh).data, cost = new Float32Array(gw * gh);
  for (let c = 0; c < gw * gh; c++) cost[c] = 1 + (d[c * 4]! / 255) * top;
  const ids = areasOf({ w: gw, h: gh, cost }, i.sites.map(s => toGrid(s)));
  const made = { ids, gw, gh };
  GROWN.set(key, made);
  return made;
}

/** Where mission `k`'s writing goes inside its area of `ids` (`gw` x `gh` cells, each `cw` x `ch` slide px) at pen
 * `pen`: the first of its `forms` (its name on one line, then on two; `widthOf` a form's width at `pen`, its number's
 * circle in) that fits wholly in the area `clear` px and a little more from its edge, nearest where it is wanted
 * (`want`: the writing's middle, cells); its lines and number's cell. Null: no form fits at that pen. (The box: the
 * circled number's left to the name's or the stars' right, its top to the stars' foot.) */
function fittedAt(ids: Int16Array, gw: number, gh: number, k: number, pen: number, o: { want: readonly [number, number]; cw: number; ch: number; clear: number; mark: number; forms: readonly string[][]; widthOf(ls: readonly string[], pen: number): number }): { lines: string[]; i: number; j: number } | null {
  const big = o.mark - 1;
  for (const lines of o.forms) {
    const m = o.clear + pen * 0.12, right = Math.max(o.widthOf(lines, pen), pen * (2.92 + big * 2.92)) + m;
    const left = -pen * 0.7 * o.mark - m, top = -pen * 0.7 * o.mark - m, foot = pen * (0.98 + big * 0.33 + (lines.length - 1) * 0.95 + 0.4 * o.mark) + m;
    const [ra, rb] = [top / o.ch, foot / o.ch].sort((a, b) => a - b) as [number, number], [ca, cb] = [left / o.cw, right / o.cw].sort((a, b) => a - b) as [number, number];
    const at = boxIn(ids, gw, gh, k, [Math.floor(ca), Math.ceil(cb), Math.floor(ra), Math.ceil(rb)], [o.want[0] - (ca + cb) / 2, o.want[1] - (ra + rb) / 2]);
    if (at) return { lines: [...lines], i: at[0], j: at[1] };
  }
  return null;
}

/** The one pen every mission's writing is laid at (the owner, 2026-12-13: all the names one size): the largest from
 * `most` down to half of it, in steps of 4 % of it, at which `fits(pen)` holds for every one; half of `most` when none. */
export function onePen(most: number, fits: (pen: number) => boolean): number {
  for (let k = 0; k <= 12; k++) { const pen = most * (1 - k * 0.04); if (fits(pen)) return pen; }
  return most * 0.5;
}

/** `text` lettered on `g` in the lettered face at `px` (its left end at `x`, its capitals' middle at `y`), each
 * character at the template's spacing (LETTERED) and gone round so its stems are `line` px wide, the felt tip's one
 * width; or, `draw` false, only measured. Its width, px. */
function lettered(g: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, line: number, draw = true): number {
  const cap = px * LETTERED.cap, base = y + cap / 2;
  g.font = `${px.toFixed(1)}px ${LETTERED.family}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.lineWidth = Math.max(0, line - px * LETTERED.stem); g.lineJoin = 'round';
  let at = x;
  [...text].forEach((ch, k) => {
    if (draw && ch !== ' ') { g.fillText(ch, at, base); if (g.lineWidth > 0) g.strokeText(ch, at, base); }
    at += g.measureText(ch).width + (k === text.length - 1 ? 0 : cap * (ch === ' ' ? LETTERED.word : LETTERED.track));
  });
  return at - x;
}

/** The areas a band code can name (its four bits), and how far past the hover's bolder ink a band reaches, px: a
 * pixel and the lens's colour split either way (projector.ts SLIDE_ABERRATION.most, of the slide). */
const BAND_AREAS = 4, BAND_PAST = 1 + SLIDE_ABERRATION.most * SLIDE_PX;

/** The points a drawn line's stroke runs through on the slide (px; `uv` its u v points): its quadratic curves through
 * the points' midpoints (drawnBorders) cut into short straight steps. */
function flattened(uv: UvLine): [number, number][] {
  const n = SLIDE_PX, p = uv.map(([u, v]) => [u * n, v * n] as const), out: [number, number][] = [[p[0]![0], p[0]![1]]];
  for (let k = 1; k < p.length - 1; k++) {
    const [ax, ay] = out[out.length - 1]!, [cx, cy] = p[k]!, ex = (p[k]![0] + p[k + 1]![0]) / 2, ey = (p[k]![1] + p[k + 1]![1]) / 2;
    for (let q = 1; q <= 6; q++) { const t = q / 6, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; out.push([a * ax + b * cx + c * ex, a * ay + b * cy + c * ey]); }
  }
  out.push([p[p.length - 1]![0], p[p.length - 1]![1]]);
  return out;
}

/** The hover's band codes laid into `code` (the slide's A): every pixel within the hover's bolder ink (`wide` px, the
 * second layer's strokes: the drawn `lines` and the map's edge) and BAND_PAST more coded 128 + the areas whose edge
 * runs by it (a bit each) × 8 + its own area + 1, so the projector inks it for exactly those areas' hover: each area's
 * bolder line is its own edge's curves, smooth, never cut by the grid's cells. Each line's pieces between its
 * junctions (where another line starts on it) bound the two areas either side of the piece's middle; the map's edge
 * the area inside it. (`grid`: the areas' cells `ids`, `gw` x `gh`, and their place and size on the slide.) */
function bandCodes(code: Uint8Array, lines: readonly UvLine[], grid: { ids: Int16Array; gw: number; gh: number; px0: number; py0: number; cw: number; ch: number }, wide: number): void {
  const { ids, gw, gh, px0, py0, cw, ch } = grid, n = SLIDE_PX, reach = wide / 2 + BAND_PAST;
  const areaAt = (x: number, y: number) => {
    const c = Math.floor((x - px0) / cw), j = Math.floor((y - py0) / ch);
    return c < 0 || j < 0 || c >= gw || j >= gh ? -1 : ids[j * gw + c]!;
  };
  const x0 = Math.min(px0, px0 + gw * cw), x1 = Math.max(px0, px0 + gw * cw), y0 = Math.min(py0, py0 + gh * ch), y1 = Math.max(py0, py0 + gh * ch);
  const bx = Math.max(0, Math.floor(x0 - reach - 2)), by = Math.max(0, Math.floor(y0 - reach - 2));
  const w = Math.min(n, Math.ceil(x1 + reach + 2)) - bx, h = Math.min(n, Math.ceil(y1 + reach + 2)) - by;
  // (Each area's pieces stroked `reach` either side on a canvas of its own colour: areas 0-2 red, green, blue on one,
  // area 3 red on another; added, so a pixel by two areas' pieces carries both.)
  const sheets = [canvasOf(w, h), canvasOf(w, h)], gs = sheets.map(c => c.getContext('2d', { willReadFrequently: true })!);
  for (const g of gs) { g.globalCompositeOperation = 'lighter'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = reach * 2; }
  const starts = lines.map(l => l[0]!);
  for (const l of lines) {
    const pts = flattened(l), cutAt = [0, pts.length - 1];
    // (Cut where another line starts on this one: at the stroke's point nearest that start.)
    for (const [su, sv] of starts) {
      if (su === l[0]![0] && sv === l[0]![1]) continue;
      if (!l.some(p => p[0] === su && p[1] === sv)) continue;
      let best = 0, bd = Infinity;
      pts.forEach(([x, y], k) => { const d = (x - su * n) ** 2 + (y - sv * n) ** 2; if (d < bd) { bd = d; best = k; } });
      cutAt.push(best);
    }
    cutAt.sort((a, b) => a - b);
    for (let q = 0; q + 1 < cutAt.length; q++) {
      const piece = pts.slice(cutAt[q], cutAt[q + 1]! + 1);
      // (Its two sides: the areas a few cells either side of a point of it on the map, its middle's nearest.)
      const sides = new Set<number>(), off = Math.max(Math.abs(cw), Math.abs(ch)) * 3;
      const inside = piece.map((p, k) => [k, p] as const).filter(([, [x, y]]) => x > x0 + off && x < x1 - off && y > y0 + off && y < y1 - off);
      inside.sort((a, b) => Math.abs(a[0] - piece.length / 2) - Math.abs(b[0] - piece.length / 2));
      for (const [k] of inside.slice(0, 8)) {
        const a = piece[Math.max(0, k - 1)]!, b = piece[Math.min(piece.length - 1, k + 1)]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len, [x, y] = piece[k]!;
        for (const sgn of [1, -1]) { const a2 = areaAt(x + nx * off * sgn, y + ny * off * sgn); if (a2 >= 0 && a2 < BAND_AREAS) sides.add(a2); }
      }
      for (const a of sides) {
        const g = gs[a < 3 ? 0 : 1]!;
        g.strokeStyle = ['#f00', '#0f0', '#00f', '#f00'][a]!;
        g.beginPath(); piece.forEach(([x, y], k) => (k ? g.lineTo(x - bx, y - by) : g.moveTo(x - bx, y - by))); g.stroke();
      }
    }
  }
  const [d0, d1] = gs.map(g => g.getImageData(0, 0, w, h).data) as [Uint8ClampedArray, Uint8ClampedArray];
  // (The map's edge: the hover's ink drawn round it (drawnBorders' edge, a cell in from the grid's own edge), for the
  // area just inside it.)
  const [ex0, ex1] = [px0 + cw, px0 + gw * cw].sort((p, q) => p - q) as [number, number], [ey0, ey1] = [py0 + ch, py0 + gh * ch].sort((p, q) => p - q) as [number, number];
  for (let y = by; y < by + h; y++) for (let x = bx; x < bx + w; x++) {
    const k = ((y - by) * w + (x - bx)) * 4;
    let bits = (d0[k]! ? 1 : 0) | (d0[k + 1]! ? 2 : 0) | (d0[k + 2]! ? 4 : 0) | (d1[k]! ? 8 : 0);
    const dx = Math.max(ex0 - x, 0, x - ex1), dy = Math.max(ey0 - y, 0, y - ey1);
    const toEdge = dx || dy ? Math.hypot(dx, dy) : Math.min(x - ex0, ex1 - x, y - ey0, ey1 - y);
    if (toEdge <= reach) {
      const a = areaAt(Math.min(x1 - 1, Math.max(x0 + 1, x)), Math.min(y1 - 1, Math.max(y0 + 1, y)));
      if (a >= 0 && a < BAND_AREAS) bits |= 1 << a;
    }
    if (!bits) continue;
    const own = areaAt(x, y);
    code[y * n + x] = 128 + bits * 8 + (own >= 0 && own < 7 ? own + 1 : 0);
  }
}

/** The drawn borders `lines` (u v) as felt strokes: on `lg` (the felt's own layer, `bx`, `by` its place on the slide;
 * null when the felt made before is used again) one stroke as wide as the grown borders' line (`tip` × 1.2) through
 * every line and round the map's `edge` (x0, y0, x1, y1 on the slide), the lines held inside it; on `g2` (the hover's
 * ink) the same `tip` × 3.2 wide. Full ink: where the lines meet the edge the two strokes overlap, and the felt holds
 * the densest ink at its darkest (feltStroke.ts DENSEST), so no darker spot. Each line drawn through its points'
 * midpoints (quadratic curves: no corners). */
function drawnBorders(lines: readonly UvLine[], lg: CanvasRenderingContext2D | null, g2: CanvasRenderingContext2D, at: { bx: number; by: number; tip: number; edge: readonly [number, number, number, number] }): void {
  const n = SLIDE_PX, [x0, y0, x1, y1] = at.edge;
  const trace = (g: CanvasRenderingContext2D, dx: number, dy: number) => {
    g.beginPath();
    for (const l of lines) {
      const p = l.map(([u, v]) => [u * n - dx, v * n - dy] as const);
      g.moveTo(p[0]![0], p[0]![1]);
      for (let k = 1; k < p.length - 1; k++) g.quadraticCurveTo(p[k]![0], p[k]![1], (p[k]![0] + p[k + 1]![0]) / 2, (p[k]![1] + p[k + 1]![1]) / 2);
      g.lineTo(p[p.length - 1]![0], p[p.length - 1]![1]);
    }
  };
  for (const [g, dx, dy, width, ink] of [[lg, at.bx, at.by, at.tip * 1.2, 'rgba(3,3,4,1)'], [g2, 0, 0, at.tip * 3.2, 'rgba(2,2,3,1)']] as const) {
    if (!g) continue;
    g.save(); g.lineCap = g.lineJoin = 'round'; g.lineWidth = width; g.strokeStyle = ink;
    // (The lines held to the map's edge stroke's outer side, then that edge: one path's stroke clipped, then the
    // edge's.)
    const r = width / 2;
    g.save(); g.beginPath(); g.rect(Math.min(x0, x1) - dx - r, Math.min(y0, y1) - dy - r, Math.abs(x1 - x0) + 2 * r, Math.abs(y1 - y0) + 2 * r); g.clip();
    trace(g, dx, dy); g.stroke(); g.restore();
    g.beginPath(); g.rect(Math.min(x0, x1) - dx, Math.min(y0, y1) - dy, Math.abs(x1 - x0), Math.abs(y1 - y0)); g.stroke();
    g.restore();
  }
}

/** A star's outline path, its middle (x, y), its outer radius `r`. */
function starPath(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  for (let a = 0; a < 10; a++) { const rr = a % 2 ? r * 0.42 : r, t = -Math.PI / 2 + (a * Math.PI) / 5; g.lineTo(x + Math.cos(t) * rr, y + Math.sin(t) * rr); }
  g.closePath();
}

/** The mission slide for `i` (see the module's notes). */
/** The map's borders last laid as a felt tip lays them (feltOn: about 0.5 s of the main thread on the 3070), kept for
 * the page with what they were drawn from: the slide is painted anew on each trip back to the table (its writing,
 * its stars, behind the result), its borders only when the map is another (smoke:owner's off-battle frames,
 * 2026-12-12: a 750 ms frame each trip back). One kept, the size of the map's part of the slide. */
let feltKept: { key: string; lines: HTMLCanvasElement } | null = null;

/** What the borders are drawn from, as a key: the areas' grid `ids` (hashed, FNV-1a) and the map's place, cell and
 * tip on the slide (`nums`). */
function feltKeyOf(ids: Int16Array, nums: readonly number[]): string {
  let h = 0x811c9dc5;
  for (let k = 0; k < ids.length; k++) { h ^= ids[k]! & 0xffff; h = Math.imul(h, 0x01000193); }
  return `${ids.length}:${h >>> 0}:${nums.join(',')}`;
}

export function paintMissionSlide(given: SlideInput): MissionSlide {
  // (The drawn borders' free ends run on past the map's edge, its ink and its areas: a map cut larger than his drawing
  // left them inside it, an area grown round an end into its neighbour's corner (missionBorders.ts runOnPast).)
  const { u0: mu0, v0: mv0, u1: mu1, v1: mv1 } = given.map;
  const i: SlideInput = given.drawn ? { ...given, drawn: runOnPast(given.drawn, { x0: mu0, y0: mv0, x1: mu1, y1: mv1 }) } : given;
  const s = newSlide(), R = SHEET_RECT, rnd = seeded(31), n = SLIDE_PX;
  sheetBody(s, R.x, R.y, R.w, R.h, 29);
  const { ids, gw, gh } = grow(i), { u0, v0, u1, v1 } = i.map;
  const px0 = u0 * n, py0 = v0 * n, cw = ((u1 - u0) * n) / gw, ch = ((v1 - v0) * n) / gh;
  const g = s.ink.getContext('2d')!, g2 = s.second.getContext('2d')!;
  // The codes: each slide pixel over the map its area's (mission k: (k + 1) × 16).
  for (let y = Math.max(0, Math.floor(py0)); y < Math.min(n, Math.ceil(py0 + gh * ch)); y++) {
    const j = Math.min(gh - 1, Math.max(0, Math.floor((y - py0) / ch)));
    for (let x = Math.max(0, Math.floor(px0)); x < Math.min(n, Math.ceil(px0 + gw * cw)); x++) {
      const c = Math.min(gw - 1, Math.max(0, Math.floor((x - px0) / cw))), a = ids[j * gw + c]!;
      s.code[y * n + x] = a >= 0 && a < AREAS ? (a + 1) * 16 : 0;
    }
  }
  // The borders: the felt tip run along every cell where two areas meet, and round the map's edge (the hover's bolder
  // ink beside it on the second layer).
  // (Drawn on a layer of their own over the map, its ink then laid as a felt tip's (feltStroke.ts) and multiplied on.)
  // (The map's corners either way round: its v runs up the slide where the light is thrown so.)
  const tip = Math.max(11, cw * 2.4), xs = [px0, px0 + (gw + 1) * cw], ys = [py0, py0 + (gh + 1) * ch];
  const bx = Math.max(0, Math.floor(Math.min(...xs) - tip * 2)), by = Math.max(0, Math.floor(Math.min(...ys) - tip * 2));
  // (The felted borders made before for this same map used again: feltKept.)
  const key = feltKeyOf(ids, [gw, gh, px0, py0, cw, ch, tip, ...(i.drawn?.flat(2) ?? [])]), kept = feltKept?.key === key ? feltKept.lines : null;
  const lines = kept ?? canvasOf(Math.max(1, Math.min(n, Math.ceil(Math.max(...xs) + tip * 2)) - bx), Math.max(1, Math.min(n, Math.ceil(Math.max(...ys) + tip * 2)) - by)), lg = lines.getContext('2d')!;
  if (!kept) { lg.fillStyle = '#fff'; lg.fillRect(0, 0, lines.width, lines.height); lg.globalCompositeOperation = 'multiply'; }
  g2.save(); g2.globalCompositeOperation = 'multiply';
  // (Drawn borders: each line itself run as one stroke of the felt tip, the map's edge with it, all in one path so
  // where they meet is inked once.)
  if (i.drawn) drawnBorders(i.drawn, kept ? null : lg, g2, { bx, by, tip, edge: [px0 + cw, py0 + ch, px0 + gw * cw, py0 + gh * ch] });
  // (A felt tip's line, some 4 px on the slide whatever the grid's cell.)
  else for (let j = 0; j < gh; j++) for (let c = 0; c < gw; c++) {
    const edge = c === 0 || j === 0 || c === gw - 1 || j === gh - 1;
    if (!edge && !isBorder(ids, gw, gh, c, j)) continue;
    const x = px0 + (c + 1) * cw + (rnd() - 0.5) * 0.8, y = py0 + (j + 1) * ch + (rnd() - 0.5) * 0.8;
    // (The pen's pressure: a slow swell along the line.)
    const p = 0.74 + 0.26 * (0.5 + 0.5 * Math.sin(c * 0.071 + j * 0.053) * Math.sin(c * 0.023 - j * 0.031 + 1.3));
    if (!kept) { lg.fillStyle = `rgba(3,3,4,${0.96 * p})`; lg.beginPath(); lg.arc(x - bx, y - by, tip * 0.6, 0, Math.PI * 2); lg.fill(); }
    g2.fillStyle = 'rgba(2,2,3,1)'; g2.beginPath(); g2.arc(x, y, tip * 1.6, 0, Math.PI * 2); g2.fill();
  }
  g2.restore();
  // (Drawn borders: the hover's bolder ink chosen by the codes of the areas whose edge it runs along, not by the
  // grid's cells near it.)
  if (i.drawn && i.missions.length <= BAND_AREAS) bandCodes(s.code, i.drawn, { ids, gw, gh, px0, py0, cw, ch }, tip * 3.2);
  if (!kept) { feltOn(lines, 'white', tip * 1.2); feltKept = { key, lines }; }
  g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(lines, bx, by); g.restore();
  // The writing: each mission's number circled, its name, its stars' outlines; a locked one faint, crossed through.
  // (Lettered in the wall sheets' face, every stroke the borders' one pen: the circle, the stars, the cross and the
  // letters' stems; the owner, 2026-12-13.)
  const labels: [number, number][] = [];
  const size = n * 0.06, line = tip * 1.2;
  // (The circled number and the stars `mark` times their size, the name moved right of the larger circle.)
  const { mark, faint } = marksOf(isOpsRoom()), nameAt = NAME_AT + 0.62 * (mark - 1);
  // (Each mission's name, its two lines where it has two words, where its writing is wanted and the room it has on one
  // line, first: the one pen is chosen for them all.)
  const plans = i.missions.slice(0, AREAS).map((t, k) => {
    const mid = areaMiddle(ids, gw, k), site = i.sites[k]!;
    const mu = u0 + ((mid.i + 0.5) / gw) * (u1 - u0), mv = v0 + ((mid.j + 0.5) / gh) * (v1 - v0);
    // (In its area's middle, a little toward the mission's place, kept off the map's edge; the whole writing, the
    // circled number to the name's end, kept on the map, a two-word name on two lines when one is too long.)
    const name = t.name.toUpperCase(), words = name.split(' ');
    const want = site[0] * 0.2 + mu * 0.8, room = (u1 - (u1 - u0) * 0.02 - Math.max(u0 + (u1 - u0) * 0.06, want - (u1 - u0) * 0.05)) * n;
    const two = words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : null;
    return { t, k, name, two, want, room, wantV: site[1] * 0.2 + mv * 0.8 };
  });
  type Plan = (typeof plans)[number];
  const widthOf = (ls: readonly string[], pen: number) => Math.max(...ls.map(l => lettered(g, l, 0, 0, pen * LETTERED.ofPen, line, false))) + pen * nameAt;
  const formsOf = (p: Plan) => (p.two ? [[p.name], p.two] : [[p.name]]);
  const linesAt = (p: Plan, pen: number) => (widthOf([p.name], pen) > p.room && p.two ? p.two : [p.name]);
  // (Drawn borders: the whole writing, number to name's end and its stars, laid wholly inside its own area and a pen
  // and a little clear of its lines, as near its middle as it goes, on one line or two.)
  const fitOf = (p: Plan, pen: number) => fittedAt(ids, gw, gh, p.k, pen, { want: [((p.want - u0) / (u1 - u0)) * gw, ((p.wantV - v0) / (v1 - v0)) * gh], cw, ch, clear: tip * 0.6, mark, forms: formsOf(p), widthOf });
  // (One pen for every name, the largest at which each one fits, on two lines before any is made smaller.)
  const pen = i.drawn ? onePen(size, q => plans.every(p => fitOf(p, q))) : Math.min(size, ...plans.map(p => size * Math.min(1, p.room / widthOf(linesAt(p, size), size))));
  for (const p of plans) {
    const { t, k } = p;
    let lines = linesAt(p, pen);
    const wide = widthOf(lines, pen) / n;
    let lu = Math.max(u0 + (pen * 0.75) / n, Math.min(u1 - wide - (u1 - u0) * 0.02, p.want));
    let lv = Math.min(v1 - (v1 - v0) * 0.14 - ((lines.length - 1) * pen) / n, Math.max(v0 + (v1 - v0) * 0.1, p.wantV));
    const fit = i.drawn ? fitOf(p, pen) : null;
    if (fit) { lines = fit.lines; lu = (px0 + (fit.i + 0.5) * cw) / n; lv = (py0 + (fit.j + 0.5) * ch) / n; }
    labels.push([lu, lv]);
    const x = lu * n, y = lv * n, ink = t.isOpen ? BLACK : faint;
    g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = g.strokeStyle = ink; g.lineCap = 'round';
    // (The number lettered in the middle of its circle; the circle the felt tip's.)
    const digits = `${t.n}`, dpx = pen * LETTERED.digitOfPen * mark;
    lettered(g, digits, x - lettered(g, digits, 0, 0, dpx, line, false) / 2, y, dpx, line);
    g.lineWidth = line; g.beginPath(); g.ellipse(x + pen * 0.03, y + pen * 0.04, pen * 0.62 * mark, pen * 0.66 * mark, 0.2, 0.35, Math.PI * 2 + 0.15); g.stroke();
    lines.forEach((l, q) => lettered(g, l, x + pen * nameAt, y + q * pen * 0.95, pen * LETTERED.ofPen, line));
    const sy = y + pen * (0.98 + 0.33 * (mark - 1)) + (lines.length - 1) * pen * 0.95, sr = pen * 0.33 * mark;
    t.stars.forEach((_, q) => {
      const sx = x + pen * (nameAt - 0.2) + sr + q * pen * 0.82 * mark;
      g.lineWidth = line; g.lineJoin = 'round'; starPath(g, sx, sy, sr); g.stroke();
      markStar(s, sx, sy, sr, k, q + 1);
    });
    if (!t.isOpen) {
      const len = widthOf([lines[0]!], pen) + pen * 0.58 * mark;
      g.lineWidth = line; g.beginPath(); g.moveTo(x - pen * 0.6 * mark, y + pen * 0.45); g.lineTo(x - pen * 0.6 * mark + len, y - pen * 0.35); g.stroke();
    }
    g.restore();
  }
  const areaAt = (u: number, v: number) => {
    if (u < u0 || v < v0 || u >= u1 || v >= v1) return -1;
    const a = ids[Math.min(gh - 1, Math.floor(((v - v0) / (v1 - v0)) * gh)) * gw + Math.min(gw - 1, Math.floor(((u - u0) / (u1 - u0)) * gw))]!;
    return a < i.missions.length ? a : -1;
  };
  return { paint: s, areaAt, labels };
}

/** Star `slot` (1-3) of area `k` at (x, y), radius `r` px: its inside coded (A) and its fill's ink (B: dense black
 * strokes, shown once won). */
function markStar(s: SlidePaint, x: number, y: number, r: number, k: number, slot: number): void {
  const pad = Math.ceil(r * 1.3), w = pad * 2, c = canvasOf(w, w), g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff'; starPath(g, pad, pad, r * 0.92); g.fill();
  const d = g.getImageData(0, 0, w, w).data, n = SLIDE_PX, code = (k + 1) * 16 + slot;
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const sx = Math.round(x - pad + i), sy = Math.round(y - pad + j);
    if (d[(j * w + i) * 4 + 3]! > 100 && sx >= 0 && sy >= 0 && sx < n && sy < n) s.code[sy * n + sx] = code;
  }
  const b = s.third.getContext('2d')!;
  b.save(); b.globalCompositeOperation = 'multiply'; b.fillStyle = 'rgba(2,2,3,1)'; starPath(b, x, y, r); b.fill(); b.restore();
}
