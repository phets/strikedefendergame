/**
 * The loading sheet on the wall's screen (in the strike video game; the owner's pick of 2026-12-15, "H, ticked down
 * sheet": the art director's art-direction/loading-slide/h, its table from src/tbl.py): after the title, while the
 * battle loads, a typed routing sheet, BRIEFING PACKAGE, COPY 1 OF 3, a ruled table of six staff cells; each cell
 * ticked in the one black felt tip as the load passes its band's end, the felt-tip pen's shadow on the projector's glass
 * waiting over the next open cell, moving down to it after each tick, gone after the last. No words to read about the
 * load, no bar. Pure numbers: the sheet's layout (millimetres of the A4 sheet), each tick's stroke, and where the pen and
 * the ink are at a time of the opening's clock (openingTimeline.ts lays the sheet on; tableOpening.ts shows it).
 *
 * - **Bands:** a tick lands once the load's share (src/game/startup.ts startProgress: the world's build and warm-up, its
 *   lay-in on the table and the briefings' maps, each by its usual time) reaches its band's end (BAND_ENDS); the last
 *   one, 1, only once everything is done: the case opens right after it.
 * - **A frozen frame** (a load's slice holds the page up to 3 s): the ticks are timed on the opening's clock, so a frame
 *   held mid-move resumes where the time says, never replays; a share that jumped several bands meanwhile is ticked
 *   one cell after another, quicker (a hand catching up), never all at once.
 *
 * @module
 */
import { HANDS, type Item, type Slide, uOfMm, vOfMm, writingAt } from '../board/boardLayout';
import { seeded } from './slideArt';

/** The six staff cells, top to bottom (the mock-up's). */
const CELLS = ['S2  INTELLIGENCE', 'S3  OPERATIONS', 'FIRE SUPPORT', 'AIR LIAISON', 'ENGINEERS', 'SIGNALS'] as const;

/** Each cell's band end on the load's share (0 to 1): its tick lands once the share reaches it (the owner's pick: the
 * warm-up's band split in two). */
export const BAND_ENDS = [0.14, 0.29, 0.47, 0.64, 0.82, 1] as const;

/** How many cells' bands the load's `share` has passed (0 to 6). */
export function cellsDoneAt(share: number): number {
  let n = 0;
  for (const end of BAND_ENDS) if (share >= end - 1e-9) n++;
  return n;
}

/** The mock-up's slide frame (tbl.py: 1053 x 713 px over the A4's 297 x 210 mm), mm a pixel across and down. */
const FX = 297 / 1053, FY = 210 / 713;
/** The table's frame, mock-up px: its left, right and middle rules, its top, a row's height; the head line's caps'
 * middle; the cell's writing's inset. */
const TBL = { x0: 140, x1: 913, xm: 520, y0: 153, rowH: 80, headMid: 107, inset: 22 } as const;

/** The sheet's lines, mm on the A4: the table's left, middle and right rules, its top and a row's height. */
const SHEET_TABLE = { x0: TBL.x0 * FX, xm: TBL.xm * FX, x1: TBL.x1 * FX, y0: TBL.y0 * FY, rowH: TBL.rowH * FY } as const;

/** The loading sheet's slide: the typed head line (BRIEFING PACKAGE at the table's left, COPY 1 OF 3 at its right), the
 * table's printed rules, and each cell's name typed in its left column. Its ticks are the opening's (`tickPath`). */
export function loadingSlide(): Slide {
  const T = SHEET_TABLE, cap = HANDS.typed.capMm, items: Item[] = [];
  const base = (mid: number) => mid + cap / 2;
  items.push(writingAt('BRIEFING PACKAGE', 'typed', T.x0, base(TBL.headMid * FY)), writingAt('COPY 1 OF 3', 'typed', T.x1, base(TBL.headMid * FY), { align: 'right' }));
  const yEnd = T.y0 + T.rowH * CELLS.length;
  for (let k = 0; k <= CELLS.length; k++) items.push(ruleOf(T.x0, T.y0 + k * T.rowH, T.x1, T.y0 + k * T.rowH));
  for (const x of [T.x0, T.xm, T.x1]) items.push(ruleOf(x, T.y0, x, yEnd));
  CELLS.forEach((c, k) => items.push(writingAt(c, 'typed', T.x0 + TBL.inset * FX, base(T.y0 + (k + 0.5) * T.rowH))));
  return { items, controls: [] };
}

/** A printed rule from (x0, y0) to (x1, y1) mm. */
const ruleOf = (x0: number, y0: number, x1: number, y1: number): Item => ({ kind: 'rule', u0: uOfMm(x0), v0: vOfMm(y0), u1: uOfMm(x1), v1: vOfMm(y1), ink: 'black', printed: true });

/** A point on the sheet, mm. */
type Mm = readonly [number, number];

/** How many points a tick's long stroke is drawn through (the mock-up's 14). */
const BOW_STEPS = 14;

/** Cell `k`'s tick, mm on the sheet: a short stroke down, then the long one up to the right, bowed a little; each cell's
 * slightly different (its place in the cell, its size, its corners and bow: the mock-up's h.py `tick`, seeded). */
function tickPath(k: number): Mm[] {
  const r = seeded(9001 + k * 7919), u = (a: number, b: number) => a + (b - a) * r();
  const cx = (TBL.xm + TBL.x1) / 2 + u(-30, 30), cy = TBL.y0 + k * TBL.rowH + TBL.rowH / 2 + u(-3, 3);
  const s = u(0.9, 1.1), j = () => u(-2.5, 2.5), bow = u(4, 8);
  const a = [cx - 26 * s + j(), cy - 2 + j()], b = [cx - 8 * s + j(), cy + 20 * s + j()], c = [cx + 40 * s + j(), cy - 26 * s + j()];
  const px: number[][] = [a, [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2 + 1.5], b];
  const mx = (b[0]! + c[0]!) / 2 + bow * 0.5, my = (b[1]! + c[1]!) / 2 + bow;
  for (let i = 1; i <= BOW_STEPS; i++) {
    const t = i / BOW_STEPS, w0 = (1 - t) ** 2, w1 = 2 * (1 - t) * t, w2 = t * t;
    px.push([w0 * b[0]! + w1 * mx + w2 * c[0]!, w0 * b[1]! + w1 * my + w2 * c[1]!]);
  }
  return px.map(p => [p[0]! * FX, p[1]! * FY] as const);
}

/** Every cell's tick, laid out once (tickPath). */
export const TICKS: readonly (readonly Mm[])[] = CELLS.map((_, k) => tickPath(k));

/** A stroke's length, mm, from its start to each of its points. */
const lengthsOf = (pts: readonly Mm[]): number[] => {
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return at;
};
const LENGTHS = TICKS.map(lengthsOf);

/** The point `share` (0 to 1) of the way along cell `k`'s tick, by its length, written into `out` (mm). */
function alongTick(k: number, share: number, out: [number, number]): [number, number] {
  const pts = TICKS[k]!, at = LENGTHS[k]!, want = Math.min(1, Math.max(0, share)) * at[at.length - 1]!;
  let i = 1;
  while (i < pts.length - 1 && at[i]! < want) i++;
  const f = (want - at[i - 1]!) / Math.max(1e-9, at[i]! - at[i - 1]!);
  out[0] = pts[i - 1]![0] + (pts[i]![0] - pts[i - 1]![0]) * f; out[1] = pts[i - 1]![1] + (pts[i]![1] - pts[i - 1]![1]) * f;
  return out;
}

/** The share of the way along cell `k`'s tick of its point nearest (x, y) mm (the ink's order as it is drawn). */
export function shareAlongTick(k: number, x: number, y: number): number {
  const pts = TICKS[k]!, at = LENGTHS[k]!;
  let best = Infinity, along = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]!, dx = pts[i]![0] - ax, dy = pts[i]![1] - ay, len2 = dx * dx + dy * dy;
    const f = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0, d = Math.hypot(ax + dx * f - x, ay + dy * f - y);
    if (d < best) { best = d; along = at[i - 1]! + (at[i]! - at[i - 1]!) * f; }
  }
  return along / at[at.length - 1]!;
}

/** The ink's order (0 to 1) of the point `share` along cell `k`'s tick: the board's ink layer shows it once the
 * shown order (`orderOfInk`) is past it. Each tick in its sixth, a margin either side. */
export const tickOrderOf = (k: number, share: number): number => (k + 0.04 + 0.92 * share) / CELLS.length;

/** The order shown for `ink` ticks drawn (whole ticks and the share of the one under way, 0 to 6). */
export function orderOfInk(ink: number): number {
  const n = Math.floor(ink), f = ink - n;
  return f > 0 && n < CELLS.length ? tickOrderOf(n, f) : Math.min(CELLS.length, n) / CELLS.length;
}

/** Where the pen's nib waits over cell `k` (just off the glass, before its tick's start), mm: the mock-up's. */
export function restOf(k: number, out: [number, number]): [number, number] {
  const r = seeded(9001 + k * 7919), u = (a: number, b: number) => a + (b - a) * r();
  const cx = (TBL.xm + TBL.x1) / 2 + u(-30, 30), cy = TBL.y0 + k * TBL.rowH + TBL.rowH / 2 + u(-3, 3);
  out[0] = (cx - 30) * FX; out[1] = (cy + 2) * FY;
  return out;
}

/** The pen's shadow on the glass (the mock-up's b.py pen_shadow, its screen px at 3.45 a millimetre of the sheet): its
 * barrel's way from the nib (rad below the sheet's across: a right hand), its length, mm; the half width along it (mm
 * from the nib, half width mm); its blur (sigma, mm: a + b t + c t², t mm from the nib; the nib in focus on the glass,
 * the barrel higher off it and softer), more by `hoverBlur` with the nib lifted; its density (0.88 at the nib, 0.5 less
 * at its end); its colour (the light it lets through); how far off the light it comes in from and goes, mm; and how much
 * deeper it is laid than the mock-up's figures (`gain`, its optical density multiplied: the board's light goes through
 * the picture's exposure and tone map, whose shoulder near white flattened the shadow to a third of the mock-up's, as
 * whiteboard.ts DUST_GAIN), its darkest held back by `knee` (penShadow.ts). */
export const PEN_SHADOW = {
  angle: (42 * Math.PI) / 180, lengthMm: 206,
  profile: [[0, 0.46], [4.1, 0.93], [5.2, 2.32], [20.3, 6.96], [23.2, 7.83], [150.7, 7.83], [153.6, 8.99], [202.9, 8.99], [206.4, 6.96]] as readonly (readonly [number, number])[],
  blur: [0.145, 0.045, 0.000207], hoverBlur: 0.35, density: [0.88, 0.5], through: [18 / 255, 16 / 255, 14 / 255], awayMm: 380, gain: 5, knee: 1.48,
} as const;

/** The sheet's beats, s: its push on after the title came off (the bare light between); the pen in from off the light;
 * a tick drawn and the pen's move down to the next cell, and both when the hand is catching up (the next band passed
 * already); the pen away after the last; the hold on the full sheet before it comes off. */
export const SHEET_BEATS = { offS: 0.35, bareS: 0.1, inS: 0.9, penInS: 0.5, tickS: 0.32, moveS: 0.38, quickTickS: 0.2, quickMoveS: 0.18, penOutS: 0.5, holdS: 0.4 } as const;

/** The pen and the ink at a time: how many ticks are drawn (0 to 6, the one under way by its share), the pen's nib (mm
 * on the sheet), whether it is there (0 or 1), how far it is lifted off the glass (0 on it, 1 waiting), and when the
 * last tick was done on the opening's clock (Infinity: not yet). */
export interface SheetMotion { ink: number; x: number; y: number; on: number; hover: number; lastS: number }

/** A fresh motion record (written by `sheetMotionAt`). */
export const newSheetMotion = (): SheetMotion => ({ ink: 0, x: 0, y: 0, on: 0, hover: 1, lastS: Infinity });

const ease = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };
const P0: [number, number] = [0, 0], P1: [number, number] = [0, 0];

/** The sheet's motion at `t` (the opening's clock), written into `out`: the sheet lay still on the glass from
 * `landedAt`; band `k`'s end was first reached at `crossedAt[k]` (Infinity: not yet). The pen comes in to cell 0; each
 * tick starts once its band is passed and the pen is over it, and is drawn along its stroke; the pen then moves down
 * to the next cell (quicker, and the tick too, when that one's band is passed already); after the last, it goes. */
export function sheetMotionAt(out: SheetMotion, t: number, landedAt: number, crossedAt: ArrayLike<number>): SheetMotion {
  const B = SHEET_BEATS, ux = Math.cos(PEN_SHADOW.angle), uy = Math.sin(PEN_SHADOW.angle), away = PEN_SHADOW.awayMm;
  out.on = t >= landedAt ? 1 : 0; out.hover = 1; out.lastS = Infinity;
  // (The pen comes in along its barrel to wait over the first cell.)
  let arrive = landedAt + B.penInS, prevEnd = -Infinity;
  for (let k = 0; k < CELLS.length; k++) {
    restOf(k, P0);
    const due = crossedAt[k] ?? Infinity;
    if (k === 0 && t < arrive) { const e = 1 - ease((t - landedAt) / B.penInS); setPen(out, P0[0] + ux * away * e, P0[1] + uy * away * e, 1); out.ink = 0; return out; }
    if (k > 0) {
      // (The move from the last tick's end down to this cell, begun as that tick ended.)
      const quick = due <= prevEnd, moveS = quick ? B.quickMoveS : B.moveS;
      arrive = prevEnd + moveS;
      if (t < arrive) { alongTick(k - 1, 1, P1); const e = ease((t - prevEnd) / moveS); setPen(out, P1[0] + (P0[0] - P1[0]) * e, P1[1] + (P0[1] - P1[1]) * e, Math.min(1, (t - prevEnd) / 0.05)); out.ink = k; return out; }
    }
    const start = Math.max(arrive, due), tickS = due <= (k === 0 ? landedAt : prevEnd) ? B.quickTickS : B.tickS;
    if (t < start) { setPen(out, P0[0], P0[1], 1); out.ink = k; return out; }
    if (t < start + tickS) {
      // (The nib down onto the stroke's start, then along it.)
      const p = (t - start) / tickS, down = Math.min(1, (t - start) / 0.06);
      alongTick(k, p, P1);
      setPen(out, P0[0] + (P1[0] - P0[0]) * down, P0[1] + (P1[1] - P0[1]) * down, 1 - down);
      out.ink = k + p; return out;
    }
    prevEnd = start + tickS;
  }
  // (All ticked: the pen lifted off and taken away along its barrel.)
  out.ink = CELLS.length; out.lastS = prevEnd;
  alongTick(CELLS.length - 1, 1, P1);
  const e = ease((t - prevEnd) / B.penOutS);
  setPen(out, P1[0] + ux * away * e, P1[1] + uy * away * e, 1);
  if (t >= prevEnd + B.penOutS) out.on = 0;
  return out;
}

/** The pen's nib at (x, y) mm, lifted `hover` (0 on the glass, 1 waiting). */
function setPen(out: SheetMotion, x: number, y: number, hover: number): void { out.x = x; out.y = y; out.hover = hover; }
