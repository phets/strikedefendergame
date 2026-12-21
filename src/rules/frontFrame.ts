/**
 * The moving front's ground (a video game's rules; src/rules/front.ts): a front mission's own figures and the rules'
 * numbers as its table holds them, and the strip's frame, through which every front rule reaches the ground: a point
 * from a depth along the axis and a distance across it (`pointOf`), a point's depth (`depthOf`), a stretch's left
 * end (`leftOf`), and the land along each stretch (`landOf`). Pure.
 *
 * @module
 */
import type { XY } from './pattern';
import type { Route } from './road';
import { LAND } from '../area/area';
import type { FrontGround } from './frontGround';
import type { FrontState } from './front';
import type { ReservePlan } from './frontReserve';
import type { Bank } from './frontRiver';
import type { FlankPlan } from './frontFlank';
import type { ObjectivePlan } from './frontObjective';
import type { SourcePlan } from './frontSources';
import type { RefillPlan } from './frontRefill';
import type { Post, PushPlan } from './frontPush';
import type { Wheel, WheelPlan } from './frontWheel';

/** The front's rules' numbers (src/balance.json `frontRules`; a mission's `front` may set its own): how far a
 * standing tank keeps from a road's middle and a house's wall at the start, m; a tank's fire at the line (its reach,
 * m, its damage a shot, the time between shots, s, and the share of a shot a standing tank takes); a stretch's speed
 * (m/s for each tank of difference, the most, m/s, the share of it kept under forest) and a tank's own off the road
 * on its way to its line, m/s; where an arriving column chooses its stretch and where it leaves its road, m short of
 * its line; the line's reactions to its shape (the module's note: how far past its neighbour a line is exposed and
 * flanks it, m; how far ahead of all its neighbours a stretch of ours waits, m; how far behind one it hurries, m, and
 * how many times as fast; the share of the most at which a flanked group falls back); how near the far edge, m,
 * every stretch must be for the mission to be won; and how far on our side of the area's border a line that holds the
 * border stands, m (`border`: its tanks' zones then meet red's on it, src/rules/frontObjective.ts). A meeting may set `move.fan`: the speed off the road, m/s, of every
 * tank on its way to its line for the first `for` s after the line forms (the two columns that met fanning out over
 * every stretch; src/rules/frontMeet.ts); `join` when absent. Where a tank stands is `spots`, how it moves `bound`,
 * and what is spread in time `stagger`. The hold (src/rules/frontReserve.ts; a mission that names the enemy's reserve)
 * is `hold`: how far behind its start a line still stands, m; how long every stretch must stand once the reserve is
 * spent, s; how far apart the reserve's vehicles park, m; and how long after the one before a vehicle of a column
 * sets off from the park, s. */
export interface FrontRules {
  clear: number;
  fire: { range: number; damage: number; reload: number; standing: number };
  move: { step: number; max: number; free: number; forest: number; join: number; fan?: { speed: number; for: number } };
  join: { choose: number; leave: number };
  shape: { flank: number; wait: number; behind: number; hurry: number; back: number };
  won: number;
  border: number;
  spots: SpotRules;
  bound: BoundRules;
  stagger: { reload: number; peel: number; fan: number };
  hold: { slack: number; stand: number; apart: number; out: number };
}

/** Where a tank stands (src/rules/frontSpots.ts): the ground's cells' size, m, and the step between the places a
 * crew weighs, m; how far apart two tanks' places are at the least, m; how far past its line (`fwd`, a quarter of the
 * gap between the lines at most) and behind it (`back`) a place may be, m; how far across its stretch a tank looks
 * for its next place, m; how near cover must be for an open field to be the worse place, m; what a place is worth by
 * its ground (a wood's edge, beside a house, inside a wood, in the open with cover near); and the weights of a crew's
 * own taste, of room from its neighbours, of keeping its lane, and of a short drive (a hundred metres of it). */
interface SpotRules { cell: number; step: number; apart: number; fwd: number; back: number; shift: number; seek: number; worth: { edge: number; house: number; wood: number; open: number }; taste: number; spread: number; pull: number; far: number }

/** How a line's tanks move (src/rules/frontBound.ts): how many of a stretch's tanks of one side bound at once at the
 * most while the other side faces them; the longest a tank waits before it sets off, s; the least and the most of
 * `move.join` a tank drives at (each its own); the share of that at which it backs, facing the enemy, and how far off
 * the enemy's bearing its way must be for it to back, degrees; how fast it turns, rad/s; what a metre through a wood
 * costs on its way against open ground's 1, and how much its own taste bends its way; the share of a knocked-out
 * tank's gap each neighbour closes, and the least and the most it waits before it does, s. */
interface BoundRules { movers: number; delay: number; speed: [number, number]; reverse: number; reverseDeg: number; turn: number; wood: number; wander: number; close: number; closeAfter: [number, number] }

/** A front mission's own figures (its file's `front`): the strip's axis from the middle of our edge to the middle of
 * the far edge (m, the area's frame); how many stretches cut it across and each one's width, m; our line at the start
 * (its tanks' type, how many a stretch, how far along the axis, m: each one number for every stretch or one a
 * stretch, so a side may stand empty and the line start bent, a quarter of the strip ours), where our platoons come
 * onto the map (`entry`, a point on a road at our edge, m: their own road from there toward the enemy's first entry;
 * the enemy's first route driven backwards when absent) and their schedule (the first at `first`
 * s, then one every `every` s, of `tanks` tanks, each starting `ahead` m along our road, already on its way, 0 when
 * absent; none when absent); and the enemy's line (its type, how many a stretch, a number or one a stretch, the gap
 * between the two lines, m, and the vehicles that stand with it, `with`: each one's type, its stretch, and how far
 * behind the enemy's line it stands, m, 0 in the line: its anti-aircraft guns, "some in the line, some behind it"). */
export interface FrontPlan {
  from: [number, number]; to: [number, number]; stretches: number; width: number;
  /** A meeting (src/rules/frontMeet.ts): no line and no held ground until our platoons and the enemy's columns meet
   * on their roads; the line forms where they do. Both lines then start empty (`each` 0), and `ours.at` is unread. */
  meeting?: true;
  ours: { type: string; each: number | number[]; at: number | number[]; entry?: [number, number]; arrive?: PlatoonPlan };
  theirs: { type: string; each: number | number[]; gap: number; with?: { type: string; stretch: number; behind: number }[];
    /** `mirror`: at the start his line keeps as far beyond the border as ours stands short of it (src/rules/frontMirror.ts). */
    back?: 'mirror';
    /** The line kept full: each tank lost replaced by one driving up a road (src/rules/frontRefill.ts). */
    refill?: RefillPlan;
    /** Lines he holds from the start beyond the strip, a vehicle of his on a post every so often along each
     * (src/rules/frontStand.ts; posts as ours, src/rules/frontPush.ts heldPostsOf). */
    held?: [number, number][][] };
  /** The enemy's reserve, parked in view behind his line (src/rules/frontReserve.ts): his columns are taken from it,
   * and the mission is won by holding until it is spent. Never in a meeting. In a mission in acts it feeds every
   * act's columns until it is spent, and the last act's advance wins, not the hold. */
  reserve?: ReservePlan;
  /** Its far edge follows the river (src/rules/frontRiver.ts): each stretch's far edge is the river's near bank where
   * the river crosses it. Absent: the strip's own straight far edge. One a stretch (`river` or `strip`): each
   * stretch's own, so a bridgehead stretch may push over its bridge while its neighbours stop on their banks
   * (ULSTER). */
  edge?: 'river' | ('river' | 'strip')[];
  /** The side of the advance that is open to the enemy's ground (src/rules/frontFlank.ts): his columns marked `flank`
   * come in by it and stand round the end of our line there. Never in a meeting. */
  flank?: FlankPlan;
  /** What our line is to do, for the whole front or one a stretch (src/rules/frontObjective.ts): push (when absent),
   * or hold a line it never goes past. */
  objective?: ObjectivePlan;
  /** Crossings made for the game where the area's data has no bridge (each a line from bank to bank, m): the front's
   * ground takes each as a bridge over the river (src/rules/frontRiver.ts), and the picture lays a pontoon bridge on
   * it (src/game/battleMemos.ts crossingsOf). */
  crossings?: [number, number][][];
  /** The bridge the mission is won by taking and holding (src/rules/frontTake.ts), its line bank to bank, m: a road
   * of the area's network that the map marks a bridge (ULSTER's: the B278's over the Ulster, r15558), or one of
   * `crossings`. Our line on its stretch on the river's far bank, with every pushing stretch at its far edge, for
   * `hold.stand` s on end. Absent: the advance alone wins. */
  take?: [number, number][];
  /** A strip bent to follow a line on the ground (a border): how far along the axis, m, our edge and every line across
   * the strip stand at each bound between two stretches, from stretch 0's left side to the last one's right side
   * (`stretches` + 1 figures, straight between; beyond the strip's sides, the end figure). A depth along the strip is
   * then counted from that bent edge (`pointOf`, `depthOf`), so one figure a stretch still says where its line is.
   * Absent: a straight strip (every figure 0). */
  bend?: number[];
  /** The zones of big buildings the enemy's columns roll out of (src/rules/frontSources.ts): a wave `from` one is
   * not sent once all its big buildings are destroyed. */
  sources?: SourcePlan[];
  /** `border`: the mission is lost once the enemy's line stands across the area's border on a stretch that holds it
   * (src/rules/frontObjective.ts isBorderCrossed), as well as when the hold runs out. */
  lose?: 'border';
  /** A point we keep (src/rules/frontStand.ts isKeepLost): the mission is lost once none of ours stands within
   * `radius` m of `at` and one of his does. */
  keep?: { at: [number, number]; radius: number };
  /** One of our held lines wheeling forward against his facing it (src/rules/frontWheel.ts). */
  wheel?: WheelPlan;
  /** The limit of advance (src/rules/frontLimit.ts): the outline of the ground our side never enters, m. A rule
   * only, never drawn. Absent: no limit. */
  limit?: [number, number][];
  /** A push along our road (src/rules/frontPush.ts): its start and end on the road, and its own platoons. */
  push?: PushPlan;
  /** Lines our side holds from the start, beyond the strip (src/rules/frontPush.ts heldPostsOf): a tank of ours on a
   * post every so often along each, so close that their zones overlap (GEISA SOUTH: from the border along the road,
   * and north along the Ulster to the north bridge). */
  held?: [number, number][][];
}

/** Our platoons' schedule: the first at `first` s (in an act after the first: so long after the act begins), then
 * every `every` s; `platoons` at a time (1 when absent), each of `tanks` tanks, one behind the other on our road, the
 * first starting `ahead` m along it (already on its way; 0 when absent). */
export interface PlatoonPlan { first: number; every: number; tanks: number; ahead?: number; platoons?: number;
  /** How many platoons the battle's first move is (the owner, 2026-12-21, of GEISA SOUTH: "The first few groups will be
   * already on the road from rasdorf"): one column on the road at the start, its lead `ahead` m along; `platoons`
   * when absent. */
  opening?: number;
  /** Our held lines' posts refilled (src/rules/frontRefillOurs.ts): a tank sets off from the road's start `delay` s
   * after a post is left without one. */
  refill?: { delay: number };
  /** A platoon on its road beyond the strip's side keeps to the road until it reaches the strip (src/rules/frontArrive.ts
   * joinFront): GEISA SOUTH's road from Rasdorf runs west of the strip, level with our line. */
  keepRoad?: true;
  /** Each platoon drives its whole road (the owner, 2026-12-15: our reinforcements come out of Rasdorf, never appear
   * in the fields): it sets off from the road's start (its `entry`, in the town) `ahead` m of driving before its time,
   * so it stands `ahead` m along at the time the schedule gives and reaches the line as it would have. The opening
   * (the owner, 2026-12-16): the battle's first platoon is already on its way at the start, as far along as it has
   * come; every other platoon whose setting off falls before the start leaves the town at the start, each right
   * behind the one before, never on the road (src/rules/frontArrive.ts aheadOf). */
  whole?: boolean;
  /** `thinnest`: each platoon joins the stretch where ours are fewest against the enemy's (src/rules/frontArrive.ts
   * thinnest); absent, the one whose line stands furthest behind (weakest). */
  to?: 'thinnest' }

/** The ground on which an act of a front mission ends (src/rules/front.ts changeAct): `across`, so many stretches of
 * ours standing across the river (each one's line on its own far bank, src/rules/frontRiver.ts Bank); or `line`, `of`
 * stretches (all when absent) at least so far along the strip, m. */
export type ActGround = { across: number } | { line: number; of?: number };

/** One act of a front mission in acts, as the battle reads it (src/rules/mission.ts Act): its goal; the game time it
 * ends at, s, or the ground it ends on (`ground`; neither in the last act); the first row of its waves in the table's list, and how long after it begins its
 * first wave comes, s; and the front as this act reads it (its own rules' numbers and platoons over the mission's;
 * absent in the first act, which reads the mission's). */
export interface FrontAct { goal: 'hold' | 'advance'; until?: number; ground?: ActGround; wave: number; first?: number; spec?: FrontSpec }

/** A line's figure on stretch `k`: `v` itself, or its `k`th when the mission gives one a stretch (0 past its end). */
export const onStretch = (v: number | readonly number[], k: number): number => (typeof v === 'number' ? v : v[k] ?? 0);

/** A front as a battle's table holds it (`Balance.front`, src/rules/mission.ts): the mission's figures over the
 * rules' numbers. */
export interface FrontSpec extends FrontPlan, FrontRules {
  /** Each stretch's land class along its middle, from our edge to the far edge, one every LAND_STEP_M (src/area/area.ts
   * LAND; null off the ground): read once from the area at the battle's start (landOf), never from the file. */
  land?: (number | null)[][];
  /** Our platoons' own road, from the mission's `ours.entry` toward the enemy's first entry: made once from the
   * area's roads at the battle's start (src/rules/frontArrive.ts ourRoadOf), never from the file. */
  road?: Route;
  /** The strip's ground in cells, as the crews read it (src/rules/frontGround.ts): made once from the area's land and
   * the battle's buildings at the battle's start, never from the file. */
  ground?: FrontGround;
  /** Where the area's river crosses each stretch (null: nowhere; src/rules/frontRiver.ts): read once from the area at
   * the battle's start, never from the file. Absent on a ground without a river. */
  banks?: (Bank | null)[];
  /** Each stretch's hold line, m along the strip (null: it pushes; src/rules/frontObjective.ts holdsOf): read once at
   * the battle's start from the mission's `objective` and the area's border, never from the file. Absent on a front
   * whose mission names no objective. */
  holds?: (number | null)[];
  /** The area's border's lines, the line its fence follows (border.json; src/rules/fence.ts): read once at the
   * battle's start, never from the file. Absent on a ground without a border. */
  fence?: readonly (readonly (readonly [number, number])[])[];
  /** How far along the strip each stretch's line may go before the limit of advance, m (Infinity: the limit never
   * crosses it; src/rules/frontLimit.ts limitsOf): read once at the battle's start, never from the file. Absent on a
   * front without a limit. */
  limits?: number[];
  /** The push's posts on our road (src/rules/frontPush.ts postsOf): made once at the battle's start from the road and
   * the tanks' reach, never from the file. Absent on a front without a push. */
  posts?: Post[];
  /** His held lines' posts (src/rules/frontStand.ts): made once at the battle's start, never from the file. */
  theirPosts?: Post[];
  /** The wheel as the battle reads it (src/rules/frontWheel.ts wheelOf): made once at the start, never from the file. */
  wheelNow?: Wheel;
  /** A mission in acts: its acts in order (src/rules/front.ts changeAct). Never in an act's own `spec`. */
  acts?: FrontAct[];
}

/** How far apart along a stretch its land is read, m. */
export const LAND_STEP_M = 50;

/** The strip's frame: its length, m, the unit vector along its axis and the one across it (to the right of the
 * advance), the heading of the advance (rad, clockwise from north), and its whole width, m. */
export function frameOf(f: FrontPlan): Frame {
  let q = FRAMES.get(f);
  if (!q) FRAMES.set(f, (q = frameMade(f)));
  return q;
}

/** The strip's frame (frameOf). */
export interface Frame { length: number; ux: number; uy: number; rx: number; ry: number; heading: number; width: number }

/** Each front's frame, made once (the step asks for it for every tank). */
const FRAMES = new WeakMap<FrontPlan, Frame>();

/** The frame of strip `f`, worked out. */
function frameMade(f: FrontPlan): Frame {
  const dx = f.to[0] - f.from[0], dy = f.to[1] - f.from[1], length = Math.hypot(dx, dy) || 1, ux = dx / length, uy = dy / length;
  return { length, ux, uy, rx: uy, ry: -ux, heading: Math.atan2(ux, uy), width: f.stretches * f.width };
}

/** How far along the axis the strip's bend sets its edge `across` m across it, m (FrontPlan `bend`; 0 on a straight
 * strip). */
export function bendAt(f: FrontPlan, across: number): number {
  const b = f.bend;
  if (!b) return 0;
  const t = Math.max(0, Math.min(f.stretches, (across - leftOf(f, 0)) / f.width)), k = Math.min(f.stretches - 1, Math.floor(t));
  return b[k]! + (b[k + 1]! - b[k]!) * (t - k);
}

/** The point `depth` m along the strip (from its edge, bent or straight) and `across` m to the right of its axis. */
export function pointOf(f: FrontPlan, depth: number, across: number): XY {
  const q = frameOf(f), d = depth + bendAt(f, across);
  return { x: f.from[0] + q.ux * d + q.rx * across, y: f.from[1] + q.uy * d + q.ry * across };
}

/** How far along the strip the point (x, y) is, m: along its axis, from its edge (bent or straight) there. */
export const depthOf = (f: FrontPlan, q: Frame, x: number, y: number): number => (x - f.from[0]) * q.ux + (y - f.from[1]) * q.uy - bendAt(f, acrossOf(f, q, x, y));

/** How far the point (x, y) is from the point of the strip `depth` m along it and `across` m across it, m (pointOf,
 * with no object made: the step asks it for every tank). */
export function gapToPoint(f: FrontPlan, q: Frame, x: number, y: number, depth: number, across: number): number {
  const d = depth + bendAt(f, across);
  return Math.hypot(f.from[0] + q.ux * d + q.rx * across - x, f.from[1] + q.uy * d + q.ry * across - y);
}

/** The furthest beyond our line the enemy's line stands while ours fight it, m: his stand-off (the owner, 2026-12-14:
 * "The enemy cant halt out of range... it needs to go in range of its own weapons"), as far as his tanks' reach
 * (`fire.range`) still holds every place of ours on his stretch from his line, half the stretch's width across
 * (`width`) and the depth of our tanks' band behind our line (`spots.back`); the mission's `gap` where that is
 * further. */
export const standOffOf = (f: FrontSpec): number => Math.max(f.theirs.gap, Math.sqrt(Math.max(0, f.fire.range ** 2 - (f.width / 2) ** 2)) - f.spots.back);

/** How far beyond our line the enemy's stands on stretch `k`, m: his stand-off (standOffOf), or, where ours have come
 * on under his fire, as near as he let them come before he gave ground, the mission's `gap` at the nearest (FrontState
 * `apart`, src/rules/front.ts "The stand-off"). */
export const apartOf = (f: FrontSpec, front: FrontState, k: number): number => front.apart?.[k] ?? standOffOf(f);

/** How far along the axis an enemy tank of stretch `k` stands, `behind` m behind its line: as far beyond ours as he
 * stands (apartOf), the far edge at most. */
export const theirDepth = (f: FrontSpec, q: Frame, front: FrontState, k: number, behind: number): number => Math.min(q.length, front.line[k]! + apartOf(f, front, k) + behind);

/** How far across the strip's axis (to the right of it) the point (x, y) is, m. */
export const acrossOf = (f: FrontPlan, q: Frame, x: number, y: number): number => (x - f.from[0]) * q.rx + (y - f.from[1]) * q.ry;

/** How far across the axis stretch `k`'s left end is, m (stretch 0 is the left of the advance). */
export const leftOf = (f: FrontPlan, k: number): number => (k - f.stretches / 2) * f.width;

/** Each stretch's land class along its middle from our edge to the far edge, one every LAND_STEP_M, as `classAt`
 * gives it (the area's, src/area/area.ts): what a front mission's balance keeps as `front.land`. */
export function landOf(f: FrontPlan, classAt: (x: number, y: number) => number | null): (number | null)[][] {
  const steps = Math.floor(frameOf(f).length / LAND_STEP_M) + 1;
  return Array.from({ length: f.stretches }, (_, k) => Array.from({ length: steps }, (_, n) => { const p = pointOf(f, n * LAND_STEP_M, leftOf(f, k) + f.width / 2); return classAt(p.x, p.y); }));
}

/** Whether stretch `k` is closed by water `depth` m along it: its land there is sea or lake (`land`, read every
 * LAND_STEP_M along its middle). There no tank is placed and no arrival joins, and to the stretches beside it it is
 * the strip's edge. Never without the area's land (a table laid without a ground). */
export function isWaterAt(f: FrontSpec, k: number, depth: number): boolean {
  const land = f.land?.[k]?.[Math.floor(depth / LAND_STEP_M)];
  return land === LAND.sea || land === LAND.lake;
}
