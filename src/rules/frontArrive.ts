/**
 * The moving front's arrivals (a video game's rules; src/rules/front.ts, "The arrivals"): our platoons sent on the
 * mission's schedule, the stretch an arriving group chooses, where each tank leaves its road, and each arriving
 * column's cue for the picture (`columnCuesOf`). A tank off its road takes a place of its own in its line and drives
 * to it by its own way (src/rules/frontBound.ts joinLine). A column's vehicles peel off one after another, each at a
 * place of its own along the road (`stagger.peel` m sooner or later than `join.leave`). Pure.
 *
 * - **Pincers** (the build plan 2's A2): waves sent together (a mission's wave `with`, src/rules/state.ts isTogether)
 *   are one move, each column on its own road. A column chooses as any does, but never the stretch another column of
 *   its move has chosen (while another is open), so one move feeds different stretches.
 * - **The counter-attack column** (A4; a mission's wave `counter`, src/rules/state.ts isCounter) chooses the shoulder
 *   of our bulge: of our stretches, the one that stands furthest past a neighbour's line, `shape.flank` m or more,
 *   and that neighbour is the shoulder; it joins the enemy's line there and fights as any column (the shoulder
 *   pushed back leaves the bulge exposed to fire from the side, src/rules/front.ts). With no such bulge it keeps
 *   looking while it drives, and where it must leave its road it joins as any column.
 * - **A flank column** (a mission's wave `flank` on a front with an open flank, src/rules/frontFlank.ts) has no
 *   choice to make: it is bound for the end of our line on the open side from the moment it is on the map, leaves
 *   its road where that passes nearest it (within `join.choose` m), and each of its tanks takes a place beyond the
 *   strip's side, round our line's end.
 * - **Our platoons sent several at a time** (a schedule's `platoons`) are one move likewise: each joins a stretch
 *   the others of its move have not joined, while another is open.
 * - **The choice counts the columns on their way:** a stretch already chosen by a column still on its road counts
 *   that column's tanks as on it; of equal stretches a pincer's column takes the one nearest it, any column then
 *   the lower.
 *
 * @module
 */
import { STEP } from './clock';
import type { XY } from './pattern';
import { placeAlong, routeOf, type Route } from './road';
import { joinedTo, nearestNode, shortestWay, type RoadGraph } from './roadGraph';
import type { Balance } from './spec';
import { isAssault, isCounter, isFlank, isTogether, sectorOf, type Battle, type Vehicle } from './state';
import { standAtEnd } from './frontStand';
import type { FrontState } from './front';
import { acrossOf, standOffOf, bendAt, depthOf, frameOf, gapToPoint, isWaterAt, leftOf, pointOf, theirDepth, type Frame, type FrontSpec, type PlatoonPlan } from './frontFrame';
import { joinLine } from './frontBound';
import { keyOf, noise } from './frontGround';
import { isBridgeAhead, isByWater, isOnBank, isRiverEdge, topOf } from './frontRiver';
import { flankCorner, flankStretch } from './frontFlank';
import { holdOf, isHolding, startOf } from './frontObjective';
import { isBeyond } from './frontLimit';
import { takePost } from './frontPush';
import { leaveForPost } from './frontRefillOurs';
import { feedPost } from './frontWheel';

export { theirDepth } from './frontFrame';

/** How far short of its line the tank `id` leaves its road, m: `join.leave`, sooner or later by its own share of
 * `stagger.peel` (a column's vehicles peel off at different places). */
const leaveOf = (f: FrontSpec, front: FrontState, id: string): number => f.join.leave + f.stagger.peel * (2 * noise(keyOf(front.seed, id), 11, 13) - 1);

/** How far stretch `k`'s line has come along its own run, from where it started (the mission's `ours.at`) to its far
 * edge (the strip's, or on a front whose edge is the river its near bank: src/rules/frontRiver.ts topOf; a bank the
 * line only waits at is no far edge): 0 at its start, 1 on its far edge, below 0 pushed back behind its start. Each
 * stretch is measured on its own, so a line that starts bent (along a diagonal border) or whose far edges differ (a
 * river) weighs every stretch alike. */
function runOf(f: FrontSpec, front: FrontState, k: number): number {
  return (front.line[k]! - startOf(f, k)) * metreOf(f, front, k);
}

/** One metre of stretch `k`'s run (runOf), as a share of it. */
function metreOf(f: FrontSpec, front: FrontState, k: number): number {
  return 1 / Math.max(1, edgeOf(f, front, k) - startOf(f, k));
}

/** Stretch `k`'s far edge as its run reads it (runOf), m: the strip's, or the river's near bank where that is the
 * front's edge; a holding stretch's hold line (src/rules/frontObjective.ts) where that comes first. */
function edgeOf(f: FrontSpec, front: FrontState, k: number): number {
  return Math.min(holdOf(f, k), isRiverEdge(f, k) ? topOf(f, k, front.line) : Math.min(frameOf(f).length - f.won, f.limits?.[k] ?? Infinity));
}

/** The stretch an arriving group joins (G11): measured on each stretch's own run (runOf), ours the one furthest
 * behind (`sign` 1: the least), the enemy's the one our line threatens most (-1: the greatest); of those within a
 * metre of its run, the one with the fewest of its side's tanks on it (`on`), then the lower; for a pincer's column
 * (`near`, its place on its road) the one whose line's middle is nearest it before the lower. Never one closed by
 * water where its side's line stands, nor one of `skip` (a bit a stretch: those the other columns of its move have
 * chosen) while another is open (the lowest stretch when all are closed); nor, while another is open (`isAny` false:
 * those too), for the enemy one where our line already stands on the river's bank with no way on
 * (src/rules/frontRiver.ts isOnBank), and for ours one whose line already stands on its far edge or its bank. Never
 * one outside `only` (a bit a stretch: an enemy column's sector, src/rules/state.ts sectorOf; its lowest when water
 * closes them all). */
export function weakest(f: FrontSpec, q: Frame, front: FrontState, sign: 1 | -1, on: readonly number[], near?: XY, skip = 0, isAny = true, only = ~0): number {
  let best = -1, least = Infinity, most = 0;
  for (let k = 0; k < f.stretches; k++) {
    const depth = sign > 0 ? front.line[k]! : theirDepth(f, q, front, k, 0);
    if ((only & (1 << k)) === 0 || isWaterAt(f, k, depth) || (skip & (1 << k)) !== 0 || (isAny && isDone(f, front, k, sign))) continue;
    const across = leftOf(f, k) + f.width / 2, far = near ? gapToPoint(f, q, near.x, near.y, depth, across) : 0;
    const run = runOf(f, front, k), metre = metreOf(f, front, k);
    const d = best < 0 ? -Infinity : (run - most) * sign;
    if (d < -metre || (d <= metre && (on[k]! < on[best]! || (on[k] === on[best] && far < least - 1e-6)))) { best = k; least = far; most = run; }
  }
  return best < 0 && (skip || isAny) ? weakest(f, q, front, sign, on, near, 0, isAny && !!skip, only) : best >= 0 ? best : Math.max(0, 31 - Math.clz32(only & -only));
}

/** The stretch one of our platoons joins where its schedule says `thinnest` (the owner, 2026-12-12: "the new tanks
 * going to the thinnest stretch"): the one where our running tanks (`oursOn`) are fewest against the enemy's
 * (`theirsOn`), then the one with the fewest of ours, then the one whose line stands furthest behind its run, then
 * the lower; never one closed by water where our line stands, nor one of `skip` (the other platoons of its move)
 * while another is open. The cue is the platoon itself: it drives to where our zone is thinnest. */
export function thinnest(f: FrontSpec, front: FrontState, oursOn: readonly number[], theirsOn: readonly number[], skip = 0): number {
  let best = -1;
  for (let k = 0; k < f.stretches; k++) {
    if (isWaterAt(f, k, front.line[k]!) || (skip & (1 << k)) !== 0) continue;
    if (best < 0) { best = k; continue; }
    const net = oursOn[k]! - theirsOn[k]!, was = oursOn[best]! - theirsOn[best]!;
    if (net < was || (net === was && (oursOn[k]! < oursOn[best]! || (oursOn[k] === oursOn[best] && runOf(f, front, k) < runOf(f, front, best) - 1e-6)))) best = k;
  }
  return best < 0 ? (skip ? thinnest(f, front, oursOn, theirsOn) : 0) : best;
}

/** Whether an arriving group of side `sign` passes stretch `k` by while another is open (weakest): the enemy's, where
 * our line stands on the river's bank with no way on, or holds its hold line (src/rules/frontObjective.ts: his
 * columns feed the push); ours, where our line stands on its far edge, its bank or its hold line. */
const isDone = (f: FrontSpec, front: FrontState, k: number, sign: 1 | -1): boolean => (sign < 0 ? isOnBank(f, k, front.line) || front.line[k]! >= holdOf(f, k) - 1 : front.line[k]! >= Math.min(holdOf(f, k), topOf(f, k, front.line)) - 1);

/** The bulge of ours a counter-attack column drives at, and its shoulder (written into SHOULDER; false with none): of
 * our stretches with a running tank of ours on them (`oursOn`), the one whose line stands furthest past a neighbour's,
 * `shape.flank` m or more, and that neighbour (the lower of equals; never a neighbour closed by water where the
 * enemy's line stands, nor one that holds a line, src/rules/frontObjective.ts: the push's flank guard). */
function findShoulder(f: FrontSpec, q: Frame, front: FrontState, oursOn: readonly number[]): boolean {
  let most = f.shape.flank - 1e-9;
  SHOULDER.at = -1;
  for (let k = 0; k < f.stretches; k++) for (let j = k - 1; oursOn[k]! > 0 && j <= k + 1; j += 2) {
    if (j < 0 || j >= f.stretches || isHolding(f, j) || front.line[k]! - front.line[j]! <= most || isWaterAt(f, j, theirDepth(f, q, front, j, 0))) continue;
    most = front.line[k]! - front.line[j]!;
    SHOULDER.bulge = k;
    SHOULDER.at = j;
  }
  return SHOULDER.at >= 0;
}

/** findShoulder's answer. */
const SHOULDER = { bulge: 0, at: 0 };

/** The first wave of wave `n`'s move: `n` itself, or the wave it was sent together with (and so on back). */
function moveOf(s: Battle, n: number): number {
  const w = s.cfg.waves;
  while (w && n > 0 && isTogether(w, n)) n--;
  return n;
}

/** Whether wave `n` is one of a pincer move: sent together with the wave before it or the one after. */
const isPincer = (s: Battle, n: number): boolean => { const w = s.cfg.waves; return !!w && (isTogether(w, n) || isTogether(w, n + 1)); };

/** The enemy's tanks each stretch counts for a column that chooses (COUNTED, kept between steps: no list is made in
 * a step): those running on it (`theirsOn`) and those of the columns still on their roads that have chosen it. */
function countChosen(s: Battle, front: FrontState, theirsOn: readonly number[]): readonly number[] {
  for (let k = 0; k < theirsOn.length; k++) COUNTED[k] = theirsOn[k]!;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.at || v.wave < 0) continue;
    const k = front.joins[`e${v.wave}`];
    if (k !== undefined) COUNTED[k]!++;
  }
  return COUNTED;
}

/** countChosen's answer. */
const COUNTED: number[] = [];

/** The stretches the other columns of wave `n`'s move have chosen, a bit a stretch (0 for a column sent alone). */
function takenBy(s: Battle, front: FrontState, n: number): number {
  if (!isPincer(s, n)) return 0;
  let bits = 0;
  for (let j = moveOf(s, n); j < s.sent && moveOf(s, j) === moveOf(s, n); j++) {
    const k = front.joins[`e${j}`];
    if (j !== n && k !== undefined) bits |= 1 << k;
  }
  return bits;
}

/** The stretches the other platoons of the move `move` (sent together: FrontTank `move`) have joined, a bit a
 * stretch; `key` is the asking platoon's own. */
function takenByOurs(front: FrontState, move: number, key: string): number {
  let bits = 0;
  for (const t of front.ours) {
    if (t.move !== move || t.stretch < 0) continue;
    if (`p${t.id.slice(1, t.id.indexOf('-'))}` !== key) bits |= 1 << t.stretch;
  }
  return bits;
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
export function onOurRoad(f: FrontSpec, first: Route, along: number): typeof ON_ROAD {
  const p = f.road ? placeAlong(f.road, along) : placeAlong(first, first.length - along);
  ON_ROAD.x = p.x;
  ON_ROAD.y = p.y;
  ON_ROAD.heading = f.road ? p.heading : p.heading + Math.PI;
  return ON_ROAD;
}

/** onOurRoad's answer (one object, written again for each tank). */
const ON_ROAD = { x: 0, y: 0, heading: 0 };

/** Our next platoons sent when they are due (the schedule of the mission, or of its act: `f`): their tanks on our road
 * (onOurRoad), one behind the other, the first `ahead` m along it; a schedule that drives the whole road (`whole`,
 * PlatoonPlan) sends each from the road's start `ahead` m of driving before its time, the battle's first platoon
 * already on its way at the start (aheadOf). */
export function sendPlatoon(s: Battle, b: Balance, f: FrontSpec, front: FrontState): void {
  const a = f.ours.arrive, road = s.routes[0], drive = a?.whole ? (a.ahead ?? 0) / b.column.speed : 0;
  if (!a || !road || s.time < front.nextPlatoon - drive) return;
  const last = front.ours[front.ours.length - 1], behind = (last?.along ?? Infinity) - b.column.gap;
  const ahead = aheadOf(a, b.column.speed, s.time - front.nextPlatoon, front.platoons === 0, behind), p = onOurRoad(f, road, 0), hp = b.types[f.ours.type]?.hp ?? 100;
  const many = (front.platoons === 0 ? a.opening : undefined) ?? a.platoons ?? 1, move = many > 1 ? { move: front.platoons } : {};
  for (let n = 0; n < many; n++) {
    for (let j = 0; j < a.tanks; j++) front.ours.push({ id: `p${front.platoons}-${j}`, x: p.x, y: p.y, heading: p.heading, hp, reloadAt: 0, stretch: -1, across: 0, behind: 0, isMoving: true, hurtByOwn: false, along: ahead - (n * a.tanks + j) * b.column.gap, ...move });
    front.platoons++;
  }
  front.nextPlatoon += a.every;
}

/** How far along our road a platoon's lead starts, m, sent `late` s after its time in the schedule `a` (negative:
 * before it) at the column's `speed`, m/s: `ahead` (0 when absent). A schedule that drives the whole road (`whole`;
 * the owner, 2026-12-16): the battle's first platoon (`isFirst`) as far as it has come from the road's start, `ahead`
 * at its time (already on the road when its setting off falls before the battle's start); every other one at the
 * road's start, in the town, and never on the road: no nearer the front than `behind` (the place right behind the
 * last tank sent, m; a platoon whose time fell before the start leaves at the start, behind the one before it). */
export function aheadOf(a: PlatoonPlan, speed: number, late: number, isFirst = false, behind = Infinity): number {
  const ahead = a.ahead ?? 0;
  if (!a.whole) return ahead;
  return isFirst ? Math.max(0, ahead + late * speed) : Math.min(0, behind);
}

/** Whether one of the battle's buildings stands in the straight way from (x, y) on a road to the middle of stretch
 * `k`'s line `depth` m along the strip: within its reach of that way. A tank keeps to its road past such a place
 * (joinFront), so it leaves where a gap between the houses lets it through. */
function isHouseBetween(b: Balance, f: FrontSpec, q: Frame, x: number, y: number, depth: number, k: number): boolean {
  const across = leftOf(f, k) + f.width / 2, d = depth + bendAt(f, across), dx = f.from[0] + q.ux * d + q.rx * across - x, dy = f.from[1] + q.uy * d + q.ry * across - y, d2 = dx * dx + dy * dy || 1;
  for (const st of b.structures ?? []) {
    const t = Math.max(0, Math.min(1, ((st.x - x) * dx + (st.y - y) * dy) / d2));
    if (Math.hypot(x + dx * t - st.x, y + dy * t - st.y) < st.reach) return true;
  }
  return false;
}

/** How far along the strip our line stands where our road runs at `p`, m: the furthest line of the stretches `p` lies
 * across, each read ROAD_SIDE_M wider on both sides (a road on the bound between two stretches is on both); off the
 * strip's side, the end stretch's. One of our platoons leaves its road there at the latest, whatever stretch it is
 * bound for: our road never takes it past our own line (the owner, 2026-12-20: our tanks drove the L1026 into
 * Geisa's middle beside the border's held stretch, bound for the north stretch's far line). */
function lineHere(f: FrontSpec, q: Frame, front: FrontState, p: XY): number {
  const across = acrossOf(f, q, p.x, p.y), end = across < leftOf(f, 0) ? 0 : f.stretches - 1;
  let most = -Infinity;
  for (let k = 0; k < f.stretches; k++) if (across >= leftOf(f, k) - ROAD_SIDE_M && across < leftOf(f, k) + f.width + ROAD_SIDE_M) most = Math.max(most, front.line[k]!);
  return most > -Infinity ? most : front.line[end]!;
}

/** Whether our tank `id` is of a platoon that feeds the wheeling line (src/rules/frontWheel.ts): every `feed`-th after
 * the opening's. */
function isFeeding(f: FrontSpec, id: string): boolean {
  const feed = f.wheel?.feed, a = f.ours.arrive;
  if (!feed || id[0] !== 'p' || !a) return false;
  const n = Number(id.slice(1, id.indexOf('-'))) - (a.opening ?? a.platoons ?? 1);
  return n >= 0 && n % feed === 0;
}

/** Whether the point `p` lies beyond either side of the strip, more than ROAD_SIDE_M past its end stretch. */
function isBesideStrip(f: FrontSpec, q: Frame, p: XY): boolean {
  const across = acrossOf(f, q, p.x, p.y);
  return across < leftOf(f, 0) - ROAD_SIDE_M || across > leftOf(f, f.stretches) + ROAD_SIDE_M;
}

/** How far short of our line a tank bound for a held post leaves its road at the latest, m (src/rules/frontRefillOurs.ts):
 * at the line itself (the road into NW Geisa runs on our line). */
const REFILL_SHORT_M = 0;

/** How far past a stretch's side our road still runs on it, m (lineHere). */
const ROAD_SIDE_M = 30;

/** How far ahead along its road one of our tanks looks for the limit of advance, m (it leaves its road before it). */
const LIMIT_AHEAD_M = 20;

/** How near a bridge's end a tank on its road is when it must leave the road rather than cross (src/rules/frontRiver.ts
 * isBridgeAhead), m. */
const BRIDGE_M = 12;

/** Whether wave `wave` of battle `s` is a flank column on front `f`: marked so, on a front with an open flank whose
 * edge stretch no water closes where our line stands. */
function isFlanking(s: Battle, f: FrontSpec, front: FrontState, wave: number): boolean {
  const k = flankStretch(f);
  return k >= 0 && !!s.cfg.waves && isFlank(s.cfg.waves, wave) && !isWaterAt(f, k, front.line[k]!);
}

/** A flank column's vehicle `v` at `p`, `along` m on its road (the module's note): bound for the end of our line on
 * the open side; off its road once that is within its own leaving distance, or within `join.choose` m and the road
 * leads no nearer; then it takes its place round our line's end, between half a gap behind it and half a gap past it
 * (each tank its own part of that; measured from our line, not from his at its stand-off). */
function joinFlank(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState, v: Vehicle, p: XY, theirsOn: number[]): void {
  const k = (front.joins[`e${v.wave}`] = flankStretch(f)), to = flankCorner(f, front.line[k]!), far = Math.hypot(to.x - p.x, to.y - p.y);
  if (far > f.join.choose) return;
  const on = placeAlong(s.routes[v.route]!, v.along + NEXT_M);
  if (far > leaveOf(f, front, v.id) && Math.hypot(to.x - on.x, to.y - on.y) < far) return;
  Object.assign(v, { at: { x: p.x, y: p.y }, facing: Math.atan2(to.x - p.x, to.y - p.y), isMoving: true, reloadAt: s.time, flank: true as const, behind: f.theirs.gap - standOffOf(f) - f.theirs.gap * (0.5 + noise(keyOf(front.seed, v.id), 19, 23)) });
  joinLine(s, b, f, q, front, v, v.at!, k, false);
  theirsOn[k]!++;
}

/** How far on along its road a flank column's vehicle looks to see whether the road still leads nearer, m. */
const NEXT_M = 5;

/** The arrivals that choose and join this step (the module's note): each enemy column vehicle on its road and each
 * of our platoons' tanks on ours. A tank leaves its road `join.leave` m short of its line, or, while a house stands in
 * its way there (isHouseBetween), as soon as none does, `join.leave` m past its line at the latest (one of ours, no
 * further than its stretch's hold line), and never over a
 * bridge its line has not crossed (it leaves at the bridge's end); an enemy vehicle at its road's end leaves there. `oursOn` and `theirsOn` are the step's counts of each side's running tanks on each
 * stretch (src/rules/front.ts countTanks), raised by each tank that joins. */
export function joinFront(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState, oursOn: number[], theirsOn: number[]): void {
  for (const v of s.vehicles) {
    // (A tank sent to fill the enemy's line is of no wave, and joins the stretch it fills: src/rules/frontRefill.ts.)
    // (Nor one turned back: src/rules/frontCallOff.ts.)
    if (v.hp <= 0 || v.along < 0 || v.at || v.isTurned || (v.wave < 0 && v.refill === undefined)) continue;
    // (At its road's end it chooses and leaves however far it still is: a road that stops short of the line, at a cut
    // border.)
    const p = placeAlong(s.routes[v.route]!, v.along), depth = depthOf(f, q, p.x, p.y), key = `e${v.wave}`, isEnd = v.along >= s.routes[v.route]!.length - 1;
    if (isFlanking(s, f, front, v.wave)) { joinFlank(s, b, f, q, front, v, p, theirsOn); continue; }
    // (An assault column drives its whole road and stands at its end: src/rules/frontStand.ts.)
    if (s.cfg.waves && isAssault(s.cfg.waves, v.wave)) { if (isEnd) standAtEnd(s, v); continue; }
    let k = v.refill ?? front.joins[key];
    if (k === undefined) {
      const isSeeking = !!s.cfg.waves && isCounter(s.cfg.waves, v.wave), isAimed = isSeeking && findShoulder(f, q, front, oursOn);
      const to = isAimed ? SHOULDER.at : weakest(f, q, front, -1, countChosen(s, front, theirsOn), isPincer(s, v.wave) ? p : undefined, takenBy(s, front, v.wave), true, s.cfg.waves ? sectorOf(s.cfg.waves, v.wave) : ~0);
      // (A counter-attack column with no bulge to drive at yet keeps looking until it must leave its road.)
      if (!isEnd && depth > theirDepth(f, q, front, to, 0) + (isSeeking && !isAimed ? f.join.leave : f.join.choose)) continue;
      k = front.joins[key] = to;
      if (isAimed) (front.counters ??= {})[key] = SHOULDER.bulge;
    }
    const line = theirDepth(f, q, front, k, 0), leave = leaveOf(f, front, v.id);
    if (!isEnd && (depth > line + leave || (depth > line - leave && isHouseBetween(b, f, q, p.x, p.y, line, k))) && !isBridgeAhead(f, f.ground?.bridges, p, line, BRIDGE_M)) continue;
    // (Never off its road on a bridge: it leaves on the bank.)
    if (!isEnd && isByWater(f.ground?.rivers, p.x, p.y, BRIDGE_M)) continue;
    Object.assign(v, { at: { x: p.x, y: p.y }, facing: p.heading, isMoving: true, reloadAt: s.time });
    joinLine(s, b, f, q, front, v, v.at!, k, false);
    theirsOn[k]!++;
  }
  const road = s.routes[0], a = f.ours.arrive;
  if (!road) return;
  for (const t of front.ours) {
    if (t.along === undefined || t.hp <= 0) continue;
    t.along += b.column.speed * STEP;
    if (t.along < 0) continue;
    const p = onOurRoad(f, road, t.along), depth = depthOf(f, q, p.x, p.y), key = `${t.id[0]}${t.id.slice(1, t.id.indexOf('-'))}`;
    t.x = p.x;
    t.y = p.y;
    t.heading = p.heading;
    // (The push's tank keeps to the road to the first free post on its way: src/rules/frontPush.ts.)
    if (takePost(s, f, front, t, oursOn)) continue;
    // (A platoon that feeds the wheeling line is bound for its post: src/rules/frontWheel.ts.)
    if (t.post === undefined && isFeeding(f, t.id)) t.post = feedPost(f, front);
    // (A refill keeps to the road to its held line, then drives along it to its post: src/rules/frontRefillOurs.ts.)
    if (leaveForPost(s, f, front, t, oursOn, !isBesideStrip(f, q, { x: p.x, y: p.y }) && depth >= lineHere(f, q, front, { x: p.x, y: p.y }) - REFILL_SHORT_M)) continue;
    const skip = t.move === undefined ? 0 : takenByOurs(front, t.move, key), k = front.joins[key] ?? (a?.to === 'thinnest' ? thinnest(f, front, oursOn, theirsOn, skip) : weakest(f, q, front, 1, oursOn, undefined, skip));
    // (Kept to its road past a house no further than its stretch's hold line: src/rules/frontObjective.ts.)
    const line = front.line[k]!, leave = leaveOf(f, front, t.id), isShort = depth < line - leave || (depth < Math.min(line + leave, holdOf(f, k)) && isHouseBetween(b, f, q, p.x, p.y, line, k));
    // (Never on along its road into the ground beyond the limit of advance: src/rules/frontLimit.ts.)
    // (onOurRoad's answer is one object: the tank's own place read back from it first.)
    const at = { x: t.x, y: t.y }, isLimitAhead = !!f.limit && isBeyond(f.limit, onOurRoad(f, road, t.along + LIMIT_AHEAD_M).x, ON_ROAD.y);
    if (isShort && !isLimitAhead && t.along < (f.road ?? road).length && depth < lineHere(f, q, front, at) && !isBridgeAhead(f, f.ground?.bridges, at, line, BRIDGE_M)) continue;
    if (!isLimitAhead && t.along < (f.road ?? road).length && isByWater(f.ground?.rivers, at.x, at.y, BRIDGE_M)) continue;
    // (Coming in from beyond the strip's side, on a schedule that says so, it keeps to its road until it reaches the
    // strip: GEISA SOUTH's road from Rasdorf runs along our line, level with it, west of the strip.)
    if (a?.keepRoad && !isLimitAhead && t.along < (f.road ?? road).length && isBesideStrip(f, q, at)) continue;
    front.joins[key] = k;
    Object.assign(t, { along: undefined, reloadAt: s.time });
    joinLine(s, b, f, q, front, t, t, k, true);
    oursOn[k]!++;
  }
}

/** Where the enemy's column `wave` turns to once it has chosen its stretch: the middle of that stretch's enemy line,
 * m (a flank column: the end of our line on the open side, where it will stand); null before it chooses, and in a
 * battle without a front. */
export function turnOf(s: Battle, wave: number): XY | null {
  const f = s.cfg.front, k = s.front?.joins[`e${wave}`];
  if (!f || k === undefined) return null;
  return isFlanking(s, f, s.front!, wave) ? flankCorner(f, s.front!.line[k]!) : pointOf(f, theirDepth(f, frameOf(f), s.front!, k, 0), leftOf(f, k) + f.width / 2);
}

/** An arriving column's cue as the marks read it (src/ui/columnCues.ts ColumnCue, the same shape): its kind (`join`:
 * a column sent alone; `pincer`: one of a move's), its lead vehicle's place and heading on its road (rad, clockwise
 * from north), where it turns to (`to`: the middle of the enemy's line of the stretch it has chosen), that stretch,
 * and a pincer's move (`move`: the same on every column of one move). A counter-attack column's, while the bulge it
 * drives at is its aim (`counter`, while it is on its road): `to` is its aim, the corner where the bulge's side meets
 * the shoulder it joins. */
interface ColumnCue { kind: 'join' | 'pincer' | 'counter'; from: XY; heading: number; to: XY; stretch: number; move?: string }

/** Where the counter-attack column `key` aims: the corner where the side of the bulge it drives at meets our line on
 * its shoulder; null for any other column. */
function aimOf(s: Battle, key: string): XY | null {
  const f = s.cfg.front, front = s.front, bulge = front?.counters?.[key], shoulder = front?.joins[key];
  if (!f || !front || bulge === undefined || shoulder === undefined) return null;
  const left = leftOf(f, bulge);
  return pointOf(f, front.line[shoulder]!, shoulder < bulge ? left : left + f.width);
}

/** The cue of each enemy column still on its road that has chosen its stretch, in the waves' order (for the picture:
 * every rule of the arrivals has its mark); none in a battle without a front. */
export function columnCuesOf(s: Battle): ColumnCue[] {
  const front = s.front, out: ColumnCue[] = [];
  if (!front) return out;
  for (const key of Object.keys(front.joins)) {
    if (key[0] !== 'e') continue;
    const wave = Number(key.slice(1)), to = turnOf(s, wave);
    let lead: Battle['vehicles'][number] | undefined;
    for (const v of s.vehicles) if (v.wave === wave && v.hp > 0 && !v.at && v.along >= 0 && (!lead || v.along > lead.along)) lead = v;
    const road = lead && s.routes[lead.route];
    if (!lead || !road || !to) continue;
    const p = placeAlong(road, lead.along), from = { x: p.x, y: p.y }, stretch = front.joins[key]!;
    const aim = aimOf(s, key);
    if (aim) out.push({ kind: 'counter', from, heading: p.heading, to: aim, stretch });
    else out.push(isPincer(s, wave) ? { kind: 'pincer', from, heading: p.heading, to, stretch, move: `m${moveOf(s, wave)}` } : { kind: 'join', from, heading: p.heading, to, stretch });
  }
  return out;
}
