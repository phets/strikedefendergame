/**
 * The houses' shapes (the look trial's step 6): every building of the map drawn from its real outline with the 3D
 * MODELS expert's trim sheet (assets/houses/trim.json, version 2). Pure: footprints in, one merged set of vertices out
 * (houseMaterial.ts draws them).
 *
 * The map gives an outline, the ground's height under it and a height to its top; no use or roof. So:
 *
 * - **What it is**, by its area, as trim.json's `looks` say for an untagged building: a shed (under 25 m²), a garage
 *   (to 60 m²), a house (to 400 m²), a barn (larger).
 * - **Its body:** an outline nearly a rectangle (FILL of its oriented box) is built on that box, so its roof is a true
 *   gable; another keeps its own outline, walls straight up, under a flat felt roof (the first form: an L-shaped farm
 *   house deserves its own roofs, a later round).
 * - **Its roof**, across the box's short side: a gable at the house's pitch (45°, barns 35°) with the ridge along the
 *   long side, a pent for a shed, flat for a garage; eaves and gables overhang; a ridge cap; a fascia under each eave.
 * - **Its walls:** a stone plinth to PLINTH m (and a skirt below the ground on a slope), then the look's wall strip
 *   storey by storey (STOREY m), windows on every storey of every wall long enough, the door on the longest wall.
 * - **Its paint:** each house's own wall and roof strip from the look, its tint from trim.json's palettes by their
 *   weights (in linear light, albedo × tint / baseMean), its wear (how weathered, 0.4 to 0.8 for most).
 *
 * Every vertex carries what the shader needs to tile its strip inside the sheet's rectangle (houseMaterial.ts): the
 * rectangle, its place in tiles across and up, the house's tint, wear and seed, whether it is roof, its height over the
 * ground and its wall's top.
 *
 * @module
 */

import { dormer, hippedRoof, roofWindow } from './roofForms';
import { type DormerPlan, ridgeTurns, roofPlan, sidesOf } from './roofRules';
import { drain, type Pieces } from '../look/paced';
import { GrowArray } from '../growArray';

/** A strip of the trim sheet (trim.json `strips`). */
export interface Strip { name: string; u0: number; u1: number; v0: number; v1: number; heightMetres: number; tileWidthMetres: number; tintable: boolean }
/** An opening of the trim sheet (trim.json `openings`). */
export interface Opening { name: string; u0: number; u1: number; v0: number; v1: number; widthMetres: number; heightMetres: number }
/** A strip's tints (trim.json `tints`). */
export interface Tints { baseMean: number[]; palette: number[][] | string; weights?: number[] }
/** What the shapes read of trim.json. */
export interface Trim { strips: Strip[]; openings: Opening[]; tints: Record<string, Tints | string> }

/** A building of the map: its outline (x, y pairs, the area's frame), the ground's height under it and its top (the
 * map's, on the old game's terrain); and, where the drawing has it, the drawn ground's lowest and highest under its
 * outline (the walls stand on these, not on the map's base: the patch's ground stood a metre or more above it under 797
 * of the patch's 1,236 houses, and sank them), and whether it is in the old town. */
export interface Footprint { ring: ArrayLike<number>; base: number; top: number; ground?: { min: number; max: number }; oldTown?: boolean; index?: number }

/** A wall's foot: its ends (the area's frame), the drawn ground at each, its outward direction, whether it faces a
 * street (a road's edge within STREET_FOOT m), its door's place along it and its sill's height (when it has one), the
 * building's look, quarter and number. */
export interface WallFoot { a: [number, number]; b: [number, number]; ground: [number, number]; out: [number, number]; street: boolean; door: { s: number; z: number } | null; look: string; oldTown: boolean; house: number }

/** What a building came out as, for the rules' test: its look, storeys, the roof's lowest edge over the highest ground
 * under it, m, and the roof's height over the walls' (both the worst of its wings). */
export interface Built { look: string; storeys: number; edge: number; roofOverWall: number; oldTown: boolean;
  /** Its footprint's place in the list given, and its roof's highest point as drawn (three's y, m: the ridge, or a
   * flat roof's top), for what stands on it (the paratroopers' kit: paraDrop.ts). */
  n: number; top: number;
  /** The roof rules that gave its roofs (roofRules.ts), and its dormers' highest ridge over the main ridge, m. */
  forms: string[]; dormerOverRidge: number;
  /** Its walls' and roof's strips (trim.json names) and their tints (linear ratios): its look, for what stands in its
   * place when it falls (src/render/destruction/collapse.ts). */
  paint: HousePaint }

/** A house's walls and roof as drawn: their strips (trim.json names) and tints (linear ratios to the strips' own). */
export interface HousePaint { wall: string; roof: string; wallTint: number[]; roofTint: number[] }

/** The merged shapes: per vertex position (three's axes), normal, tangent (along the strip), the strip's rectangle
 * (u0, u1, v0, v1), its place in tiles (across, up), the tint (linear ratio) and its house (its place in the footprints:
 * the village hides a house by it; in the tint's fourth number, as the mesh's vertex buffers are all used), and info (wear, isRoof, height over the
 * ground, the wall's top over the ground); indices; and the chimneys' places (x, y, z, turn, kind, house). */
export interface Shapes {
  position: Float32Array; normal: Float32Array; tangent: Float32Array; rect: Float32Array; tile: Float32Array;
  tint: Float32Array; info: Float32Array;
  /** Per vertex, an opening's width and height, m (0, 0 off the openings). */
  size: Float32Array; index: Uint32Array; chimneys: number[]; counts: Record<string, number>; built: Built[];
  /** Every wall's foot, for the wall-foot layer (wallFoot.ts). */
  feet: WallFoot[];
}

/** How nearly rectangular an outline must be (its area over its oriented box's) to be built on that box. */
const FILL = 0.82;
/** The plinth's height, a storey's, the skirt below the ground, m. */
const PLINTH = 0.6, STOREY = 3, SKIRT = 0.8;
/** The overhangs: at the eaves and the gables, m. */
const EAVES_OUT = 0.5, GABLE_OUT = 0.3;
/** A building of a garage's area taller than this, m, is a small house. */
const SMALL_HOUSE = 4.5;
/** The footprints made between two yields of the pieces (a few milliseconds' work). */
const HOUSES_PIECE = 4;
/** How high a shed's or garage's walls stand, m (the map's top for them is often a house's guess). */
const LOW_WALLS = { shed: 2.6, garage: 2.8 } as const;
/** A storey's height to the eaves, m (a floor and its ceiling), and the roof's height at most over the walls' (the lead's
 * rule after the owner's question, "roofs all the way to the ground"). */
const STOREY_EAVES = 2.9, ROOF_OVER_WALL = 1.5;
/** The widest a house's pitch may be on a wide outline: 35° from 14 m across, 28° from 20 m. */
const WIDE = [{ from: 20, pitch: 28 }, { from: 14, pitch: 35 }] as const;
/** The plinth's band over the ground beside the wall, m (stepping with it): the trim sheet's plinths are 0.8 m, damp and
 * splash at their foot. */
const PLINTH_BAND = 0.8;
/** The plinths (trim sheet v3) by quarter: dressed stone in the old town, render or a tar band in the newer streets,
 * stone or render under barns; the seed between them. */
const PLINTHS = { old: ['plinth_stone', 'plinth_stone', 'plinth_render'], new: ['plinth_render', 'plinth_render', 'plinth_tar', 'plinth_stone'], barn: ['plinth_stone', 'plinth_render'] } as const;

/** A building's plinth strip. */
function plinthOf(look: string, oldTown: boolean, rnd: () => number): string {
  return pick(look === 'barn' ? PLINTHS.barn : oldTown ? PLINTHS.old : PLINTHS.new, rnd);
}
/** How far an opening stands off its wall, m. */
const OFF_WALL = 0.03;

/** A look: its wall and roof strips, its roof's form and pitch, its openings, whether it has a plinth and chimneys. */
interface Look { name: string; walls: string[]; roofs: string[]; form: 'gable' | 'pent' | 'flat'; pitch: number; windows: string[]; door: string; plinth: boolean; chimneys: number }

/** The looks by area (trim.json `looks`, for untagged buildings), with the walls of Geisa's side (plaster, half-timber
 * and the GDR's grey render). */
const LOOKS: { below: number; look: Look }[] = [
  { below: 25, look: { name: 'shed', walls: ['wall_planks_rough', 'wall_corrugated'], roofs: ['roof_corrugated', 'roof_felt'], form: 'pent', pitch: 10, windows: ['window_stable'], door: 'door_shed', plinth: false, chimneys: 0 } },
  { below: 60, look: { name: 'garage', walls: ['wall_concrete_block', 'wall_roughcast_grey'], roofs: ['roof_felt'], form: 'pent', pitch: 5, windows: [], door: 'door_garage_metal', plinth: false, chimneys: 0 } },
  { below: 400, look: { name: 'house', walls: ['wall_plaster', 'wall_plaster', 'wall_halftimber', 'wall_roughcast_grey'], roofs: ['roof_clay', 'roof_clay', 'roof_slate'], form: 'gable', pitch: 45, windows: ['window_shutters', 'window_wide', 'window_shutters'], door: 'door_front', plinth: true, chimneys: 2 } },
  { below: Infinity, look: { name: 'barn', walls: ['wall_barn_boards', 'wall_concrete_block'], roofs: ['roof_clay', 'roof_corrugated'], form: 'gable', pitch: 35, windows: ['vent_barn', 'window_stable'], door: 'door_barn', plinth: true, chimneys: 0 } },
];

/** A seeded generator (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** An outline's area (positive) and whether it runs anticlockwise. */
export function ringArea(r: ArrayLike<number>): { area: number; ccw: boolean } {
  let a = 0;
  for (let k = 0, m = r.length / 2, p = m - 1; k < m; p = k++) a += r[2 * p]! * r[2 * k + 1]! - r[2 * k]! * r[2 * p + 1]!;
  return { area: Math.abs(a / 2), ccw: a > 0 };
}

/** An outline's oriented box (the least area over its edges' directions): its middle, long axis, length and width,
 * and how much of it the outline fills. */
export function orientedBox(r: ArrayLike<number>): { cx: number; cy: number; ux: number; uy: number; length: number; width: number; fill: number } {
  const m = r.length / 2;
  let best = { area: Infinity, cx: 0, cy: 0, ux: 1, uy: 0, length: 0, width: 0 };
  for (let k = 0; k < m; k++) {
    const dx = r[2 * ((k + 1) % m)]! - r[2 * k]!, dy = r[2 * ((k + 1) % m) + 1]! - r[2 * k + 1]!, d = Math.hypot(dx, dy);
    if (d < 1e-6) continue;
    const ux = dx / d, uy = dy / d;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let j = 0; j < m; j++) { const a = r[2 * j]! * ux + r[2 * j + 1]! * uy, b = -r[2 * j]! * uy + r[2 * j + 1]! * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const area = (a1 - a0) * (b1 - b0);
    if (area < best.area) {
      const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2, long = a1 - a0 >= b1 - b0;
      best = { area, cx: ca * ux - cb * uy, cy: ca * uy + cb * ux, ux: long ? ux : -uy, uy: long ? uy : ux, length: Math.max(a1 - a0, b1 - b0), width: Math.min(a1 - a0, b1 - b0) };
    }
  }
  return { cx: best.cx, cy: best.cy, ux: best.ux, uy: best.uy, length: best.length, width: best.width, fill: ringArea(r).area / Math.max(best.area, 1e-6) };
}

/** sRGB (0–255) to linear light. */
const linear = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };

/** The growing vertex lists. */
class Builder {
  // (Typed and growing, not plain arrays: GrowArray's note.)
  pos = new GrowArray(Float32Array); nrm = new GrowArray(Float32Array); tan = new GrowArray(Float32Array); rect = new GrowArray(Float32Array); tile = new GrowArray(Float32Array);
  tint = new GrowArray(Float32Array); info = new GrowArray(Float32Array); size = new GrowArray(Float32Array); idx = new GrowArray(Uint32Array);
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
    for (let k = 1; k < points.length - 1; k++) this.idx.push3(base, base + k, base + k + 1);
  }
}

/** Picks one of `list` with `rnd`. */
const pick = <T>(list: readonly T[], rnd: () => number): T => list[Math.floor(rnd() * list.length)]!;

/** A strip's tint for one house: its palette's colour by weight, as a linear ratio to its base (1 where untintable). */
function tintOf(trim: Trim, name: string, rnd: () => number): number[] {
  const t = trim.tints[name];
  if (!t || typeof t === 'string' || typeof t.palette === 'string') return [1, 1, 1];
  const w = t.weights ?? t.palette.map(() => 1), sum = w.reduce((a, b) => a + b, 0);
  let r = rnd() * sum, i = 0;
  while (i < w.length - 1 && r >= w[i]!) { r -= w[i]!; i++; }
  const c = t.palette[i]!;
  return [0, 1, 2].map(k => linear(c[k]!) / linear(t.baseMean[k]!));
}

/** The houses' levels: `near`, every detail; `far` (the LOD plan's far level, about a quarter of the triangles, for a
 * house under FAR_LEVEL_PX.houses on the screen, src/render/farForced.ts), the same walls, roofs, overhangs and fascias, built from the same
 * seeded draws so nothing moves between the two, without the openings, the plinth's bands, the verges, the ridge caps,
 * the dormers and roof windows; each wall one quad from the skirt to the eaves. */
export type HouseLevel = 'near' | 'far';

/** The shapes of every footprint in `list` (the module comment). */
export function houseShapes(list: readonly Footprint[], trim: Trim, seed = 1985, groundAt?: (x: number, y: number) => number, roadAt?: (x: number, y: number) => number, level: HouseLevel = 'near'): Shapes {
  return drain(houseShapesInPieces(list, trim, seed, groundAt, roadAt, level));
}

/** `houseShapes` in pieces (src/render/look/paced.ts): a yield every HOUSES_PIECE footprints, so the sand table's
 * frames go on while a world builds behind them. The same shapes. */
export function* houseShapesInPieces(list: readonly Footprint[], trim: Trim, seed = 1985, groundAt?: (x: number, y: number) => number, roadAt?: (x: number, y: number) => number, level: HouseLevel = 'near'): Pieces<Shapes> {
  const B = new Builder(), chimneys: number[] = [], counts: Record<string, number> = {}, built: Built[] = [], inside = othersIndex(list);
  const strip = (name: string) => trim.strips.find(s => s.name === name) ?? trim.strips[0]!;
  const opening = (name: string) => trim.openings.find(o => o.name === name)!;
  for (let n = 0; n < list.length; n++) {
    if (n % HOUSES_PIECE === HOUSES_PIECE - 1) yield;
    const given = list[n]!;
    // On the drawn ground: the walls from its lowest under the outline, the map's height kept over it.
    const f: Footprint = given.ground ? { ...given, base: given.ground.min, top: given.ground.min + (given.top - given.base) } : given;
    const rnd = seeded(seed * 7919 + n), { area } = ringArea(f.ring);
    if (area < 4) continue;
    // By area, as trim.json's looks say; but a building of a garage's area as tall as a house is a small house (the
    // first pictures had such cottages as tall grey boxes).
    const byArea = LOOKS.find(l => area < l.below)!.look, box = orientedBox(f.ring);
    const look = byArea.name === 'garage' && f.top - f.base > SMALL_HOUSE ? LOOKS[2]!.look : byArea;
    const wall = pick(look.walls, rnd), roof = pick(look.roofs, rnd);
    // (Every house worn, none fresh: 0.55 to 0.95, the village study's B.)
    B.house.wear = 0.55 + rnd() * 0.4;
    // Each house starts its strips at its own place along them, so no two show the same patches and stains (the lead on
    // step 6: the same cloud-shaped blotches on every house).
    B.house.offset = rnd() * 30;
    B.house.base = f.base;
    B.house.n = n;
    B.house.top = -Infinity;
    B.house.tints = new Map([[wall, tintOf(trim, wall, rnd)], [roof, tintOf(trim, roof, rnd)]]);
    B.house.tints.set('roof_ridge', B.house.tints.get(roof)!);
    const rect = box.fill >= FILL;
    const kind = look.name + (rect ? '' : wings(f.ring, box) ? '_wings' : '_outline');
    counts[kind] = (counts[kind] ?? 0) + 1;
    const high = f.ground?.max ?? f.base;
    // Storeys: the old town's houses two; elsewhere two where the map's height says so (7 m and more), else one.
    const storeys = look.name === 'house' ? (f.oldTown || f.top - f.base >= 7 ? 2 : 1) : 1;
    const ctx: Ctx = { B, look, wall: strip(wall), roof: strip(roof), plinth: strip(plinthOf(look.name, !!f.oldTown, rnd)), terrace: strip('wall_concrete_block'), opening, rnd, f, strip, high, storeys, worst: { edge: Infinity, ratio: 0, forms: [], dormerOverRidge: -Infinity }, groundAt, roadAt, others: (x, y) => inside(x, y, n), far: level === 'far' };
    const parts = rect ? [box] : wings(f.ring, box);
    ctx.parts = parts?.length ?? 0;
    // Chimneys by the house's size (fewer, and mostly brick: the lead on step 6), on its largest wing only.
    const flues = look.chimneys ? (area < 90 ? (rnd() < 0.7 ? 1 : 0) : area < 250 ? 1 : 2) : 0;
    if (parts) parts.forEach((part, k) => boxBuilding({ ...ctx, flues: k === 0 ? flues : 0 }, part, chimneys));
    else outlineBuilding(ctx);
    built.push({ look: look.name, storeys, edge: ctx.worst.edge, roofOverWall: ctx.worst.ratio, oldTown: !!f.oldTown, forms: ctx.worst.forms, dormerOverRidge: ctx.worst.dormerOverRidge, n, top: B.house.top, paint: { wall, roof, wallTint: B.house.tints.get(wall)!, roofTint: B.house.tints.get(roof)! } });
  }
  yield;
  return {
    position: B.pos.done(), normal: B.nrm.done(), tangent: B.tan.done(), rect: B.rect.done(),
    tile: B.tile.done(), tint: B.tint.done(), info: B.info.done(), size: B.size.done(), index: B.idx.done(), chimneys, counts, built, feet: B.feet,
  };
}

/** What a building's parts share. */
interface Ctx {
  B: Builder; look: Look; wall: Strip; roof: Strip; plinth: Strip; terrace: Strip; opening: (n: string) => Opening; rnd: () => number; f: Footprint; strip: (n: string) => Strip; flues?: number;
  /** The highest ground under the outline, the storeys, and the worst roof edge and roof-over-wall so far. */
  high: number; storeys: number; worst: { edge: number; ratio: number; forms: string[]; dormerOverRidge: number };
  /** The drawn ground, where the drawing has it (the plinth steps with it); the distance to the nearest road's edge
   * (the street side, for dormers and cross gables). */
  groundAt?: (x: number, y: number) => number;
  roadAt?: (x: number, y: number) => number;
  /** Whether a point is inside another building; how many boxes the outline came out as. */
  others?: (x: number, y: number) => boolean;
  parts?: number;
  /** The far level (HouseLevel). */
  far?: boolean;
}

/** Runs `make` with its polygons left out on the far level (its draws still made). */
function nearOnly<T>(c: Ctx, make: () => T): T {
  if (c.far) c.B.muted++;
  try { return make(); } finally { if (c.far) c.B.muted--; }
}

/** A wall from ground point a to b (the area's frame), outward to the right of a→b, up to `top(s)` (its height at s
 * metres along, linear between its ends), with its plinth and its openings. */
function wallFace(c: Ctx, a: number[], b: number[], topA: number, topB: number, openings: boolean, door: boolean): void {
  const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, len = Math.hypot(dx, dy);
  if (len < 0.05) return;
  // The plinth's top over the highest ground under the house (on a slope it shows taller on the low side).
  const along = [dx / len, dy / len, 0], out = [dy / len, -dx / len, 0], z0 = c.f.base - SKIRT, zp = c.high + (c.look.plinth ? PLINTH : 0);
  const P = (s: number, z: number) => [a[0]! + along[0]! * s, a[1]! + along[1]! * s, z];
  // The plinth: a band PLINTH_BAND tall over the ground at each end of the wall, stepping with it (the lead on the roof
  // fix: a plinth to the highest ground stood half a storey tall on the downhill side); the wall's own colour runs down
  // to it there. Without the drawn ground, the band stands on the house's highest ground as before.
  const gA = c.groundAt ? c.groundAt(a[0]!, a[1]!) : zp - PLINTH, gB = c.groundAt ? c.groundAt(b[0]!, b[1]!) : zp - PLINTH;
  const pA = c.look.plinth ? Math.min(zp, gA + PLINTH_BAND) : gA, pB = c.look.plinth ? Math.min(zp, gB + PLINTH_BAND) : gB;
  // The far level: the wall one quad from the skirt to its top, in the wall's strip; the rest made muted.
  if (c.far) c.B.poly([P(0, z0), P(len, z0), P(len, topB), P(0, topA)], out, along, c.wall, [[0, z0 - zp], [len, z0 - zp], [len, topB - zp], [0, topA - zp]], false);
  if (c.far) c.B.muted++;
  if (c.look.plinth) {
    // Standing PROUD m out of the wall (past the corners by as much, so they close), the strip's bottom row at the
    // ground (its damp and splash there), repeated below it down the skirt; on top a drip ledge sloping out.
    const top = (v: number) => Math.min(v, c.plinth.heightMetres - 0.001), o = out.map(v => v * PROUD);
    const Q = (s: number, z: number) => P(s, z).map((v, k) => v + o[k]!), s0 = -PROUD, s1 = len + PROUD;
    c.B.poly([Q(s0, z0), Q(s1, z0), Q(s1, gB), Q(s0, gA)], out, along, c.plinth, [[0, 0.0005], [len, 0.0005], [len, 0.001], [0, 0.001]], false);
    c.B.poly([Q(s0, gA), Q(s1, gB), Q(s1, pB - DRIP), Q(s0, pA - DRIP)], out, along, c.plinth, [[0, 0.001], [len, 0.001], [len, top(pB - gB)], [0, top(pA - gA)]], false);
    const ledge = [P(s1, pB), P(s0, pA), Q(s0, pA - DRIP), Q(s1, pB - DRIP)], ln = Math.hypot(PROUD, DRIP), up = [out[0]! * DRIP / ln, out[1]! * DRIP / ln, PROUD / ln];
    c.B.poly(ledge, up, along, c.plinth, [[len, 0.78], [0, 0.78], [0, 0.79], [len, 0.79]], false);
  } else c.B.poly([P(0, z0), P(len, z0), P(len, pB), P(0, pA)], out, along, c.wall, [[0, z0 - zp], [len, z0 - zp], [len, pB - zp], [0, pA - zp]], false);
  // On a steep slope, below a storey under the ground floor the downhill wall is the house's terrace, a retaining wall
  // of concrete block (a house on its cut pad): its plain wall ran from the lowest ground under it to the highest and
  // its storeys over that, a blank tower on the downhill side (the Ecker dam's foot house, 2026-12-01). (Block, a wall's
  // strip, repeats up a wall; a plinth's, a damp band at its foot, striped it.)
  const tA = Math.max(pA, Math.min(topA, zp - TERRACE_BELOW)), tB = Math.max(pB, Math.min(topB, zp - TERRACE_BELOW));
  if (tA > pA + 0.05 || tB > pB + 0.05) c.B.poly([P(0, pA), P(len, pB), P(len, tB), P(0, tA)], out, along, c.terrace, [[0, pA - zp], [len, pB - zp], [len, tB - zp], [0, tA - zp]], false);
  c.B.poly([P(0, tA), P(len, tB), P(len, topB), P(0, topA)], out, along, c.wall, [[0, tA - zp], [len, tB - zp], [len, topB - zp], [0, topA - zp]], false);
  const doorZ = openings ? wallOpenings(c, P, along, out, len, zp, Math.min(topA, topB), door) : null;
  if (c.far) c.B.muted--;
  const mid = P(len / 2, 0), street = !!c.roadAt && c.roadAt(mid[0]! + out[0]!, mid[1]! + out[1]!) < STREET_FOOT;
  c.B.feet.push({ a: [a[0]!, a[1]!], b: [b[0]!, b[1]!], ground: [gA, gB], out: [out[0]!, out[1]!], street, door: doorZ === null ? null : { s: len / 2, z: doorZ }, look: c.look.name, oldTown: !!c.f.oldTown, house: c.B.house.n });
}

/** How far below the ground floor the house's own wall runs down a slope before its terrace, m (a basement storey's). */
const TERRACE_BELOW = STOREY;

/** How far the plinth stands out of the wall, and its drip ledge's fall, m; a wall faces a street within, m. */
const PROUD = 0.035, DRIP = 0.012, STREET_FOOT = 6;

/** The openings of one wall: on every storey, windows spaced along it; on the ground storey, the door at its middle
 * when `door`. */
/** Returns the door's sill height, or null without a door. */
function wallOpenings(c: Ctx, P: (s: number, z: number) => number[], along: number[], out: number[], len: number, zp: number, top: number, door: boolean): number | null {
  const storeys = Math.max(1, Math.floor((top - zp + 0.4) / STOREY));
  const put = (o: Opening, s: number, z: number, isDoor = false) => {
    const w = o.widthMetres / 2, h = o.heightMetres, off = out.map(v => v * OFF_WALL);
    const Q = (ds: number, dz: number) => P(s + ds, z + dz).map((v, k) => v + off[k]!);
    c.B.poly([Q(-w, 0), Q(w, 0), Q(w, h), Q(-w, h)], out, along, o, [[0, 0], [1, 0], [1, 1], [0, 1]], false, true);
    nearOnly(c, () => openingRelief(c, P, along, out, s, z, w, h, isDoor));
  };
  const win = c.look.windows.length ? c.opening(pick(c.look.windows, c.rnd)) : null;
  for (let st = 0; st < storeys; st++) {
    const sill = zp + st * STOREY + (c.look.name === 'barn' ? 1.6 : 0.9);
    if (!win || sill + win.heightMetres > top - 0.2) break;
    const n = Math.floor((len - 1.2) / (win.widthMetres + 1.6));
    for (let k = 0; k < n; k++) {
      const s = ((k + 0.5) * len) / n;
      if (st === 0 && door && Math.abs(s - len / 2) < 1.6) continue;
      put(win, s, sill);
    }
  }
  if (door) {
    const d = c.opening(c.look.door), z = c.look.plinth ? zp - 0.4 : zp;
    if (d.widthMetres < len - 0.6 && zp + d.heightMetres < top) { put(d, len / 2, z, true); return z; }
  }
  return null;
}

/** The openings' relief (round 2 of the village look: at the closest zoom, 150 m, about 11 px a metre, a flat window
 * read as a sticker): a plastered house's window in a surround SURROUND.band wide standing SURROUND.proud out of the
 * wall, its reveals (the surround's inner sides) and its head's top drawn, the picture back at the wall so it sits
 * in a recess; under it a stone sill. A half-timbered house, a barn, a shed or a garage: the sill alone (their windows
 * sit between the posts or in boards). A door: the surround and, a house's, a stone step. The far level leaves it all
 * out. */
const SURROUND = { band: 0.11, proud: 0.09, sill: { out: 0.14, deep: 0.07, past: 0.06 }, step: { out: 0.38, high: 0.17, past: 0.12 } } as const;

/** A planar quad whose winding is turned, if need be, to face its normal (the builder's polygons face their normals). */
function facing(c: Ctx, q: number[][], n: number[], along: number[], strip: Strip, sh: number[][], isRoof = false): void {
  const e1 = [0, 1, 2].map(k => q[1]![k]! - q[0]![k]!), e2 = [0, 1, 2].map(k => q[2]![k]! - q[0]![k]!), x = cross(e1, e2);
  const right = x[0]! * n[0]! + x[1]! * n[1]! + x[2]! * n[2]! >= 0;
  c.B.poly(right ? q : [...q].reverse(), n, along, strip, right ? sh : [...sh].reverse(), isRoof);
}

/** An opening's surround, reveals, sill or step (SURROUND), on the wall of P (its along and out), the opening's
 * middle s along it, its foot z, its half width w and height h. */
function openingRelief(c: Ctx, P: (s: number, z: number) => number[], along: number[], out: number[], s: number, z: number, w: number, h: number, isDoor: boolean): void {
  const R = (ds: number, dz: number, o: number) => P(s + ds, z + dz).map((v, k) => v + out[k]! * o);
  const up = [0, 0, 1], back = along.map(v => -v), stone = c.strip('plinth_stone');
  const plastered = c.look.name === 'house' && c.wall.name !== 'wall_halftimber';
  const { band: b, proud: d } = SURROUND;
  if (plastered) {
    const sur = c.strip('wall_roughcast_grey');
    // The surround's face: its two sides and its head over them.
    facing(c, [R(-w - b, 0, d), R(-w, 0, d), R(-w, h, d), R(-w - b, h, d)], out, along, sur, [[0, 0], [b, 0], [b, h], [0, h]]);
    facing(c, [R(w, 0, d), R(w + b, 0, d), R(w + b, h, d), R(w, h, d)], out, along, sur, [[0, 0], [b, 0], [b, h], [0, h]]);
    facing(c, [R(-w - b, h, d), R(w + b, h, d), R(w + b, h + b, d), R(-w - b, h + b, d)], out, along, sur, [[0, 0], [2 * (w + b), 0], [2 * (w + b), b], [0, b]]);
    // The reveals (the surround's inner sides, facing into the opening) and the head's top (its outer sides, 9 cm
    // seen edge on from the cameras' heights, left out: 14,500 openings in Geisa alone).
    facing(c, [R(-w, 0, OFF_WALL), R(-w, 0, d), R(-w, h, d), R(-w, h, OFF_WALL)], along, out, sur, [[0, 0], [d, 0], [d, h], [0, h]]);
    facing(c, [R(w, 0, OFF_WALL), R(w, 0, d), R(w, h, d), R(w, h, OFF_WALL)], back, out, sur, [[0, 0], [d, 0], [d, h], [0, h]]);
    facing(c, [R(-w - b, h + b, 0), R(w + b, h + b, 0), R(w + b, h + b, d), R(-w - b, h + b, d)], up, along, sur, [[0, 0], [2 * (w + b), 0], [2 * (w + b), d], [0, d]]);
  }
  if (!isDoor) {
    // The sill: a stone slab under the opening, past it each side, its top sloping off a little, its front face (its
    // ends, 7 cm, left out).
    const { out: so, deep, past } = SURROUND.sill, x0 = -w - (plastered ? b : 0) - past, x1 = -x0;
    facing(c, [R(x0, 0, 0), R(x1, 0, 0), R(x1, -0.015, so), R(x0, -0.015, so)], up, along, stone, [[0, 0.5], [x1 - x0, 0.5], [x1 - x0, 0.5 + so], [0, 0.5 + so]]);
    facing(c, [R(x0, -deep, so), R(x1, -deep, so), R(x1, -0.015, so), R(x0, -0.015, so)], out, along, stone, [[0, 0.4], [x1 - x0, 0.4], [x1 - x0, 0.45], [0, 0.45]]);
  } else if (c.look.name === 'house') {
    // A house's door: a stone step before it, its top at the door's foot.
    const { out: so, high, past } = SURROUND.step, x0 = -w - past, x1 = w + past;
    facing(c, [R(x0, 0, 0), R(x1, 0, 0), R(x1, 0, so), R(x0, 0, so)], up, along, stone, [[0, 0.5], [x1 - x0, 0.5], [x1 - x0, 0.5 + so], [0, 0.5 + so]]);
    facing(c, [R(x0, -high, so), R(x1, -high, so), R(x1, 0, so), R(x0, 0, so)], out, along, stone, [[0, 0.3], [x1 - x0, 0.3], [x1 - x0, 0.3 + high], [0, 0.3 + high]]);
    for (const [x, n] of [[x0, back], [x1, along]] as const) facing(c, [R(x, -high, 0), R(x, -high, so), R(x, 0, so), R(x, 0, 0)], n, out, stone, [[0, 0.3], [so, 0.3], [so, 0.3 + high], [0, 0.3 + high]]);
  }
}

/** A building on its oriented box: four walls, the roof across the short side (gable, pent or flat), overhangs, the
 * ridge cap, the fascias, the chimneys. */
function boxBuilding(c: Ctx, given: ReturnType<typeof orientedBox>, chimneys: number[]): void {
  // The roof's rules (roofRules.ts) read the box's surroundings; an old-town street front may turn the ridge across it.
  const who = (b: { length: number; width: number }) => ({ look: c.look.name, storeys: c.storeys, oldTown: !!c.f.oldTown, parts: c.parts ?? 1, L: b.length, W: b.width });
  let box = given, sides = sidesOf(box, c);
  if (c.look.form === 'gable' && ridgeTurns(who(box), sides)) {
    box = { ...box, ux: -box.uy, uy: box.ux, length: box.width, width: box.length };
    sides = sidesOf(box, c);
    c.worst.forms.push('ridge turned: eaves to the street');
  }
  const { cx, cy, ux, uy } = box, L = box.length, W = box.width, vx = -uy, vy = ux;
  // Each building its own pitch (±6°) and eaves (±0.4 m), so a row of alike buildings is no row of one roof (the lead on
  // step 6).
  // The eaves by storeys over the highest ground (a barn's walls one tall storey), each building a little its own.
  const low = LOW_WALLS[c.look.name as keyof typeof LOW_WALLS];
  const eaves = low ? c.high + low : c.high + PLINTH + (c.look.name === 'barn' ? 3.6 : c.storeys * STOREY_EAVES) + (c.rnd() - 0.5) * 0.5;
  const wallH = eaves - c.high;
  // The pitch: the look's, each building its own (±6°), lower on a wide outline, and no steeper than keeps the roof
  // within ROOF_OVER_WALL × the walls' height.
  let pitch = c.look.form === 'flat' ? 0 : c.look.pitch + (c.rnd() - 0.5) * 12;
  for (const w of WIDE) if (W >= w.from) { pitch = Math.min(pitch, w.pitch); break; }
  const run = c.look.form === 'gable' ? W / 2 : W;
  pitch = Math.min(pitch, (Math.atan((ROOF_OVER_WALL * wallH) / run) * 180) / Math.PI);
  const rise = run * Math.tan((pitch * Math.PI) / 180);
  // The eaves from the map's top less the roof's rise, at least a storey over the plinth.
  c.B.house.wallTop = eaves - c.f.base;
  // For the rules' test: the roof's lowest edge (the eaves less the overhang's drop) and its height over the walls'.
  c.worst.edge = Math.min(c.worst.edge, eaves - (c.look.form === 'flat' ? 0 : EAVES_OUT * Math.tan((pitch * Math.PI) / 180)) - c.high);
  c.worst.ratio = Math.max(c.worst.ratio, rise / Math.max(0.1, wallH));
  // Roof height at t across the box (−W/2 … W/2).
  const at = (t: number) => (c.look.form === 'gable' ? eaves + rise * (1 - Math.abs(t) / (W / 2)) : c.look.form === 'pent' ? eaves + rise * (0.5 - t / W) : eaves);
  const G = (s: number, t: number, z = c.f.base) => [cx + ux * s + vx * t, cy + uy * s + vy * t, z];
  const corners = [G(-L / 2, -W / 2), G(L / 2, -W / 2), G(L / 2, W / 2), G(-L / 2, W / 2)];
  // Long walls (t = ∓W/2) and gable walls; the corners run anticlockwise, so each wall's outside is to its right.
  const doorWall = Math.floor(c.rnd() * 2) * 2;
  const forms = c.look.form === 'gable' ? roofPlan(who(box), sides, rise, c.rnd) : { half: -1, dormers: [], rules: [] };
  c.worst.forms.push(...forms.rules);
  for (let k = 0; k < 4; k++) {
    const a = corners[k]!, b = corners[(k + 1) % 4]!, isLong = k % 2 === 0, t = k === 0 ? -W / 2 : W / 2;
    if (isLong) wallFace(c, a, b, at(t), at(t), true, k === doorWall && c.look.name !== 'barn');
    else gableWall(c, a, b, k === 1 ? L / 2 : -L / 2, W, at, k === 1 ? 1 : -1, G, forms.half);
  }
  if (forms.half >= 0) {
    const [r0, r1] = hippedRoof(c.B, c.roof, G, L, W, eaves, rise, EAVES_OUT, forms.half);
    nearOnly(c, () => {
      ridgeCap(c, G, r0, r1, eaves + rise);
      // The hips' tiles from the ridge's ends down to the eaves' corners (a half-hip's to its gable's top), and the
      // gutters along the eaves: the long sides', and a full hip's ends'.
      const Lo = L / 2 + EAVES_OUT, Wo = W / 2 + EAVES_OUT, zE = eaves - EAVES_OUT * (rise / (W / 2)), half = forms.half;
      const tw = Math.max(0.01, (W / 2) * (1 - half)), zh = eaves + rise * half, top = eaves + rise;
      for (const e of [-1, 1]) for (const side of [-1, 1]) roundTiles(c, G(e * r1, 0, top), half > 0 ? G(e * Lo, side * tw, zh) : G(e * Lo, side * Wo, zE));
      const out = (t: number[]) => { const a = G(0, 0, 0), b = G(t[0]!, t[1]!, 0), l = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!); return [(b[0]! - a[0]!) / l, (b[1]! - a[1]!) / l, 0]; };
      for (const side of [-1, 1]) gutterAlong(c, G(-Lo, side * Wo, zE), G(Lo, side * Wo, zE), out([0, side]));
      if (half === 0) for (const e of [-1, 1]) gutterAlong(c, G(e * Lo, -Wo, zE), G(e * Lo, Wo, zE), out([e, 0]));
    });
  }
  // The dormers laid out first: the wall dormers cut the main roof from its eaves up to where their own eaves meet it.
  const placed = forms.dormers.flatMap(d => layDormers(c, L, W, eaves, rise, pitch, d));
  const cuts = placed.flatMap(q => (q.kind === 'dormer' && q.o.t0 === 0 && q.o.wallUp > 0 ? [{ side: q.o.side, s0: q.o.s - q.o.width / 2, s1: q.o.s + q.o.width / 2, u: q.o.wallUp / q.o.tanP }] : []));
  // (The far level: the slopes whole, no dormer cut in them, and the dormers and roof windows left out.)
  if (forms.half < 0) roofOf(c, G, L, W, at, eaves, c.far ? [] : cuts);
  nearOnly(c, () => {
    for (const q of placed) {
      if (q.kind === 'window') roofWindow(c.B, q.picture, G, q.o);
      else over(c, eaves + rise, dormer(c.B, c.wall, c.roof, G, q.o));
    }
  });
  if (c.flues && c.look.form === 'gable') {
    // Near the ridge, apart along it; brick three times in four.
    for (let k = 0; k < c.flues; k++) {
      const s = (c.flues === 1 ? (c.rnd() - 0.5) * 0.5 : k === 0 ? -0.3 : 0.3) * L, p = G(s, (c.rnd() - 0.5) * 0.8, at(0) - 0.3);
      chimneys.push(p[0]!, p[1]!, p[2]!, Math.atan2(uy, ux), c.rnd() < 0.75 ? 0 : 1, c.B.house.n);
    }
  }
}

/** A dormer or a roof window laid out (its drawing's options). */
type Placed = { kind: 'dormer'; o: Parameters<typeof dormer>[4] } | { kind: 'window'; picture: Opening; o: Parameters<typeof roofWindow>[3] };

/** A roof dormer's front, in from the wall, m: one tile course above the wall line. */
const ROOF_DORMER_IN = 0.4;

/** A dormer group of the plan (roofRules.ts) laid out on its long side: wall dormers rising from the wall through the
 * eaves, roof dormers low on the slope (a tile course above the wall line, a window filling the front), both on the
 * walls' window axes; a cross gable; or roof windows. */
function layDormers(c: Ctx, L: number, W: number, eaves: number, rise: number, pitch: number, d: DormerPlan): Placed[] {
  const { kind, side, n } = d, tanP = rise / (W / 2), top = eaves + rise, win = c.opening('window_small'), out: Placed[] = [];
  // The walls' window axes (wallOpenings: windows about 1.2 m wide, 1.6 m apart), and n of them spread from the middle.
  const m = Math.max(1, Math.floor((L - 1.2) / 2.8)), axis = (j: number) => ((Math.min(m - 1, Math.round(((j + 0.5) * m) / n - 0.5)) + 0.5) * L) / m - L / 2;
  if (kind === 'windows') {
    for (let k = 0; k < n; k++) out.push({ kind: 'window', picture: win, o: { s: axis(k), side, W, u: Math.min(W / 2 - 1.5, 1.6 + c.rnd()), w: 0.78, l: 1.1, eaves, tanP } });
    return out;
  }
  if (kind === 'cross') {
    // A cross gable: a third to a half of the length, its ridge at least 0.6 m under the main one.
    const width = Math.min(L * (0.36 + c.rnd() * 0.14), W * 0.85, (2 * (rise - 0.6)) / tanP);
    if (width > 3) out.push({ kind: 'dormer', o: { s: (c.rnd() - 0.5) * (L - width) * 0.6, side, W, width, t0: 0, wallUp: 0, pitch, eaves, tanP, base: c.high + PLINTH, win: c.opening('window_shutters') } });
    return out;
  }
  const wall = kind === 'wall', width = wall ? 2.6 + c.rnd() * 0.5 : 1.7 + c.rnd() * 0.3;
  const wallUp = wall ? 1.5 + c.rnd() * 0.3 : 1.25, t0 = wall ? 0 : ROOF_DORMER_IN;
  for (let k = 0; k < n; k++) {
    if (eaves + t0 * tanP + wallUp + width / 2 > top - 0.35) continue;
    out.push({ kind: 'dormer', o: { s: axis(k), side, W, width, t0, wallUp, pitch: 45, eaves, tanP, base: c.high + PLINTH, win: wall ? c.opening('window_shutters') : win, fill: !wall } });
  }
  return out;
}

/** Notes a dormer's ridge over the main ridge `top` (for the rules' test). */
function over(c: Ctx, top: number, ridge: number): void {
  c.worst.dormerOverRidge = Math.max(c.worst.dormerOverRidge, ridge - top);
}

/** Whether a point is inside one of the buildings but `self` (a grid of 16 m cells over their outlines' bounds). */
function othersIndex(list: readonly Footprint[]): (x: number, y: number, self: number) => boolean {
  const cells = new Map<number, number[]>(), key = (i: number, j: number) => (i + 50000) * 100000 + j + 50000, SIZE = 16;
  list.forEach((f, n) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < f.ring.length; k += 2) { x0 = Math.min(x0, f.ring[k]!); x1 = Math.max(x1, f.ring[k]!); y0 = Math.min(y0, f.ring[k + 1]!); y1 = Math.max(y1, f.ring[k + 1]!); }
    for (let i = Math.floor(x0 / SIZE); i <= Math.floor(x1 / SIZE); i++) for (let j = Math.floor(y0 / SIZE); j <= Math.floor(y1 / SIZE); j++) {
      const c = cells.get(key(i, j));
      if (c) c.push(n); else cells.set(key(i, j), [n]);
    }
  });
  return (x, y, self) => (cells.get(key(Math.floor(x / SIZE), Math.floor(y / SIZE))) ?? []).some(n => n !== self && inRing(list[n]!.ring, x, y));
}

/** Whether (x, y) is inside the ring (x, y pairs). */
function inRing(r: ArrayLike<number>, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = r.length / 2 - 1; i < r.length / 2; j = i++) {
    const xi = r[2 * i]!, yi = r[2 * i + 1]!, xj = r[2 * j]!, yj = r[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The cell of the wings' cover, m; the least a wing covers, m²; how much of the outline the wings must cover. */
const CELL = 0.5, WING_MIN = 12, WING_COVER = 0.88;

/** An outline that is not one rectangle (an L, a T, a farm's U) as up to four rectangles, each built as its own wing
 * with its own roof (their roofs meet as real wings' do): the outline rasterised in its oriented box's frame, the
 * largest rectangle of inside cells taken, then the next, while they add WING_MIN m²; null if they cover less than
 * WING_COVER of it (then it keeps its outline under a flat roof). */
export function wings(r: ArrayLike<number>, box: ReturnType<typeof orientedBox>): ReturnType<typeof orientedBox>[] | null {
  const { cx, cy, ux, uy } = box, nx = Math.max(1, Math.round(box.length / CELL)), ny = Math.max(1, Math.round(box.width / CELL));
  if (nx * ny > 40000) return null;
  const sx = box.length / nx, sy = box.width / ny, m = r.length / 2, inside = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = -box.length / 2 + (i + 0.5) * sx, b = -box.width / 2 + (j + 0.5) * sy, x = cx + ux * a - uy * b, y = cy + uy * a + ux * b;
    let ins = false;
    for (let k = 0, p = m - 1; k < m; p = k++) {
      const ax = r[2 * p]!, ay = r[2 * p + 1]!, bx = r[2 * k]!, by = r[2 * k + 1]!;
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) ins = !ins;
    }
    inside[j * nx + i] = ins ? 1 : 0;
  }
  const total = inside.reduce((t, v) => t + v, 0), out: ReturnType<typeof orientedBox>[] = [];
  let covered = 0;
  while (out.length < 4) {
    const best = largestRect(inside, nx, ny);
    if (best.area * sx * sy < WING_MIN) break;
    for (let j = best.j0; j <= best.j1; j++) for (let i = best.i0; i <= best.i1; i++) inside[j * nx + i] = 2;
    covered += best.area;
    const a = -box.length / 2 + ((best.i0 + best.i1 + 1) / 2) * sx, b = -box.width / 2 + ((best.j0 + best.j1 + 1) / 2) * sy;
    const L = (best.i1 - best.i0 + 1) * sx, Wd = (best.j1 - best.j0 + 1) * sy, long = L >= Wd;
    out.push({ cx: cx + ux * a - uy * b, cy: cy + uy * a + ux * b, ux: long ? ux : -uy, uy: long ? uy : ux, length: Math.max(L, Wd), width: Math.min(L, Wd), fill: 1 });
  }
  return covered >= WING_COVER * total && out.length ? out : null;
}

/** The largest rectangle of cells equal to 1 in a grid (the histogram method). */
function largestRect(g: Uint8Array, nx: number, ny: number): { area: number; i0: number; i1: number; j0: number; j1: number } {
  const h = new Int32Array(nx);
  let best = { area: 0, i0: 0, i1: -1, j0: 0, j1: -1 };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) h[i] = g[j * nx + i] === 1 ? h[i]! + 1 : 0;
    const stack: number[] = [];
    for (let i = 0; i <= nx; i++) {
      const hi = i < nx ? h[i]! : 0;
      while (stack.length && h[stack.at(-1)!]! >= hi) {
        const top = stack.pop()!, height = h[top]!, left = stack.length ? stack.at(-1)! + 1 : 0, area = height * (i - left);
        if (area > best.area) best = { area, i0: left, i1: i - 1, j0: j - height + 1, j1: j };
      }
      stack.push(i);
    }
  }
  return best;
}

/** A gable wall at s across the box's width: its plinth and wall to the roof's profile (a pentagon for a gable), its
 * windows (and a barn's door). */
function gableWall(c: Ctx, a: number[], b: number[], s: number, W: number, at: (t: number) => number, side: number, G: (s: number, t: number, z?: number) => number[], half = -1): void {
  // a → b runs across the width; t at a and b.
  const ta = side > 0 ? -W / 2 : W / 2, tb = -ta;
  wallFace(c, a, b, at(ta), at(tb), true, c.look.name === 'barn');
  if (c.look.form !== 'gable') return;
  // The triangle over the eaves to the ridge.
  const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, len = Math.hypot(dx, dy), along = [dx / len, dy / len, 0], out = [dy / len, -dx / len, 0];
  const zp = c.high + (c.look.plinth ? PLINTH : 0), e = at(ta);
  const ridge = G(s, 0, at(0));
  // A hip: no gable; a half-hip: the gable to `half` of the rise, a trapezoid under the small hip.
  if (half === 0) return;
  if (half > 0) {
    const zh = e + (at(0) - e) * half, tw = (W / 2) * (1 - half), m = [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2];
    c.B.poly([[a[0]!, a[1]!, e], [b[0]!, b[1]!, e], [m[0]! + along[0]! * tw, m[1]! + along[1]! * tw, zh], [m[0]! - along[0]! * tw, m[1]! - along[1]! * tw, zh]], out, along, c.wall, [[0, e - zp], [len, e - zp], [len / 2 + tw, zh - zp], [len / 2 - tw, zh - zp]], false);
  } else c.B.poly([[a[0]!, a[1]!, e], [b[0]!, b[1]!, e], ridge], out, along, c.wall, [[0, e - zp], [len, e - zp], [len / 2, at(0) - zp]], false);
  const roofTop = half > 0 ? e + (at(0) - e) * half : at(0);
  // An attic window in a house's gable, where the triangle has room (the lead on step 6: blank gable ends).
  const attic = c.opening(c.look.name === 'barn' ? 'vent_barn' : 'window_small'), sill = e + 0.5;
  if (!c.far && c.look.name !== 'shed' && sill + attic.heightMetres + 0.3 < roofTop - (attic.widthMetres / 2) * ((at(0) - e) / (W / 2))) {
    const w = attic.widthMetres / 2, off = out.map(v => v * OFF_WALL), mid = [a[0]! + along[0]! * len / 2, a[1]! + along[1]! * len / 2];
    const Q = (ds: number, z: number) => [mid[0]! + along[0]! * ds + off[0]!, mid[1]! + along[1]! * ds + off[1]!, z];
    c.B.poly([Q(-w, sill), Q(w, sill), Q(w, sill + attic.heightMetres), Q(-w, sill + attic.heightMetres)], out, along, attic, [[0, 0], [1, 0], [1, 1], [0, 1]], false, true);
  }
}

/** The roof over the box: each slope of the profile as a plane overhanging at the eaves and gables, the ridge cap, the
 * fascia under each eave. */
/** A cut in a slope (a wall dormer's opening): on the long side `side`, from s0 to s1 along, from the eaves up to u m in
 * from the wall. */
interface Cut { side: number; s0: number; s1: number; u: number }

function roofOf(c: Ctx, G: (s: number, t: number, z?: number) => number[], L: number, W: number, at: (t: number) => number, eaves: number, cuts: readonly Cut[] = []): void {
  const s0 = -L / 2 - GABLE_OUT, s1 = L / 2 + GABLE_OUT;
  const slopes = c.look.form === 'gable' ? [[-W / 2, 0], [W / 2, 0]] : [[-W / 2, W / 2]];
  for (const [tA, tB] of slopes) {
    // Out past the eaves along the slope.
    const dir = Math.sign(tA! - tB!) || 1, run = Math.abs(tB! - tA!), drop = at(tA!) - at(tB!), slopeLen = Math.hypot(run, drop);
    const k = EAVES_OUT / Math.max(slopeLen, 1e-6), tE = tA! + dir * run * k, zE = at(tA!) + drop * k;
    const p = [G(s0, tE, zE), G(s1, tE, zE), G(s1, tB!, at(tB!)), G(s0, tB!, at(tB!))];
    const u = [p[1]![0]! - p[0]![0]!, p[1]![1]! - p[0]![1]!, 0].map(v => v / (s1 - s0)), upS = [p[3]![0]! - p[0]![0]!, p[3]![1]! - p[0]![1]!, p[3]![2]! - p[0]![2]!];
    let n = cross(u, upS);
    if (n[2]! < 0) n = n.map(v => -v);
    const nl = Math.hypot(...n), len = Math.hypot(...upS), flip = cross(upS, u)[2]! > 0;
    // The quad's winding must face its normal.
    // The slope in pieces round its wall dormers' cuts: above the highest cut whole, below it between the cuts (and over
    // each cut from its own top). Each piece: s from a to b, from tLo (towards the eaves) to tHi, its place in tiles from
    // the slope's outer eave.
    const piece = (a: number, b: number, tLo: number, tHi: number) => {
      const q = [G(a, tLo, at(tLo)), G(b, tLo, at(tLo)), G(b, tHi, at(tHi)), G(a, tHi, at(tHi))];
      const vLo = (Math.abs(tE - tLo) / run) * slopeLen, vHi = (Math.abs(tE - tHi) / run) * slopeLen;
      const h = [[a - s0, vLo], [b - s0, vLo], [b - s0, vHi], [a - s0, vHi]];
      c.B.poly(flip ? [q[1]!, q[0]!, q[3]!, q[2]!] : q, n.map(v => v / nl), u, c.roof, flip ? [h[1]!, h[0]!, h[3]!, h[2]!] : h, true);
    };
    const mine = cuts.filter(k => c.look.form === 'gable' && Math.sign(k.side) === Math.sign(tA!)).sort((x, y) => x.s0 - y.s0);
    const tAt = (uIn: number) => tA! - Math.sign(tA!) * uIn;
    const uMax = mine.length ? Math.max(...mine.map(k => k.u)) : 0;
    if (!mine.length) piece(s0, s1, tE, tB!);
    else {
      piece(s0, s1, tAt(uMax), tB!);
      let from = s0;
      for (const k of mine) {
        if (k.s0 > from) piece(from, k.s0, tE, tAt(uMax));
        if (k.u < uMax) piece(k.s0, k.s1, tAt(k.u), tAt(uMax));
        from = Math.max(from, k.s1);
      }
      if (from < s1) piece(from, s1, tE, tAt(uMax));
    }
    void len;
    // The verges: the sheet's verge strip along each gable end, 0.31 m wide on the slope, its top edge outward, 2 cm
    // over the tiles.
    if (c.look.form === 'gable') nearOnly(c, () => {
      const verge = c.strip('roof_verge'), vw = Math.min(0.31, verge.heightMetres - 0.002), nn = n.map(v => v / nl), lift = (q: number[]) => q.map((v, k) => v + nn[k]! * 0.02);
      const up = upS.map(v => v / len);
      for (const [edge, inward] of [[s0, 1], [s1, -1]] as const) {
        const q = [G(edge, tE, zE), G(edge + inward * vw, tE, zE), G(edge + inward * vw, tB!, at(tB!)), G(edge, tB!, at(tB!))].map(lift);
        c.B.poly(q, nn, up, verge, [[0, vw], [0, 0.001], [len, 0.001], [len, vw]], true);
      }
    });
    // The fascia under the eave: a vertical band 0.25 m.
    if (c.look.form !== 'flat') {
      const outv = [-(p[3]![0]! - p[0]![0]!), -(p[3]![1]! - p[0]![1]!), 0], ol = Math.hypot(outv[0]!, outv[1]!) || 1, o = outv.map(v => v / ol);
      // Between the wall dormers' cuts only.
      const spans: number[][] = [];
      let from = s0;
      for (const k of mine) { if (k.s0 > from) spans.push([from, k.s0]); from = Math.max(from, k.s1); }
      if (from < s1) spans.push([from, s1]);
      const fl = cross(u, [0, 0, 1])[0]! * o[0]! + cross(u, [0, 0, 1])[1]! * o[1]! > 0;
      for (const [a, b] of spans) {
        const A = G(a!, tE, zE), Bp = G(b!, tE, zE), l = b! - a!;
        const fq = [[A[0]!, A[1]!, zE - 0.25], [Bp[0]!, Bp[1]!, zE - 0.25], [Bp[0]!, Bp[1]!, zE], [A[0]!, A[1]!, zE]];
        c.B.poly(fl ? fq : [fq[1]!, fq[0]!, fq[3]!, fq[2]!], o, u, c.strip('eaves'), fl ? [[0, 0], [l, 0], [l, 0.25], [0, 0.25]] : [[l, 0], [0, 0], [0, 0.25], [l, 0.25]], false);
        // A pitched roof's gutter in front of the fascia (gutterAlong).
        if (c.look.form === 'gable') nearOnly(c, () => gutterAlong(c, A, Bp, o));
      }
    }
  }
  if (c.look.form === 'gable') nearOnly(c, () => ridgeCap(c, G, s0, s1, at(0)));
  void eaves;
}

/** A gutter: how far it stands out of the fascia, its rim under the roof's edge, its depth, m. */
const GUTTER = { wide: 0.13, under: 0.03, deep: 0.1 } as const;

/** The ridge cap: half-round ridge tiles RIDGE.radius over the ridge in RIDGE.facets facets (round 2 of the village
 * look: the two flat strips before read as a line), their foot a little into the slopes either side. */
const RIDGE = { radius: 0.15, facets: 4, rise: 0.75 } as const;

function ridgeCap(c: Ctx, G: (s: number, t: number, z?: number) => number[], s0: number, s1: number, z: number): void {
  roundTiles(c, G(s0, 0, z), G(s1, 0, z));
}

/** Half-round tiles (RIDGE) along the line p → q (a ridge, or a hip from the ridge's end down to the eaves' corner),
 * standing over it; clay ridge tiles on clay and corrugated roofs, a slate roof's in its own slates. */
function roundTiles(c: Ctx, p: number[], q: number[]): void {
  const tile = c.roof.name === 'roof_slate' ? c.roof : c.strip('roof_ridge'), { radius: r, facets: n, rise } = RIDGE;
  const L = Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!), a = [0, 1, 2].map(k => (q[k]! - p[k]!) / L);
  // Its frame: across it, level (h), and over it (v, up from the line).
  const hx = cross(a, [0, 0, 1]), hl = Math.hypot(...hx) || 1, h = hx.map(x => x / hl), v = cross(h, a);
  if (v[2]! < 0) for (let k = 0; k < 3; k++) { v[k] = -v[k]!; h[k] = -h[k]!; }
  const off = (k: number) => { const t = -Math.PI / 2 + (Math.PI * k) / n; return [0, 1, 2].map(i => r * Math.sin(t) * h[i]! + r * Math.cos(t) * rise * v[i]!); };
  for (let k = 0; k < n; k++) {
    // The facet's normal: its middle's direction round the line, the ellipse's (rise) taken into account.
    const o0 = off(k), o1 = off(k + 1), mid = -Math.PI / 2 + (Math.PI * (k + 0.5)) / n, w = Math.sin(mid), up = Math.cos(mid) / rise;
    const nm = [0, 1, 2].map(i => w * h[i]! + up * v[i]!), nl = Math.hypot(...nm);
    const P = (base: number[], o: number[]) => [0, 1, 2].map(i => base[i]! + o[i]!);
    const v0 = 0.25 * (k / n), v1 = 0.25 * ((k + 1) / n);
    facing(c, [P(p, o0), P(q, o0), P(q, o1), P(p, o1)], nm.map(x => x / nl), a, tile, [[0, 0.25 + v0], [L, 0.25 + v0], [L, 0.25 + v1], [0, 0.25 + v1]], true);
  }
}

/** A half-round zinc gutter (GUTTER) along an eave from A to B (its edge, the area's frame), outward `o` (level): its
 * open top (the sheet's gutter round, dark inside) and its front, its rim GUTTER.under the edge. From above, at the
 * closest zoom, the dark line that draws the eaves (round 2 of the village look). */
function gutterAlong(c: Ctx, A: number[], B: number[], o: number[]): void {
  const { wide, under, deep } = GUTTER, l = Math.hypot(B[0]! - A[0]!, B[1]! - A[1]!), u = [(B[0]! - A[0]!) / l, (B[1]! - A[1]!) / l, 0];
  const at = (q: number[], ow: number, dz: number) => [q[0]! + o[0]! * ow, q[1]! + o[1]! * ow, q[2]! + dz];
  facing(c, [at(A, 0, -under), at(B, 0, -under), at(B, wide, -under), at(A, wide, -under)], [0, 0, 1], u, c.strip('eaves'), [[0, 0.36], [l, 0.36], [l, 0.49], [0, 0.49]]);
  facing(c, [at(A, wide, -under - deep), at(B, wide, -under - deep), at(B, wide, -under), at(A, wide, -under)], o, u, c.strip('eaves'), [[0, 0.35], [l, 0.35], [l, 0.42], [0, 0.42]]);
}

/** A building that keeps its own outline: walls round it to its top (no taller than two storeys over the plinth when
 * the map's top is a guess), a flat felt roof triangulated over it (by ears: the outline is simple). */
function outlineBuilding(c: Ctx): void {
  const r = c.f.ring, m = r.length / 2, { ccw } = ringArea(r);
  const top = c.high + PLINTH + c.storeys * STOREY_EAVES;
  c.worst.edge = Math.min(c.worst.edge, top - c.high);
  c.B.house.wallTop = top - c.f.base;
  const pt = (k: number) => [r[2 * k]!, r[2 * k + 1]!];
  for (let k = 0; k < m; k++) {
    const a = pt(k), b = pt((k + 1) % m);
    // An anticlockwise outline has its outside to the right of a → b.
    if (ccw) wallFace(c, a, b, top, top, true, false);
    else wallFace(c, b, a, top, top, true, false);
  }
  const felt = c.strip('roof_felt'), tri = earcut(r);
  for (let k = 0; k < tri.length; k += 3) {
    const p = [tri[k]!, tri[k + 1]!, tri[k + 2]!].map(i => [r[2 * i]!, r[2 * i + 1]!, top + 0.1]);
    const area2 = (p[1]![0]! - p[0]![0]!) * (p[2]![1]! - p[0]![1]!) - (p[2]![0]! - p[0]![0]!) * (p[1]![1]! - p[0]![1]!);
    const q = area2 > 0 ? p : [p[0]!, p[2]!, p[1]!];
    c.B.poly(q, [0, 0, 1], [1, 0, 0], felt, q.map(v => [v[0]!, v[1]!]), true);
  }
}

/** a × b. */
function cross(a: number[], b: number[]): number[] {
  return [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
}

/** A simple polygon's triangles by ear clipping (indices into its points). */
function earcut(r: ArrayLike<number>): number[] {
  const m = r.length / 2, { ccw } = ringArea(r), idx = [...Array(m).keys()];
  if (!ccw) idx.reverse();
  const out: number[] = [], X = (i: number) => r[2 * i]!, Y = (i: number) => r[2 * i + 1]!;
  const convex = (a: number, b: number, c: number) => (X(b) - X(a)) * (Y(c) - Y(a)) - (X(c) - X(a)) * (Y(b) - Y(a)) > 1e-9;
  const inside = (p: number, a: number, b: number, c: number) => {
    const d = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3);
    const d1 = d(X(p), Y(p), X(a), Y(a), X(b), Y(b)), d2 = d(X(p), Y(p), X(b), Y(b), X(c), Y(c)), d3 = d(X(p), Y(p), X(c), Y(c), X(a), Y(a));
    return d1 >= 0 && d2 >= 0 && d3 >= 0;
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < m * m) {
    let cut = false;
    for (let k = 0; k < idx.length; k++) {
      const a = idx[(k + idx.length - 1) % idx.length]!, b = idx[k]!, c = idx[(k + 1) % idx.length]!;
      if (!convex(a, b, c) || idx.some(p => p !== a && p !== b && p !== c && inside(p, a, b, c))) continue;
      out.push(a, b, c);
      idx.splice(k, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(idx[0]!, idx[1]!, idx[2]!);
  return out;
}
