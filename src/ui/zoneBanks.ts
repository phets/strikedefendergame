/**
 * Where a front's zones may reach across its river (in the strike video game; src/ui/frontZones.ts draws the zones):
 * a zone stops at its own bank, the water and the far bank are not its, except over a bridge, where it may reach
 * across by the bridge's width. It reads the rules' own river data (the area's rivers, water.json, and the bridges
 * the front's ground found over them, src/rules/frontRiver.ts), so the picture and the rules agree: no tank of a side
 * crosses where its zone does not.
 *
 * Over a box round the front's ground, a grid of `BANK_CELLS` a side holds, at each cell's middle: `t`, the signed
 * distance to the nearest river's middle line (its sign the bank, as src/rules/frontRiver.ts bankOf); `half`, that
 * river's half width; `gap`, how far the cell is from the nearest water's edge (less than 0 in it); `bridge`, how far the cell is outside the nearest bridge's deck (less than 0 on it); and the
 * cell's banks as numbered pieces of land (`labels`: the piece it lies in, the piece on the river's left and the one
 * on its right). Two pieces are two banks: land the water cuts apart (a stream that ends inside the box does not cut
 * it). A unit's zone may cover its own piece, less the water, and the bridges' decks (`clipOf`): a field the shader
 * reads between the cells (src/render/marks/frontZones.ts), so the outline runs along the bank as one smooth line.
 *
 * It draws the rules' data and decides nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import type { Area, River } from '../area/area';
import type { Bridge } from '../rules/frontRiver';
import { leftOf, pointOf, type FrontPlan } from '../rules/frontFrame';
import type { Balance } from '../rules/spec';

/** How far round the front's ground the banks are read, m (past any zone of a unit on it). */
const MARGIN_M = 400;

/** The square box the banks are read over for strip `f`'s ground `g` (its cells' frame, src/rules/frontGround.ts),
 * MARGIN_M round it (a bent strip's corners and every bound between its stretches, where it bends). */
export function banksBoxOf(f: FrontPlan, g: { d0: number; a0: number; cell: number; nd: number; na: number }): BankField['box'] {
  const d1 = g.d0 + g.nd * g.cell, a1 = g.a0 + g.na * g.cell, corners = [pointOf(f, g.d0, g.a0), pointOf(f, g.d0, a1), pointOf(f, d1, g.a0), pointOf(f, d1, a1)];
  for (let k = 0; f.bend && k <= f.stretches; k++) corners.push(pointOf(f, g.d0, leftOf(f, k)), pointOf(f, d1, leftOf(f, k)));
  const x0 = Math.min(...corners.map(p => p.x)), x1 = Math.max(...corners.map(p => p.x)), y0 = Math.min(...corners.map(p => p.y)), y1 = Math.max(...corners.map(p => p.y));
  const size = Math.max(x1 - x0, y1 - y0) + 2 * MARGIN_M;
  return { x0: (x0 + x1) / 2 - size / 2, y0: (y0 + y1) / 2 - size / 2, size };
}

/** The cells a side of the banks' grid, and how far round a river or a bridge its distances are read, m (beyond it
 * a cell reads FAR: deep in its own piece, far outside any other). */
const BANK_CELLS = 512;
const REACH_M = 300, FAR = 1000;
/** A cell is water to the pieces when its middle is within this many cells of a river's water (so no piece leaks
 * between two of its cells: src/rules/frontRiver.ts REACH.wet); within NEAR cells of the water a point's piece is
 * read by its bank (the sign of `t`), so the line between two pieces runs exactly along the river's middle. */
const WET = 0.71, NEAR = 3;

/** The banks' grid (the module's note): its box (x0, y0, size, m), and per cell `t`, `half`, `gap`, `bridge` (m) and
 * `labels` (4 a cell: its piece, the piece on the river's left, on its right, unused; 0 none); `near`, m. */
export interface BankField { box: { x0: number; y0: number; size: number }; n: number; t: Float32Array; half: Float32Array; gap: Float32Array; bridge: Float32Array; labels: Uint8Array; near: number }

/** The banks' grid over `box` for `rivers` and `bridges` (null: no river comes near it); `isOnMap` says where the
 * area's data is (off it is no land of any piece). */
export function bankField(rivers: readonly River[], bridges: readonly Bridge[], box: BankField['box'], isOnMap: (x: number, y: number) => boolean, n = BANK_CELLS): BankField | null {
  const cell = box.size / n, f: BankField = { box, n, t: new Float32Array(n * n).fill(FAR), half: new Float32Array(n * n), gap: new Float32Array(n * n).fill(FAR), bridge: new Float32Array(n * n).fill(FAR), labels: new Uint8Array(n * n * 4), near: NEAR * cell };
  let isNear = false;
  for (const r of rivers) for (let k = 1; k < r.pts.length; k++) isNear = layRiver(f, r.pts[k - 1]!, r.pts[k]!, r.width / 2) || isNear;
  if (!isNear) return null;
  for (const br of bridges) layBridge(f, br);
  const wet = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) wet[j * n + i] = f.gap[j * n + i]! < WET * cell || !isOnMap(box.x0 + (i + 0.5) * cell, box.y0 + (j + 0.5) * cell) ? 1 : 0;
  labelPieces(f, wet);
  for (const side of [1, 2] as const) labelSide(f, wet, side);
  return f;
}

/** The cells within REACH_M of a river's piece from `a` to `b` (half width `half`, m), where it is their nearest
 * river's water: their `t`, `half` and gap to the water. Whether any cell was within reach. */
function layRiver(f: BankField, a: readonly [number, number], b: readonly [number, number], half: number): boolean {
  const { box, n } = f, cell = box.size / n, dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy || 1;
  const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - REACH_M - box.x0) / cell)), i1 = Math.min(n - 1, Math.floor((Math.max(a[0], b[0]) + REACH_M - box.x0) / cell));
  const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - REACH_M - box.y0) / cell)), j1 = Math.min(n - 1, Math.floor((Math.max(a[1], b[1]) + REACH_M - box.y0) / cell));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = box.x0 + (i + 0.5) * cell, y = box.y0 + (j + 0.5) * cell, s = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2));
    const d = Math.hypot(a[0] + dx * s - x, a[1] + dy * s - y), g = d - half, c = j * n + i;
    if (d > REACH_M || g >= f.gap[c]!) continue;
    f.gap[c] = g; f.half[c] = half; f.t[c] = dx * (y - a[1]) - dy * (x - a[0]) >= 0 ? d : -d;
  }
  return i0 <= i1 && j0 <= j1;
}

/** The cells within REACH_M of bridge `br`'s deck: how far outside it they are (the deck from end to end, its road's
 * width wide), the nearest bridge's. */
function layBridge(f: BankField, br: Bridge): void {
  const { box, n } = f, cell = box.size / n, dx = br.b.x - br.a.x, dy = br.b.y - br.a.y, len2 = dx * dx + dy * dy || 1;
  for (let j = 0; j < n; j++) {
    const y = box.y0 + (j + 0.5) * cell;
    if (Math.abs(y - (br.a.y + br.b.y) / 2) > REACH_M + Math.abs(dy)) continue;
    for (let i = 0; i < n; i++) {
      const x = box.x0 + (i + 0.5) * cell, s = Math.max(0, Math.min(1, ((x - br.a.x) * dx + (y - br.a.y) * dy) / len2));
      const out = Math.hypot(br.a.x + dx * s - x, br.a.y + dy * s - y) - br.width / 2, c = j * n + i;
      if (out < f.bridge[c]!) f.bridge[c] = out;
    }
  }
}

/** Each dry cell's piece: the land it reaches without crossing water, numbered from 1 (the 255th and on share 255). */
function labelPieces(f: BankField, wet: Uint8Array): void {
  const n = f.n, queue = new Int32Array(n * n);
  let next = 1;
  for (let c0 = 0; c0 < n * n; c0++) {
    if (wet[c0] || f.labels[c0 * 4]) continue;
    const id = Math.min(255, next++);
    let head = 0, tail = 0;
    queue[tail++] = c0; f.labels[c0 * 4] = id;
    while (head < tail) {
      const c = queue[head++]!, i = c % n;
      for (const o of [i > 0 ? c - 1 : -1, i < n - 1 ? c + 1 : -1, c - n, c + n]) {
        if (o < 0 || o >= n * n || wet[o] || f.labels[o * 4]) continue;
        f.labels[o * 4] = id; queue[tail++] = o;
      }
    }
  }
}

/** Each cell's piece on one bank (`side` 1: the river's left, `t` over 0; 2: its right): the piece of the nearest dry
 * cell on that bank (a cell far from any river counts for both). */
function labelSide(f: BankField, wet: Uint8Array, side: 1 | 2): void {
  const n = f.n, queue = new Int32Array(n * n);
  let head = 0, tail = 0;
  for (let c = 0; c < n * n; c++) {
    const t = f.t[c]!;
    if (wet[c] || !f.labels[c * 4] || (t !== FAR && (side === 1) !== t > 0)) continue;
    f.labels[c * 4 + side] = f.labels[c * 4]!; queue[tail++] = c;
  }
  while (head < tail) {
    const c = queue[head++]!, i = c % n;
    for (const o of [i > 0 ? c - 1 : -1, i < n - 1 ? c + 1 : -1, c - n, c + n]) {
      if (o < 0 || o >= n * n || f.labels[o * 4 + side]) continue;
      f.labels[o * 4 + side] = f.labels[c * 4 + side]!; queue[tail++] = o;
    }
  }
}

/** `values` read between the cells at (x, y), m, as the shader's linear filter does (cell middles, edges held). */
function between(f: BankField, values: Float32Array, x: number, y: number): number {
  const n = f.n, cell = f.box.size / n, u = Math.min(n - 1, Math.max(0, (x - f.box.x0) / cell - 0.5)), v = Math.min(n - 1, Math.max(0, (y - f.box.y0) / cell - 0.5));
  const i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v)), du = u - i, dv = v - j, at = (a: number, b: number) => values[(j + b) * n + i + a]!;
  return (at(0, 0) * (1 - du) + at(1, 0) * du) * (1 - dv) + (at(0, 1) * (1 - du) + at(1, 1) * du) * dv;
}

/** The piece of land (x, y) is in, as the shader reads it (0: off the grid): the cell's own piece far from the water;
 * near it, the piece on (x, y)'s bank of the river. */
export function pieceAt(f: BankField, x: number, y: number): number {
  const cell = f.box.size / f.n, i = Math.floor((x - f.box.x0) / cell), j = Math.floor((y - f.box.y0) / cell);
  if (i < 0 || j < 0 || i >= f.n || j >= f.n) return 0;
  const t = between(f, f.t, x, y), e = between(f, f.gap, x, y), c = (j * f.n + i) * 4;
  return e > f.near ? f.labels[c]! : f.labels[c + (t > 0 ? 1 : 2)]!;
}

/** How far (x, y) is outside the ground a zone of a unit in piece `piece` may cover, m (less than 0 inside; the
 * shader's sum, src/render/marks/frontZones.ts): its own piece less the water (how far from the water), the water
 * and the other banks beyond its river's middle (how far from its own bank), and the bridges' decks. Piece 0: no
 * limit. */
export function clipOf(f: BankField, piece: number, x: number, y: number): number {
  const at = pieceAt(f, x, y);
  if (!piece || !at) return -FAR;
  const half = between(f, f.half, x, y), e = between(f, f.gap, x, y);
  return Math.min(at === piece ? -e : 2 * half + e, between(f, f.bridge, x, y));
}

/** The banks' grid of a laid table's front on `area`, `n` cells a side, as its zones read it (null: no front, no ground
 * laid, or no river near it). The page makes it at the battle's start, or a worker ahead of it (src/game/layWorker.ts):
 * the same grid. */
export function frontBanks(front: Balance['front'], area: Pick<Area, 'rivers' | 'classAt' | 'extent'>, n: number): BankField | null {
  const fg = front?.ground, e = area.extent;
  if (!front || !fg || !area.rivers.length) return null;
  return bankField(area.rivers, fg.bridges ?? [], banksBoxOf(front, fg), (x, y) => x >= e.x0 && x <= e.x1 && y >= e.y0 && y <= e.y1 && area.classAt(x, y) !== null, n);
}
