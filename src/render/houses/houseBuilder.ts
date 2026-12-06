/**
 * @module
 * What a building's parts share as they are built (houseShapes.ts, houseWalls.ts, houseRoofs.ts): the measures every
 * part keeps to, the growing vertex lists every polygon is written to, and the context of the building being built.
 */

import { GrowArray } from '../growArray';
import type { HeightFn } from '../types';
import type { Look } from './houseLooks';
import type { Footprint, Opening, Strip, WallFoot } from './houseTypes';

/** The plinth's height, a storey's, the skirt below the ground, m. */
export const PLINTH = 0.6, STOREY = 3, SKIRT = 0.8;
/** The overhangs: at the eaves and the gables, m. */
export const EAVES_OUT = 0.5, GABLE_OUT = 0.3;

/** The growing vertex lists. */
export class Builder {
  // (Typed and growing, not plain arrays: GrowArray's note.)
  pos = new GrowArray(Float32Array); nrm = new GrowArray(Float32Array); tan = new GrowArray(Float32Array); rect = new GrowArray(Float32Array); tile = new GrowArray(Float32Array);
  tint = new GrowArray(Float32Array); info = new GrowArray(Float32Array); size = new GrowArray(Float32Array); index = new GrowArray(Uint32Array);
  /** The house being built: its tint for the strip, wear, the ground under it, its walls' top and its roof's highest
   * point so far. */
  house = { wear: 0.5, base: 0, wallTop: 3, tints: new Map<string, number[]>(), offset: 0, n: 0, top: -Infinity };
  feet: WallFoot[] = [];
  /** While above 0, polygons are left out (the far level's dropped detail: made, so the seeded draws match the near
   * level's, but not drawn). */
  muted = 0;
  /** A planar polygon (convex, a fan from its first point) of points (x, y, z: the area's frame, z up), with its
   * outward normal and the direction along its strip, mapped on `strip` (`s` and `h`: each point's metres along and
   * up the strip, offset by the strip's start). */
  poly(points: number[][], normal: number[], along: number[], strip: Strip | Opening, sh: number[][], isRoof: boolean, isOpening = false): void {
    if (this.muted > 0) {
      // (A muted roof still counts to the house's highest point: both levels report one house.)
      if (isRoof) for (const p of points) this.house.top = Math.max(this.house.top, p[2]!);
      return;
    }
    const base = this.pos.length / 3, tint = this.house.tints.get(strip.name) ?? [1, 1, 1];
    const tw = 'tileWidthMetres' in strip ? strip.tileWidthMetres : strip.widthMetres, hm = strip.heightMetres;
    points.forEach((p, k) => {
      this.pos.push3(p[0]!, p[2]!, -p[1]!);
      this.nrm.push3(normal[0]!, normal[2]!, -normal[1]!);
      this.tan.push3(along[0]!, along[2]!, -along[1]!);
      this.rect.push4(strip.u0, strip.u1, strip.v0, strip.v1);
      // An opening's picture fills its quad once (just inside 0..1, so the shader's wrap never folds its edge back).
      this.tile.push2(isOpening ? 0.0005 + sh[k]![0]! * 0.999 : (sh[k]![0]! + this.house.offset) / tw, isOpening ? 0.0005 + sh[k]![1]! * 0.999 : sh[k]![1]! / hm);
      this.tint.push4(tint[0]!, tint[1]!, tint[2]!, this.house.n);
      this.info.push4(this.house.wear, isRoof ? 1 : 0, p[2]! - this.house.base, this.house.wallTop);
      if (isRoof && p[2]! > this.house.top) this.house.top = p[2]!;
      // An opening's size, m (its room behind the glass, windowRooms.ts); none for a strip.
      this.size.push2(isOpening ? tw : 0, isOpening ? hm : 0);
    });
    for (let k = 1; k < points.length - 1; k++) this.index.push3(base, base + k, base + k + 1);
  }
}

/** What a building's parts share. */
export interface Ctx {
  B: Builder; look: Look; wall: Strip; roof: Strip; plinth: Strip; terrace: Strip; opening: (n: string) => Opening; random: () => number; f: Footprint; strip: (n: string) => Strip; flues?: number;
  /** The highest ground under the outline, the storeys, and the worst roof edge and roof-over-wall so far. */
  high: number; storeys: number; worst: { edge: number; ratio: number; forms: string[]; dormerOverRidge: number };
  /** The drawn ground, where the drawing has it (the plinth steps with it); the distance to the nearest road's edge
   * (the street side, for dormers and cross gables). */
  groundAt?: HeightFn;
  roadAt?: (x: number, y: number) => number;
  /** Whether a point is inside another building; how many boxes the outline came out as. */
  others?: (x: number, y: number) => boolean;
  parts?: number;
  /** The far level (HouseLevel). */
  far?: boolean;
}

/** Runs `make` with its polygons left out on the far level (its draws still made). */
export function nearOnly<T>(c: Ctx, make: () => T): T {
  if (c.far) c.B.muted++;
  try { return make(); } finally { if (c.far) c.B.muted--; }
}
