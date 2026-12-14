/**
 * The closed woods' footprint the projector's ink lies on as one canopy (in the strike video game; the art director,
 * 2026-12-14: "cut the lid along a smoothed footprint, not leaf by leaf", and "only closed woods above a minimum area
 * get the lid"; markNode.ts reads it). Baked once a world from the drawn trees (areaForest.ts AreaTrees): each tree's
 * crown stamped on a grid of CELL_M cells, the cover blurred (a closing and an opening in one: gaps narrower than about
 * BLUR_M filled, fringes and lines thinner than it gone), every wood under MIN_WOOD_M2 left out, and the rest grown
 * a cell each way (its edge's crowns are wider than their stamp). A single crown or
 * a hedgerow stays off it: the ink under them lies on the ground, as before. The shader reads the field through linear
 * filtering and cuts it at 0.5: one clean curve round each wood.
 *
 * @module
 */

/** The grid's cell, m; a crown's radius for a tree of scale 1, m; the blur's half width (each of its two box passes),
 * m; the least area a wood keeps its lid at, m². */
export const WOODS = { cellM: 5, crownM: 3.5, blurM: 10, minWoodM2: 6000 } as const;

/** The footprint over `box` (x0, y0, size, m), `side` cells a side, of `trees` (x, y, z, scale, turn, variant per
 * tree): 0 to 255 a cell, 128 its edge. `step` is awaited between passes (a world built behind the table). */
export async function woodsCover(trees: Float32Array, box: { x0: number; y0: number; size: number }, side: number, step?: () => Promise<void>): Promise<Uint8Array> {
  const cell = box.size / side, cover = new Float32Array(side * side);
  // Each crown stamped (a cell inside it covered).
  for (let k = 0; k + 5 < trees.length; k += 6) {
    const r = WOODS.crownM * trees[k + 3]!, gx = (trees[k]! - box.x0) / cell, gy = (trees[k + 1]! - box.y0) / cell, rc = r / cell + 0.5;
    for (let j = Math.max(0, Math.floor(gy - rc)); j <= Math.min(side - 1, Math.ceil(gy + rc)); j++) {
      for (let i = Math.max(0, Math.floor(gx - rc)); i <= Math.min(side - 1, Math.ceil(gx + rc)); i++) if (Math.hypot(i + 0.5 - gx, j + 0.5 - gy) <= rc) cover[j * side + i] = 1;
    }
  }
  await step?.();
  // Blurred twice each way (two box passes: near a Gaussian).
  const reach = Math.max(1, Math.round(WOODS.blurM / cell)), scratch = new Float32Array(side * side);
  for (let pass = 0; pass < 2; pass++) {
    boxBlur(cover, scratch, side, reach, 1, side);
    boxBlur(scratch, cover, side, reach, side, 1);
    await step?.();
  }
  // Woods under the least area left out (their cells at or over 0.5, four-connected).
  dropSmall(cover, side, Math.ceil(WOODS.minWoodM2 / (cell * cell)));
  await step?.();
  // Grown a cell each way (a 3 x 3 maximum), so the edge's crowns, wider than their stamp, lie inside it; a wood left
  // out (under 0.5 everywhere) stays under it.
  const out = new Uint8Array(side * side);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    let most = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ni = i + di, nj = j + dj; if (ni >= 0 && nj >= 0 && ni < side && nj < side) most = Math.max(most, cover[nj * side + ni]!); }
    out[j * side + i] = Math.round(Math.min(1, most) * 255);
  }
  return out;
}

/** A box blur `reach` cells each way of `from` into `to`, along the way a cell steps by `along` (1 a row, `side` a
 * column), each line `across` apart. */
function boxBlur(from: Float32Array, to: Float32Array, side: number, reach: number, along: number, across: number): void {
  const width = 2 * reach + 1;
  for (let line = 0; line < side; line++) {
    const base = line * across;
    let sum = 0;
    for (let t = -reach; t <= reach; t++) sum += from[base + Math.min(side - 1, Math.max(0, t)) * along]!;
    for (let t = 0; t < side; t++) {
      to[base + t * along] = sum / width;
      sum += from[base + Math.min(side - 1, t + reach + 1) * along]! - from[base + Math.max(0, t - reach) * along]!;
    }
  }
}

/** Every four-connected patch of cells at or over 0.5 in `field` smaller than `least` cells, with the cells round it
 * that its blur reaches, set to 0. */
function dropSmall(field: Float32Array, side: number, least: number): void {
  const seen = new Uint8Array(side * side), stack: number[] = [], patch: number[] = [];
  for (let start = 0; start < field.length; start++) {
    if (seen[start] || field[start]! < 0.5) continue;
    patch.length = 0; stack.push(start); seen[start] = 1;
    while (stack.length) {
      const c = stack.pop()!, i = c % side, j = (c - i) / side;
      patch.push(c);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const ni = i + di, nj = j + dj, n = nj * side + ni;
        if (ni < 0 || nj < 0 || ni >= side || nj >= side || seen[n] || field[n]! < 0.5) continue;
        seen[n] = 1; stack.push(n);
      }
    }
    if (patch.length < least) for (const c of patch) field[c] = 0;
  }
}

/** The buildings' roofs over `box` (x0, y0, size, m), `side` cells a side, read inside `within` (x0, y0, w, h, m:
 * the table's box) from `roofTopAt` (a roof's top at a point, m, null off every building): a cell's highest roof top
 * there or beside it (one cell's grace each way, so a roof's edge falls inside), 0 where none. The ink over a roof lies
 * on the roof's own plane whatever its height (the owner, 2026-12-14: "treetops and roofs"); a crown over a roof,
 * higher than its top, stays a crown (a crown's leaves over a barn took the barn's plane, mottled, 2026-12-14). */
export async function roofsCover(roofTopAt: (x: number, y: number) => number | null, box: { x0: number; y0: number; size: number }, side: number, within: { x0: number; y0: number; w: number; h: number }, step?: () => Promise<void>): Promise<Float32Array> {
  const cell = box.size / side, hit = new Float32Array(side * side), out = new Float32Array(side * side);
  const i0 = Math.max(0, Math.floor((within.x0 - box.x0) / cell)), i1 = Math.min(side - 1, Math.ceil((within.x0 + within.w - box.x0) / cell));
  const j0 = Math.max(0, Math.floor((within.y0 - box.y0) / cell)), j1 = Math.min(side - 1, Math.ceil((within.y0 + within.h - box.y0) / cell));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) hit[j * side + i] = roofTopAt(box.x0 + (i + 0.5) * cell, box.y0 + (j + 0.5) * cell) ?? 0;
    if (step && j % 128 === 127) await step();
  }
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    let top = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ni = i + di, nj = j + dj; if (ni >= 0 && nj >= 0 && ni < side && nj < side) top = Math.max(top, hit[nj * side + ni]!); }
    out[j * side + i] = top;
  }
  return out;
}

/** Every drawn crown's footprint over `box` (x0, y0, size, m), `side` cells a side: 255 a cell under a tree's crown
 * (its radius CROWN_PAD_M times its scale and a cell's grace), else 0. A pixel that sees a point over the land inside it,
 * off a building and off the closed woods, is a leaf: never a plane of its own, the land's ink drawn through it
 * (markNode.ts; the art director, 2026-12-14: no ink at a leaf's own height). */
export async function crownsCover(trees: Float32Array, box: { x0: number; y0: number; size: number }, side: number, step?: () => Promise<void>): Promise<Uint8Array> {
  const cell = box.size / side, out = new Uint8Array(side * side);
  for (let k = 0; k + 5 < trees.length; k += 6) {
    const gx = (trees[k]! - box.x0) / cell, gy = (trees[k + 1]! - box.y0) / cell, rc = (CROWN_PAD_M * trees[k + 3]!) / cell + 0.75;
    if (gx + rc < 0 || gy + rc < 0 || gx - rc > side || gy - rc > side) continue;
    for (let j = Math.max(0, Math.floor(gy - rc)); j <= Math.min(side - 1, Math.ceil(gy + rc)); j++) {
      for (let i = Math.max(0, Math.floor(gx - rc)); i <= Math.min(side - 1, Math.ceil(gx + rc)); i++) if (Math.hypot(i + 0.5 - gx, j + 0.5 - gy) <= rc) out[j * side + i] = 255;
    }
    if (step && k % 600000 === 599994) await step();
  }
  return out;
}

/** A crown's footprint's radius for a tree of scale 1, m: wider than the woods' stamp (WOODS.crownM), so a crown's
 * outer leaves fall inside it. */
const CROWN_PAD_M = 5;
