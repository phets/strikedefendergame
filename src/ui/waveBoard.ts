/**
 * The next wave's board, its face (a video game; the owner's pick of 2026-11-28 after the playtest: a column of
 * military unit symbols, his own sketch's rectangles). One row a kind, all rows one size, each with its count on the
 * right in a column of counts; the time under them on the board's strip (src/ui/waveEntry.ts).
 *
 * - **Order:** the air defence first, guns (amber: a dome rising from the frame's foot) before launchers (violet: the
 *   dome and an upright missile), the more numerous first; then the armour (red: the track's oval), its total.
 * - **Motion:** each air-defence symbol flashes once as the board swings up (staggered); it pulses in the wave's last
 *   seconds. The swing and the fold are the stand's.
 *
 * Drawing only: the rules decide the wave.
 *
 * @module
 */
import { marksNow } from './marks';

/** One type in the wave: its id, how many, its air defence's kind (null: armour). */
export interface Count { type: string; n: number; kind: 'gun' | 'missile' | null }

/** The board's drawing in its own units: its width, its margin, a row's height, the time strip's height, and the
 * screen's pixels a unit covers at 1080 px high (the owner's mock at 1.3 times: its counts about 16 px). */
export const SIZE = { w: 300, pad: 22, row: 86, time: 92, px: (1.3 * 100) / 340 } as const;

/** One row of the board: its kind and its count. */
export interface Row { kind: 'gun' | 'missile' | 'armour'; n: number }

/** What the board shows and its size, units: its rows, its width and height, its field's height (the rows). */
export interface Layout { rows: Row[]; W: number; H: number; band: number }

/** The board's layout for the wave's `counts`. */
export function layoutOf(counts: readonly Count[]): Layout {
  const byMost = (a: Count, b: Count) => b.n - a.n;
  const rows: Row[] = [...counts.filter(c => c.kind === 'gun').sort(byMost), ...counts.filter(c => c.kind === 'missile').sort(byMost)].map(c => ({ kind: c.kind!, n: c.n }));
  const armour = counts.filter(c => !c.kind).reduce((n, c) => n + c.n, 0);
  if (armour) rows.push({ kind: 'armour', n: armour });
  const band = SIZE.pad + rows.length * SIZE.row + 8;
  return { rows, W: SIZE.w, H: band + 10 + SIZE.time + SIZE.pad, band };
}

/** The colours of the wave's kinds, as the world's marks have them in the style in use (src/ui/marks.ts): the gun's
 * amber, the missile's violet, the armour's red. */
export function tones(): Record<Row['kind'], string> {
  const e = marksNow().enemy;
  return { gun: `rgb(${e.gun})`, missile: `rgb(${e.missile})`, armour: `rgb(${e.rgb})` };
}

/** A unit symbol in the box (x, y, w, h), stroked `colour` `sw` wide at `opacity`: its frame, and its sign. */
function symbol(kind: Row['kind'], x: number, y: number, w: number, h: number, colour: string, sw: number, opacity: number): string {
  const st = `fill="none" stroke="${colour}" stroke-opacity="${opacity.toFixed(2)}" stroke-width="${sw.toFixed(1)}" stroke-linejoin="round" stroke-linecap="round"`;
  const f = (v: number) => v.toFixed(1);
  let s = `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" ${st}/>`;
  if (kind === 'armour') return s + `<rect x="${f(x + w * 0.18)}" y="${f(y + h * 0.3)}" width="${f(w * 0.64)}" height="${f(h * 0.4)}" rx="${f(h * 0.2)}" ${st}/>`;
  s += `<path d="M${f(x)},${f(y + h)} Q${f(x + w / 2)},${f(y + h * 0.38)} ${f(x + w)},${f(y + h)}" ${st}/>`;
  if (kind === 'missile') s += `<path d="M${f(x + w * 0.43)},${f(y + h * 0.98)} V${f(y + h * 0.3)} Q${f(x + w / 2)},${f(y + h * 0.08)} ${f(x + w * 0.57)},${f(y + h * 0.3)} V${f(y + h * 0.98)}" ${st}/>`;
  return s;
}

/** How the board moves now: seconds since it swung up (`shown`), the wave's seconds to come (`inS`), the rim's beat
 * (0 to 1). */
export interface BoardTime { shown: number; inS: number; beat: number }

/** The flash of air-defence row `k`, 0 to 1: once each, as the board settles, 80 ms after the one before. */
const flashOf = (k: number, shown: number): number => { const u = (shown - 0.35 - 0.08 * k) / 0.16; return u > 0 && u < 1 ? Math.sin(u * Math.PI) : 0; };

/** The wave's rows in the field at (x, y), `w` wide (Layout), `font` the counts' face ({px} their size), at `t`. */
export function mixSvg(x: number, y: number, w: number, l: Layout, font: string, t: BoardTime): string {
  const tone = tones();
  let svg = '', ry = y + 4;
  l.rows.forEach((r, k) => {
    const sh = SIZE.row * 0.7, sw = sh * 1.5, sy = ry + (SIZE.row - sh) / 2, isAa = r.kind !== 'armour';
    // (The air defence pulses in the wave's last five seconds, and flashes once as the board arrives.)
    const isLate = isAa && t.inS < 5, flash = isAa ? flashOf(k, t.shown) : 0;
    svg += symbol(r.kind, x + 14, sy, sw, sh, tone[r.kind], 7 * (isLate ? 0.9 + 0.25 * t.beat : 1), isLate ? 0.6 + 0.4 * t.beat : 1);
    if (flash > 0) svg += symbol(r.kind, x + 14, sy, sw, sh, '#fff6e0', 7, flash * 0.9);
    // (The counts in one column, right-aligned, a dark edge under them.)
    svg += `<text x="${(x + w - 16).toFixed(1)}" y="${(ry + SIZE.row / 2 + SIZE.row * 0.17).toFixed(1)}" text-anchor="end" fill="${tone[r.kind]}" stroke="#120806" stroke-width="3" paint-order="stroke" style="font:${font.replace('{px}', String(Math.round(SIZE.row * 0.5)))}">${r.n}</text>`;
    ry += SIZE.row;
  });
  return svg;
}
