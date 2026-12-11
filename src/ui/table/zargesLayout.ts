/**
 * The Zarges case's measures (a video game's chapter screen; the owner's case, 2026-12-11): pure numbers. The sand map
 * fits the lid; the lid opens flat behind the hinge (it rests on its runners), the base before it holds the grey foam:
 * a row of DYMO labels along the hinge, a cut-out per unit type under each, and at the row's left end the money's and
 * the chapter's stars' DYMO strips. All m, the room's frame: x across, y up from the table's top, z toward the viewer.
 *
 * @module
 */

/** The modelled case's file (3D Models': assets/props/zarges, packed; none: the stand-in built in code). */
export const ZARGES_FILE: string | undefined = Object.values(import.meta.glob<string>('../../../packed/props/zarges.glb', { query: '?url', import: 'default', eager: true }))[0];

/** The case's even scale over its real size (0.80 × 0.60 m, base 0.30, lid 0.08: assets/props/zarges/README.md): the
 * sand map is the size reference, there is none other in the frame. */
const SCALE = 3.575;

/** The case: its scale, outer width and each half's depth, the walls, the base's and the lid's heights, the lid's
 * runners, the foam's top under the base's rim, m (the real case's times SCALE). */
export const ZARGES = { scale: SCALE, w: 0.8 * SCALE, d: 0.6 * SCALE, wall: 0.01 * SCALE, baseH: 0.3 * SCALE, lidH: 0.08 * SCALE, runnerH: 0.02 * SCALE, foamDrop: 0.03 } as const;

/** The foam's row: its gap from the hinge's wall, the labels' height, the gap under them, the cut-outs' depth (z) and
 * their share of the pitch (x); the strips' column at the left end (its width, its gap to the first cut-out). */
const ROW = { fromHinge: 0.05, labelH: 0.056, labelGap: 0.02, pocketD: 0.27, pocketShare: 0.86, stripW: 0.3, stripGap: 0.05, side: 0.05 } as const;

/** A unit's place in the foam: the cut-out's middle (x, z) and size (w, d); its label's middle (x, z) and size. */
export interface Pocket { x: number; z: number; w: number; d: number; label: { x: number; z: number; w: number; h: number } }

/** The case's layout. */
export interface ZargesLayout {
  /** The hinge's line: its height over the table's top and its z. */
  hingeY: number; hingeZ: number;
  /** The lid's middle when open (z: the map's), the base's middle (z). */
  lidZ: number; baseZ: number;
  /** The inside of a half (x, z sizes). */
  innerW: number; innerD: number;
  /** The foam's top over the table's top. */
  foamY: number;
  /** Each unit's cut-out and label, left to right. */
  pockets: Pocket[];
  /** The money's and the stars' strips: each one's middle (x, z) and size. */
  money: { x: number; z: number; w: number; h: number }; stars: { x: number; z: number; w: number; h: number };
  /** The row's top and foot (z): the labels' top, the cut-outs' foot. */
  rowTop: number; rowFoot: number;
}

/** The layout of a case holding `units` unit types, its map's middle at `mapZ` (the lid's). */
export function zargesLayout(units: number, mapZ: number): ZargesLayout {
  const { w, d, wall, baseH, foamDrop } = ZARGES, innerW = w - 2 * wall, innerD = d - 2 * wall;
  const hingeZ = mapZ + d / 2, baseZ = hingeZ + d / 2;
  const labelZ = hingeZ + wall + ROW.fromHinge + ROW.labelH / 2, pocketZ = labelZ + ROW.labelH / 2 + ROW.labelGap + ROW.pocketD / 2;
  const left = -innerW / 2 + ROW.side, x0 = left + ROW.stripW + ROW.stripGap, x1 = innerW / 2 - ROW.side, pitch = (x1 - x0) / Math.max(1, units);
  const pockets = Array.from({ length: units }, (_, k): Pocket => {
    const x = x0 + pitch * (k + 0.5), pw = pitch * ROW.pocketShare;
    return { x, z: pocketZ, w: pw, d: ROW.pocketD, label: { x, z: labelZ, w: pw * 0.92, h: ROW.labelH } };
  });
  const sx = left + ROW.stripW / 2;
  return {
    hingeY: baseH, hingeZ, lidZ: mapZ, baseZ, innerW, innerD, foamY: baseH - foamDrop, pockets,
    money: { x: sx, z: labelZ, w: ROW.stripW, h: ROW.labelH }, stars: { x: sx, z: labelZ + ROW.labelH + 0.03, w: ROW.stripW, h: ROW.labelH },
    rowTop: labelZ - ROW.labelH / 2, rowFoot: pocketZ + ROW.pocketD / 2,
  };
}
