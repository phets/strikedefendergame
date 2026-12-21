/**
 * The enemy's vehicles that stand off the strip (a video game's rules; src/rules/front.ts; the owner, 2026-12-21, of
 * GEISA SOUTH's start: "red should be along the ulster going north, on the eastern bank. Red should send
 * reinforcements to try to retake the northern bridge. the frontline with red and blue should also continue along the
 * border going south west"):
 *
 * - **His held lines** (`front.theirs.held`, the twin of our `front.held`, src/rules/frontPush.ts heldPostsOf): a
 *   vehicle of his on each post at the start (`r<n>`, `stand: 'post'`), facing our nearest tank. It stands there;
 *   it belongs to no stretch, so it never moves a line and never bounds.
 * - **His assault columns** (a mission's wave `assault`): a column that drives its whole road (to a position of the
 *   mission, `to`) and does not join the line on its way; at its road's end each vehicle stands and fights there
 *   (`stand: 'assault'`). GEISA SOUTH's come up the B278 on the Ulster's east bank to the north bridge.
 * - **Their fight:** each fires, at its reload, at the nearest running tank of ours within its reach, and our posts'
 *   tanks fire at them (src/rules/frontFire.ts); a shot takes the share a standing or a driving target takes.
 * - **The point we keep** (`front.keep`: a place and a radius, m; GEISA SOUTH's: the north bridge's far end): the
 *   mission is lost at once when no running tank of ours stands within the radius and one of his running vehicles
 *   does (src/rules/step.ts wearHolds, as a border crossed in BORDER): the bridge retaken is the line broken. The cue
 *   is the world: the bridge's HOLD mark, the red chevrons of his push up the east bank to it, his column on the road.
 *
 * Pure; no dice.
 *
 * @module
 */
import { placeAlong } from './road';
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';
import type { FrontState, FrontTank } from './front';
import type { FrontSpec } from './frontFrame';

/** His held lines' vehicles at a battle's start on front `f` of table `b` (the module's note), the battle's road
 * `along` m long given as their road's end (no column queues behind them). */
export function heldVehiclesOf(b: Balance, f: FrontSpec, front: FrontState, along: number): Vehicle[] {
  return (f.theirPosts ?? []).map((p, n) => {
    const near = nearestOurs(front.ours, p.x, p.y), facing = near ? Math.atan2(near.x - p.x, near.y - p.y) : p.heading;
    return { id: `r${n}`, type: f.theirs.type, route: 0, slot: 0, along, hp: b.types[f.theirs.type]?.hp ?? 100, reloadAt: 0, wave: -1, at: { x: p.x, y: p.y }, facing, stand: 'post' as const };
  });
}

/** The running tank of ours nearest (x, y) on the map (on its line, a post, or on its road), or null. */
function nearestOurs(ours: readonly FrontTank[], x: number, y: number, reach = Infinity): FrontTank | null {
  let best: FrontTank | null = null, least = reach;
  for (const t of ours) {
    if (t.hp <= 0 || (t.along !== undefined && t.along < 0)) continue;
    const d = Math.hypot(t.x - x, t.y - y);
    if (d <= least) { best = t; least = d; }
  }
  return best;
}

/** An assault column's vehicle `v` at its road's end: it stands there and fights (the module's note). */
export function standAtEnd(s: Battle, v: Vehicle): void {
  const p = placeAlong(s.routes[v.route]!, v.along);
  Object.assign(v, { at: { x: p.x, y: p.y }, facing: p.heading, isMoving: false, reloadAt: s.time, stand: 'assault' as const });
}

/** The tank of ours an enemy vehicle that stands (a post or an assault's, `v`) fires at: the nearest running one in
 * reach `range` m, or null. */
export const standTarget = (s: Battle, v: Vehicle, range: number): FrontTank | null => (v.at && s.front ? nearestOurs(s.front.ours, v.at.x, v.at.y, range) : null);

/** Whether the point front `f` keeps is lost in battle `s` (the module's note). False on a front that keeps none. */
export function isKeepLost(s: Battle, f: Pick<FrontSpec, 'keep'>): boolean {
  const k = f.keep, front = s.front;
  if (!k || !front || front.isForming) return false;
  const [x, y] = k.at, r = k.radius;
  if (front.ours.some(t => t.hp > 0 && t.along === undefined && Math.hypot(t.x - x, t.y - y) <= r)) return false;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || (!v.at && v.along < 0)) continue;
    const p = v.at ?? placeAlong(s.routes[v.route]!, v.along);
    if (Math.hypot(p.x - x, p.y - y) <= r) return true;
  }
  return false;
}
