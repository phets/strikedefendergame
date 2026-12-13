/**
 * The area: one ground read by the rules and the picture alike (the seam between the game and the engine tracks,
 * docs/HOUSE-RULES.md). A package on disk (areas/<id>/: area.json and its binaries) decoded here into heights, land
 * classes and roads. Version 0 is Point Alpha's shipped 30 m grid (lifted from phets/merge); the engine's baker
 * writes later versions in the same shape. Pure; no allocation per read.
 *
 * @module
 */

/** A land class, as the old repository's shipped grid codes it (its terrain/types.ts Face). */
export const LAND = { grass: 0, farm: 1, forest: 2, rock: 3, snow: 4, lake: 5, sea: 6, urban: 7, runway: 8, scree: 9, shrub: 10, bare: 11, wetland: 12, moss: 13, apron: 14, cut: 15, pond: 16 } as const;
/** A land class's code (LAND). */
type LandCode = (typeof LAND)[keyof typeof LAND];

/** A road, as a line of points in the area's frame, m. Roads meeting share an end point. `bridge`: it runs over water
 * (the baked network's flag; absent on a road that does not). */
export interface Road { id: string; kind: 'major' | 'minor' | 'track'; width: number; pts: [number, number][]; bridge?: boolean }

/** A river, as a line of points along its middle in the area's frame, m, and its width, m (water.json's lines of kind
 * `river`: what stops a tank; its streams and ditches do not). */
export interface River { width: number; pts: [number, number][] }

/** The height and class grid (area.json `grid`): its south-west cell's place, the step between cells, m, its cells
 * east and north, metres in one stored height unit, and the height outside it. */
export interface Grid { x0: number; y0: number; step: number; nx: number; ny: number; heightScale: number; floor: number }

/** area.json's shape (version 0: the old repository's ground.json; roads come in their own file). */
export interface AreaFile {
  grid: Grid;
  frame: { centre: { lat: number; lon: number }; kx: number; ky: number };
  tiles?: { credits: string[] }[];
}

/** The ground both tracks read: heights, land classes, roads, in metres east and north of the frame's centre. */
export interface Area {
  readonly grid: Grid;
  readonly frame: AreaFile['frame'];
  readonly extent: { x0: number; y0: number; x1: number; y1: number };
  readonly roads: readonly Road[];
  /** Its rivers (water.json; none when absent). */
  readonly rivers: readonly River[];
  /** The inner German border of 1985 (border.json's `lines`, the line the border fence follows: tools/bake/border.ts),
   * as lines of points, m; none when absent. A front may hold a line on our side of it (src/rules/frontObjective.ts). */
  readonly border: readonly (readonly [number, number])[][];
  /** The middles of its buildings a squad can hold (the building places), each with its index in the area's buildings
   * (houses.json, tools/bake/houses.ts; none when absent). */
  readonly places: readonly (readonly [number, number, number?])[];
  /** Every building of each of its patches that a battle can destroy, by patch id (structures.json,
   * tools/bake/structures.ts: middle, reach, floor area, index; none when absent). */
  readonly structures: Readonly<Record<string, readonly (readonly [number, number, number, number, number])[]>>;
  /** The tables with rules' data of their own, by patch id (houses.json `tables`, tools/bake/houses.ts): a table
   * missing here shares the area's `places` and its grid as they are. */
  readonly tables: Readonly<Record<string, TableRules>>;
  readonly credits: readonly string[];
  /** The decoded heights, m, row by row from the south (the picture's ground mesh reads them). */
  readonly heights: Float32Array;
  /** The ground's height at (x, y), m: bilinear between cells; the grid's floor outside it. */
  heightAt(x: number, y: number): number;
  /** The land class at (x, y): the nearest cell's; null outside the grid or where the data has none. */
  classAt(x: number, y: number): LandCode | null;
}

/** A table's own rules' data (houses.json `tables[<id>]`): its building places, each with its index in the area's
 * buildings, and its open ground, boxes `[x0, y0, x1, y1]` (m) whose cells the rules read as grass where the area's
 * 30 m classes say otherwise (the picture's clearings: the camp at Point Alpha). */
interface TableRules { places: readonly (readonly [number, number, number?])[]; open: readonly (readonly [number, number, number, number])[] }

/** The ground a battle on one table reads (src/game/battleSetup.ts, the tools' and tests' battles): its building
 * places, its heights, its land classes with its open ground laid as grass, and the area's rivers and roads (the
 * front's river, src/rules/frontRiver.ts). */
export interface TableGround { places: Area['places']; rivers: Area['rivers']; roads: Area['roads']; border: Area['border']; heightAt(x: number, y: number): number; classAt(x: number, y: number): LandCode | null }

/** Area `a` as the rules read it on table `patch`: the table's own places and open ground when it has them (a big
 * table baked on its own), else the area's shared places and its grid as it is (every table before them: their
 * missions keep their places, `h<k>` by their index, and their ground). */
export function tableGround(a: Area, patch: string | undefined): TableGround {
  const own = patch ? a.tables[patch] : undefined;
  if (!own) return { places: a.places, rivers: a.rivers, roads: a.roads, border: a.border, heightAt: a.heightAt, classAt: a.classAt };
  const g = a.grid, open = own.open;
  return {
    places: own.places, rivers: a.rivers, roads: a.roads, border: a.border, heightAt: a.heightAt,
    classAt(x, y) {
      // (The middle of the cell the area reads at (x, y): a cell is open when its middle lies in a box.)
      const cx = g.x0 + Math.round((x - g.x0) / g.step) * g.step, cy = g.y0 + Math.round((y - g.y0) / g.step) * g.step;
      for (const [x0, y0, x1, y1] of open) if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) return LAND.grass;
      return a.classAt(x, y);
    },
  };
}

/** No land class in the data. */
const NO_CLASS = 255;

/** Lifted from phets/merge src/game/shippedGround.ts @ c0918793 (decodeGround), 2026-11-25; as it is: the grid's
 * heights and classes from the file's gunzipped bytes (16-bit little-endian row steps, then a class byte a cell). */
export function decodeGrid(grid: Grid, raw: Uint8Array): { heights: Float32Array; classes: Uint8Array } {
  const n = grid.nx * grid.ny;
  if (raw.length !== 3 * n) throw new Error(`the area's grid has ${raw.length} bytes, its size needs ${3 * n}`);
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), heights = new Float32Array(n);
  for (let j = 0; j < grid.ny; j++) {
    let h = 0;
    for (let i = 0; i < grid.nx; i++) { const k = j * grid.nx + i; h += view.getInt16(2 * k, true); heights[k] = h * grid.heightScale; }
  }
  return { heights, classes: raw.slice(2 * n, 3 * n) };
}

/** The area from its file, its grid's gunzipped bytes, its roads, its building places, its patches' buildings, its
 * rivers, its tables' own rules' data and its border's lines. */
export function makeArea(file: AreaFile, raw: Uint8Array, roads: Road[] = [], places: readonly (readonly [number, number, number?])[] = [], structures: Area['structures'] = {}, rivers: readonly River[] = [], tables: Area['tables'] = {}, border: Area['border'] = []): Area {
  const g = file.grid, { heights, classes } = decodeGrid(g, raw);
  const isOn = (fx: number, fy: number) => fx >= 0 && fy >= 0 && fx <= g.nx - 1 && fy <= g.ny - 1;
  return {
    grid: g, frame: file.frame, roads, rivers, border, places, structures, tables, heights,
    extent: { x0: g.x0, y0: g.y0, x1: g.x0 + (g.nx - 1) * g.step, y1: g.y0 + (g.ny - 1) * g.step },
    credits: [...new Set((file.tiles ?? []).flatMap(t => t.credits))],
    heightAt(x, y) {
      const fx = (x - g.x0) / g.step, fy = (y - g.y0) / g.step;
      if (!isOn(fx, fy)) return g.floor;
      const i = Math.min(g.nx - 2, Math.floor(fx)), j = Math.min(g.ny - 2, Math.floor(fy)), u = fx - i, t = fy - j, k = j * g.nx + i;
      return (heights[k]! * (1 - u) + heights[k + 1]! * u) * (1 - t) + (heights[k + g.nx]! * (1 - u) + heights[k + g.nx + 1]! * u) * t;
    },
    classAt(x, y) {
      const fx = (x - g.x0) / g.step, fy = (y - g.y0) / g.step;
      if (!isOn(fx, fy)) return null;
      const c = classes[Math.round(fy) * g.nx + Math.round(fx)]!;
      return c === NO_CLASS ? null : (c as LandCode);
    },
  };
}
