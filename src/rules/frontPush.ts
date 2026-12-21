/**
 * The push along a road (a video game's rules; src/rules/front.ts; the owner, 2026-12-20, of ULSTER's road through the
 * south woods into Geisa's north-west quarter: "another set of blue chevrons along the road to NW geisa, which blue
 * units should use"; "a unit should stop every X meters along the road to control the road and create a new border";
 * "X is based on the distance between tanks that creates a continuous border. If more blue reinforcements are needed,
 * put them there"): a front mission may name a stretch of our road to take (`front.push`: where it begins and where it
 * ends, two points on or by our road, and the push's own platoons).
 *
 * - **The posts:** the road from the push's start to its end is cut into equal pieces, each no longer than a tank's
 *   reach (`fire.range`), so the posts at their ends (the start and the end among them) stand closer together than
 *   the diameter of a unit's zone (src/render/marks/frontZones.ts: a circle of half the reach round each unit); two
 *   neighbours' circles always overlap, so the posts' zones are one band along the road with no gap, a border of ours
 *   (`postsOf`, `spacingOf`). The spacing is the road's length over (its length over the reach, rounded down, plus one).
 * - **Who holds them:** the push's own platoons (`push.arrive`, a platoon schedule as our others', ids `q<n>-<j>`) come
 *   by our road, and each tank of theirs stops at the first post on its way that no live tank of ours holds, and holds
 *   it there, on the road: the first post first, then the next, so the posts held are the road behind the head of the
 *   column. One whose posts ahead are all held joins the line as any platoon of ours. A post whose tank is knocked
 *   out is free again for the next.
 * - **Reinforcements:** a platoon of the push is sent at its time only while more posts stand free than the push's
 *   tanks still on the road (`pushNeeded`), so the push brings as many tanks as the road takes, no more; losses are
 *   replaced by the next.
 * - **A post's tank** stands still on its post, facing along the road, counted on the stretch its post lies on: it
 *   fires as a line tank of that stretch and takes fire as one, and it also fires at the enemy's vehicles driving the
 *   road within its reach (the road is controlled; src/rules/frontFire.ts). It never moves its stretch's line and
 *   never bounds (src/rules/front.ts countTanks, src/rules/frontBound.ts).
 *
 * The cue is the units themselves: the column driving the road, a tank stopping at each post, and the posts' zones
 * joining into one blue band along the road; and the chevron train the mission's objectives draw along it. Pure; no
 * dice.
 *
 * @module
 */
import { placeAlong, routeOf, type Route } from './road';
import type { Balance } from './spec';
import type { Battle } from './state';
import type { FrontState, FrontTank } from './front';
import { acrossOf, depthOf, frameOf, leftOf, type FrontSpec, type PlatoonPlan } from './frontFrame';
import { aheadOf, onOurRoad } from './frontArrive';

/** A push along our road in a mission's file (`front.push`): where it begins and where it ends (points on or near our
 * road, m, the area's frame) and its own platoons' schedule. */
export interface PushPlan { from: [number, number]; to: [number, number]; arrive: PlatoonPlan }

/** One post of the push: how far along our road, m, and its place and the road's heading there; or one of a line
 * held from the start (`held`: its `along` is along its own line, and a tank of ours stands on it at the start). */
export interface Post { along: number; x: number; y: number; heading: number; held?: true;
  /** A held line's post: the line's number in `front.held`. */
  line?: number }

/** Where along route `r` it passes nearest the point `p`, m (on its segments). */
export function alongNearest(r: Route, p: readonly [number, number]): number {
  let best = 0, gap = Infinity;
  for (let k = 1; k < r.pts.length; k++) {
    const a = r.pts[k - 1]!, b = r.pts[k]!, dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)), d = Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
    if (d < gap) { gap = d; best = r.cum[k - 1]! + t * (r.cum[k]! - r.cum[k - 1]!); }
  }
  return best;
}

/** The posts' spacing along a road `length` m long for a tank's reach `range` m (the module's note): the length over
 * (the length over the reach, rounded down, plus one): always under the reach. */
export const spacingOf = (length: number, range: number): number => length / (Math.floor(length / range) + 1);

/** The posts of push `p` on our road `road` with a tank's reach `range` m (the module's note), from its start to its
 * end, in order. */
export function postsOf(p: Pick<PushPlan, 'from' | 'to'>, road: Route, range: number): Post[] {
  const a0 = alongNearest(road, p.from), a1 = alongNearest(road, p.to), length = Math.max(0, a1 - a0), step = spacingOf(length, range), n = Math.round(length / (step || 1));
  return Array.from({ length: n + 1 }, (_, i) => { const along = a0 + i * step, q = placeAlong(road, along); return { along, x: q.x, y: q.y, heading: q.heading }; });
}

/** The posts of the lines our side holds from the start (`front.held`: each a line of points, m; the owner,
 * 2026-12-21, of GEISA SOUTH: "a continuous frontline from the border, along the road to NW geisa, north along the
 * ulster up to and including the north bridge"): each line cut into equal pieces no longer than a tank's reach
 * `range` m (spacingOf), a post at each end of each piece, so the posts' zones overlap along the whole line. */
export function heldPostsOf(lines: readonly (readonly [number, number])[][], range: number): Post[] {
  const out: Post[] = [];
  lines.forEach((line, k) => {
    const road = routeOf(line.map(p => [p[0], p[1]] as [number, number])), step = spacingOf(road.length, range), n = Math.round(road.length / (step || 1));
    for (let i = 0; i <= n; i++) { const q = placeAlong(road, i * step); out.push({ along: i * step, x: q.x, y: q.y, heading: q.heading, held: true, line: k }); }
  });
  return out;
}

/** The holder of post `n` in front `front`: a live tank of ours on it (or on its way to it), or undefined. */
export const holderOf = (front: FrontState, n: number): FrontTank | undefined => front.ours.find(t => t.post === n && t.hp > 0);

/** How many tanks the push still needs (the module's note): its free posts less its tanks still on the road. */
export function pushNeeded(f: Pick<FrontSpec, 'posts'>, front: FrontState): number {
  const posts = f.posts ?? [];
  let free = 0, coming = 0;
  for (let n = 0; n < posts.length; n++) if (!posts[n]!.held && !holderOf(front, n)) free++;
  for (const t of front.ours) if (t.id[0] === 'q' && t.hp > 0 && t.along !== undefined) coming++;
  return free - coming;
}

/** The push's next platoon sent when it is due and needed (pushNeeded; the module's note): its tanks on our road one
 * behind the other, the battle's first already on its way (src/rules/frontArrive.ts aheadOf), every later one behind the
 * last tank on the road. Due again `every` s on, sent or not. Nothing on a front without a push. */
export function sendPush(s: Battle, b: Balance, f: FrontSpec, front: FrontState): void {
  const a = f.push?.arrive, road = s.routes[0];
  if (!a || !f.posts || !road) return;
  const due = front.nextPush ?? a.first, drive = a.whole ? (a.ahead ?? 0) / b.column.speed : 0;
  if (s.time < due - drive) return;
  front.nextPush = due + a.every;
  if (pushNeeded(f, front) <= 0) return;
  let behind = Infinity;
  for (const t of front.ours) if (t.along !== undefined && t.hp > 0) behind = Math.min(behind, t.along - b.column.gap);
  const n = front.pushed ?? 0, ahead = aheadOf(a, b.column.speed, s.time - due, n === 0, behind), p = onOurRoad(f, road, 0), hp = b.types[f.ours.type]?.hp ?? 100;
  for (let j = 0; j < a.tanks; j++) front.ours.push({ id: `q${n}-${j}`, x: p.x, y: p.y, heading: p.heading, hp, reloadAt: 0, stretch: -1, across: 0, behind: 0, isMoving: true, hurtByOwn: false, along: ahead - j * b.column.gap });
  front.pushed = n + 1;
}

/** The push's tank `t` on our road (`t.along` m along it) at the first free post at or ahead of it, if it has come to
 * it: it stops there and holds it (the module's note), counted on the stretch the post lies on; true then, or while
 * a free post still lies ahead of it (it keeps to the road); false when none does (it joins the line as any platoon).
 * `oursOn` is the step's count of our running tanks on each stretch, raised by the tank that stops. */
export function takePost(s: Battle, f: FrontSpec, front: FrontState, t: FrontTank, oursOn: number[]): boolean {
  const posts = f.posts;
  if (!posts || t.id[0] !== 'q' || t.along === undefined) return false;
  for (let n = 0; n < posts.length; n++) {
    const post = posts[n]!;
    if (post.held || post.along < t.along - POST_BEHIND_M || holderOf(front, n)) continue;
    if (t.along < post.along) return true;
    const q = frameOf(f), across = acrossOf(f, q, post.x, post.y), k = Math.max(0, Math.min(f.stretches - 1, Math.floor((across - leftOf(f, 0)) / f.width)));
    Object.assign(t, { along: undefined, post: n, x: post.x, y: post.y, heading: post.heading, stretch: k, across, depth: depthOf(f, q, post.x, post.y), behind: 0, isMoving: false, reloadAt: s.time });
    oursOn[k]!++;
    return true;
  }
  return false;
}

/** How far behind a tank on the road a free post may lie for it to still take it, m (it has just passed it this step). */
const POST_BEHIND_M = 1;
