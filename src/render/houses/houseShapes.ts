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
import { ridgeTurns, roofPlan, sidesOf } from './roofRules';
import { drain, type Pieces } from '../core/paced';
import { createRng } from '../../rules/rng';
import type { HeightFn } from '../types';
import type { Built, Footprint, Shapes, Trim } from './houseTypes';
import { LOOKS, pick, plinthOf, tintOf } from './houseLooks';
import { earcut, orientedBox, othersIndex, ringArea, wings } from './footprintGeometry';
import { Builder, EAVES_OUT, nearOnly, PLINTH, type Ctx } from './houseBuilder';
import { gableWall, wallFace } from './houseWalls';
import { layDormers, over, ridgeCap, roofOf } from './houseRoofs';


/** How nearly rectangular an outline must be (its area over its oriented box's) to be built on that box. */
const FILL = 0.82;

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

/** The houses' levels: `near`, every detail; `far` (the LOD plan's far level, about a quarter of the triangles, for a
 * house small on the screen, src/render/farForced.ts), the same walls, roofs, overhangs and fascias, built from the same
 * seeded draws so nothing moves between the two, without the openings, the plinth's bands, the verges, the ridge caps,
 * the dormers and roof windows; each wall one quad from the skirt to the eaves. */
type HouseLevel = 'near' | 'far';

/** The shapes of every footprint in `list` (the module comment). */
export function houseShapes(list: readonly Footprint[], trim: Trim, seed = 1985, groundAt?: HeightFn, roadAt?: (x: number, y: number) => number, level: HouseLevel = 'near'): Shapes {
  return drain(houseShapesInPieces(list, trim, seed, groundAt, roadAt, level));
}

/** `houseShapes` in pieces (src/render/core/paced.ts): a yield every HOUSES_PIECE footprints, so the sand table's
 * frames go on while a world builds behind them. The same shapes. */
export function* houseShapesInPieces(list: readonly Footprint[], trim: Trim, seed = 1985, groundAt?: HeightFn, roadAt?: (x: number, y: number) => number, level: HouseLevel = 'near'): Pieces<Shapes> {
  const B = new Builder(), chimneys: number[] = [], counts: Record<string, number> = {}, built: Built[] = [], inside = othersIndex(list);
  const strip = (name: string) => trim.strips.find(s => s.name === name) ?? trim.strips[0]!;
  const opening = (name: string) => trim.openings.find(o => o.name === name)!;
  for (let n = 0; n < list.length; n++) {
    if (n % HOUSES_PIECE === HOUSES_PIECE - 1) yield;
    const given = list[n]!;
    // On the drawn ground: the walls from its lowest under the outline, the map's height kept over it.
    const f: Footprint = given.ground ? { ...given, base: given.ground.min, top: given.ground.min + (given.top - given.base) } : given;
    const numbers = createRng(seed * 7919 + n), random = () => numbers.next(), { area } = ringArea(f.ring);
    if (area < 4) continue;
    // By area, as trim.json's looks say; but a building of a garage's area as tall as a house is a small house (the
    // first pictures had such cottages as tall grey boxes).
    const byArea = LOOKS.find(l => area < l.below)!.look, box = orientedBox(f.ring);
    const look = byArea.name === 'garage' && f.top - f.base > SMALL_HOUSE ? LOOKS[2]!.look : byArea;
    const wall = pick(look.walls, random), roof = pick(look.roofs, random);
    // (Every house worn, none fresh: 0.55 to 0.95, the village study's B.)
    B.house.wear = 0.55 + random() * 0.4;
    // Each house starts its strips at its own place along them, so no two show the same patches and stains (the lead on
    // step 6: the same cloud-shaped blotches on every house).
    B.house.offset = random() * 30;
    B.house.base = f.base;
    B.house.n = n;
    B.house.top = -Infinity;
    B.house.tints = new Map([[wall, tintOf(trim, wall, random)], [roof, tintOf(trim, roof, random)]]);
    B.house.tints.set('roof_ridge', B.house.tints.get(roof)!);
    const rect = box.fill >= FILL;
    const kind = look.name + (rect ? '' : wings(f.ring, box) ? '_wings' : '_outline');
    counts[kind] = (counts[kind] ?? 0) + 1;
    const high = f.ground?.max ?? f.base;
    // Storeys: the old town's houses two; elsewhere two where the map's height says so (7 m and more), else one.
    const storeys = look.name === 'house' ? (f.oldTown || f.top - f.base >= 7 ? 2 : 1) : 1;
    const ctx: Ctx = { B, look, wall: strip(wall), roof: strip(roof), plinth: strip(plinthOf(look.name, !!f.oldTown, random)), terrace: strip('wall_concrete_block'), opening, random, f, strip, high, storeys, worst: { edge: Infinity, ratio: 0, forms: [], dormerOverRidge: -Infinity }, groundAt, roadAt, others: (x, y) => inside(x, y, n), far: level === 'far' };
    const parts = rect ? [box] : wings(f.ring, box);
    ctx.parts = parts?.length ?? 0;
    // Chimneys by the house's size (fewer, and mostly brick: the lead on step 6), on its largest wing only.
    const flues = look.chimneys ? (area < 90 ? (random() < 0.7 ? 1 : 0) : area < 250 ? 1 : 2) : 0;
    if (parts) parts.forEach((part, k) => boxBuilding({ ...ctx, flues: k === 0 ? flues : 0 }, part, chimneys));
    else outlineBuilding(ctx);
    built.push({ look: look.name, storeys, edge: ctx.worst.edge, roofOverWall: ctx.worst.ratio, oldTown: !!f.oldTown, forms: ctx.worst.forms, dormerOverRidge: ctx.worst.dormerOverRidge, n, top: B.house.top, paint: { wall, roof, wallTint: B.house.tints.get(wall)!, roofTint: B.house.tints.get(roof)! } });
  }
  yield;
  return {
    position: B.pos.done(), normal: B.nrm.done(), tangent: B.tan.done(), rect: B.rect.done(),
    tile: B.tile.done(), tint: B.tint.done(), info: B.info.done(), size: B.size.done(), index: B.index.done(), chimneys, counts, built, feet: B.feet,
  };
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
  const eaves = low ? c.high + low : c.high + PLINTH + (c.look.name === 'barn' ? 3.6 : c.storeys * STOREY_EAVES) + (c.random() - 0.5) * 0.5;
  const wallH = eaves - c.high;
  // The pitch: the look's, each building its own (±6°), lower on a wide outline, and no steeper than keeps the roof
  // within ROOF_OVER_WALL × the walls' height.
  let pitch = c.look.form === 'flat' ? 0 : c.look.pitch + (c.random() - 0.5) * 12;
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
  const doorWall = Math.floor(c.random() * 2) * 2;
  const forms = c.look.form === 'gable' ? roofPlan(who(box), sides, rise, c.random) : { half: -1, dormers: [], rules: [] };
  c.worst.forms.push(...forms.rules);
  for (let k = 0; k < 4; k++) {
    const a = corners[k]!, b = corners[(k + 1) % 4]!, isLong = k % 2 === 0, t = k === 0 ? -W / 2 : W / 2;
    if (isLong) wallFace(c, a, b, at(t), at(t), true, k === doorWall && c.look.name !== 'barn');
    else gableWall(c, a, b, k === 1 ? L / 2 : -L / 2, W, at, k === 1 ? 1 : -1, G, forms.half);
  }
  if (forms.half >= 0) {
    const [r0, r1] = hippedRoof(c.B, c.roof, G, L, W, eaves, rise, EAVES_OUT, forms.half);
    nearOnly(c, () => ridgeCap(c, G, r0, r1, eaves + rise));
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
      const s = (c.flues === 1 ? (c.random() - 0.5) * 0.5 : k === 0 ? -0.3 : 0.3) * L, p = G(s, (c.random() - 0.5) * 0.8, at(0) - 0.3);
      chimneys.push(p[0]!, p[1]!, p[2]!, Math.atan2(uy, ux), c.random() < 0.75 ? 0 : 1, c.B.house.n);
    }
  }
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
