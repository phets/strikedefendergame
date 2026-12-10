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
 *   fires half a reload before the other and wins by a shot; which, changes from pair to pair. A step's shots are all
 *   found before any lands. A knocked-out tank stays where it fell.
 * - **The move:** a stretch goes forward while we have more tanks on it than the enemy, back while fewer, and
 *   stands while equal, `move.step` m/s a tank of difference, `move.max` at most, slowed under forest; with no enemy
 *   tank on it, forward at the most, with none of ours, back at the most; with nobody on it, it is drawn level with
 *   its neighbours. A tank counts once it is near its place in the line. The tanks follow their line; the enemy's
 *   stand a gap beyond it, so the beaten side falls back.
 * - **The arrivals:** the enemy's columns come by their road, choose the stretch where their side is pushed back
 *   furthest (`join.choose` m short of their line; of equals, the one with the fewest of their tanks, then the
 *   lower), leave the road `join.leave` m short of it and drive to a free place in its line. Our platoons come the
 *   same road the other way, on the mission's schedule, and join the stretch where we are pushed back furthest. On
 *   the road they do not fire and are not fired at by the line; our calls hurt them as anything.
 * - **The line's shape** (the owner's four reactions, 2026-12-09; the numbers are `shape`):
 *   - a bulge is exposed: where a line stands `flank` m or more past its neighbour's, a tank of the other side on
 *     the neighbour stretch fires into it instead, at its nearest tank, when that one is nearer than any enemy on
 *     the stretch it would fire into (the tanks beside the bulge turn on it, into its side; tanks with no enemy on their own
 *     stretch fire at the nearest of it);
 *   - a gap is flowed through: with no enemy tank on a stretch ours go forward at the most until they stand beside
 *     the neighbours' enemy (a line's gap past them), and fire into them; an enemy group with ours on two sides (in
 *     front and `flank` m past on a flank, or past on both flanks) falls back at `back` of the most; one cut off
 *     (our line level with it or past, on every stretch beside it; the strip's edge closes a side) gives up: each of
 *     its vehicles is paid as knocked out and listed in `gaveUp`;
 *   - a bulge of ours may be cut off: the enemy's counter-attack column (a mission's wave `counter`) drives at the
 *     shoulder of the stretch of ours that stands furthest past its neighbour; once one of its tanks stands in the shoulder's line while the bulge
 *     still stands `flank` m or more past the shoulder, our tanks on the bulge give up as the enemy's do (lost, listed
 *     in `gaveUp`); knocked out on its way, or the bulge gone by then, it cuts nothing (src/rules/frontArrive.ts);
 *   - the line straightens: a stretch of ours `wait` m ahead of all its neighbours waits; one `behind` m behind a
 *     neighbour goes forward `hurry` times as fast.
 * - **The start is the mission's** (the build plan 2's A1): where our line stands on each stretch and how many tanks
 *   each side has on it (a side may stand empty), the enemy's vehicles that stand with its line or behind it (its
 *   anti-aircraft guns), and our platoons' own road. A stretch whose ground is sea or lake where a line would stand
 *   is closed there: no tank is placed on it, no arrival joins it, and to the stretches beside it it is the strip's
 *   edge (`FrontView` `closed`; a stretch no enemy faces has no `ahead`).
 * - **Acts** (the build plan 2's A3; a mission's `acts`, src/rules/mission.ts): a mission may be played in acts on the
 *   same table in one battle ("hold, then advance"). An act ends at its set game time (`until`: the hold ends when
 *   our reserve arrives); the next then begins at once: its own waves from their first, its platoons on its own
 *   schedule, its own rules' numbers. Only the last act's goal wins the mission; the loss is the same in every act.
 *   The picture reads `FrontView.act`.
 * - **The meeting** (the build plan 2's A5; a mission's front `meeting`, src/rules/frontMeet.ts): no line and no held
 *   ground at the start (`FrontState.isForming`); both sides drive in by their roads and the line forms where they
 *   meet, across every stretch; the two columns fan out, and from then on the front is as any other. Until then no
 *   stretch moves, nobody fires, nothing is won and the picture reads an empty view (with the two heads, `meeting`).
 * - **The end:** won when every stretch is at the far edge (`isFrontWon`); the enemy's tanks on a stretch pushed
 *   back onto our edge wear the position's hold as if inside it (`frontInside`).
 *
 * No dice: the front never draws from the battle's rng; every tie has its order. Pure.
 *
 * Four files: this one (the state, the step, the stretches' moves, the view), the ground (src/rules/frontFrame.ts),
 * the arrivals (src/rules/frontArrive.ts) and the fire (src/rules/frontFire.ts).
 *
 * @module
 */
import { STEP } from './clock';
import type { XY } from './pattern';
import type { Route } from './road';
import type { Structure } from './buildings';
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';
import { LAND } from '../area/area';
import { joinFront, sendPlatoon, theirDepth } from './frontArrive';
import { aimStretches, fireFront } from './frontFire';
import { meetingOf, stepMeeting } from './frontMeet';
import { frameOf, isWaterAt, LAND_STEP_M, leftOf, onStretch, pointOf, type Frame, type FrontPlan, type FrontSpec } from './frontFrame';

// (The tests read these two from here, as before the rules were split.)
export { turnOf } from './frontArrive';
export { LAND_STEP_M } from './frontFrame';

/** One of our tanks at the front: where it is (m, the area's frame) and its heading (rad, clockwise from north), its
 * hit points, when it can fire next (game time, s), its stretch (from 0, the left of the advance; -1 while it is
 * still on its road), its place in its line (m across the axis, and m behind the line), whether it is driving,
 * whether one of our own calls has hurt it, the bearing of its last shot (rad: its turret's, for the picture), and,
 * while it comes by road, how far along it, m (under 0: not on the map yet); and, of platoons sent several at a time,
 * the first one's number (`move`: the platoons of one move join different stretches). */
export interface FrontTank { id: string; x: number; y: number; heading: number; hp: number; reloadAt: number; stretch: number; across: number; behind: number; isMoving: boolean; hurtByOwn: boolean; aim?: number; along?: number; move?: number }

/** The front's state in a battle: how far along the axis our line stands on each stretch, m (the enemy's a gap
 * further), which way each stretch went this step (1 forward, 0 standing, -1 back), our tanks, the stretch each
 * arriving group has chosen (an enemy wave `e<n>`, a platoon of ours `p<n>`), our platoons sent and when the next
 * comes (game time, s), the vehicles that gave up, cut off (each one's id, where it stood, m, and when, game time, s:
 * the white cloth's place; `ours` on one of our tanks), and the bulge of ours each counter-attack column still on its
 * way drives at (`counters`: its stretch, by the column's key in `joins`; absent until one has chosen). Plain data: a
 * forecast's copy of the battle copies it whole. */
export interface FrontState { line: number[]; flow: (1 | 0 | -1)[]; ours: FrontTank[]; joins: Record<string, number>; platoons: number; nextPlatoon: number; gaveUp: { id: string; x: number; y: number; t: number; ours?: true }[]; counters?: Record<string, number>;
  /** A mission in acts: the act played now (from 0; absent in the first, and in a mission without acts). */
  act?: number;
  /** A meeting whose line has not formed yet (src/rules/frontMeet.ts): `line` is unread until it has. Absent in every
   * other front, and once the line has formed. */
  isForming?: true;
  /** When a meeting's line formed (game time, s): its tanks fan out at `move.fan` for a while from then (driveTanks).
   * Absent in every other front, and before the line has formed. */
  formedAt?: number }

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

/** How far along its line a tank may be put at the start to stand clear, m, and the step of the search, m. */
const NUDGE_MAX_M = 60, NUDGE_STEP_M = 6;
/** How much faster than its line's most a tank in the line drives to keep up with it. */
const CATCH_UP = 1.25;
/** How near our edge, m, a stretch counts as pushed back onto it. */
const EDGE_M = 0.5;
/** How near level with the enemy's line beside it our line counts as level with it, m. */
const LEVEL_M = 1;
/** How far from its place a tank still drives nose first (nearer, it faces the enemy and backs or sidles), m. */
const TURN_M = 40;

/** How far point `p` is from the nearest of the routes' roads, m. */
function roadGap(routes: readonly Route[], p: XY): number {
  let best = Infinity;
  for (const r of routes) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1]!, b = r.pts[i]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(a[0] + dx * t - p.x, a[1] + dy * t - p.y));
  }
  return best;
}

/** What a standing tank keeps clear of at the start: the battle's roads and buildings, the room it keeps (`clear`, m,
 * from a road's middle and a house's wall) and a body's radius, m. */
interface Room { routes: readonly Route[]; structures: readonly Structure[]; clear: number; body: number }

/** Whether a tank may stand at `p`: off every road and clear of every house. */
function isClear(room: Room, p: XY): boolean {
  for (const st of room.structures) if (Math.hypot(st.x - p.x, st.y - p.y) < st.reach + room.clear) return false;
  return roadGap(room.routes, p) >= room.clear + room.body;
}

/** Where across the axis the tank of the slot at `across` stands, `depth` m along it: its slot, or the nearest clear
 * place along its line (a step to the right, then to the left, further each time); its slot when none is clear. */
function standAcross(room: Room, f: FrontPlan, depth: number, across: number): number {
  for (let r = 0; r <= NUDGE_MAX_M; r += NUDGE_STEP_M) for (const side of r ? [1, -1] : [1]) if (isClear(room, pointOf(f, depth, across + side * r))) return across + side * r;
  return across;
}

/** When the tank of slot `j` (of `each`) on stretch `k` first fires, s: the slots of a stretch one after the other
 * over a reload; of the two tanks that face each other, one half a reload before the other, ours first where `k + j`
 * is odd, the enemy's where it is even (so an even duel is won by a shot, here by us, there by them). */
function firstShot(f: FrontSpec, k: number, j: number, each: number, isOurs: boolean): number {
  const isEarly = (k + j) % 2 === 1 ? isOurs : !isOurs;
  return ((j / each + (isEarly ? 0 : 0.5)) % 1) * f.fire.reload;
}

/** The two lines of table `b`'s front at a battle's start, on its `routes`: our tanks in the front's state, and the
 * enemy's as vehicles for the battle's list (standing `at` their places, facing ours, of no wave, their road the first
 * route's end so no column queues behind them). Each stretch's tanks stand in line abreast across it, each moved
 * along its line off the roads and the houses; none on a stretch closed by water where its line stands. The enemy's
 * `with` vehicles (`g<n>`) stand at their stretch's middle, each as far behind the line as the mission says. */
export function newFront(b: Balance, routes: readonly Route[]): { front: FrontState; theirs: Vehicle[] } {
  const f = b.front!, q = frameOf(f), room: Room = { routes, structures: b.structures ?? [], clear: f.clear, body: b.column.body };
  const front: FrontState = { line: Array.from({ length: f.stretches }, (_, k) => onStretch(f.ours.at, k)), flow: Array.from({ length: f.stretches }, () => 0 as const), ours: [], joins: {}, platoons: 0, nextPlatoon: f.ours.arrive?.first ?? Infinity, gaveUp: [], ...(f.meeting ? { isForming: true as const } : {}) };
  const theirs: Vehicle[] = [], along = routes[0]?.length ?? 0, back = q.heading + Math.PI;
  for (let k = 0; k < f.stretches; k++) {
    const at = front.line[k]!, depth = Math.min(q.length, at + f.theirs.gap);
    const ours = isWaterAt(f, k, at) ? 0 : onStretch(f.ours.each, k), each = isWaterAt(f, k, depth) ? 0 : onStretch(f.theirs.each, k);
    for (let j = 0; j < ours; j++) {
      const across = standAcross(room, f, at, leftOf(f, k) + ((j + 0.5) * f.width) / ours), p = pointOf(f, at, across);
      front.ours.push({ id: `o${k}-${j}`, x: p.x, y: p.y, heading: q.heading, hp: b.types[f.ours.type]?.hp ?? 100, reloadAt: firstShot(f, k, j, ours, true), stretch: k, across, behind: 0, isMoving: false, hurtByOwn: false });
    }
    for (let j = 0; j < each; j++) {
      const across = standAcross(room, f, depth, leftOf(f, k) + ((j + 0.5) * f.width) / each);
      theirs.push({ id: `f${k}-${j}`, type: f.theirs.type, route: 0, slot: j, along, hp: b.types[f.theirs.type]?.hp ?? 100, reloadAt: firstShot(f, k, j, each, false), wave: -1, at: pointOf(f, depth, across), facing: back, stretch: k, across, behind: 0 });
    }
  }
  (f.theirs.with ?? []).forEach((w, n) => {
    const k = w.stretch, depth = Math.min(q.length, front.line[k]! + f.theirs.gap + w.behind);
    if (isWaterAt(f, k, depth)) return;
    const across = standAcross(room, f, depth, leftOf(f, k) + f.width / 2);
    theirs.push({ id: `g${n}`, type: w.type, route: 0, slot: 0, along, hp: b.types[w.type]?.hp ?? 100, reloadAt: 0, wave: -1, at: pointOf(f, depth, across), facing: back, stretch: k, across, behind: w.behind });
  });
  return { front, theirs };
}

/** The step's counts on each stretch (kept between steps: no list is made in a step): the tanks that count for its
 * move, ours and the enemy's (running, near their places), and all those running on it, ours and the enemy's. */
const OURS: number[] = [], THEIRS: number[] = [], OURS_ON: number[] = [], THEIRS_ON: number[] = [];
/** The step's lines as they stood before any stretch moved, m, and the stretches whose enemy is cut off this step
 * (kept between steps likewise). */
const WAS: number[] = [], CUT: boolean[] = [];
/** What knocks out a vehicle that gave up (its `by`). */
export const GAVE_UP = 'gave-up';

/** One step of the front in battle `s` (nothing in a battle without one): the tanks on each stretch counted, the
 * stretches moved, the arrivals sent and joined, every tank driven toward its place, then both lines' fire;
 * `knockOut` is called for an enemy vehicle knocked out (the battle counts and pays it), with our tank's id. */
export function stepFront(s: Battle, b: Balance, knockOut: (v: Vehicle, by: string) => void): void {
  const front = s.front, f = b.front && front ? actSpecOf(b.front, front) : undefined;
  if (!f || !front) return;
  const q = frameOf(f);
  // (A meeting before its line forms: only the arrivals, on their roads.)
  if (front.isForming) { sendPlatoon(s, b, f, front); stepMeeting(s, b, f, q, front); return; }
  countTanks(s, b, f, q, front);
  moveFront(f, q, front);
  giveUp(s, front, knockOut);
  sendPlatoon(s, b, f, front);
  joinFront(s, b, f, q, front, OURS_ON, THEIRS_ON);
  driveTanks(s, f, q, front);
  cutBulges(s, b, f, q, front);
  aimStretches(f, front, OURS_ON, THEIRS_ON);
  fireFront(s, b, f, front, knockOut);
}

/** The front as the act played now reads it: the act's own (its rules' numbers, its platoons), or the mission's. */
const actSpecOf = (f: FrontSpec, front: FrontState): FrontSpec => f.acts?.[front.act ?? 0]?.spec ?? f;

/** A mission in acts: the next act begun once the one played is over (its `until`, game time, s): the columns go on
 * from the new act's first wave, so long after as it says (the waves of the act before not yet sent never come), and
 * our platoons take the new act's schedule when it has its own. Nothing in a mission without acts. */
export function changeAct(s: Battle, b: Balance): void {
  const acts = b.front?.acts, front = s.front;
  if (!acts || !front) return;
  const n = front.act ?? 0, next = acts[n + 1], until = acts[n]?.until;
  if (!next || until === undefined || s.time < until) return;
  front.act = n + 1;
  s.sent = Math.max(s.sent, next.wave);
  s.nextColumn = s.time + (next.first ?? Infinity);
  const arrive = next.spec?.ours.arrive;
  if (arrive && arrive !== b.front!.ours.arrive) front.nextPlatoon = s.time + arrive.first;
}

/** Whether the act played has sent its last wave and is not the last act: no column comes until the next begins. */
export function isActSpent(s: Battle): boolean {
  const next = s.cfg.front?.acts?.[(s.front?.act ?? 0) + 1];
  return !!next && s.sent >= next.wave;
}

/** How far the tank at (x, y) is from its place in its line: `depth` m along the axis, `across` m across it. */
function gapTo(f: FrontPlan, q: Frame, x: number, y: number, depth: number, across: number): number {
  return Math.hypot(f.from[0] + q.ux * depth + q.rx * across - x, f.from[1] + q.uy * depth + q.ry * across - y);
}

/** The counts of this step (OURS, THEIRS: the tanks that move a stretch, running and within a gap of their places;
 * OURS_ON, THEIRS_ON: every one running on it). Only a vehicle that fires on the ground counts as a tank. */
function countTanks(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState): void {
  for (let k = 0; k < f.stretches; k++) { OURS[k] = 0; THEIRS[k] = 0; OURS_ON[k] = 0; THEIRS_ON[k] = 0; }
  for (const t of front.ours) {
    if (t.hp <= 0 || t.stretch < 0) continue;
    OURS_ON[t.stretch]!++;
    if (gapTo(f, q, t.x, t.y, front.line[t.stretch]! - t.behind, t.across) <= f.theirs.gap) OURS[t.stretch]!++;
  }
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.stretch === undefined || !v.at) continue;
    THEIRS_ON[v.stretch]!++;
    if (b.types[v.type]?.ground && gapTo(f, q, v.at.x, v.at.y, theirDepth(f, q, front, v.stretch, v.behind ?? 0), v.across ?? 0) <= f.theirs.gap) THEIRS[v.stretch]!++;
  }
}

/** How stretch `k` of `n` stands beside its neighbours, from the lines before this step's moves: `ahead`, how far its
 * line is past the further forward of them, m (under 0: behind one); `flanked` and `closed`, on how many sides our
 * tanks on the neighbour stretch stand `flank` m, and `gap` m (level with the enemy's own line), past its line;
 * `sides`, how many neighbours it has; `beside`, the furthest forward it may stand without passing a neighbour's
 * enemy tanks (their own line; Infinity with none). A neighbour closed by water beside this stretch's line is no
 * neighbour: the strip's edge. Written into BESIDE. */
function besideOf(f: FrontSpec, k: number, flank: number, gap: number): typeof BESIDE {
  const was = WAS[k]!, n = f.stretches;
  BESIDE.ahead = Infinity; BESIDE.flanked = 0; BESIDE.closed = 0; BESIDE.sides = 0; BESIDE.beside = Infinity;
  for (let j = k - 1; j <= k + 1; j += 2) {
    if (j < 0 || j >= n || isWaterAt(f, j, was)) continue;
    const lead = was - WAS[j]!;
    BESIDE.sides++;
    BESIDE.ahead = Math.min(BESIDE.ahead, lead);
    if (OURS[j]! > 0 && -lead >= flank) BESIDE.flanked++;
    if (OURS[j]! > 0 && -lead >= gap - LEVEL_M) BESIDE.closed++;
    if (THEIRS_ON[j]! > 0) BESIDE.beside = Math.min(BESIDE.beside, WAS[j]! + gap);
  }
  return BESIDE;
}

/** besideOf's answer (one object, written again for each stretch). */
const BESIDE = { ahead: 0, flanked: 0, closed: 0, sides: 0, beside: 0 };

/** The stretches' moves this step by their counts and the line's shape (the module's note); CUT is set for each
 * stretch whose enemy is cut off. */
function moveFront(f: FrontSpec, q: Frame, front: FrontState): void {
  const n = f.stretches, top = q.length - f.won, most = f.move.max, free = f.move.free, shape = f.shape;
  for (let k = 0; k < n; k++) WAS[k] = front.line[k]!;
  for (let k = 0; k < n; k++) {
    const ours = OURS[k]!, theirs = THEIRS[k]!, was = WAS[k]!, at = besideOf(f, k, shape.flank, f.theirs.gap);
    let speed: number;
    if (!ours && !theirs) {
      // Nobody's: drawn level with its neighbours.
      const left = k > 0 ? WAS[k - 1]! : WAS[k + 1] ?? was, right = k < n - 1 ? WAS[k + 1]! : left;
      speed = Math.max(-most, Math.min(most, ((left + right) / 2 - was) / STEP));
    } else if (!theirs) speed = Math.max(0, Math.min(free, (at.beside - was) / STEP)); // (A gap, flowed through as far as beside the neighbours' enemy.)
    else if (!ours) speed = -free;
    else {
      speed = Math.max(-most, Math.min(most, (ours - theirs) * f.move.step));
      // The line straightens: ahead of all its neighbours it waits, behind one it hurries.
      if (speed > 0 && at.sides && at.ahead >= shape.wait) speed = 0;
      else if (speed > 0 && at.ahead <= -shape.behind) speed = Math.min(most, speed * shape.hurry);
    }
    // The enemy with ours on two sides falls back; cut off, it gives up (giveUp).
    if (THEIRS_ON[k]! > 0 && at.flanked && at.flanked + (ours ? 1 : 0) >= 2) speed = Math.max(speed, most * shape.back);
    CUT[k] = THEIRS_ON[k]! > 0 && at.sides > 0 && at.closed === at.sides;
    const land = f.land?.[k]?.[Math.floor(was / LAND_STEP_M)], next = Math.max(0, Math.min(top, was + speed * (land === LAND.forest ? f.move.forest : 1) * STEP));
    front.flow[k] = next > was + 1e-9 ? 1 : next < was - 1e-9 ? -1 : 0;
    front.line[k] = next;
  }
}

/** The enemy's groups cut off this step give up (CUT, from moveFront): every running vehicle in the line of such a
 * stretch is listed in `gaveUp` where it stands and knocked out by GAVE_UP (`knockOut` counts and pays it). */
function giveUp(s: Battle, front: FrontState, knockOut: (v: Vehicle, by: string) => void): void {
  if (!CUT.includes(true)) return;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.stretch === undefined || !v.at || !CUT[v.stretch]) continue;
    front.gaveUp.push({ id: v.id, x: v.at.x, y: v.at.y, t: s.time });
    v.hp = 0;
    v.isMoving = false;
    THEIRS_ON[v.stretch]!--;
    knockOut(v, GAVE_UP);
  }
}

/** The counter-attack columns that reach their shoulder this step (the module's note; `counters`): once a tank of
 * the column stands in the shoulder's line, near its place, our running tanks on the bulge it drove at give up, if
 * the bulge still stands `shape.flank` m or more past the shoulder; either way the column has done (and so has one
 * with no vehicle left). */
function cutBulges(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState): void {
  const live = front.counters;
  if (!live) return;
  for (const key in live) {
    const bulge = live[key]!, shoulder = front.joins[key]!, wave = Number(key.slice(1));
    let alive = 0, isThere = false;
    for (const v of s.vehicles) {
      if (v.wave !== wave || v.hp <= 0) continue;
      alive++;
      if (v.at && b.types[v.type]?.ground && gapTo(f, q, v.at.x, v.at.y, theirDepth(f, q, front, shoulder, v.behind ?? 0), v.across ?? 0) <= f.theirs.gap) isThere = true;
    }
    if (alive && !isThere) continue;
    delete live[key];
    if (!isThere || front.line[bulge]! - front.line[shoulder]! < f.shape.flank) continue;
    for (const t of front.ours) {
      if (t.hp <= 0 || t.stretch !== bulge) continue;
      front.gaveUp.push({ id: t.id, x: t.x, y: t.y, t: s.time, ours: true });
      t.hp = 0;
      t.isMoving = false;
      OURS_ON[bulge]!--;
    }
  }
}

/** Drives the tank at `p` (moved in place) straight toward its place (`depth` m along the axis, `across` m across
 * it), `reach` m at most; how far it still was from it, m (under 0.01: it stood). */
function driveTo(f: FrontPlan, q: Frame, p: XY, depth: number, across: number, reach: number): number {
  const dx = f.from[0] + q.ux * depth + q.rx * across - p.x, dy = f.from[1] + q.uy * depth + q.ry * across - p.y, d = Math.hypot(dx, dy);
  if (d < 0.01) return d;
  const go = Math.min(reach, d) / d;
  DROVE.x = dx;
  DROVE.y = dy;
  p.x += dx * go;
  p.y += dy * go;
  return d;
}

/** The way driveTo's tank last drove (m, not unit: only its bearing is read, at once). */
const DROVE: XY = { x: 0, y: 1 };

/** Every running tank in a line driven toward its place: ours onto its line, the enemy's a gap beyond it. A tank
 * near its place keeps up with its line and faces the enemy; one far from it (joining) drives at its own speed,
 * nose first: `move.join`, or `move.fan.speed` for the first `move.fan.for` s after a meeting's line formed (the
 * columns that met fan out fast, so no stretch of the new line stands empty for long). */
function driveTanks(s: Battle, f: FrontSpec, q: Frame, front: FrontState): void {
  const fan = f.move.fan, isFanning = !!fan && front.formedAt !== undefined && s.time < front.formedAt + fan.for;
  const keep = Math.max(f.move.max, f.move.free) * CATCH_UP * STEP, join = (isFanning ? fan.speed : f.move.join) * STEP;
  for (const t of front.ours) {
    if (t.hp <= 0 || t.stretch < 0) continue;
    const depth = front.line[t.stretch]! - t.behind, far = gapTo(f, q, t.x, t.y, depth, t.across) > TURN_M, d = driveTo(f, q, t, depth, t.across, far ? join : keep);
    t.isMoving = d >= 0.01;
    t.heading = far ? Math.atan2(DROVE.x, DROVE.y) : q.heading;
  }
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.stretch === undefined || !v.at) continue;
    const depth = theirDepth(f, q, front, v.stretch, v.behind ?? 0), far = gapTo(f, q, v.at.x, v.at.y, depth, v.across ?? 0) > TURN_M, d = driveTo(f, q, v.at, depth, v.across ?? 0, far ? join : keep);
    v.isMoving = d >= 0.01;
    v.facing = far ? Math.atan2(DROVE.x, DROVE.y) : q.heading + Math.PI;
  }
}

/** The enemy's line tanks that wear the position's hold: those running on a stretch pushed back onto our edge. */
export function frontInside(s: Battle): number {
  const front = s.front;
  if (!front) return 0;
  let n = 0;
  for (const v of s.vehicles) if (v.hp > 0 && v.stretch !== undefined && front.line[v.stretch]! <= EDGE_M) n++;
  return n;
}

/** Whether the front mission is won: all the ground is ours, every stretch at the far edge (within the front's
 * `won` m of it); in a mission in acts, never before its last act. False in a battle without a front. */
export function isFrontWon(s: Battle): boolean {
  const f = s.cfg.front, front = s.front;
  if (!f || !front || front.isForming || (f.acts && (front.act ?? 0) < f.acts.length - 1)) return false;
  return stretchesWon(s) === front.line.length;
}

/** How many of the front's stretches stand at the far edge (within the front's `won` m of it): 0 without a front. */
export function stretchesWon(s: Battle): number {
  const f = s.cfg.front, front = s.front;
  if (!f || !front || front.isForming) return 0;
  const top = frameOf(f).length - f.won - 1e-6;
  let n = 0;
  for (const d of front.line) if (d >= top) n++;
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
    return { a, b, mid: pointOf(f, depth, left + f.width / 2), ...(isFaced ? { ahead: pointOf(f, depth + f.theirs.gap, left + f.width / 2) } : {}), flow: state.flow[k] ?? 0, ...(isWaterAt(f, k, depth) ? { closed: true } : {}) };
  });
  held.push(pointOf(f, 0, q.width / 2));
  const n = state.act ?? 0, act = f.acts?.[n];
  return { held, stretches, ...(f.acts && act ? { act: { n, of: f.acts.length, goal: act.goal, ...(act.until !== undefined && n < f.acts.length - 1 ? { next: act.until } : {}) } } : {}) };
}
