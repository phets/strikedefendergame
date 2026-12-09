/**
 * The moving front's arrivals (a video game's rules; src/rules/front.ts, "The arrivals"): our platoons sent on the
 * mission's schedule, the stretch an arriving group chooses, the free place a tank takes in its line, and where a
 * column turns once it has chosen (the marks' chevrons). Pure.
 *
 * @module
 */
import { STEP } from './clock';
import type { XY } from './pattern';
import { placeAlong, routeOf, type Route } from './road';
import { joinedTo, nearestNode, shortestWay, type RoadGraph } from './roadGraph';
import type { Balance } from './spec';
import type { Battle } from './state';
import type { FrontState } from './front';
import { depthOf, frameOf, isWaterAt, leftOf, pointOf, type Frame, type FrontPlan, type FrontSpec } from './frontFrame';

/** A line's places for the tanks that join it: how many across a stretch, how far apart its rows stand, m, how many
 * rows, and how near another tank's place a place counts as taken, m. */
const PLACES = { across: 6, rowM: 40, rows: 3, takenM: 30 } as const;

/** How far along the axis an enemy tank of stretch `k` stands, `behind` m behind its line: a gap beyond ours, the far
 * edge at most. */
export const theirDepth = (f: FrontSpec, q: Frame, front: FrontState, k: number, behind: number): number => Math.min(q.length, front.line[k]! + f.theirs.gap + behind);

/** The stretch an arriving group joins: where its side is pushed back furthest (`sign` 1: ours, the least line; -1:
 * the enemy's, the greatest), of those within a metre the one with the fewest of its side's tanks on it (`on`), then
 * the lower. Never one closed by water where its side's line stands (the lowest stretch when all are). */
function weakest(f: FrontSpec, q: Frame, front: FrontState, sign: 1 | -1, on: readonly number[]): number {
  let best = -1;
  for (let k = 0; k < f.stretches; k++) {
    if (isWaterAt(f, k, sign > 0 ? front.line[k]! : theirDepth(f, q, front, k, 0))) continue;
    if (best < 0) { best = k; continue; }
    const d = (front.line[k]! - front.line[best]!) * sign;
    if (d < -1 || (d <= 1 && on[k]! < on[best]!)) best = k;
  }
  return Math.max(0, best);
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

/** Our platoons' own road on the roads `g`, for table `b`'s front: from its `ours.entry` (snapped to the nearest road
 * joined to it) toward the enemy's first entry; undefined when the mission names no entry of ours or no road joins
 * the two (our platoons then come by the enemy's first route, backwards). */
export function ourRoadOf(g: RoadGraph, b: Pick<Balance, 'front' | 'entries'>): Route | undefined {
  const from = b.front?.ours.entry, to = b.entries[0];
  if (!from || !to) return undefined;
  const end = nearestNode(g, to[0], to[1]), way = shortestWay(g, nearestNode(g, from[0], from[1], joinedTo(g, end)), end);
  return way && way.length >= 2 ? routeOf(way) : undefined;
}

/** Where one of our platoons' tanks is, `along` m along our road, and its heading there (rad): on our own road
 * (`f.road`) when the mission gives one, else on the enemy's first route driven the other way, from the position to
 * the front. Written into ON_ROAD. */
function onOurRoad(f: FrontSpec, first: Route, along: number): typeof ON_ROAD {
  const p = f.road ? placeAlong(f.road, along) : placeAlong(first, first.length - along);
  ON_ROAD.x = p.x;
  ON_ROAD.y = p.y;
  ON_ROAD.heading = f.road ? p.heading : p.heading + Math.PI;
  return ON_ROAD;
}

/** onOurRoad's answer (one object, written again for each tank). */
const ON_ROAD = { x: 0, y: 0, heading: 0 };

/** Our next platoon sent when it is due (the mission's schedule): its tanks on our road (onOurRoad), one behind the
 * other, the first at its start. */
export function sendPlatoon(s: Battle, b: Balance, f: FrontSpec, front: FrontState): void {
  const a = f.ours.arrive, road = s.routes[0];
  if (!a || !road || s.time < front.nextPlatoon) return;
  const p = onOurRoad(f, road, 0), hp = b.types[f.ours.type]?.hp ?? 100;
  for (let j = 0; j < a.tanks; j++) front.ours.push({ id: `p${front.platoons}-${j}`, x: p.x, y: p.y, heading: p.heading, hp, reloadAt: 0, stretch: -1, across: 0, behind: 0, isMoving: true, hurtByOwn: false, along: (a.ahead ?? 0) - j * b.column.gap });
  front.platoons++;
  front.nextPlatoon += a.every;
}

/** Whether one of the battle's buildings stands in the straight way from (x, y) on a road to the middle of stretch
 * `k`'s line `depth` m along the strip: within its reach of that way. A tank keeps to its road past such a place
 * (joinFront), so it leaves where a gap between the houses lets it through. */
function isHouseBetween(b: Balance, f: FrontSpec, q: Frame, x: number, y: number, depth: number, k: number): boolean {
  const across = leftOf(f, k) + f.width / 2, dx = f.from[0] + q.ux * depth + q.rx * across - x, dy = f.from[1] + q.uy * depth + q.ry * across - y, d2 = dx * dx + dy * dy || 1;
  for (const st of b.structures ?? []) {
    const t = Math.max(0, Math.min(1, ((st.x - x) * dx + (st.y - y) * dy) / d2));
    if (Math.hypot(x + dx * t - st.x, y + dy * t - st.y) < st.reach) return true;
  }
  return false;
}

/** The arrivals that choose and join this step (the module's note): each enemy column vehicle on its road and each
 * of our platoons' tanks on ours. A tank leaves its road `join.leave` m short of its line, or, while a house stands in
 * its way there (isHouseBetween), as soon as none does, `join.leave` m past its line at the latest. `oursOn` and `theirsOn` are the step's counts of each side's running tanks on each
 * stretch (src/rules/front.ts countTanks), raised by each tank that joins. */
export function joinFront(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState, oursOn: number[], theirsOn: number[]): void {
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0 || v.at || v.wave < 0) continue;
    const p = placeAlong(s.routes[v.route]!, v.along), depth = depthOf(f, q, p.x, p.y), key = `e${v.wave}`;
    let k = front.joins[key];
    if (k === undefined) {
      const to = weakest(f, q, front, -1, theirsOn);
      if (depth > theirDepth(f, q, front, to, 0) + f.join.choose) continue;
      k = front.joins[key] = to;
    }
    const line = theirDepth(f, q, front, k, 0);
    if (depth > line + f.join.leave || (depth > line - f.join.leave && isHouseBetween(b, f, q, p.x, p.y, line, k))) continue;
    Object.assign(v, freePlace(f, k, s.vehicles.filter(w => w.hp > 0 && w.stretch === k)), { at: { x: p.x, y: p.y }, stretch: k, facing: p.heading, isMoving: true, reloadAt: s.time });
    theirsOn[k]!++;
  }
  const road = s.routes[0];
  if (!road) return;
  for (const t of front.ours) {
    if (t.along === undefined || t.hp <= 0) continue;
    t.along += b.column.speed * STEP;
    if (t.along < 0) continue;
    const p = onOurRoad(f, road, t.along), depth = depthOf(f, q, p.x, p.y), key = `p${t.id.slice(1, t.id.indexOf('-'))}`;
    t.x = p.x;
    t.y = p.y;
    t.heading = p.heading;
    const k = front.joins[key] ?? weakest(f, q, front, 1, oursOn);
    const line = front.line[k]!, isShort = depth < line - f.join.leave || (depth < line + f.join.leave && isHouseBetween(b, f, q, p.x, p.y, line, k));
    if (isShort && t.along < (f.road ?? road).length) continue;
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
