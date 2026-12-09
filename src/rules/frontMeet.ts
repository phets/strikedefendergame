/**
 * The moving front's meeting (a video game's rules; src/rules/front.ts, "The meeting"; the build plan 2's A5): in a
 * mission whose front is a `meeting`, there is no line and no held ground at the start. Both sides drive in by their
 * roads, the enemy's columns as any column, our platoons on our road. When one of our tanks on its road and one of
 * the enemy's on its road are within a tank's reach of each other (`fire.range`), the line forms: across every
 * stretch, with the middle between that pair halfway between the two lines. The two columns that met fan out (each of
 * their tanks on the map takes the stretch with the fewest of its side, the nearest of equals, then the lower, and a
 * free place in its line); every later arrival joins as in any front mission. Until the line forms no stretch moves,
 * nobody fires, nothing is won, and the front wears no hold. Pure; no dice.
 *
 * @module
 */
import { STEP } from './clock';
import type { XY } from './pattern';
import { placeAlong } from './road';
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';
import type { FrontState, FrontTank } from './front';
import { freePlace, onOurRoad } from './frontArrive';
import { depthOf, isWaterAt, leftOf, type Frame, type FrontSpec } from './frontFrame';

/** The pair that meets (found by `findPair`): our tank, the enemy's vehicle and where that one is on its road. */
const PAIR: { ours: FrontTank | null; theirs: Vehicle | null; at: XY } = { ours: null, theirs: null, at: { x: 0, y: 0 } };

/** Each stretch's tanks of the side that fans out (kept between steps: no list is made in a step). */
const ON: number[] = [];

/** Whether enemy vehicle `v` drives on its road, on the map. */
const isOnRoad = (v: Vehicle): boolean => v.hp > 0 && v.along >= 0 && !v.at && v.wave >= 0;

/** Our platoons' tanks driven on along our road (none joins: there is no line yet), each as far as the road's end. */
function driveOurRoad(s: Battle, b: Balance, f: FrontSpec, front: FrontState): void {
  const road = s.routes[0];
  if (!road) return;
  const end = (f.road ?? road).length;
  for (const t of front.ours) {
    if (t.along === undefined || t.hp <= 0) continue;
    t.along = Math.min(end, t.along + b.column.speed * STEP);
    if (t.along < 0) continue;
    const p = onOurRoad(f, road, t.along);
    t.x = p.x;
    t.y = p.y;
    t.heading = p.heading;
    t.isMoving = t.along < end;
  }
}

/** The nearest pair of one of our tanks and one of the enemy's vehicles, both on their roads and on the map, written
 * into PAIR; how far apart they are, m (Infinity with no such pair). */
function findPair(s: Battle, front: FrontState): number {
  let least = Infinity;
  PAIR.ours = null;
  PAIR.theirs = null;
  for (const v of s.vehicles) {
    if (!isOnRoad(v)) continue;
    const p = placeAlong(s.routes[v.route]!, v.along);
    for (const t of front.ours) {
      if (t.along === undefined || t.along < 0 || t.hp <= 0) continue;
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d >= least) continue;
      least = d;
      PAIR.ours = t;
      PAIR.theirs = v;
      PAIR.at.x = p.x;
      PAIR.at.y = p.y;
    }
  }
  return least;
}

/** The stretch a tank at (x, y) takes as its column fans out: of the stretches open where its side's line stands
 * (`depth` m along the strip), the one with the fewest of its side (ON), of equals the one whose line's middle is
 * nearest it, then the lower (the lowest stretch when water closes them all). */
function fanTo(f: FrontSpec, q: Frame, depth: number, x: number, y: number): number {
  let best = -1, near = Infinity;
  for (let k = 0; k < f.stretches; k++) {
    if (isWaterAt(f, k, depth)) continue;
    const across = leftOf(f, k) + f.width / 2, d = Math.hypot(f.from[0] + q.ux * depth + q.rx * across - x, f.from[1] + q.uy * depth + q.ry * across - y);
    if (best < 0 || ON[k]! < ON[best]! || (ON[k] === ON[best] && d < near - 1e-6)) { best = k; near = d; }
  }
  return Math.max(0, best);
}

/** The line formed where PAIR met: our line on every stretch half a gap short of the pair's middle (never off the
 * strip), then both columns fanned out: each of our tanks on its road and on the map, and each vehicle on the map of
 * the enemy's column that met, in the lists' order. */
function formLine(s: Battle, f: FrontSpec, q: Frame, front: FrontState): void {
  const ours = PAIR.ours!, theirs = PAIR.theirs!, gap = f.theirs.gap;
  const mid = (depthOf(f, q, ours.x, ours.y) + depthOf(f, q, PAIR.at.x, PAIR.at.y)) / 2, at = Math.max(0, Math.min(q.length - f.won, mid - gap / 2)), far = Math.min(q.length, at + gap);
  for (let k = 0; k < f.stretches; k++) { front.line[k] = at; ON[k] = 0; }
  delete front.isForming;
  for (const t of front.ours) {
    if (t.along === undefined || t.along < 0 || t.hp <= 0) continue;
    const k = fanTo(f, q, at, t.x, t.y);
    Object.assign(t, freePlace(f, k, front.ours.filter(w => w.hp > 0 && w.stretch === k)), { stretch: k, along: undefined, reloadAt: s.time, isMoving: true });
    ON[k]!++;
  }
  for (let k = 0; k < f.stretches; k++) ON[k] = 0;
  for (const v of s.vehicles) {
    if (v.wave !== theirs.wave || !isOnRoad(v)) continue;
    const p = placeAlong(s.routes[v.route]!, v.along), k = fanTo(f, q, far, p.x, p.y);
    Object.assign(v, freePlace(f, k, s.vehicles.filter(w => w.hp > 0 && w.stretch === k)), { at: { x: p.x, y: p.y }, stretch: k, facing: p.heading, isMoving: true, reloadAt: s.time });
    ON[k]!++;
  }
}

/** One step of a meeting before its line has formed (the module's note): our platoons driven on along our road, and
 * the line formed once a pair is within a tank's reach. */
export function stepMeeting(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState): void {
  driveOurRoad(s, b, f, front);
  if (findPair(s, front) <= f.fire.range) formLine(s, f, q, front);
}

/** The two heads of a meeting before its line forms, for the picture: our tank and the enemy's vehicle nearest each
 * other, both on their roads and on the map; null while either side has none there. */
export function meetingOf(s: Battle): { ours: XY; theirs: XY } | null {
  const front = s.front;
  if (!front?.isForming || findPair(s, front) === Infinity) return null;
  return { ours: { x: PAIR.ours!.x, y: PAIR.ours!.y }, theirs: { x: PAIR.at.x, y: PAIR.at.y } };
}
