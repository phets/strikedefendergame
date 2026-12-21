/**
 * Our held lines kept manned (a video game's rules; src/rules/front.ts; the owner, 2026-12-21, of GEISA SOUTH: "to hold
 * the current border and push the southern part, blue reinforcements are needed"): on a front whose platoons say so
 * (`ours.arrive.refill`), a post of the lines held from the start (`front.held`, src/rules/frontPush.ts heldPostsOf)
 * left without a tank of ours gets one. `refill.delay` s after it was left, a tank (`u<n>`) sets off from our road's
 * start (Rasdorf), one behind the last on the road, bound for that post (it holds it from then on, so no second one
 * comes). It drives our road to where the road passes nearest the start of the post's line, leaves it there and drives
 * along the line itself, behind the front, to its post (its way's places, src/rules/frontBound.ts drives it), where it
 * stands as the one before it did.
 *
 * The cue is the tank itself coming up the road and along the line to the gap. Pure; no dice.
 *
 * @module
 */
import type { Balance } from './spec';
import type { Battle } from './state';
import type { FrontState, FrontTank } from './front';
import { acrossOf, depthOf, frameOf, leftOf, type FrontSpec } from './frontFrame';
import { onOurRoad } from './frontArrive';
import { alongNearest, holderOf } from './frontPush';
import { routeOf } from './road';
import { postNow } from './frontWheel';

/** The refills of this step on front `f` (the module's note): each held post left without a tank noted, and those due
 * sent. Nothing on a front whose platoons do not refill. */
export function sendRefills(s: Battle, b: Balance, f: FrontSpec, front: FrontState): void {
  const r = f.ours.arrive?.refill, road = s.routes[0], posts = f.posts;
  if (!r || !road || !posts) return;
  posts.forEach((p, n) => {
    if (!p.held) return;
    if (holderOf(front, n)) { if (front.refillAt) delete front.refillAt[n]; return; }
    const due = ((front.refillAt ??= {})[n] ??= s.time + r.delay);
    if (s.time < due) return;
    delete front.refillAt[n];
    let behind = 0;
    for (const t of front.ours) if (t.along !== undefined && t.hp > 0) behind = Math.min(behind, t.along - b.column.gap);
    const at = onOurRoad(f, road, 0), id = `u${front.refills ?? 0}`;
    front.refills = (front.refills ?? 0) + 1;
    front.ours.push({ id, x: at.x, y: at.y, heading: at.heading, hp: b.types[f.ours.type]?.hp ?? 100, reloadAt: 0, stretch: -1, across: 0, behind: 0, isMoving: true, hurtByOwn: false, along: behind, post: n });
  });
}

/** A tank of ours on our road (`t.along` m along it) bound for a held post (a refill, or one feeding the wheeling line,
 * src/rules/frontWheel.ts): once it has come to where the road passes nearest the start of the post's line, or to our
 * line on the strip (`isAtLine`: never on along its road past our line), it leaves the road with its way along the line
 * as it stands now to the post (the module's note), counted on the stretch nearest the post. True while it is one (it keeps to the road until then); false for any other tank. `oursOn` is the step's
 * count of our running tanks on each stretch. */
export function leaveForPost(s: Battle, f: FrontSpec, front: FrontState, t: FrontTank, oursOn: number[], isAtLine = false): boolean {
  const post = t.post === undefined ? undefined : f.posts?.[t.post], line = post?.line === undefined ? undefined : f.held?.[post.line];
  if (t.along === undefined || !post?.held || !line || !f.road) return false;
  if (t.along < alongNearest(f.road, line[0]!) && !isAtLine) return true;
  // (From where it leaves the road, straight to the line's start, then along the line.)
  // (Along its line as it stands now: a wheeling line turned, src/rules/frontWheel.ts.)
  const along = routeOf(line.map(p => [p[0], p[1]] as [number, number])), path: number[] = [], turn = f.wheel && post.line === f.wheel.ours && f.wheelNow ? front.wheel?.ours ?? 0 : 0, hinge = f.wheelNow?.hinge ?? [0, 0];
  for (let i = 0; i < line.length && along.cum[i]! < post.along; i++) { const c = Math.cos(turn), sn = Math.sin(turn), dx = line[i]![0] - hinge[0], dy = line[i]![1] - hinge[1]; path.push(hinge[0] + c * dx - sn * dy, hinge[1] + sn * dx + c * dy); }
  const now = postNow(f, front, t.post!);
  path.push(now.x, now.y);
  const q = frameOf(f), across = acrossOf(f, q, post.x, post.y), k = Math.max(0, Math.min(f.stretches - 1, Math.floor((across - leftOf(f, 0)) / f.width)));
  Object.assign(t, { along: undefined, path, goAt: s.time, stretch: k, across, depth: depthOf(f, q, post.x, post.y), isMoving: true, reloadAt: s.time });
  oursOn[k]!++;
  return true;
}
