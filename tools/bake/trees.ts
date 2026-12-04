/**
 * Where the patch's trees stand (the look trial's step 5): its woods filled, its tree lines planted, the map's own
 * trees kept. The old game's tiles carry only the map's single trees; its woods were filled as it drew them. So:
 *
 * - woods: every land-cover forest cell filled on a jittered grid about SPACING m apart; whole stands of a few hundred
 *   metres are spruce plantations or beech woods (the Rhön's, SPRUCE_SHARE spruce), and a wood's edge (within EDGE m
 *   of open ground) is lower, ragged, mostly broadleaved;
 * - tree lines: oaks and beeches along a share of the tracks and minor roads (a stretch planted or not, by place),
 *   every 9 to 14 m a few metres off the way; along the streams' banks, closer; along a share of the fields' edges;
 * - the map's single trees where they stand;
 * - never on a road or in water, nor in a house's yard (FROM_HOUSES; the patch's distance fields, edges.ts).
 *
 * Each tree: its place and ground height, its scale, its turn and its variant (VARIANTS). Drawn from the caller's
 * seeded `rnd` (fields.ts `seeded`): the same trees every bake. Pure.
 *
 * @module
 */

/** The tree files (assets/trees), in the order a tree's variant indexes them. */
export const VARIANTS = ['spruce_a', 'spruce_b', 'beech_a', 'beech_b', 'oak_a', 'oak_b', 'apple_a'] as const;
/** The woods' spacing and how deep their edge is, m. */
const SPACING = 6, EDGE = 9;
/** How far a tree stands from a house's walls, m: a wood's (its crown clear of the yard: the lead's finding on step 5,
 * woods standing in yards where the land cover calls a built place wood), and a lone or lined tree's. */
const FROM_HOUSES = { wood: 11, single: 6, fruit: 4 } as const;
/** The share of a wood's inside that stands in spruce plantations (the Rhön's hill woods are largely spruce and beech
 * in blocks; the land cover gives no forest type, so the stands are drawn by place). */
const SPRUCE_SHARE = 0.6;

/** A tree: x, y (the area's frame), z (the ground), scale, turn (radians) and variant. */
export interface Tree { x: number; y: number; z: number; scale: number; turn: number; variant: number }

/** What the placing reads: the grid and its forest cells, the ground, the clearances, the ways and banks to line. */
export interface TreeInputs {
  n: number; step: number; x0: number; y0: number;
  isForest: (c: number) => boolean;
  heightAt: (x: number, y: number) => number;
  /** Whether a tree may stand at (x, y): off the roads and water, and at least `fromHouses` m from a house's walls. */
  isClear: (x: number, y: number, fromHouses: number) => boolean;
  /** Lines to plant along: points (x, y, z triples), how far off them, how far apart, the share planted. */
  lines: { pts: readonly number[]; offset: number; every: [number, number]; share: number; broadleaf: boolean }[];
  /** The map's own single trees: x, y, conifer or not. */
  single: { x: number; y: number; conifer: boolean }[];
  /** The gardens' fruit trees (plots.ts): x, y; 3D MODELS' apple tree (variant 6), 4 m from a house's walls. */
  fruit?: { x: number; y: number }[];
}

/** A smooth value from 0 to 1 at (x, y) on a lattice of `cell` m: which stand, which stretch. */
function patchNoise(x: number, y: number, cell: number, salt: number): number {
  const h = (i: number, j: number) => { const s = Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453; return s - Math.floor(s); };
  const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return (h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv;
}

/** How far either side of a stand's border its spruce and beech mix, in the stand noise's units (about 60 m). */
const BLEND = 0.12;

/** A position's own value from 0 to 1, the same every time (no draw from the seeded stream, so no other tree moves). */
function hashAt(x: number, y: number, salt: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * A wood's inner tree's variant with its stand's border blended (in the strike video game; the owner, 2026-12-04: spruce
 * and beech met on a sharp line, the stands' outlines drawn round in the woods): within BLEND of the border, wobbled by
 * a finer noise, a spruce or a beech by a chance that runs from one stand's to the other's. Only spruce (0, 1) and
 * beech (2, 3) trade places; the oaks, and every tree's place, size and turn, stay. The area's woods do the same as a
 * world builds (src/render/trees/stands.ts, the same rule: tests/render/trees.test.ts holds them together), and
 * tools/bake/blendStands.ts applies it to baked patches.
 */
export function blendStands(x: number, y: number, variant: number): number {
  if (variant > 3) return variant;
  const d = patchNoise(x, y, 260, 1) - SPRUCE_SHARE + (patchNoise(x, y, 70, 9) - 0.5) * BLEND;
  if (Math.abs(d) >= BLEND) return variant;
  const isSpruce = hashAt(x, y, 1) < 0.5 - d / (2 * BLEND), pair = hashAt(x, y, 2) < 0.5 ? 0 : 1;
  if (isSpruce === variant < 2) return variant;
  return isSpruce ? pair : 2 + pair;
}

/** The patch's trees (the module comment). */
export function placeTrees(t: TreeInputs, rnd: () => number): Tree[] {
  const out: Tree[] = [];
  const adder = (fromHouses: number) => (x: number, y: number, variant: number, scale: number) => {
    if (t.isClear(x, y, fromHouses)) out.push({ x, y, z: t.heightAt(x, y), scale, turn: rnd() * Math.PI * 2, variant });
  };
  fillWoods(t, rnd, adder(FROM_HOUSES.wood));
  const add = adder(FROM_HOUSES.single);
  for (const l of t.lines) lineTrees(l, rnd, add);
  for (const s of t.single) add(s.x, s.y, s.conifer ? (rnd() < 0.5 ? 0 : 1) : 4 + (rnd() < 0.5 ? 0 : 1), 0.8 + rnd() * 0.35);
  const garden = adder(FROM_HOUSES.fruit);
  for (const f of t.fruit ?? []) garden(f.x, f.y, 6, 0.85 + rnd() * 0.3);
  return out;
}

/** The woods filled: a jittered grid over the forest cells, spruce or beech by stand, the edge lower and broadleaved. */
function fillWoods(t: TreeInputs, rnd: () => number, add: (x: number, y: number, v: number, s: number) => void): void {
  const size = (t.n - 1) * t.step, edgeCells = Math.ceil(EDGE / t.step);
  const forestAt = (x: number, y: number) => {
    const i = Math.round((x - t.x0) / t.step), j = Math.round((y - t.y0) / t.step);
    return i >= 0 && j >= 0 && i < t.n && j < t.n && t.isForest(j * t.n + i);
  };
  for (let y = t.y0; y < t.y0 + size; y += SPACING) for (let x = t.x0; x < t.x0 + size; x += SPACING) {
    const px = x + (rnd() - 0.5) * SPACING * 0.8, py = y + (rnd() - 0.5) * SPACING * 0.8;
    if (!forestAt(px, py)) continue;
    let isEdge = false;
    for (let k = 0; k < 8 && !isEdge; k++) { const a = (k / 8) * Math.PI * 2; isEdge = !forestAt(px + Math.cos(a) * edgeCells * t.step, py + Math.sin(a) * edgeCells * t.step); }
    const isSpruce = patchNoise(px, py, 260, 1) < SPRUCE_SHARE && (!isEdge || rnd() < 0.35);
    if (isEdge && rnd() < 0.3) continue;
    const variant = isSpruce ? (rnd() < 0.5 ? 0 : 1) : rnd() < 0.75 ? 2 + (rnd() < 0.5 ? 0 : 1) : 4 + (rnd() < 0.5 ? 0 : 1);
    add(px, py, isEdge ? variant : blendStands(px, py, variant), isEdge ? 0.6 + rnd() * 0.3 : 0.85 + rnd() * 0.3);
  }
}

/** Trees along line `l`: a stretch planted or not by place (its share), each tree a random spacing on, off to one side. */
function lineTrees(l: TreeInputs['lines'][number], rnd: () => number, add: (x: number, y: number, v: number, s: number) => void): void {
  let carry = l.every[0] * rnd();
  for (let k = 3; k < l.pts.length; k += 3) {
    const ax = l.pts[k - 3]!, ay = l.pts[k - 2]!, bx = l.pts[k]!, by = l.pts[k + 1]!, len = Math.hypot(bx - ax, by - ay);
    if (len === 0) continue;
    const nx = -(by - ay) / len, ny = (bx - ax) / len;
    // `carry`: how far into this segment the next tree stands (the spacing runs on over the line's points).
    let d = carry;
    for (; d < len; d += l.every[0] + rnd() * (l.every[1] - l.every[0])) {
      const x = ax + ((bx - ax) * d) / len, y = ay + ((by - ay) * d) / len;
      if (patchNoise(x, y, 120, 3) > l.share) continue;
      const side = patchNoise(x, y, 300, 5) < 0.5 ? 1 : -1, off = l.offset + rnd() * 1.5;
      const variant = l.broadleaf ? 4 + (rnd() < 0.5 ? 0 : 1) - (rnd() < 0.25 ? 2 : 0) : 2 + (rnd() < 0.5 ? 0 : 1);
      add(x + nx * off * side, y + ny * off * side, variant, 0.7 + rnd() * 0.45);
    }
    carry = d - len;
  }
}
