/**
 * The moving front's arrivals (a video game's rules; src/rules/front.ts, "The arrivals"): our platoons sent on the
 * mission's schedule, the stretch an arriving group chooses, the free place a tank takes in its line, and where a
 * column turns once it has chosen (the marks' chevrons). Pure.
 *
 * @module
 */
import { STEP } from './clock';
import type { XY } from './pattern';
import { placeAlong } from './road';
import type { Balance } from './spec';
import type { Battle } from './state';
import type { FrontState } from './front';
import { depthOf, frameOf, leftOf, pointOf, type Frame, type FrontPlan, type FrontSpec } from './frontFrame';

/** A line's places for the tanks that join it: how many across a stretch, how far apart its rows stand, m, how many
 * rows, and how near another tank's place a place counts as taken, m. */
const PLACES = { across: 6, rowM: 40, rows: 3, takenM: 30 } as const;

/** How far along the axis an enemy tank of stretch `k` stands, `behind` m behind its line: a gap beyond ours, the far
 * edge at most. */
export const theirDepth = (f: FrontSpec, q: Frame, front: FrontState, k: number, behind: number): number => Math.min(q.length, front.line[k]! + f.theirs.gap + behind);

/** The stretch an arriving group joins: where its side is pushed back furthest (`sign` 1: ours, the least line; -1:
 * the enemy's, the greatest), of those within a metre the one with the fewest of its side's tanks on it (`on`), then
 * the lower. */
function weakest(front: FrontState, n: number, sign: 1 | -1, on: readonly number[]): number {
  let best = 0;
  for (let k = 1; k < n; k++) {
    const d = (front.line[k]! - front.line[best]!) * sign;
    if (d < -1 || (d <= 1 && on[k]! < on[best]!)) best = k;
  }
  return best;
}

/** A free place in a stretch's line for a tank that joins it: of the line's rows from the front, the first with a
 * place no running tank of `taken` (each one's across and behind, m) stands near, and in it the place furthest from
 * them (the leftmost of equals); the last row's when every row is full. */
function freePlace(f: FrontPlan, k: number, taken: readonly { across?: number; behind?: number }[]): { across: number; behind: number } {
  let across = 0, behind = 0;
  for (let row = 0; row < PLACES.rows; row++) {
    let room = -1;
    behind = row * PLACES.rowM;
    for (let i = 0; i < PLACES.across; i++) {
      const at = leftOf(f, k) + ((i + 0.5) * f.width) / PLACES.across;
      let near = Infinity;
      for (const t of taken) if ((t.behind ?? 0) === behind) near = Math.min(near, Math.abs((t.across ?? 0) - at));
      if (near > room) { room = near; across = at; }
    }
    if (room >= PLACES.takenM) break;
  }
  return { across, behind };
}

/** Our next platoon sent when it is due (the mission's schedule): its tanks on our road, one behind the other, the
 * first at its start. Our road is the enemy's first route driven the other way: from the position to the front. */
export function sendPlatoon(s: Battle, b: Balance, f: FrontSpec, front: FrontState): void {
  const a = f.ours.arrive, road = s.routes[0];
  if (!a || !road || s.time < front.nextPlatoon) return;
  const p = placeAlong(road, road.length), hp = b.types[f.ours.type]?.hp ?? 100;
  for (let j = 0; j < a.tanks; j++) front.ours.push({ id: `p${front.platoons}-${j}`, x: p.x, y: p.y, heading: p.heading + Math.PI, hp, reloadAt: 0, stretch: -1, across: 0, behind: 0, isMoving: true, hurtByOwn: false, along: (a.ahead ?? 0) - j * b.column.gap });
  front.platoons++;
  front.nextPlatoon += a.every;
}

/** The arrivals that choose and join this step (the module's note): each enemy column vehicle on its road and each
 * of our platoons' tanks on ours; `oursOn` and `theirsOn` are the step's counts of each side's running tanks on each
 * stretch (src/rules/front.ts countTanks), raised by each tank that joins. */
export function joinFront(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState, oursOn: number[], theirsOn: number[]): void {
  const n = f.stretches;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0 || v.at || v.wave < 0) continue;
    const p = placeAlong(s.routes[v.route]!, v.along), depth = depthOf(f, q, p.x, p.y), key = `e${v.wave}`;
    let k = front.joins[key];
    if (k === undefined) {
      const to = weakest(front, n, -1, theirsOn);
      if (depth > theirDepth(f, q, front, to, 0) + f.join.choose) continue;
      k = front.joins[key] = to;
    }
    if (depth > theirDepth(f, q, front, k, 0) + f.join.leave) continue;
    Object.assign(v, freePlace(f, k, s.vehicles.filter(w => w.hp > 0 && w.stretch === k)), { at: { x: p.x, y: p.y }, stretch: k, facing: p.heading, isMoving: true, reloadAt: s.time });
    theirsOn[k]!++;
  }
  const road = s.routes[0];
  if (!road) return;
  for (const t of front.ours) {
    if (t.along === undefined || t.hp <= 0) continue;
    t.along += b.column.speed * STEP;
    if (t.along < 0) continue;
    const p = placeAlong(road, road.length - t.along), depth = depthOf(f, q, p.x, p.y), key = `p${t.id.slice(1, t.id.indexOf('-'))}`;
    t.x = p.x;
    t.y = p.y;
    t.heading = p.heading + Math.PI;
    const k = front.joins[key] ?? weakest(front, n, 1, oursOn);
    if (depth < front.line[k]! - f.join.leave && t.along < road.length) continue;
    front.joins[key] = k;
    Object.assign(t, freePlace(f, k, front.ours.filter(w => w.hp > 0 && w.stretch === k)), { stretch: k, along: undefined, reloadAt: s.time });
    oursOn[k]!++;
  }
}

/** Where the enemy's column `wave` turns to once it has chosen its stretch (the marks' chevrons): the middle of that
 * stretch's enemy line, m; null before it chooses, and in a battle without a front. */
export function turnOf(s: Battle, wave: number): XY | null {
  const f = s.cfg.front, k = s.front?.joins[`e${wave}`];
  return f && k !== undefined ? pointOf(f, theirDepth(f, frameOf(f), s.front!, k, 0), leftOf(f, k) + f.width / 2) : null;
}
