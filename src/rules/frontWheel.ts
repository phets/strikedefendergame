/**
 * A held line that wheels forward (a video game's rules; src/rules/front.ts; the owner, 2026-12-21, of GEISA SOUTH: "More
 * spawns from rasdorf will reinforce the frontline in the south and push that frontline east to the objective", the
 * front in the south being the line along the border south-west of the road's crossing): a front mission may name one
 * of our held lines (`front.held`, src/rules/frontPush.ts) and the enemy's line facing it (`front.theirs.held`,
 * src/rules/frontStand.ts) as a wheel (`front.wheel`): our line turns about its first post (its hinge, at the road's
 * crossing), its far end swinging toward `to` (OBJ ULSTER's bank), the enemy's line ahead of it turning about the same
 * hinge.
 *
 * - **Who moves** (the counts, as a stretch's: src/rules/front.ts): each side's running tanks on its wheeling line.
 *   While ours outnumber his, our line comes on (`speed` m/s at its far end) until the two lines are within his
 *   stand-off (src/rules/frontFrame.ts standOffOf: the nearest of ours that near the nearest of his), then stands and
 *   fights, and his falls back at the same pace; while he outnumbers ours, ours falls back once engaged (never past
 *   where it started) and his comes on until engaged; equal, both stand. With none of his left ours comes on freely.
 *   Ours stops where its far end points at `to`; his never turns back past ours.
 * - **Its tanks** stand on their posts, carried round with the line (moving while it turns); a post may hold several
 *   (the line fed), each a little behind the one before toward the hinge. The fight is the posts' (src/rules/frontFire.ts,
 *   src/rules/frontStand.ts).
 * - **Fed** (`feed`): after the opening, every `feed`-th platoon of ours comes to the wheeling line instead of the strip,
 *   each tank to the post with the fewest of ours (src/rules/frontRefillOurs.ts drives it there along the line).
 *
 * The cue is the line itself turning, its zones with it, and the blue chevron train the mission draws along its way.
 * Pure; no dice.
 *
 * @module
 */
import { STEP } from './clock';
import type { Battle } from './state';
import type { FrontState, FrontTank } from './front';
import type { FrontSpec } from './frontFrame';
import { standOffOf } from './frontFrame';

/** A wheel in a mission's file (`front.wheel`): our held line's number, the enemy's held line's facing it, where our
 * line's far end turns toward, m, its far end's speed, m/s, and the platoons that feed it (every `feed`-th after the
 * opening; none when absent). */
export interface WheelPlan { ours: number; theirs: number; to: [number, number]; speed: number; feed?: number }

/** A wheel as the battle reads it (made once at the start, wheelOf): its hinge, m, how far our line turns at the most,
 * rad (counter-clockwise seen from above, from its start), its far end's distance from the hinge, m, and our and his
 * posts on it (their numbers in `front.posts` and `front.theirPosts`). */
export interface Wheel { hinge: [number, number]; most: number; reach: number; ours: number[]; theirs: number[] }

/** The wheel of front `f` (its plan and posts), or undefined. */
export function wheelOf(f: FrontSpec): Wheel | undefined {
  const w = f.wheel, posts = f.posts ?? [];
  if (!w) return undefined;
  const ours = posts.flatMap((p, n) => (p.held && p.line === w.ours ? [n] : [])), theirs = (f.theirPosts ?? []).flatMap((p, n) => (p.line === w.theirs ? [n] : []));
  if (!ours.length) return undefined;
  const h = posts[ours[0]!]!, far = posts[ours[ours.length - 1]!]!, ax = far.x - h.x, ay = far.y - h.y, bx = w.to[0] - h.x, by = w.to[1] - h.y;
  return { hinge: [h.x, h.y], most: Math.max(0, Math.atan2(ax * by - ay * bx, ax * bx + ay * by)), reach: Math.hypot(ax, ay), ours, theirs };
}

/** The point (x, y) turned `a` rad counter-clockwise about `hinge` (written into TURNED). */
function turned(hinge: readonly [number, number], x: number, y: number, a: number): typeof TURNED {
  const c = Math.cos(a), s = Math.sin(a), dx = x - hinge[0], dy = y - hinge[1];
  TURNED.x = hinge[0] + c * dx - s * dy; TURNED.y = hinge[1] + s * dx + c * dy;
  return TURNED;
}
const TURNED = { x: 0, y: 0 };

/** Where post `n` (of `front.posts`) stands now, the wheel turned (its own place on any other line), m. */
export function postNow(f: FrontSpec, front: FrontState, n: number): { x: number; y: number } {
  const p = f.posts![n]!, w = f.wheelNow;
  if (!w || !p.held || p.line !== f.wheel!.ours) return p;
  const q = turned(w.hinge, p.x, p.y, front.wheel?.ours ?? 0);
  return { x: q.x, y: q.y };
}

/** One step of the wheel on front `f` in battle `s` (the module's note). Nothing on a front without one. */
export function stepWheel(s: Battle, f: FrontSpec, front: FrontState): void {
  const w = f.wheelNow, plan = f.wheel;
  if (!w || !plan) return;
  const at = (front.wheel ??= { ours: 0, theirs: 0 }), step = (plan.speed / Math.max(1, w.reach)) * STEP;
  const ours = front.ours.filter(t => t.hp > 0 && t.post !== undefined && w.ours.includes(t.post) && t.along === undefined && !t.path);
  const theirs = w.theirs.map(n => s.vehicles.find(v => v.id === `r${n}`)).filter(v => !!v && v.hp > 0 && v.at);
  let near = Infinity;
  for (const t of ours) for (const v of theirs) near = Math.min(near, Math.hypot(t.x - v!.at!.x, t.y - v!.at!.y));
  const isEngaged = near <= standOffOf(f), was = { ...at };
  if (!theirs.length || (ours.length > theirs.length && !isEngaged)) at.ours = Math.min(w.most, at.ours + step);
  else if (ours.length > theirs.length) at.theirs = Math.min(w.most + THEIRS_BEYOND, at.theirs + step);
  else if (ours.length < theirs.length && isEngaged) at.ours = Math.max(0, at.ours - step);
  else if (ours.length < theirs.length) at.theirs = Math.max(at.ours, at.theirs - step);
  at.theirs = Math.max(at.theirs, at.ours);
  placeOurs(f, front, w, ours, at.ours !== was.ours);
  for (const n of w.theirs) {
    const v = s.vehicles.find(q => q.id === `r${n}`), p = f.theirPosts![n]!;
    if (!v || v.hp <= 0 || !v.at) continue;
    const q = turned(w.hinge, p.x, p.y, at.theirs);
    v.at.x = q.x; v.at.y = q.y; v.isMoving = at.theirs !== was.theirs;
  }
}

/** How far past our line's last turn his may fall back, rad. */
const THEIRS_BEYOND = 0.6;
/** How far behind the one before each further tank on one post stands, toward the hinge, m. */
const SPREAD_M = 22;

/** Our standing tanks of the wheeling line `ours` on their posts, the line turned (the module's note). */
function placeOurs(f: FrontSpec, front: FrontState, w: Wheel, ours: readonly FrontTank[], isMoving: boolean): void {
  const rank = new Map<number, number>();
  for (const t of [...ours].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const k = rank.get(t.post!) ?? 0, p = postNow(f, front, t.post!), back = Math.hypot(p.x - w.hinge[0], p.y - w.hinge[1]) || 1;
    rank.set(t.post!, k + 1);
    t.x = p.x + ((w.hinge[0] - p.x) / back) * SPREAD_M * k; t.y = p.y + ((w.hinge[1] - p.y) / back) * SPREAD_M * k;
    t.isMoving = isMoving;
  }
}

/** The post of the wheeling line with the fewest of our running tanks (on it or on their way to it), the first of
 * equals: where a feeding tank goes (the module's note). */
export function feedPost(f: FrontSpec, front: FrontState): number | undefined {
  const w = f.wheelNow;
  if (!w) return undefined;
  let best: number | undefined, least = Infinity;
  for (const n of w.ours) { const c = front.ours.filter(t => t.hp > 0 && t.post === n).length; if (c < least) { least = c; best = n; } }
  return best;
}
