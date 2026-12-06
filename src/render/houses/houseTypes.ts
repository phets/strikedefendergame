/**
 * @module
 * The houses' shapes' types (houseShapes.ts): what they read of the trim sheet (trim.json), the map's buildings they
 * are given, and what they hand back (the merged vertices, each building's facts, the wall feet).
 */

/** A strip of the trim sheet (trim.json `strips`). */
export interface Strip { name: string; u0: number; u1: number; v0: number; v1: number; heightMetres: number; tileWidthMetres: number; tintable: boolean }
/** An opening of the trim sheet (trim.json `openings`). */
export interface Opening { name: string; u0: number; u1: number; v0: number; v1: number; widthMetres: number; heightMetres: number }
/** A strip's tints (trim.json `tints`). */
interface Tints { baseMean: number[]; palette: number[][] | string; weights?: number[] }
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
