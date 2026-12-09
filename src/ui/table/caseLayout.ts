/**
 * The sunken display case's measures (a video game's chapter screen; the owner's pick "the sunken display case v5",
 * 2026-12-09): a dark-walnut case let into the table under the map, leaning back so its glass faces the overview's
 * camera, its nearest edge flush with the table top. From left to right: the chapter card's section, then a
 * compartment per unit type, a label beam above them. Pure numbers (displayCase.ts builds it, room.ts cuts the table
 * for it, tableShots.ts frames it).
 *
 * @module
 */

/** The case's wood, m: its walls' thickness, its back's, the label beam's height (above the compartments) and a
 * compartment's inside height; how far short of the overview's 60 degrees it leans back, rad. */
export const CASE = { wall: 0.012, back: 0.03, beam: 0.078, inside: 0.36, tip: Math.PI / 180 } as const;

/** The chapter card's section at the case's left end: its width, m. */
export const CASE_CARD_M = 0.42;

/** How far the case's nearest edge lies in front of the shelf's middle (tableShelf.ts SHELF.z), m. */
export const CASE_FRONT_M = 0.26;

/** A case's measures, m and rad: its width, height (up its face) and depth (front to back, square to its face); its
 * lean back from upright; a compartment's width; how far its footprint reaches back over the table from its nearest
 * edge, and how high its far edge stands over the table top. */
export interface CaseSize { w: number; h: number; d: number; lean: number; pitch: number; reach: number; rise: number }

/** The case for `n` unit types over a mat `matW` m wide (tableShelf.ts matWidth): as wide as the mat less a margin,
 * its depth such that its back's top edge lies level with its face's. */
export function caseSize(n: number, matW: number): CaseSize {
  const h = CASE.wall + CASE.inside + CASE.beam, lean = Math.PI / 3 - CASE.tip, d = h / Math.tan(lean);
  const pitch = (matW - CASE_CARD_M - 0.03) / Math.max(1, n);
  return { w: CASE_CARD_M + n * pitch + CASE.wall, h, d, lean, pitch, reach: h * Math.sin(lean) + d * Math.cos(lean), rise: h * Math.cos(lean) };
}

/** Compartment `k`'s middle along the case (x, m from the case's middle). */
export const bayX = (s: CaseSize, k: number): number => -s.w / 2 + CASE_CARD_M + s.pitch * (k + 0.5);

/** A point of the case's own frame (`y` up its face from its nearest edge, `z` out of its face) in the table's: how far
 * above the table top (`up`) and how far toward the viewer from the case's nearest edge (`out`), m. */
export function caseToTable(s: CaseSize, y: number, z: number): { up: number; out: number } {
  return { up: y * Math.cos(s.lean) + z * Math.sin(s.lean), out: z * Math.cos(s.lean) - y * Math.sin(s.lean) };
}

/** The hole the table top is cut with for a case whose nearest edge lies at `frontZ`: the case's footprint less
 * `inset` m all round (so the top's edge lies under the case's walls, no gap seen), in the table's frame. */
export function caseHole(s: CaseSize, frontZ: number, inset = 0.001): { x0: number; x1: number; z0: number; z1: number } {
  return { x0: -s.w / 2 + inset, x1: s.w / 2 - inset, z0: frontZ - s.reach + inset, z1: frontZ - inset };
}
