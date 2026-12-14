/**
 * The moving front's meeting (a video game's rules; src/rules/front.ts, "The meeting"; the build plan 2's A5): in a
 * mission whose front is a `meeting`, there is no line and no held ground at the start. Both sides drive in by their
 * roads, the enemy's columns as any column, our platoons on our road. When one of our tanks on its road and one of
 * the enemy's on its road are within a tank's reach of each other (`fire.range`), the line forms: across every
 * stretch, with the middle between that pair halfway between the two lines. The two columns that met fan out (each of
 * their tanks on the map takes the stretch with the fewest of its side, the nearest of equals, then the lower, and a
 * free place in its line, setting off one after another, `stagger.fan` s apart), for a while at their own fast speed (`move.fan`, src/rules/front.ts driveTanks), so each
 * stretch has its share soon; every later arrival joins as in any front mission. Until the line forms no stretch moves,
 * nobody fires, nothing is won, and the front wears no hold (nor does a column at the post: on a front only the line
 * wears it, src/rules/step.ts wearHolds). Pure; no dice.
 *
 * @module
 */
import { STEP } from './clock';
import type { XY } from './pattern';
import { placeAlong } from './road';
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';
import type { FrontState, FrontTank } from './front';
import { onOurRoad } from './frontArrive';
import { joinLine } from './frontBound';
import { depthOf, standOffOf, frameOf, gapToPoint, isWaterAt, leftOf, pointOf, type Frame, type FrontSpec } from './frontFrame';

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
    const across = leftOf(f, k) + f.width / 2, d = gapToPoint(f, q, x, y, depth, across);
    if (best < 0 || ON[k]! < ON[best]! || (ON[k] === ON[best] && d < near - 1e-6)) { best = k; near = d; }
  }
  return Math.max(0, best);
}

/** The line formed where PAIR met: our line on every stretch half the enemy's stand-off (src/rules/frontFrame.ts standOffOf) short of the pair's middle (never off the
 * strip), then both columns fanned out: each of our tanks on its road and on the map, and each vehicle on the map of
 * the enemy's column that met, in the lists' order. */
function formLine(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState): void {
  const ours = PAIR.ours!, theirs = PAIR.theirs!, gap = standOffOf(f);
  const mid = (depthOf(f, q, ours.x, ours.y) + depthOf(f, q, PAIR.at.x, PAIR.at.y)) / 2, at = Math.max(0, Math.min(q.length - f.won, mid - gap / 2)), far = Math.min(q.length, at + gap);
  for (let k = 0; k < f.stretches; k++) { front.line[k] = at; ON[k] = 0; }
  delete front.isForming;
  front.formedAt = s.time;
  let n = 0;
  for (const t of front.ours) {
    if (t.along === undefined || t.along < 0 || t.hp <= 0) continue;
    const k = fanTo(f, q, at, t.x, t.y);
    Object.assign(t, { along: undefined, reloadAt: s.time });
    joinLine(s, b, f, q, front, t, t, k, true, n++ * f.stagger.fan);
    ON[k]!++;
  }
  n = 0;
  for (let k = 0; k < f.stretches; k++) ON[k] = 0;
  for (const v of s.vehicles) {
    if (v.wave !== theirs.wave || !isOnRoad(v)) continue;
    const p = placeAlong(s.routes[v.route]!, v.along), k = fanTo(f, q, far, p.x, p.y);
    Object.assign(v, { at: { x: p.x, y: p.y }, facing: p.heading, reloadAt: s.time });
    joinLine(s, b, f, q, front, v, v.at!, k, false, n++ * f.stagger.fan);
    ON[k]!++;
  }
}

/** One step of a meeting before its line has formed (the module's note): our platoons driven on along our road, and
 * the line formed once a pair is within a tank's reach. */
export function stepMeeting(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState): void {
  driveOurRoad(s, b, f, front);
  if (findPair(s, front) <= f.fire.range) formLine(s, b, f, q, front);
}

/** The two heads of a meeting before its line forms, for the picture: our tank and the enemy's vehicle nearest each
 * other, both on their roads and on the map; null while either side has none there. */
export function meetingOf(s: Battle): { ours: XY; theirs: XY } | null {
  const front = s.front;
  if (!front?.isForming || findPair(s, front) === Infinity) return null;
  return { ours: { x: PAIR.ours!.x, y: PAIR.ours!.y }, theirs: { x: PAIR.at.x, y: PAIR.at.y } };
}

/** A closing column's cue as the marks read it (src/ui/columnCues.ts ColumnCue, the same shape; a `join`). */
interface ColumnCue { kind: 'join'; from: XY; heading: number; to: XY; stretch: number }

/** The cue of `side`'s column while the two close on each other in a meeting (for the picture: where the meeting is
 * expected, from the first second both are on the map): from its head on its road, its heading there (rad, clockwise
 * from north), to where its line would stand if the line formed between the two heads as they are now (formLine's
 * rule: ours half a gap short of the heads' middle, the enemy's a gap beyond; across the strip where that middle is),
 * and the stretch there. The heads drive at one speed, so the place hardly moves as they close. None once the line
 * has formed, while either side has no tank on the map, and in any other battle. */
export function closingCuesOf(s: Battle, side: 'ours' | 'theirs'): ColumnCue[] {
  const f = s.cfg.front, front = s.front;
  if (!f || !front?.isForming || findPair(s, front) === Infinity) return [];
  const q = frameOf(f), ours = PAIR.ours!, theirs = PAIR.theirs!, gap = standOffOf(f), mx = (ours.x + PAIR.at.x) / 2, my = (ours.y + PAIR.at.y) / 2;
  const at = Math.max(0, Math.min(q.length - f.won, depthOf(f, q, mx, my) - gap / 2)), across = Math.max(leftOf(f, 0), Math.min(leftOf(f, f.stretches), (mx - f.from[0]) * q.rx + (my - f.from[1]) * q.ry));
  const stretch = Math.max(0, Math.min(f.stretches - 1, Math.floor((across - leftOf(f, 0)) / f.width)));
  if (side === 'ours') return [{ kind: 'join', from: { x: ours.x, y: ours.y }, heading: ours.heading, to: pointOf(f, at, across), stretch }];
  return [{ kind: 'join', from: { x: PAIR.at.x, y: PAIR.at.y }, heading: placeAlong(s.routes[theirs.route]!, theirs.along).heading, to: pointOf(f, Math.min(q.length, at + gap), across), stretch }];
}
