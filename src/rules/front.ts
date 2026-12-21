/**
 * The moving front (a video game's rules; the build plan's G1 to G6): a front mission's ground is a strip from our
 * edge to the far edge, cut across into stretches. On each stretch our tanks stand in line abreast, the enemy's line
 * facing them a gap further on. Our tanks are the front's own list (`FrontState.ours`), so no rule that means "the
 * enemy" ever meets them; the enemy's line tanks are ordinary vehicles standing off the road (src/rules/state.ts
 * Vehicle `at`, `facing`, `stretch`), so bursts, rewards, marks and picks treat them as any other.
 *
 * - **The fight:** a tank fires at the most hurt enemy in its reach on its own stretch (the first of equals in the
 *   battle's list: a stretch's tanks fire together at one), at its own reload; never into another stretch at a
 *   distance (only into a line exposed beside it: the line's shape, below). A shot takes its whole damage from a tank that
 *   drives and a share from one that stands (`fire.standing`), and the table's side share into a side or a rear
 *   (src/rules/armour.ts). The tanks' first shots are set by their places (`firstShot`), so of two equal tanks one
 *   fires half a reload before the other; every later shot comes a share of a reload sooner or later, each tank its
 *   own (`stagger.reload`). A step's shots are all found before any lands. A knocked-out tank stays where it fell.
 * - **The move:** a stretch goes forward while we have more tanks on it than the enemy, back while fewer, and
 *   stands while equal, `move.step` m/s a tank of difference, `move.max` at most, slowed under forest; with no enemy
 *   tank on it, forward at the most, with none of ours, back at the most; with nobody on it, it is drawn level with
 *   its neighbours. A tank counts once it is near its line. The stretch's line is the rules' own (what the win, the
 *   loss and the count read); the tanks keep near it, the enemy's a gap beyond it, so the beaten side falls back.
 * - **The stand-off** (the owner, 2026-12-14: "The enemies should engage from further out, not drive into enemy
 *   fire"; "it needs to go in range of its own weapons"; src/rules/frontFrame.ts standOffOf, apartOf): the enemy's line
 *   stands at his stand-off beyond ours, as far as his tanks' reach still holds every place of ours on the stretch,
 *   not the mission's `gap`. Ours coming on close it, to the `gap` at the nearest, before he gives ground; ours giving
 *   ground under his fire open it again, and he comes on only once they are past his stand-off (or gone: a stretch
 *   with none of ours is won, and he comes on with the line). His ways to a place keep behind his own line's front
 *   (src/rules/frontGround.ts `ahead`), so neither a column joining nor a tank's bound drives across in front of ours.
 *   A meeting's line forms at the stand-off too, and a flanking tank still stands round our line's end.
 * - **Where a tank stands** (the owner, 2026-12-10: "like tanks, not a parade"; src/rules/frontSpots.ts): each
 *   crew picks its own place in a band round its line (`spots.fwd` m past it to `spots.back` m behind), by the
 *   ground (a wood's edge, beside a house, not the open field when cover is near; never water, a house or a road),
 *   its own taste and the room its neighbours leave it (`spots.apart` m at the least).
 * - **How a tank moves** (src/rules/frontBound.ts): by bounds. It stands and fires until its line has left its
 *   place out of the band, then drives to a new place, at most `bound.movers` of a stretch's tanks at once while
 *   the enemy faces them, each with its own delay, speed and way over the ground (src/rules/frontGround.ts); a
 *   knocked-out tank's neighbours shift part of the way into its gap.
 * - **The arrivals:** the enemy's columns come by their road, choose the stretch our line threatens most
 *   (`join.choose` m short of their line; of equals, the one with the fewest of their tanks, then the lower), leave
 *   the road `join.leave` m short of it and drive to a free place in its line. Our platoons come the same road the
 *   other way, on the mission's schedule, and join the stretch furthest behind, never one already on its far edge
 *   while another is open. Each stretch is measured along its own run, from its start to its far edge (G11,
 *   src/rules/frontArrive.ts runOf), so a line that starts bent is weighed alike everywhere. On the road they do not
 *   fire and are not fired at by the line; our calls hurt them as anything.
 * - **The line's shape** (the owner's four reactions, 2026-12-09; the numbers are `shape`):
 *   - a bulge is exposed: where a line stands `flank` m or more past its neighbour's, a tank of the other side on
 *     the neighbour stretch fires into it instead, at its nearest tank, when that one is nearer than any enemy on
 *     the stretch it would fire into (the tanks beside the bulge turn on it, into its side; tanks with no enemy on their own
 *     stretch fire at the nearest of it);
 *   - a gap is flowed through: with no enemy tank on a stretch ours go forward at the most until they stand beside
 *     the neighbours' enemy (a line's gap past them), and fire into them; an enemy group with ours on two sides (in
 *     front and `flank` m past on a flank, or past on both flanks) falls back at `back` of the most. A group cut off
 *     (our line level with it or past on every side) never gives up (the owner, 2026-12-12: "Remove; encircled fight
 *     on"): it keeps its place and fights until it is knocked out, and so does a bulge of ours;
 *   - the enemy's counter-attack column (a mission's wave `counter`) drives at the shoulder of the stretch of ours
 *     that stands furthest past its neighbour and joins his line there (src/rules/frontArrive.ts). Where one of its
 *     tanks stands in the line the group never falls back for ours on two sides (the owner, 2026-12-12: "Make it
 *     heavier"): the counts decide, so a heavy column unanswered pushes the shoulder back, and the bulge, further out,
 *     is more exposed to fire from the side;
 *   - the line straightens: a stretch of ours `wait` m ahead of all its neighbours waits; one `behind` m behind a
 *     neighbour goes forward `hurry` times as fast.
 * - **The start is the mission's** (the build plan 2's A1): where our line stands on each stretch and how many tanks
 *   each side has on it (a side may stand empty), the enemy's vehicles that stand with its line or behind it (its
 *   anti-aircraft guns), and our platoons' own road. A stretch whose ground is sea or lake where a line would stand
 *   is closed there: no tank is placed on it, no arrival joins it, and to the stretches beside it it is the strip's
 *   edge (`FrontView` `closed`; a stretch no enemy faces has no `ahead`).
 * - **Acts** (the build plan 2's A3; a mission's `acts`, src/rules/mission.ts): a mission may be played in acts on the
 *   same table in one battle ("hold, then advance"). An act ends at its set game time, or once our line reaches the
 *   ground it names (`until`: so many stretches across the river, or so far along the strip; the hold ends when
 *   our reserve arrives); the next then begins at once: its own waves from their first, its platoons on its own
 *   schedule, its own rules' numbers. Only the last act's goal wins the mission; the loss is the same in every act.
 *   The picture reads `FrontView.act`.
 * - **The meeting** (the build plan 2's A5; a mission's front `meeting`, src/rules/frontMeet.ts): no line and no held
 *   ground at the start (`FrontState.isForming`); both sides drive in by their roads and the line forms where they
 *   meet, across every stretch; the two columns fan out, and from then on the front is as any other. Until then no
 *   stretch moves, nobody fires, nothing is won and the picture reads an empty view (with the two heads, `meeting`).
 * - **The hold** (src/rules/frontReserve.ts; a mission that names the enemy's reserve, `front.reserve`): his reserve
 *   stands parked in view behind his line, his columns are taken from it, and the mission is won once it is spent and
 *   every stretch of ours still stands near its start; taking all the ground does not win it. In a mission in acts
 *   the reserve only feeds the columns (every act's, until it is spent) and the last act's advance wins.
 * - **The river** (src/rules/frontRiver.ts): no tank enters the area's river; a tank whose place lies on the other
 *   bank drives there over a bridge; a stretch's line stops on its bank unless a bridge crosses the river within the
 *   stretch; a mission's far edge may follow the bank (`front.edge`).
 * - **The open flank** (src/rules/frontFlank.ts; a mission's `front.flank`): one side of the strip is open to the
 *   enemy's ground. His columns marked `flank` come in by it and stand round the end of our line there, counted on
 *   the edge stretch and firing into its side; the edge stretch pushed back exposes the next (the line's shape), so
 *   the line is rolled up from that side. His own group on the edge stretch is never cut off on that side.
 * - **The objective** (src/rules/frontObjective.ts; a mission's `front.objective`): each stretch pushes, or holds a
 *   line it never goes past (a number, its start, or the area's border less half our tanks' reach); a holding
 *   stretch falls back when pushed and comes back up to its hold line, its tanks dug in at it. The straightening
 *   never waits for a holding neighbour, and a pushing stretch with no enemy on it flows on past a holding
 *   neighbour's enemy (ULSTER: the L1026's push beside the border held south of it).
 * - **The end:** won when every pushing stretch is at the far edge (`isFrontWon`; a hold: `isHoldWon`); the enemy's tanks on a stretch pushed
 *   back onto our edge wear the position's hold as if inside it (`frontInside`).
 *
 * No dice: the front never draws from the battle's rng; every tie has its order. Pure.
 *
 * Its files: this one (the state, the step, the stretches' moves, the view), the strip (src/rules/frontFrame.ts),
 * the arrivals (src/rules/frontArrive.ts), the fire (src/rules/frontFire.ts), the meeting (src/rules/frontMeet.ts),
 * the ground in cells (src/rules/frontGround.ts), the places (src/rules/frontSpots.ts), the moves
 * (src/rules/frontBound.ts), the enemy's reserve and the hold (src/rules/frontReserve.ts) and the open flank
 * (src/rules/frontFlank.ts).
 *
 * @module
 */
import { STEP } from './clock';
import type { XY } from './pattern';
import type { Route } from './road';
import type { Balance } from './spec';
import { isCounter, type Battle, type Vehicle } from './state';
import { LAND } from '../area/area';
import { joinFront, sendPlatoon } from './frontArrive';
import { boundTanks, digOf, standAt } from './frontBound';
import { clearTaken, spotGroundOf } from './frontSpots';
import { aimStretches, fireFront } from './frontFire';
import { meetingOf, stepMeeting } from './frontMeet';
import { atRiver, isOnBank, topOf } from './frontRiver';
import { isHeldFront, isHoldWon, watchHold } from './frontReserve';
import { isTakeHeld, watchTake } from './frontTake';
import { refillLine } from './frontRefill';
import { sendPush } from './frontPush';
import { sendRefills } from './frontRefillOurs';
import { stepWheel } from './frontWheel';
import { backOf, borderReach, isBackFrom } from './frontMirror';
import { heldVehiclesOf } from './frontStand';
import { holdOf, isHolding, pushingOf, startOf } from './frontObjective';
import { acrossOf, apartOf, depthOf, frameOf, standOffOf, gapToPoint, isWaterAt, LAND_STEP_M, leftOf, onStretch, pointOf, theirDepth, type ActGround, type Frame, type FrontPlan, type FrontSpec } from './frontFrame';

// (The tests read these two from here, as before the rules were split.)
export { turnOf } from './frontArrive';
export { LAND_STEP_M } from './frontFrame';

/** One of our tanks at the front: where it is (m, the area's frame) and its heading (rad, clockwise from north), its
 * hit points, when it can fire next (game time, s), its stretch (from 0, the left of the advance; -1 while it is
 * still on its road), its place in its line (m across the axis, and m behind the line), whether it is driving,
 * whether one of our own calls has hurt it, the bearing of its last shot (rad: its turret's, for the picture), and,
 * while it comes by road, how far along it, m (under 0: not on the map yet); and, of platoons sent several at a time,
 * the first one's number (`move`: the platoons of one move join different stretches). Its place and its moves are
 * a Mover's (src/rules/frontBound.ts): `across` and `depth` are where it stands, or where it is bound for. */
export interface FrontTank { id: string; x: number; y: number; heading: number; hp: number; reloadAt: number; stretch: number; across: number; behind: number; isMoving: boolean; hurtByOwn: boolean; aim?: number; along?: number; move?: number; depth?: number; path?: number[]; goAt?: number; isBounding?: boolean; shift?: number; fell?: true;
  /** One of the push's tanks holding a post on our road (src/rules/frontPush.ts): the post's number. */
  post?: number }

/** The front's state in a battle: how far along the axis our line stands on each stretch, m (the enemy's a gap
 * further), which way each stretch went this step (1 forward, 0 standing, -1 back), our tanks, the stretch each
 * arriving group has chosen (an enemy wave `e<n>`, a platoon of ours `p<n>`), our platoons sent and when the next
 * comes (game time, s), and the bulge of ours each counter-attack column drives at (`counters`: its stretch, by the
 * column's key in `joins`; absent until one has chosen: its cue's aim, src/rules/frontArrive.ts). Plain data: a
 * forecast's copy of the battle copies it whole. */
export interface FrontState {
  /** The battle's seed: with a tank's id, what its own taste, delays and speed are made of (src/rules/frontGround.ts
   * keyOf; the front draws nothing from the battle's rng). */
  seed: number;
  line: number[]; flow: (1 | 0 | -1)[]; ours: FrontTank[]; joins: Record<string, number>; platoons: number; nextPlatoon: number; counters?: Record<string, number>;
  /** A mission in acts: the act played now (from 0; absent in the first, and in a mission without acts). */
  act?: number;
  /** A mission in acts: the game time each later act began, s, in order (`begun[0]` the second act's; absent until
   * one has). A phase begins with no text, sign or counter: this is the hook a radio call for it reads. */
  begun?: number[];
  /** A meeting whose line has not formed yet (src/rules/frontMeet.ts): `line` is unread until it has. Absent in every
   * other front, and once the line has formed. */
  isForming?: true;
  /** When a meeting's line formed (game time, s): its tanks fan out at `move.fan` for a while from then (driveTanks).
   * Absent in every other front, and before the line has formed. */
  formedAt?: number;
  /** A hold (src/rules/frontReserve.ts): since when the enemy's reserve has been spent with every stretch standing
   * (game time, s); absent while it is not so, and in a front without a reserve. */
  stoodAt?: number;
  /** A front that names a bridge to take (src/rules/frontTake.ts): since when the advance has stood reached with the
   * bridge ours (game time, s); absent while it is not so, and in a front that names none. */
  takenAt?: number;
  /** A front with the enemy's reserve (src/rules/frontReserve.ts): the types of his reserve's vehicles not yet sent,
   * in the order they come. Absent in a front without one. */
  reserve?: string[];
  /** A front whose enemy line is kept full (src/rules/frontRefill.ts): how many tanks have been sent to fill it;
   * absent before its first step, and in a front without a refill. */
  refilled?: number;
  /** How far beyond our line the enemy's stands on each stretch, m (src/rules/frontFrame.ts apartOf): absent while
   * every stretch's is the mission's `gap`, as at the start ("The stand-off"). */
  apart?: number[];
  /** A front with a push along our road (src/rules/frontPush.ts): how many of its platoons have been sent, and when the
   * next is due (game time, s); absent before the first. */
  pushed?: number; nextPush?: number;
  /** A front whose held lines are refilled (src/rules/frontRefillOurs.ts): when each post left without a tank of ours
   * gets its next (game time, s, by post), and how many refills have been sent; absent before the first. */
  refillAt?: Record<number, number>; refills?: number;
  /** A front with a wheel (src/rules/frontWheel.ts): how far our wheeling line and his have turned, rad. */
  wheel?: { ours: number; theirs: number };
  /** A front won by breaking the enemy's push (src/rules/frontCallOff.ts): when he called his attack off (game time,
   * s); absent before, and in every other front. */
  calledOffAt?: number }

/** What the picture reads of the front (the front's report, src/game/frontReport.ts; the picture itself draws the units' zones, src/ui/frontZones.ts): the outline of the ground we hold
 * (from our edge to our line, stretch by stretch); our edge left to right where it is not straight (`edge`: never on
 * a strip, whose edge is `held`'s two ends); and for each stretch, left to right, its line's two ends and middle, the
 * point a gap ahead of the middle (where the enemy stands; absent when no enemy faces the stretch), which way it
 * flows (1 forward, 0 standing, -1 back), and `closed` when water closes it where its line stands (the strip's edge
 * to its neighbours: no line across it). In a mission in acts, `act`: the act played now (`n`, from 0) of how many
 * (`of`), its goal, and the game time the next begins, s (`next`; absent in the last act). A meeting before its line
 * forms: no held ground and no stretch (both lists empty), and `meeting`, the two heads nearest each other on their
 * roads (ours, the enemy's; absent while either side has none on the map). */
interface FrontView { held: XY[]; edge?: XY[]; meeting?: { ours: XY; theirs: XY }; stretches: { a: XY; b: XY; mid: XY; ahead?: XY; flow: 1 | 0 | -1; closed?: boolean }[]; act?: { n: number; of: number; goal: 'hold' | 'advance'; next?: number } }

/** How near our edge, m, a stretch counts as pushed back onto it. */
const EDGE_M = 0.5;
/** When the tank of slot `j` (of `each`) on stretch `k` first fires, s: the slots of a stretch one after the other
 * over a reload; of the two tanks that face each other, one half a reload before the other, ours first where `k + j`
 * is odd, the enemy's where it is even (so an even duel is won by a shot, here by us, there by them). */
function firstShot(f: FrontSpec, k: number, j: number, each: number, isOurs: boolean): number {
  const isEarly = (k + j) % 2 === 1 ? isOurs : !isOurs;
  return ((j / each + (isEarly ? 0 : 0.5)) % 1) * f.fire.reload;
}

/** The two lines of table `b`'s front at a battle's start, on its `routes`: our tanks in the front's state, and the
 * enemy's as vehicles for the battle's list (standing `at` their places, facing ours, of no wave, their road the first
 * route's end so no column queues behind them). Each stretch's tanks stand each in a place of its own crew's choice
 * round its share of the stretch (src/rules/frontBound.ts standAt), off the roads, the houses and the water; none
 * on a stretch closed by water where its line stands. The enemy's `with` vehicles (`g<n>`) stand near their
 * stretch's middle, each about as far behind the line as the mission says; his reserve, when the mission names one,
 * in its park (src/rules/frontReserve.ts). `seed` is the battle's. */
export function newFront(b: Balance, routes: readonly Route[], seed = 0): { front: FrontState; theirs: Vehicle[] } {
  const f = b.front!, q = frameOf(f), on = spotGroundOf(b, f, routes);
  const front: FrontState = { seed, line: Array.from({ length: f.stretches }, (_, k) => startOf(f, k)), flow: Array.from({ length: f.stretches }, () => 0 as const), ours: [], joins: {}, platoons: 0, nextPlatoon: f.ours.arrive?.first ?? Infinity, ...(f.meeting ? { isForming: true as const } : {}), ...(f.reserve ? { reserve: [...f.reserve.mix] } : {}) };
  const theirs: Vehicle[] = [], along = routes[0]?.length ?? 0, back = q.heading + Math.PI;
  clearTaken();
  for (let k = 0; k < f.stretches; k++) {
    const at = front.line[k]!, ours = isWaterAt(f, k, at) ? 0 : onStretch(f.ours.each, k);
    for (let j = 0; j < ours; j++) {
      const id = `o${k}-${j}`, { depth, across } = standAt(on, seed, id, k, j, ours, at - digOf(f, k), true), p = pointOf(f, depth, across);
      front.ours.push({ id, x: p.x, y: p.y, heading: q.heading, hp: b.types[f.ours.type]?.hp ?? 100, reloadAt: firstShot(f, k, j, ours, true), stretch: k, across, depth, behind: 0, isMoving: false, hurtByOwn: false });
    }
  }
  // (The lines we hold from the start beyond the strip: a tank on each of their posts, src/rules/frontPush.ts.)
  f.posts?.forEach((p, n) => {
    if (!p.held) return;
    const across = acrossOf(f, q, p.x, p.y), k = Math.max(0, Math.min(f.stretches - 1, Math.floor((across - leftOf(f, 0)) / f.width)));
    front.ours.push({ id: `h${n}`, x: p.x, y: p.y, heading: q.heading, hp: b.types[f.ours.type]?.hp ?? 100, reloadAt: 0, stretch: k, across, depth: depthOf(f, q, p.x, p.y), behind: 0, isMoving: false, hurtByOwn: false, post: n });
  });
  clearTaken();
  // (His line kept as far beyond the border as ours stands short of it: src/rules/frontMirror.ts.)
  // (His zone, a circle of half his reach, src/ui/frontZones.ts, stops on the border.)
  const kept = backOf(f, front.ours), reach = kept ? borderReach(f, front.ours, f.fire.range / 2) : [], keepOf = (k: number) => (kept ? (x: number, y: number) => isBackFrom(f, kept[k]!, reach, f.fire.range / 2, x, y) : undefined);
  for (let k = 0; k < f.stretches; k++) {
    const line = theirDepth(f, q, front, k, 0), each = isWaterAt(f, k, line) ? 0 : onStretch(f.theirs.each, k);
    for (let j = 0; j < each; j++) {
      const id = `f${k}-${j}`, { depth, across } = standAt(on, seed, id, k, j, each, line, false, keepOf(k));
      theirs.push({ id, type: f.theirs.type, route: 0, slot: j, along, hp: b.types[f.theirs.type]?.hp ?? 100, reloadAt: firstShot(f, k, j, each, false), wave: -1, at: pointOf(f, depth, across), facing: back, stretch: k, across, depth, behind: 0 });
    }
  }
  (f.theirs.with ?? []).forEach((w, n) => {
    const k = w.stretch, line = theirDepth(f, q, front, k, w.behind);
    if (isWaterAt(f, k, line)) return;
    const id = `g${n}`, { depth, across } = standAt(on, seed, id, k, 0, 1, line, false, keepOf(k));
    theirs.push({ id, type: w.type, route: 0, slot: 0, along, hp: b.types[w.type]?.hp ?? 100, reloadAt: 0, wave: -1, at: pointOf(f, depth, across), facing: back, stretch: k, across, depth, behind: w.behind });
  });
  if (kept) keepApart(f, front, theirs);
  // (His held lines beyond the strip: src/rules/frontStand.ts.)
  theirs.push(...heldVehiclesOf(b, f, front, along));
  return { front, theirs };
}

/** His line kept back at the start (src/rules/frontMirror.ts): on each stretch, as far beyond ours (`apart`) as his
 * line tanks' places need to stand in their band (the deepest of them `spots.back` m behind his line at the most);
 * never nearer than his stand-off. */
function keepApart(f: FrontSpec, front: FrontState, theirs: readonly Vehicle[]): void {
  const back = f.spots.back;
  front.apart = front.line.map((line, k) => {
    let deepest = -Infinity;
    for (const v of theirs) if (v.stretch === k && !v.behind && v.depth !== undefined) deepest = Math.max(deepest, v.depth);
    return Math.max(standOffOf(f), deepest - back - line);
  });
}

/** The step's counts on each stretch (kept between steps: no list is made in a step): the tanks that count for its
 * move, ours and the enemy's (running, near their places), and all those running on it, ours and the enemy's. */
const OURS: number[] = [], THEIRS: number[] = [], OURS_ON: number[] = [], THEIRS_ON: number[] = [];
/** The step's lines as they stood before any stretch moved, m, and the stretches where a counter-attack column's tank
 * stands in the enemy's line (kept between steps likewise). */
const WAS: number[] = [], COUNTERED: boolean[] = [];

/** One step of the front in battle `s` (nothing in a battle without one): the tanks on each stretch counted, the
 * stretches moved, the arrivals sent and joined, every tank's own moves (src/rules/frontBound.ts), then both lines' fire;
 * `knockOut` is called for an enemy vehicle knocked out (the battle counts and pays it), with our tank's id. */
export function stepFront(s: Battle, b: Balance, knockOut: (v: Vehicle, by: string) => void): void {
  const front = s.front, f = b.front && front ? actSpecOf(b.front, front) : undefined;
  if (!f || !front) return;
  const q = frameOf(f);
  // (A meeting before its line forms: only the arrivals, on their roads.)
  if (front.isForming) { sendPlatoon(s, b, f, front); stepMeeting(s, b, f, q, front); return; }
  countTanks(s, b, f, q, front);
  moveFront(f, front);
  sendPlatoon(s, b, f, front);
  sendPush(s, b, f, front);
  sendRefills(s, b, f, front);
  joinFront(s, b, f, q, front, OURS_ON, THEIRS_ON);
  const fan = f.move.fan;
  boundTanks(s, b, f, q, front, OURS_ON, THEIRS_ON, fan && front.formedAt !== undefined && s.time < front.formedAt + fan.for ? fan.speed : f.move.join);
  stepWheel(s, f, front);
  aimStretches(f, front, OURS_ON, THEIRS_ON);
  fireFront(s, b, f, front, knockOut);
  refillLine(s, b, f, front);
  watchHold(s, f, front);
  watchTake(s, f, front, isAdvanceReached(s));
}

/** The front as the act played now reads it: the act's own (its rules' numbers, its platoons), or the mission's. */
const actSpecOf = (f: FrontSpec, front: FrontState): FrontSpec => f.acts?.[front.act ?? 0]?.spec ?? f;

/** A mission in acts: the next act begun once the one played is over (its `until`, game time, s, or the ground it
 * ends on reached, isGroundReached): the columns go on
 * from the new act's first wave, so long after as it says (the waves of the act before not yet sent never come), and
 * our platoons take the new act's schedule when it has its own. Nothing in a mission without acts. */
export function changeAct(s: Battle, b: Balance): void {
  const acts = b.front?.acts, front = s.front;
  if (!acts || !front) return;
  const n = front.act ?? 0, next = acts[n + 1], act = acts[n];
  if (!next || !act || front.isForming || !(s.time >= (act.until ?? Infinity) || (act.ground && isGroundReached(b.front!, front.line, act.ground)))) return;
  front.act = n + 1;
  (front.begun ??= []).push(s.time);
  s.sent = Math.max(s.sent, next.wave);
  s.nextColumn = s.time + (next.first ?? Infinity);
  const arrive = next.spec?.ours.arrive;
  if (arrive && arrive !== b.front!.ours.arrive) front.nextPlatoon = s.time + arrive.first;
}

/** Whether our line `lines` stands on ground `g` (an act's end, src/rules/frontFrame.ts ActGround): so many
 * stretches across the river (each one's line on its own far bank), or so many at least `line` m along the strip. */
export function isGroundReached(f: FrontSpec, lines: readonly number[], g: ActGround): boolean {
  let n = 0;
  lines.forEach((d, k) => { const bank = f.banks?.[k]; if ('across' in g ? !!bank && d >= bank.far : d >= g.line) n++; });
  return n >= ('across' in g ? g.across : g.of ?? lines.length);
}

/** Whether the act played has sent its last wave and is not the last act: no column comes until the next begins. */
export function isActSpent(s: Battle): boolean {
  const next = s.cfg.front?.acts?.[(s.front?.act ?? 0) + 1];
  return !!next && s.sent >= next.wave;
}

/** How far the tank at (x, y) is from the point of its line `depth` m along the axis and `across` m across it. */
function gapTo(f: FrontPlan, q: Frame, x: number, y: number, depth: number, across: number): number {
  return gapToPoint(f, q, x, y, depth, across);
}

/** The counts of this step (OURS, THEIRS: the tanks that move a stretch, running and within a gap of their line;
 * OURS_ON, THEIRS_ON: every one running on it; COUNTERED: a counter-attack column's tank among THEIRS). Only a vehicle
 * that fires on the ground counts as a tank. */
function countTanks(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState): void {
  for (let k = 0; k < f.stretches; k++) { OURS[k] = 0; THEIRS[k] = 0; OURS_ON[k] = 0; THEIRS_ON[k] = 0; COUNTERED[k] = false; }
  for (const t of front.ours) {
    if (t.hp <= 0 || t.stretch < 0) continue;
    OURS_ON[t.stretch]!++;
    // (A post's tank of the push holds its post on the road, not its stretch's line: src/rules/frontPush.ts.)
    if (t.post === undefined && gapTo(f, q, t.x, t.y, front.line[t.stretch]! - t.behind, t.across) <= f.theirs.gap) OURS[t.stretch]!++;
  }
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.stretch === undefined || !v.at) continue;
    THEIRS_ON[v.stretch]!++;
    if (!b.types[v.type]?.ground || gapTo(f, q, v.at.x, v.at.y, theirDepth(f, q, front, v.stretch, v.behind ?? 0), v.across ?? 0) > f.theirs.gap) continue;
    THEIRS[v.stretch]!++;
    if (v.wave >= 0 && s.cfg.waves && isCounter(s.cfg.waves, v.wave)) COUNTERED[v.stretch] = true;
  }
}

/** How stretch `k` of `n` stands beside its neighbours, from the lines before this step's moves: `ahead`, how far its
 * line is past the further forward of them, m (under 0: behind one); `flanked`, on how many sides our
 * tanks on the neighbour stretch stand `flank` m past its line (`ahead` reads only those that may come up: a pushing stretch never waits
 * for a holding one, src/rules/frontObjective.ts); `beside`, the furthest forward it may stand without passing a neighbour's
 * enemy tanks (their own line; Infinity with none; never those facing a holding neighbour of a pushing stretch, the
 * push's flank guard, whose enemy the push has left behind; never those across the river from a neighbour whose line of ours
 * stands on its bank with no way on, src/rules/frontRiver.ts isOnBank: where the river bends, a stretch whose bank lies
 * further on still reaches it). A neighbour closed by water beside this stretch's line is no
 * neighbour: the strip's edge. Written into BESIDE. */
function besideOf(f: FrontSpec, front: FrontState, k: number, flank: number): typeof BESIDE {
  const was = WAS[k]!, n = f.stretches;
  BESIDE.ahead = Infinity; BESIDE.flanked = 0; BESIDE.beside = Infinity;
  for (let j = k - 1; j <= k + 1; j += 2) {
    if (j < 0 || j >= n || isWaterAt(f, j, was)) continue;
    const lead = was - WAS[j]!;
    const isGuard = isHolding(f, j) && !isHolding(f, k);
    if (!isGuard) BESIDE.ahead = Math.min(BESIDE.ahead, lead);
    if (OURS[j]! > 0 && -lead >= flank) BESIDE.flanked++;
    if (THEIRS_ON[j]! > 0 && !isOnBank(f, j, WAS) && !isGuard) BESIDE.beside = Math.min(BESIDE.beside, WAS[j]! + apartOf(f, front, j));
  }
  return BESIDE;
}

/** besideOf's answer (one object, written again for each stretch). */
const BESIDE = { ahead: 0, flanked: 0, beside: 0 };

/** The level neighbour `j` draws an empty stretch to (moveFront): its line, or, where it stands on its river bank with
 * no way on (src/rules/frontRiver.ts isOnBank), the strip's length (the empty stretch then closes up to its own far
 * edge, atRiver); the empty stretch's own line `was` past the strip's ends. */
function levelOf(f: FrontSpec, j: number, was: number): number {
  if (j < 0 || j >= f.stretches) return was;
  return isOnBank(f, j, WAS) ? frameOf(f).length : WAS[j]!;
}

/** The stretches' moves this step by their counts and the line's shape (the module's note). */
function moveFront(f: FrontSpec, front: FrontState): void {
  const n = f.stretches, most = f.move.max, free = f.move.free, shape = f.shape;
  for (let k = 0; k < n; k++) WAS[k] = front.line[k]!;
  for (let k = 0; k < n; k++) {
    const ours = OURS[k]!, theirs = THEIRS[k]!, was = WAS[k]!, at = besideOf(f, front, k, shape.flank);
    let speed: number;
    if (!ours && !theirs) {
      // Nobody's: drawn level with its neighbours; a neighbour standing on its river bank holds it back no more (where
      // the river bends, its bank lies further on: the stretch closes up to its own).
      const left = levelOf(f, k > 0 ? k - 1 : k + 1, was), right = k < n - 1 ? levelOf(f, k + 1, was) : left;
      speed = Math.max(-most, Math.min(most, ((left + right) / 2 - was) / STEP));
    } else if (!theirs) speed = Math.max(0, Math.min(free, (at.beside - was) / STEP)); // (A gap, flowed through as far as beside the neighbours' enemy.)
    else if (!ours) speed = -free;
    else {
      speed = Math.max(-most, Math.min(most, (ours - theirs) * f.move.step));
      // The line straightens: ahead of all its neighbours it waits, behind one it hurries.
      if (speed > 0 && at.ahead !== Infinity && at.ahead >= shape.wait) speed = 0;
      else if (speed > 0 && at.ahead <= -shape.behind) speed = Math.min(most, speed * shape.hurry);
    }
    // The enemy with ours on two sides falls back, unless a counter-attack column stands in his line there (it came to
    // break the shoulder: the counts decide); cut off, he fights on where he stands.
    const isFlankedBack = THEIRS_ON[k]! > 0 && !COUNTERED[k] && at.flanked > 0 && at.flanked + (ours ? 1 : 0) >= 2;
    if (isFlankedBack) speed = Math.max(speed, most * shape.back);
    const land = f.land?.[k]?.[Math.floor(was / LAND_STEP_M)], moved = atRiver(f, k, was, Math.max(0, was + speed * (land === LAND.forest ? f.move.forest : 1) * STEP), WAS);
    // (A holding stretch never past its hold line: src/rules/frontObjective.ts.)
    const next = Math.min(moved, Math.max(was, holdOf(f, k)));
    front.flow[k] = next > was + 1e-9 ? 1 : next < was - 1e-9 ? -1 : 0;
    front.line[k] = next;
    standOff(f, front, k, was - next, isFlankedBack);
  }
}

/** The stand-off on stretch `k` after its line moved `back` m toward our edge this step (under 0: forward): while
 * ours stand on it and fight, the enemy's line stands where it is as ours give ground, until they are as far as his
 * stand-off (src/rules/frontFrame.ts standOffOf), and only then comes on with them; ours coming forward close it
 * again, to the mission's `gap` at the nearest, past which he gives ground. A line kept back beyond his stand-off at the
 * start (src/rules/frontMirror.ts) holds there until ours come on. A group falling back with ours on two
 * sides (`isFlankedBack`) and a stretch with none of ours (the fight won: he comes on) keep it as it is. */
function standOff(f: FrontSpec, front: FrontState, k: number, back: number, isFlankedBack: boolean): void {
  const was = apartOf(f, front, k);
  if (isFlankedBack || !OURS_ON[k] || !THEIRS_ON[k]) return;
  // (Kept back beyond his stand-off at the start, src/rules/frontMirror.ts: he holds his ground there; ours coming on
  // close it, ours giving ground never open it further.)
  const next = was > standOffOf(f) ? Math.max(f.theirs.gap, was + Math.min(0, back)) : Math.max(f.theirs.gap, Math.min(standOffOf(f), was + back));
  if (next === was) return;
  (front.apart ??= front.line.map(() => standOffOf(f)))[k] = next;
}

/** The enemy's line tanks that wear the position's hold: those running on a stretch pushed back onto our edge. */
export function frontInside(s: Battle): number {
  const front = s.front;
  if (!front) return 0;
  let n = 0;
  for (const v of s.vehicles) if (v.hp > 0 && v.stretch !== undefined && front.line[v.stretch]! <= EDGE_M) n++;
  return n;
}

/** Whether stretch `k` is broken through: pushed back onto our edge with one of the enemy's line tanks running on it,
 * so it wears the hold now (frontInside). The picture marks it on our edge (src/ui/rearEdge.ts). */
export function isBrokenThrough(s: Battle, k: number): boolean {
  const front = s.front;
  if (!front || front.line[k]! > EDGE_M) return false;
  for (const v of s.vehicles) if (v.hp > 0 && v.stretch === k) return true;
  return false;
}

/** Whether the front mission is won: every pushing stretch at the far edge (within the front's `won` m of it; the
 * holding ones need not be: src/rules/frontObjective.ts, by the objective of the act played, the last), and at least one pushes; in a mission in acts, never before its last act; a hold (a front with the enemy's reserve and no
 * acts), once the reserve is spent and our line still stands (src/rules/frontReserve.ts); a front that names a bridge to
 * take, once the advance and the bridge have been held `hold.stand` s on end (src/rules/frontTake.ts). False in a
 * battle without a front. */
export function isFrontWon(s: Battle): boolean {
  const f = s.cfg.front, front = s.front;
  if (!f || !front || front.isForming || (f.acts && (front.act ?? 0) < f.acts.length - 1)) return false;
  if (isHeldFront(s) && !f.acts) return isHoldWon(s);
  return isAdvanceReached(s) && (f.take === undefined || isTakeHeld(s));
}

/** Whether the front's advance has reached its ground: every pushing stretch (by the act played's objective) at its
 * far edge, and at least one pushes. False before the last act of a mission in acts, in a meeting before its line
 * forms, and in a battle without a front. */
export function isAdvanceReached(s: Battle): boolean {
  const f = s.cfg.front, front = s.front;
  if (!f || !front || front.isForming || (f.acts && (front.act ?? 0) < f.acts.length - 1)) return false;
  const pushing = pushingOf(actSpecOf(f, front));
  return pushing > 0 && stretchesWon(s) === pushing;
}

/** How many of the front's pushing stretches (by the act played's objective) stand at their far edge (within the front's `won` m of the strip's; on
 * the river's near bank where that is the stretch's far edge, src/rules/frontRiver.ts topOf): 0 without a front. */
export function stretchesWon(s: Battle): number {
  const f = s.cfg.front, front = s.front;
  if (!f || !front || front.isForming) return 0;
  const a = actSpecOf(f, front);
  let n = 0;
  front.line.forEach((d, k) => { if (!isHolding(a, k) && d >= topOf(a, k, front.line) - 1e-6) n++; });
  return n;
}

/** The front as the picture reads it, or null in a battle without one. */
export function frontViewOf(s: Battle): FrontView | null {
  const f = s.cfg.front, state = s.front;
  if (!f || !state) return null;
  if (state.isForming) { const meeting = meetingOf(s); return { held: [], stretches: [], ...(meeting ? { meeting } : {}) }; }
  const q = frameOf(f), held: XY[] = [pointOf(f, 0, -q.width / 2)];
  const stretches = state.line.map((depth, k) => {
    const left = leftOf(f, k), a = pointOf(f, depth, left), b = pointOf(f, depth, left + f.width);
    held.push(a, b);
    const isFaced = s.vehicles.some(v => v.hp > 0 && v.stretch === k && !!v.at);
    return { a, b, mid: pointOf(f, depth, left + f.width / 2), ...(isFaced ? { ahead: pointOf(f, depth + apartOf(f, state, k), left + f.width / 2) } : {}), flow: state.flow[k] ?? 0, ...(isWaterAt(f, k, depth) ? { closed: true } : {}) };
  });
  // (Back along our edge, through each bound between two stretches where the strip bends.)
  for (let k = f.stretches; k >= 1; k--) if (f.bend || k === f.stretches) held.push(pointOf(f, 0, leftOf(f, k)));
  const n = state.act ?? 0, act = f.acts?.[n];
  return { held, stretches, ...(f.acts && act ? { act: { n, of: f.acts.length, goal: act.goal, ...(act.until !== undefined && n < f.acts.length - 1 ? { next: act.until } : {}) } } : {}) };
}
