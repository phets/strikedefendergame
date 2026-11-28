/**
 * The next wave's board, its face (a video game; the owner's pick of 2026-11-28 after the playtest: a column of
 * military unit symbols, his own sketch's rectangles), printed on the board's square plate in the world
 * (src/render/marks/printOn.ts) rather than drawn over the screen.
 *
 * - **Rows:** one a kind, all one size, each a unit symbol with its count to the right. The air defence first: guns
 *   (amber, a dome rising from the frame's foot) before launchers (violet, the dome and an upright missile), the more
 *   numerous first; then the armour (red, the track's oval), its total.
 * - **Time strip:** at the foot, the wave's countdown. While the next wave may be called early it turns gold: a press
 *   calls it, and under the pointer it shows the bonus the call pays instead of the time.
 * - **Rim:** red, beating faster as the wave nears; in its last seconds the rows' air defence pulses.
 *
 * Drawing only: the rules decide the wave and the call (src/rules/earlyCall.ts).
 *
 * @module
 */
import type { PrintBoard, PrintInk, SquarePt } from '../render/marks/printOn';

/** One type in the wave: how many, its air defence's kind (null: armour). */
export interface Count { n: number; kind: 'gun' | 'missile' | null }
/** One row of the board: its kind and its count. */
export interface Row { kind: 'gun' | 'missile' | 'armour'; n: number }

/** The face's places in its square (0 to 1, y down): the rows' first middle and spacing, a symbol's box, the counts'
 * x and size; the time strip's middle, height, ends and print size; the rim's inset and width; the dark outline that
 * thickens the digits' light cut. */
export const FACE = { rowY: 0.17, rowGap: 0.215, sym: { x: 0.1, w: 0.36, h: 0.16 }, countX: 0.75, countPx: 0.2, stripY: 0.83, stripH: 0.2, stripX: [0.07, 0.93], timePx: 0.15, rim: 0.035, rimW: 0.03, bold: 0.006 } as const;
/** The inks: the plate's paper, the kinds' colours (the world's marks': gun amber, missile violet, armour red), the
 * strip's dark and its gold, the dark print on gold. */
export const INKS = { paper: '232,220,184', gun: '255,170,40', missile: '190,110,255', armour: '208,58,42', strip: '28,20,16', gold: '214,162,30', onGold: '24,16,8' } as const;
/** The seconds under which the wave is close: the rows' air defence pulses. */
export const URGENT_S = 10;

/** The rows for the wave's `counts`: guns, then launchers, the more numerous first; the armour last, its total. */
export function rowsOf(counts: readonly Count[]): Row[] {
  const byMost = (a: Count, b: Count) => b.n - a.n;
  const rows: Row[] = [...counts.filter(c => c.kind === 'gun').sort(byMost), ...counts.filter(c => c.kind === 'missile').sort(byMost)].map(c => ({ kind: c.kind!, n: c.n }));
  const armour = counts.filter(c => !c.kind).reduce((n, c) => n + c.n, 0);
  if (armour) rows.push({ kind: 'armour', n: armour });
  return rows.slice(0, 3);
}

/** The wave's `mix` (a type a vehicle) counted by type, each with its air defence's kind from `aa`. */
export function countsOf(mix: readonly string[], aa: Readonly<Record<string, 'gun' | 'missile'>>): Count[] {
  const by = new Map<string, number>();
  for (const t of mix) by.set(t, (by.get(t) ?? 0) + 1);
  return [...by].map(([type, n]) => ({ n, kind: aa[type] ?? null }));
}

/** Seconds as m:ss. */
export const mmss = (s: number): string => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

/** What the strip says: the bonus under the pointer while the call is open, else the time. */
export const stripText = (inS: number, call: { canCall: boolean; bonus: number; isHover: boolean }): string => (call.canCall && call.isHover ? `+$${Math.round(call.bonus)}` : mmss(inS));

/** The time strip's box in the square: its left, top, right and bottom. */
export const stripBox = (): { x0: number; y0: number; x1: number; y1: number } => ({ x0: FACE.stripX[0], y0: FACE.stripY - FACE.stripH / 2, x1: FACE.stripX[1], y1: FACE.stripY + FACE.stripH / 2 });

/** The face printed on `board`: its rows, its strip (gold while `call.canCall`), its rim at `beat` (0 to 1); `pulse`
 * (0 to 1) the air defence's in the last seconds. */
export function printFace(board: PrintBoard, rows: readonly Row[], inS: number, call: { canCall: boolean; bonus: number; isHover: boolean }, beat: number, pulse: number): void {
  board.begin();
  // The rim, red, its strength the beat.
  const r = FACE.rim, rim: PrintInk = { rgb: INKS.armour, width: FACE.rimW, alpha: 0.55 + 0.45 * beat };
  board.polyline([{ x: r, y: r }, { x: 1 - r, y: r }, { x: 1 - r, y: 1 - r }, { x: r, y: 1 - r }, { x: r, y: r }], rim);
  // (The rows centred in the field above the strip: one row or three.)
  const top = FACE.rowY + ((3 - rows.length) * FACE.rowGap) / 2;
  rows.forEach((row, k) => {
    const y = top + k * FACE.rowGap, isAa = row.kind !== 'armour', a = isAa ? 1 - 0.5 * pulse : 1;
    symbol(board, row.kind, { x: FACE.sym.x, y: y - FACE.sym.h / 2 }, { rgb: INKS[row.kind], width: 0.022, alpha: a });
    board.text({ x: FACE.countX, y }, String(row.n), { face: 'digits', px: FACE.countPx, align: 'centre', ink: { rgb: INKS.paper, outline: FACE.bold, under: 1 } });
  });
  // The strip: a band (a segment as wide as the strip is high), the time or the bonus on it.
  const s = stripBox();
  board.segment({ x: s.x0 + FACE.stripH / 2, y: FACE.stripY }, { x: s.x1 - FACE.stripH / 2, y: FACE.stripY }, { rgb: call.canCall ? INKS.gold : INKS.strip, width: FACE.stripH });
  board.text({ x: 0.5, y: FACE.stripY }, stripText(inS, call), { face: 'digits', px: FACE.timePx, align: 'centre', ink: { rgb: call.canCall ? INKS.onGold : INKS.paper, outline: call.canCall ? FACE.bold : 0, under: 1 } });
  board.end();
}

/** A unit symbol of `kind` in the box from `at`, FACE.sym's size: its frame, and its sign. */
function symbol(board: PrintBoard, kind: Row['kind'], at: SquarePt, ink: PrintInk): void {
  const { w, h } = FACE.sym, p = (u: number, v: number): SquarePt => ({ x: at.x + u * w, y: at.y + v * h });
  board.polyline([p(0, 0), p(1, 0), p(1, 1), p(0, 1), p(0, 0)], ink);
  if (kind === 'armour') {
    // The track's oval: two straights and two half rounds.
    board.segment(p(0.3, 0.3), p(0.7, 0.3), ink); board.segment(p(0.3, 0.7), p(0.7, 0.7), ink);
    board.quad(p(0.3, 0.3), p(0.12, 0.5), p(0.3, 0.7), ink); board.quad(p(0.7, 0.3), p(0.88, 0.5), p(0.7, 0.7), ink);
    return;
  }
  board.quad(p(0, 1), p(0.5, -0.24), p(1, 1), ink);
  if (kind === 'missile') board.polyline([p(0.44, 0.98), p(0.44, 0.34), p(0.5, 0.14), p(0.56, 0.34), p(0.56, 0.98)], ink);
}
