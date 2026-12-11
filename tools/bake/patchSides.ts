/**
 * A hi-fi patch the 1985 line crosses (a video game's terrain, tools/bake/patch.ts; the Geisa campaign's big table):
 * which of its cells lie west of the line, and its farmland split each side's own way (fields.ts): the Federal
 * Republic's small strips west of it, the GDR's collective fields east.
 *
 * Render-only: the rules never read it.
 *
 * @module
 */

/** A patch's grid: its south-west corner (m), its cells' step (m), its cells a row (`n`) and its rows (`ny`). */
interface Cells { x0: number; y0: number; step: number; n: number; ny: number }
/** The field splitter's result (fields.ts Fields), its fields of any shape. */
interface Split<F> { fieldOf: Uint16Array; edge: Uint8Array; fields: F[] }

/** The line and a point known to lie west of it, m in the area's frame. */
export interface Sides { line: [number, number][][]; west: [number, number] }

/** Each cell of the patch's grid west of the line (1; else 0): the cells reached from `s.west` without crossing the
 * line, painted three cells wide so no flood slips through it. */
export function westOf(s: Sides, box: Cells): Uint8Array {
  const { step, n, ny } = box, wall = new Uint8Array(n * ny), out = new Uint8Array(n * ny), cell = (v: number, o: number) => (v - o) / step;
  for (const l of s.line) for (let k = 1; k < l.length; k++) {
    const ax = cell(l[k - 1]![0], box.x0), ay = cell(l[k - 1]![1], box.y0), bx = cell(l[k]![0], box.x0), by = cell(l[k]![1], box.y0), steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 2));
    for (let t = 0; t <= steps; t++) {
      const x = Math.round(ax + ((bx - ax) * t) / steps), y = Math.round(ay + ((by - ay) * t) / steps);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < n && y + dy < ny) wall[(y + dy) * n + x + dx] = 1;
    }
  }
  const sx = Math.round(cell(s.west[0], box.x0)), sy = Math.round(cell(s.west[1], box.y0));
  if (sx < 0 || sy < 0 || sx >= n || sy >= ny || wall[sy * n + sx]) throw new Error(`the point west of the line, ${s.west.join(', ')}, is not a free cell of the patch`);
  const queue = new Int32Array(n * ny);
  let head = 0, tail = 0;
  out[sy * n + sx] = 1; queue[tail++] = sy * n + sx;
  while (head < tail) {
    const c = queue[head++]!, x = c % n, y = (c - x) / n;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const xx = x + dx, yy = y + dy, d = yy * n + xx;
      if (xx < 0 || yy < 0 || xx >= n || yy >= ny || wall[d] || out[d]) continue;
      out[d] = 1; queue[tail++] = d;
    }
  }
  return out;
}

/** The farmland of `ids` (cells of `farm`) split into fields each side's way: `west`'s cells by `split(ids, true)`
 * (small strips), the rest by `split(ids, false)` (collective fields), each over a grid whose other side's farmland is
 * laid as `other`; one list, the west's fields first. (The splitter is handed in: this file imports nothing, so the
 * tests' type check reads it.) */
export function fieldsBySide<F>(ids: Uint8Array, west: Uint8Array, farm: number, other: number, split: (ids: Uint8Array, isWest: boolean) => Split<F>): Split<F> {
  const w = ids.slice(), e = ids.slice();
  for (let c = 0; c < ids.length; c++) if (ids[c] === farm) (west[c] ? e : w)[c] = other;
  const a = split(w, true), b = split(e, false), shift = a.fields.length;
  if (shift + b.fields.length > 8000) throw new Error(`${shift + b.fields.length} fields: more than the fields' table holds (a texture 8192 wide)`);
  const fieldOf = new Uint16Array(ids.length), edge = new Uint8Array(ids.length);
  for (let c = 0; c < ids.length; c++) {
    if (a.fieldOf[c]) { fieldOf[c] = a.fieldOf[c]!; edge[c] = a.edge[c]!; } else if (b.fieldOf[c]) { fieldOf[c] = b.fieldOf[c]! + shift; edge[c] = b.edge[c]!; }
  }
  return { fieldOf, edge, fields: [...a.fields, ...b.fields] };
}
