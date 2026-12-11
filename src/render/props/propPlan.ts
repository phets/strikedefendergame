/**
 * Where the farm and village kits' props stand (in the strike video game; the lead, 2026-12-02: "place them at the
 * READMEs' real-world densities"): a pure, seeded plan from the patch's own data, the same every battle.
 *
 * - **Farm** (assets/props/farm/README.md): round bales in loose rows along the baler's path in every stubble field,
 *   8 to 15 a hectare; a tractor at work in about one field in five; firewood against nearly every house's and barn's
 *   sunny (south) side; one or two bale stacks and, at most farms, a tractor in each barn's yard.
 * - **Village** (assets/props/village/README.md): a car or two in front of or beside about one house in three, on its
 *   street side; a corrugated shed behind about one house in four; in each village (a cluster of a dozen houses or
 *   more) a telephone box near its middle on the through road, two bus shelters facing each other across it, and a
 *   place-name sign on each road where it leaves the village.
 *
 * Every prop's footprint (its half sizes along its own axes, a row of circles along its long side) clear of the houses,
 * the hedges, the roads and every prop placed before it; a car only on a yard plot or a parking strip beside the road
 * (the lead's review of #422: a car in a hedge, another across the kerb). Pasture fences wait for the meadows that hold
 * livestock (no data says which); the border kit for the border's course.
 *
 * @module
 */


import { toDrive, type Drive } from '../houses/drives';
import { drain, type Pieces } from '../core/paced';
import { createRng } from '../../rules/rng';
import { CLEAR, circlesOf, hedgeField, shapeOf, type PropPlace, type PropSite, type Put } from './propPlacement';
import { fieldProps } from './fieldProps';
import { houseProps } from './houseProps';
import { gardenProps } from './gardenProps';
import { villageProps, villages } from './villageProps';

/** The most of any one piece (the bales of a big patch) on a 2 km square table, and that table's ground, m²: a bigger
 * table's cap grows with its ground (Geisa's big table, 13 km²: the same cap thinned its bales to a third). */
const MOST = 2500, MOST_GROUND = 4e6;

/** The props of `site`, seeded by `seed`. */
export function propPlan(site: PropSite, seed = 1985): PropPlace[] {
  return drain(propPlanInPieces(site, seed));
}

/** propPlan in pieces (paced.ts): it yields after the fields' props and after each house's and each village's, so the
 * world's build behind the table spreads it over frames (its 130 ms in one, in the strike video game, 2026-12-09); the
 * same plan, its numbers drawn in the same order. */
export function* propPlanInPieces(site: PropSite, seed = 1985): Pieces<PropPlace[]> {
  const out: PropPlace[] = [], numbers = createRng(seed), r = () => numbers.next(), counts = new Map<string, number>(), hedgeAt = hedgeField(site.hedges);
  const f = site.fields, most = Math.round(MOST * Math.max(1, ((f.n - 1) * ((f.ny ?? f.n) - 1) * f.step * f.step) / MOST_GROUND));
  // (The drives by cells of 16 m: a prop other than a car keeps off them, so every car has its way out.)
  const driveCells = new Map<string, Drive[]>(), DC = 16;
  for (const d of site.drives ?? []) for (let i = Math.floor(Math.min(d.ax, d.bx) / DC) - 1; i <= Math.floor(Math.max(d.ax, d.bx) / DC) + 1; i++) for (let j = Math.floor(Math.min(d.ay, d.by) / DC) - 1; j <= Math.floor(Math.max(d.ay, d.by) / DC) + 1; j++) (driveCells.get(`${i},${j}`) ?? driveCells.set(`${i},${j}`, []).get(`${i},${j}`)!).push(d);
  const offDrives = (q: { x: number; y: number; r: number }) => (driveCells.get(`${Math.floor(q.x / DC)},${Math.floor(q.y / DC)}`) ?? []).every(d => toDrive(d, q.x, q.y) > q.r + CLEAR.drive);
  // (Every circle placed so far, in cells of 8 m, for the props' own overlaps.)
  const placed = new Map<string, { x: number; y: number; r: number }[]>(), CELL = 8;
  const isFree = (c: { x: number; y: number; r: number }) => {
    const i0 = Math.floor(c.x / CELL), j0 = Math.floor(c.y / CELL);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const o of placed.get(`${i},${j}`) ?? []) if (Math.hypot(o.x - c.x, o.y - c.y) < o.r + c.r + CLEAR.prop) return false;
    return true;
  };
  const put: Put = (kit, piece, x, y, turn, how = {}) => {
    const c = counts.get(piece) ?? 0;
    if (c >= most) return false;
    const circles = circlesOf(piece, x, y, turn), house = how.wall ? CLEAR.wall : CLEAR.house;
    if (!circles.every(q => site.houseAt(q.x, q.y) > q.r + house && hedgeAt(q.x, q.y) > q.r + CLEAR.hedge && site.roadAt(q.x, q.y) > q.r + CLEAR.road && isFree(q) && (how.car || offDrives(q)))) return false;
    // (A car only on a yard plot or a parking strip beside the road.)
    if (how.car && site.plotAt(x, y) !== 2 && site.roadAt(x, y) > CLEAR.strip) return false;
    for (const q of circles) { const key = `${Math.floor(q.x / CELL)},${Math.floor(q.y / CELL)}`; (placed.get(key) ?? placed.set(key, []).get(key)!).push(q); }
    counts.set(piece, c + 1);
    out.push({ kit, piece, x, y, turn });
    return true;
  };
  fieldProps(site, r, put);
  yield;
  const shapes = site.houses.map(h => shapeOf(h.ring));
  for (const [k, h] of site.houses.entries()) { houseProps(site, h.isBarn, shapes[k]!, r, put); yield; }
  for (const [k, h] of site.houses.entries()) { if (!h.isBarn) gardenProps(site, shapes[k]!, r, put); yield; }
  for (const v of villages(site.houses, shapes)) { villageProps(site, v, r, put); yield; }
  return out;
}
