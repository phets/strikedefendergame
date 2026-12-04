/**
 * In the strike video game: the woods' spruce and beech stands with their borders blended (the owner, 2026-12-04:
 * spruce and beech met on a sharp line, the stands' outlines drawn round in the woods). Applied as a world builds
 * (areaForest.ts) to the area's woods and to the baked patches' trees alike, so the bake's files stay as baked. Pure.
 *
 * @module
 */

/** The share of a wood's inside in spruce stands (the stand noise below it), as both placers draw them. */
const SPRUCE_SHARE = 0.6;
/**
 * How far either side of a stand's border its spruce and beech mix, m (roughly: the stand noise runs about 0.002 a
 * metre). The one knob: 0 is a sharp border; past about 150 the stands themselves wash out.
 */
const BORDER_M = 110;
/** BORDER_M in the stand noise's units. */
const BLEND = BORDER_M * 0.002;

/** A smooth value from 0 to 1 at (x, y) on a lattice of `cell` m (the placers' own). */
function patchNoise(x: number, y: number, cell: number, salt: number): number {
  const h = (i: number, j: number) => { const s = Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453; return s - Math.floor(s); };
  const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return (h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv;
}

/** A position's own value from 0 to 1, the same every time (no draw from a seeded stream, so no other tree moves). */
function hashAt(x: number, y: number, salt: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * A wood tree's variant with its stand's border blended: within BLEND of the border, wobbled by a finer noise, a
 * spruce or a beech by a chance that runs from one stand's to the other's. Only spruce (0, 1) and beech (2, 3) trade
 * places; the oaks, and every tree's place, size and turn, stay.
 */
export function blendStands(x: number, y: number, variant: number): number {
  if (variant > 3) return variant;
  const d = patchNoise(x, y, 260, 1) - SPRUCE_SHARE + (patchNoise(x, y, 70, 9) - 0.5) * BLEND;
  if (Math.abs(d) >= BLEND) return variant;
  const isSpruce = hashAt(x, y, 1) < 0.5 - d / (2 * BLEND), pair = hashAt(x, y, 2) < 0.5 ? 0 : 1;
  if (isSpruce === variant < 2) return variant;
  return isSpruce ? pair : 2 + pair;
}
