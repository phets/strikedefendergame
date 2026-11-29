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

/** A vehicle type's kind on the board: an anti-aircraft gun, a missile launcher, an armoured infantry carrier
 * (anything else is armour). */
export type Kind = 'gun' | 'missile' | 'mech';
/** One type in the wave: how many, its kind (null: armour). */
export interface Count { n: number; kind: Kind | null }
/** One row of the board: its kind and its count. */
export interface Row { kind: 'gun' | 'missile' | 'armour' | 'mech'; n: number }

/** The face's places in its square (0 to 1, y down): the rows' field (top and bottom), the most rows, the symbols'
 * left and line, the counts' x; the time strip's middle, height, ends and print size; the rim's inset and width; the dark outline that
 * thickens the digits' light cut. */
export const FACE = { field: [0.07, 0.69], rows: 4, symX: 0.12, line: 0.02, countX: 0.74, stripY: 0.83, stripH: 0.2, stripX: [0.07, 0.93], timePx: 0.15, rim: 0.035, rimW: 0.03, bold: 0.006 } as const;
/** The inks: the plate's paper, the kinds' colours (the world's marks': gun amber, missile violet, armour red), the
 * strip's dark and its gold, the dark print on gold. */
export const INKS = { paper: '232,220,184', gun: '255,170,40', missile: '190,110,255', armour: '208,58,42', mech: '208,58,42', strip: '28,20,16', gold: '226,178,34', onGold: '24,16,8', wear: '150,146,128' } as const;
/** The seconds under which the wave is close: the rows' air defence pulses. */
export const URGENT_S = 10;

/** The rows for the wave's `counts`: the air defence first (guns, then launchers, the more numerous first), then the
 * armour's total, then the armoured infantry's; four at most. */
export function rowsOf(counts: readonly Count[]): Row[] {
  const byMost = (a: Count, b: Count) => b.n - a.n;
  const rows: Row[] = [...counts.filter(c => c.kind === 'gun').sort(byMost), ...counts.filter(c => c.kind === 'missile').sort(byMost)].map(c => ({ kind: c.kind as Row['kind'], n: c.n }));
  const total = (k: Kind | null) => counts.filter(c => c.kind === k).reduce((n, c) => n + c.n, 0);
  const armour = total(null), mech = total('mech');
  if (armour) rows.push({ kind: 'armour', n: armour });
  if (mech) rows.push({ kind: 'mech', n: mech });
  return rows.slice(0, FACE.rows);
}

/** The wave's `mix` (a type a vehicle) counted by type, each with its air defence's kind from `aa`. */
export function countsOf(mix: readonly string[], kinds: Readonly<Record<string, Kind>>): Count[] {
  const by = new Map<string, number>();
  for (const t of mix) by.set(t, (by.get(t) ?? 0) + 1);
  return [...by].map(([type, n]) => ({ n, kind: kinds[type] ?? null }));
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
  // The steel's wear: scuffs along the edges and at the corners, where hands and the weather take the paint off.
  for (const [a, b] of WEAR) board.segment(a, b, { rgb: INKS.wear, width: 0.012, alpha: 0.35 });
  // The rim, red, its strength the beat.
  const r = FACE.rim, rim: PrintInk = { rgb: INKS.armour, width: FACE.rimW, alpha: 0.55 + 0.45 * beat };
  board.polyline([{ x: r, y: r }, { x: 1 - r, y: r }, { x: 1 - r, y: 1 - r }, { x: r, y: 1 - r }, { x: r, y: r }], rim);
  // (The rows filling the field above the strip, every symbol on a board the same size: as large as the rows allow.)
  const { gap, h } = rowSize(rows.length), top = FACE.field[0] + (FACE.field[1] - FACE.field[0] - gap * rows.length) / 2 + gap / 2;
  rows.forEach((row, k) => {
    const y = top + k * gap, isAa = row.kind !== 'armour', a = isAa ? 1 - 0.5 * pulse : 1;
    symbol(board, row.kind, { x: FACE.symX, y: y - h / 2 }, h, { rgb: INKS[row.kind], width: FACE.line, alpha: a });
    board.text({ x: FACE.countX, y }, String(row.n), { face: 'digits', px: Math.min(0.24, h * 1.15), align: 'centre', ink: { rgb: INKS.paper, outline: FACE.bold, under: 1 } });
  });
  // The strip: a band (a segment as wide as the strip is high), the time or the bonus on it.
  const s = stripBox();
  board.segment({ x: s.x0 + FACE.stripH / 2, y: FACE.stripY }, { x: s.x1 - FACE.stripH / 2, y: FACE.stripY }, { rgb: call.canCall ? INKS.gold : INKS.strip, width: FACE.stripH });
  board.text({ x: 0.5, y: FACE.stripY }, stripText(inS, call), { face: 'digits', px: FACE.timePx, align: 'centre', ink: { rgb: call.canCall ? INKS.onGold : INKS.paper, outline: call.canCall ? FACE.bold : 0, under: 1 } });
  board.end();
}

/** A row's spacing and a symbol's height for `n` rows, in the square: the field shared, a symbol 0.2 at most. */
export const rowSize = (n: number): { gap: number; h: number } => { const gap = (FACE.field[1] - FACE.field[0]) / Math.max(1, n); return { gap, h: Math.min(0.2, gap * 0.78) }; };

/** The steel's scuffs: short strokes along the edges and across the corners, in the square. */
const WEAR: readonly (readonly [SquarePt, SquarePt])[] = [
  [{ x: 0.12, y: 0.012 }, { x: 0.31, y: 0.012 }], [{ x: 0.58, y: 0.014 }, { x: 0.66, y: 0.012 }], [{ x: 0.988, y: 0.2 }, { x: 0.986, y: 0.37 }],
  [{ x: 0.012, y: 0.52 }, { x: 0.014, y: 0.64 }], [{ x: 0.4, y: 0.988 }, { x: 0.71, y: 0.986 }], [{ x: 0.01, y: 0.06 }, { x: 0.06, y: 0.01 }],
  [{ x: 0.94, y: 0.99 }, { x: 0.99, y: 0.94 }],
];

/** A NATO unit symbol of `kind` (the owner's kit frames: a 3:2 frame, its sign inside) in the box from `at`, `h` high: armour the track's oval; armoured infantry the oval and the infantry's cross; air defence the dome rising from
 * the frame's foot, a gun's barrel or a missile upright in it. */
function symbol(board: PrintBoard, kind: Row['kind'], at: SquarePt, h: number, ink: PrintInk): void {
  const w = h * 1.5, p = (u: number, v: number): SquarePt => ({ x: at.x + u * w, y: at.y + v * h });
  board.polyline([p(0, 0), p(1, 0), p(1, 1), p(0, 1), p(0, 0)], ink);
  if (kind === 'armour' || kind === 'mech') {
    // The track's oval: two straights and two half rounds.
    // (A closed polyline round the oval: the half rounds' quads did not print at this size.)
    // (A stadium: straights 0.4 of the frame long, half rounds of its height's 0.46, round on the 3:2 frame.)
    const oval: SquarePt[] = [];
    for (let k = 0; k <= 16; k++) { const t = -Math.PI / 2 + (k / 16) * Math.PI * 2, side = k <= 8 ? 1 : -1; oval.push(p(0.5 + side * 0.2 + (0.23 / 1.5) * Math.cos(t), 0.5 + 0.23 * Math.sin(t))); }
    oval.push(oval[0]!);
    board.polyline(oval, ink);
    if (kind === 'mech') { board.segment(p(0, 0), p(1, 1), ink); board.segment(p(0, 1), p(1, 0), ink); }
    return;
  }
  board.quad(p(0, 1), p(0.5, 0.2), p(1, 1), ink);
  if (kind === 'missile') board.polyline([p(0.44, 0.98), p(0.44, 0.4), p(0.5, 0.18), p(0.56, 0.4), p(0.56, 0.98)], ink);
  else board.segment(p(0.5, 0.58), p(0.5, 0.12), ink);
}
