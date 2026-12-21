/**
 * How the moving front's tanks move (a video game's rules; src/rules/front.ts, "How a tank moves"): a stretch's line
 * is the rules' own (it moves by the count of tanks), and each tank keeps a place of its own near it
 * (src/rules/frontSpots.ts). A tank stands and fires until its line has left it behind (more than `spots.back` m) or
 * has fallen back past it (it stands more than `spots.fwd` m ahead); then it bounds to a new place: forward, to the
 * front of its line's band (so the rearmost leap-frogs the others), or back to its rear. While the other side faces
 * the stretch, at most `bound.movers` of its tanks bound at once (one always stands when there are two or more), the
 * one furthest out of place first; each waits its own moment before it sets off (`bound.delay`), drives at its own
 * speed along its own way over the ground (src/rules/frontGround.ts wayOn), nose first when it goes forward and
 * backing, its front to the enemy, when it falls back. A tank that drives takes a whole shot, one that stands a share
 * (src/rules/frontFire.ts), so who bounds when matters. With nobody facing a stretch its tanks all drive.
 *
 * A knocked-out tank's gap is partly closed: its nearest neighbour on each side shifts `bound.close` of the way
 * toward its place, after a wait of its own (`bound.closeAfter`), as one of the stretch's bounds.
 *
 * Both sides alike: our tanks (FrontTank) and the enemy's line vehicles (Vehicle) are both a Mover here. Pure; no dice.
 *
 * @module
 */
import { STEP } from './clock';
import type { XY } from './pattern';
import type { Balance } from './spec';
import type { Battle } from './state';
import type { FrontState } from './front';
import { acrossOf, depthOf, leftOf, pointOf, theirDepth, type Frame, type FrontPlan, type FrontSpec } from './frontFrame';
import { keyOf, noise, wayOn, type Ahead, type FrontGround } from './frontGround';
import { bankOf, isOverWater } from './frontRiver';
import { flankFacing, flankLanes } from './frontFlank';
import { clearTaken, findSpots, FOUND, spotGroundOf, takePlace, type Ask, type SpotGround } from './frontSpots';
import { isHolding } from './frontObjective';

/** A tank of either line as its moves read it: its place (`depth` m along the strip and `across` m across it: where
 * it stands, or where it is bound for while it has a `path`), the places it still passes on its way (x then y, m),
 * when it sets off (game time, s; with no `path`: until when it rests), whether its move is a bound of its line (not
 * its arrival), the place across the strip it shifts toward to close a gap, and, knocked out, whether its gap has
 * been seen to; `flank`: one of the enemy's that stands round our line's end on the open flank (src/rules/frontFlank.ts). */
interface Mover { id: string; hp: number; post?: number; stretch?: number; across?: number; behind?: number; depth?: number; path?: number[]; goAt?: number; isBounding?: boolean; isMoving?: boolean; shift?: number; fell?: true; heading?: number; facing?: number; flank?: true }

/** How near its stretch's side a tank's place may be, m. */
const SIDE_M = 6;
/** How long a tank that found no place to bound to rests before it looks again, s. */
const RETRY_S = 2;
/** How far off its way's bearing a tank's nose is, rad, for it to turn nearly on the spot, and the share of its speed
 * it then keeps. */
const PIVOT = { rad: 1, share: 0.2 } as const;
/** How far a shifting tank looks either side of the place it shifts toward, m across and m along the strip. */
const SHIFT_M = { across: 20, depth: 12 } as const;
/** The share of the band's forward part, from its front, a tank bounds into going forward, and of its rear part going back. */
const INTO = { fwd: 0.8, back: 0.6 } as const;

/** The step's tallies for each side (0 ours, 1 the enemy's) and stretch, kept between steps: its running tanks, those
 * bounding, and the one furthest out of place that stands (its lag, itself, where it is). */
const N: number[][] = [[], []], BOUNDING: number[][] = [[], []], LAG: number[][] = [[], []], DUE: (Mover | null)[][] = [[], []], DUE_AT: (XY | null)[][] = [[], []];
/** The crew's question (one object, written again for each). */
const ASK: Ask = { key: 0, from: { x: 0, y: 0 }, lo: 0, hi: 0, left: 0, right: 0, lane: 0 };

/** The bank of the area's river a tank's place must be on, its own line `line` m along the strip on stretch `k`
 * (src/rules/frontRiver.ts bankOf): the bank its line stands on; 0 (either) where no river crosses the stretch or its
 * line stands over the water. */
function bankFor(f: FrontSpec, g: FrontGround, k: number, line: number): 1 | 0 | -1 {
  const bank = f.banks?.[k];
  if (!bank || !g.rivers || (line > bank.near && line < bank.far)) return 0;
  const p = pointOf(f, line <= bank.near ? bank.near - 1 : bank.far + 1, leftOf(f, k) + f.width / 2);
  return bankOf(g.rivers, p.x, p.y);
}

/** The window across the strip in which mover `u` of stretch `k` takes its place, m (written into LANES): its
 * stretch, a little in from its sides; a flanking tank's, its band beyond the strip's side. */
function lanesOf(f: FrontSpec, k: number, u: Mover): typeof LANES {
  if (u.flank && f.flank) flankLanes(f, LANES);
  else { LANES.left = leftOf(f, k) + SIDE_M; LANES.right = leftOf(f, k) + f.width - SIDE_M; }
  return LANES;
}
const LANES = { left: 0, right: 0 };

/** How far past its line (`fwd`) and behind it (`back`) a tank's place may be, m: the rules' numbers, `fwd` a quarter
 * of the gap between the lines at most. */
const bandOf = (f: FrontSpec): { fwd: number; back: number } => { BAND.fwd = Math.min(f.spots.fwd, f.theirs.gap / 4); BAND.back = f.spots.back; return BAND; };
const BAND = { fwd: 0, back: 0 };

/** How far our tanks' places on stretch `k` lie behind its line, m: a holding stretch's band ends at its line (the
 * band's forward part, src/rules/frontObjective.ts: its tanks dig in at the line rather than drift past it); 0 else. */
export const digOf = (f: FrontSpec, k: number): number => (isHolding(f, k) ? Math.min(f.spots.fwd, f.theirs.gap / 4) : 0);

/** How far along the strip the line of mover `u`'s side stands on stretch `k`, m (its own row: `behind` it; our
 * holding stretch's band drawn back to end at its line, digOf). */
const lineOf = (f: FrontSpec, q: Frame, front: FrontState, k: number, u: Mover, isOurs: boolean): number => (isOurs ? front.line[k]! - (u.behind ?? 0) - digOf(f, k) : theirDepth(f, q, front, k, u.behind ?? 0));

/** The places taken round stretch `k` by the running tanks of one side but `self` (src/rules/frontSpots.ts TAKEN):
 * those of the stretch and the two beside it. */
function takeAll(s: Battle, f: FrontSpec, q: Frame, front: FrontState, k: number, isOurs: boolean, self: Mover): void {
  clearTaken();
  if (isOurs) { for (const t of front.ours) if (t !== self && t.hp > 0 && t.stretch >= 0 && Math.abs(t.stretch - k) <= 1) takePlace(t.depth ?? depthOf(f, q, t.x, t.y), t.across); }
  else for (const v of s.vehicles) if (v !== self && v.hp > 0 && v.at && v.stretch !== undefined && Math.abs(v.stretch - k) <= 1) takePlace(v.depth ?? depthOf(f, q, v.at.x, v.at.y), v.across ?? 0);
}

/** The way a tank drives from `from` to `to` on ground `g` (src/rules/frontGround.ts wayOn), or, when the river lies between and no way is
 * found round, over a bridge of the ground: to the bridge's near end, across, and on from its far end; of several
 * bridges, the one that makes the shortest way as the crow flies; one of ours (`isOurs`) never past a hold line.
 * Null when there is no way at all. */
function wayOver(g: FrontGround, f: FrontPlan, from: XY, to: XY, key: number, wander: number, isOurs: boolean, ahead?: Ahead): number[] | null {
  const way = wayOn(g, f, from, to, key, wander, isOurs, ahead);
  if (way || !g.bridges || !g.rivers || bankOf(g.rivers, from.x, from.y) === bankOf(g.rivers, to.x, to.y)) return way;
  let best: number[] | null = null, least = Infinity;
  for (const br of g.bridges) for (const [on, off] of [[br.a, br.b], [br.b, br.a]] as const) {
    const far = Math.hypot(on.x - from.x, on.y - from.y) + Math.hypot(to.x - off.x, to.y - off.y);
    if (far >= least) continue;
    const up = wayOn(g, f, from, on, key, wander, isOurs, ahead), down = up && wayOn(g, f, off, to, key, wander, isOurs, ahead);
    if (up && down) { best = [...up, off.x, off.y, ...down]; least = far; }
  }
  return best;
}

/** The ground the enemy's ways keep out of in front `front` (aheadOf; one object, written again for each way). */
const AHEAD: Ahead = { rows: new Int32Array(0), n: 0, left: 0, width: 1 };

/** What the way of mover `u` keeps out of (src/rules/front.ts "The stand-off"): one of the enemy's, the ground ahead
 * of his line's front on every stretch (its band's forward edge and a cell more), so he never drives into our fire to
 * reach his place; nothing for ours, for one of his round our open flank (it stands ahead of his line), and before
 * the line has formed. */
function aheadOf(f: FrontSpec, q: Frame, front: FrontState, g: FrontGround, u: Mover, isOurs: boolean): Ahead | undefined {
  if (isOurs || u.flank || front.isForming) return undefined;
  if (AHEAD.rows.length < f.stretches) AHEAD.rows = new Int32Array(f.stretches);
  const fwd = bandOf(f).fwd;
  for (let k = 0; k < f.stretches; k++) AHEAD.rows[k] = Math.floor((theirDepth(f, q, front, k, 0) - fwd - g.cell - g.d0) / g.cell);
  AHEAD.n = f.stretches; AHEAD.left = leftOf(f, 0); AHEAD.width = f.width;
  return AHEAD;
}

/** A way's first place (takeSpot; one object, written again for each). */
const FIRST = { x: 0, y: 0 };

/** Mover `u` at `p` given the best place ASK finds that it can drive to, and its way there (from `first`: the way
 * straight to the best place, or to its lane on its line with none), keeping out of `ahead`; whether one was found. */
function takeSpot(on: SpotGround, u: Mover, p: XY, mustFind: boolean, line: number, isOurs: boolean, ahead?: Ahead): boolean {
  const f = on.f, n = findSpots(on, ASK);
  for (let k = 0; k < n; k++) {
    const to = pointOf(f, FOUND.depth[k]!, FOUND.across[k]!), way = wayOver(on.g, f, p, to, ASK.key, f.bound.wander, isOurs, ahead);
    // (A way's first leg runs straight from where the tank is: off the cells, that may be over the river.)
    if (!way) continue;
    FIRST.x = way[0]!; FIRST.y = way[1]!;
    if (isOverWater(on.g.rivers, on.g.bridges, p, FIRST)) continue;
    u.depth = FOUND.depth[k]!; u.across = FOUND.across[k]!; u.path = way;
    return true;
  }
  if (!mustFind) return false;
  // (No free place it can reach: the best one, or its lane on its line, by the straight way; never over the river's
  // water, src/rules/frontRiver.ts: with the water between, it stands where it is until a later bound finds a way.)
  const depth = n ? FOUND.depth[0]! : line, across = n ? FOUND.across[0]! : ASK.lane, to = pointOf(f, depth, across);
  if (isOverWater(on.g.rivers, on.g.bridges, p, to)) { delete u.path; return true; }
  u.depth = depth; u.across = across;
  u.path = [to.x, to.y];
  return true;
}

/** A tank joins the line of its side on stretch `k` (an arrival off its road, at `p`): it takes a free place in the
 * line's band, anywhere across the stretch (its own lane first), a row further back each time the band is full, and
 * sets off for it `wait` s from now. */
export function joinLine(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState, u: Mover, p: XY, k: number, isOurs: boolean, wait = 0): void {
  const on = spotGroundOf(b, f, s.routes), band = bandOf(f), key = keyOf(front.seed, u.id), dir = isOurs ? 1 : -1;
  u.stretch = k;
  u.behind ??= 0;
  const line = lineOf(f, q, front, k, u, isOurs), { left, right } = lanesOf(f, k, u), ahead = aheadOf(f, q, front, on.g, u, isOurs);
  takeAll(s, f, q, front, k, isOurs, u);
  ASK.key = key; ASK.isOurs = isOurs; ASK.from.x = p.x; ASK.from.y = p.y; ASK.left = left; ASK.right = right; ASK.lane = left + (right - left) * noise(key, 5, 6); ASK.bank = bankFor(f, on.g, k, line);
  for (let row = 0; ; row++) {
    const near = line + dir * (band.fwd - row * (band.fwd + band.back)), far = near - dir * (band.fwd + band.back);
    ASK.lo = Math.min(near, far); ASK.hi = Math.max(near, far);
    if (takeSpot(on, u, p, row === 2, line, isOurs, ahead)) break;
  }
  u.goAt = s.time + wait;
  u.isBounding = false;
  delete u.shift;
}

/** Where a tank stands at the battle's start on stretch `k`, the `j`th of its side's `each` there, its line `line` m
 * along the strip: a place of its own in the line's band round its share of the stretch (written into AT; the other
 * places taken are the asker's, src/rules/frontSpots.ts takePlace, and this one is added to them). */
export function standAt(on: SpotGround, seed: number, id: string, k: number, j: number, each: number, line: number, isOurs: boolean, keep?: (x: number, y: number) => boolean): { depth: number; across: number } {
  const f = on.f, band = bandOf(f), key = keyOf(seed, id), share = f.width / each, mid = leftOf(f, k) + (j + 0.5) * share, lane = mid + (noise(key, 5, 6) - 0.5) * share * 0.7, reach = Math.max(share / 2, f.spots.apart / 2);
  const from = pointOf(f, line, lane);
  ASK.key = key; ASK.isOurs = isOurs; ASK.from.x = from.x; ASK.from.y = from.y; ASK.lane = lane; ASK.bank = bankFor(f, on.g, k, line);
  ASK.left = Math.max(leftOf(f, k) + SIDE_M, lane - reach); ASK.right = Math.min(leftOf(f, k) + f.width - SIDE_M, lane + reach);
  ASK.lo = line - (isOurs ? band.back : band.fwd); ASK.hi = line + (isOurs ? band.fwd : band.back);
  ASK.keep = keep;
  let n = findSpots(on, ASK);
  // (A place kept back, src/rules/frontMirror.ts: further back a band at a time until one is found.)
  for (let row = 1; keep && !n && row <= KEEP_ROWS; row++) { const deeper = (isOurs ? -1 : 1) * row * (band.fwd + band.back); ASK.lo = line - (isOurs ? band.back : band.fwd) + deeper; ASK.hi = line + (isOurs ? band.fwd : band.back) + deeper; n = findSpots(on, ASK); }
  ASK.keep = undefined;
  AT.depth = n ? FOUND.depth[0]! : line; AT.across = n ? FOUND.across[0]! : lane;
  takePlace(AT.depth, AT.across);
  return AT;
}
const AT = { depth: 0, across: 0 };
/** How many bands further back a place kept back from the border is looked for (standAt). */
const KEEP_ROWS = 4;

/** The gaps of the tanks knocked out since the last step seen to: each one's nearest running neighbour of its side on
 * its stretch, to its left and to its right, is to shift `bound.close` of the way toward its place, after a wait of
 * its own. */
function closeGaps(s: Battle, f: FrontSpec, front: FrontState): void {
  for (const t of front.ours) if (t.hp <= 0 && t.stretch >= 0 && !t.fell) { t.fell = true; closeGap(s, f, front, t, front.ours); }
  for (const v of s.vehicles) if (v.hp <= 0 && v.stretch !== undefined && v.at && !v.fell) { v.fell = true; closeGap(s, f, front, v, s.vehicles); }
}

/** closeGaps for the knocked-out tank `dead` among its side's `side`. */
function closeGap(s: Battle, f: FrontSpec, front: FrontState, dead: Mover, side: readonly Mover[]): void {
  let left: Mover | null = null, right: Mover | null = null;
  const at = dead.across ?? 0;
  for (const u of side) {
    if (u.hp <= 0 || u.stretch !== dead.stretch || u.across === undefined || (u.behind ?? 0) !== (dead.behind ?? 0) || u.post !== undefined || dead.post !== undefined) continue;
    if (u.across < at && (!left || u.across > left.across!)) left = u;
    if (u.across >= at && (!right || u.across < right.across!)) right = u;
  }
  for (const u of [left, right]) {
    if (!u || u.path) continue;
    const key = keyOf(front.seed, u.id), [least, most] = f.bound.closeAfter;
    u.shift = u.across! + f.bound.close * (at - u.across!);
    u.goAt = s.time + least + (most - least) * noise(key, Math.round(s.time / STEP), 2);
  }
}

/** One step of every line tank's moves (the module's note): gaps seen to, each tank driven on its way or turned to
 * the enemy where it stands, then on each stretch the next tank sent on its bound while the stretch's count allows.
 * `oursOn` and `theirsOn` are the step's counts of each side's running tanks on each stretch; `base` is a tank's
 * speed off the road this step, m/s. */
export function boundTanks(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState, oursOn: readonly number[], theirsOn: readonly number[], base: number): void {
  closeGaps(s, f, front);
  for (let side = 0; side < 2; side++) for (let k = 0; k < f.stretches; k++) { N[side]![k] = 0; BOUNDING[side]![k] = 0; LAG[side]![k] = 0; DUE[side]![k] = null; DUE_AT[side]![k] = null; }
  // (A post's tank stands on its post, src/rules/frontPush.ts; one on its way to it drives there, src/rules/frontRefillOurs.ts.)
  for (const t of front.ours) {
    if (t.hp <= 0 || t.stretch < 0) continue;
    if (t.post === undefined) tend(s, f, q, front, t, t, true, base);
    else if (t.path) drive(s, f, q, front, t, t, true, base);
  }
  for (const v of s.vehicles) if (v.hp > 0 && v.stretch !== undefined && v.at) tend(s, f, q, front, v, v.at, false, base);
  for (let side = 0; side < 2; side++) for (let k = 0; k < f.stretches; k++) {
    const u = DUE[side]![k], n = N[side]![k]!, isFaced = (side ? oursOn[k]! : theirsOn[k]!) > 0;
    if (u && BOUNDING[side]![k]! < (isFaced ? Math.min(f.bound.movers, Math.max(1, n - 1)) : Infinity)) startBound(s, b, f, q, front, u, DUE_AT[side]![k]!, k, side === 0);
  }
}

/** One tank's step: tallied for its stretch, noted when it stands the furthest out of place, and driven or turned. */
function tend(s: Battle, f: FrontSpec, q: Frame, front: FrontState, u: Mover, p: XY, isOurs: boolean, base: number): void {
  const side = isOurs ? 0 : 1, k = u.stretch!;
  N[side]![k]!++;
  if (u.isBounding) BOUNDING[side]![k]!++;
  if (!u.path) {
    // (Standing, its place is where it is.)
    u.depth = depthOf(f, q, p.x, p.y);
    u.across = acrossOf(f, q, p.x, p.y);
    if (s.time >= (u.goAt ?? 0)) {
      const band = bandOf(f), off = (u.depth - lineOf(f, q, front, k, u, isOurs)) * (isOurs ? 1 : -1);
      const lag = off < -band.back ? -band.back - off : off > band.fwd ? off - band.fwd : u.shift !== undefined ? 1e-3 : 0;
      if (lag > LAG[side]![k]!) { LAG[side]![k] = lag; DUE[side]![k] = u; DUE_AT[side]![k] = p; }
    }
  }
  drive(s, f, q, front, u, p, isOurs, base);
}

/** Tank `u` at `p` sent on its bound (the module's note): forward into the front of its line's band, back into its
 * rear, or across toward a gap; it keeps to its stretch and near its lane. With no free place it can drive to, it
 * rests a moment. */
function startBound(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState, u: Mover, p: XY, k: number, isOurs: boolean): void {
  const on = spotGroundOf(b, f, s.routes), band = bandOf(f), dir = isOurs ? 1 : -1, line = lineOf(f, q, front, k, u, isOurs), off = (u.depth! - line) * dir, key = keyOf(front.seed, u.id);
  const isShift = off >= -band.back && off <= band.fwd, lane = u.shift ?? u.across!, reach = isShift ? SHIFT_M.across : f.spots.shift;
  // (Its window along the strip, as offsets past its line: round where it stands, the band's front, or its rear.)
  const from = isShift ? Math.max(-band.back, off - SHIFT_M.depth) : off < 0 ? band.fwd * (1 - INTO.fwd) : -band.back, to = isShift ? Math.min(band.fwd, off + SHIFT_M.depth) : off < 0 ? band.fwd : -band.back * (1 - INTO.back);
  const lanes = lanesOf(f, k, u);
  takeAll(s, f, q, front, k, isOurs, u);
  ASK.key = key; ASK.isOurs = isOurs; ASK.from.x = p.x; ASK.from.y = p.y; ASK.lane = lane; ASK.bank = bankFor(f, on.g, k, line);
  ASK.left = Math.max(lanes.left, lane - reach); ASK.right = Math.min(lanes.right, lane + reach);
  ASK.lo = line + (dir > 0 ? from : -to); ASK.hi = line + (dir > 0 ? to : -from);
  delete u.shift;
  const ahead = aheadOf(f, q, front, on.g, u, isOurs);
  let isFound = takeSpot(on, u, p, false, line, isOurs, ahead);
  if (!isFound && isShift) {
    // (No free place that near the gap: anywhere in its line's band, as far across as any bound looks.)
    ASK.left = Math.max(lanes.left, lane - f.spots.shift); ASK.right = Math.min(lanes.right, lane + f.spots.shift);
    ASK.lo = line - (dir > 0 ? band.back : band.fwd); ASK.hi = line + (dir > 0 ? band.fwd : band.back);
    isFound = takeSpot(on, u, p, false, line, isOurs, ahead);
  }
  if (!isFound) { u.goAt = s.time + RETRY_S; return; }
  u.goAt = s.time + f.bound.delay * noise(key, Math.round(s.time / STEP), 1);
  u.isBounding = true;
}

/** The angle from bearing `a` to bearing `b`, rad, between -π and π. */
const turnTo = (a: number, b: number): number => { const d = (b - a) % (2 * Math.PI); return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };

/** Tank `u` at `p` (moved in place) driven along its way once its moment has come, at its own speed (`base` m/s by
 * its own share of it): nose first, or backing with its front to the enemy when a bound takes it away from them;
 * slowly while its nose is far off its bearing. Standing, it turns to face the enemy (a flanking tank: into the strip). */
function drive(s: Battle, f: FrontSpec, q: Frame, front: FrontState, u: Mover, p: XY, isOurs: boolean, base: number): void {
  const face = isOurs ? q.heading : u.flank ? flankFacing(f, q) : q.heading + Math.PI, path = u.path, heading = (isOurs ? u.heading : u.facing) ?? face;
  let want = face, isMoving = false;
  if (path && s.time >= (u.goAt ?? 0)) {
    const r = f.bound, bearing = Math.atan2(path[0]! - p.x, path[1]! - p.y), isBacking = !!u.isBounding && Math.abs(turnTo(face, bearing)) > (r.reverseDeg * Math.PI) / 180;
    want = isBacking ? bearing + Math.PI : bearing;
    const own = r.speed[0] + (r.speed[1] - r.speed[0]) * noise(keyOf(front.seed, u.id), 8, 9);
    let reach = base * own * (isBacking ? r.reverse : 1) * (Math.abs(turnTo(heading, want)) > PIVOT.rad ? PIVOT.share : 1) * STEP;
    while (path.length && reach > 0) {
      const dx = path[0]! - p.x, dy = path[1]! - p.y, d = Math.hypot(dx, dy), go = Math.min(reach, d);
      if (d > 1e-9) { p.x += (dx * go) / d; p.y += (dy * go) / d; }
      reach -= go;
      if (go >= d - 1e-9) path.splice(0, 2);
    }
    isMoving = true;
    if (!path.length) { delete u.path; delete u.goAt; u.isBounding = false; }
  }
  const turn = turnTo(heading, want), most = f.bound.turn * STEP, next = Math.abs(turn) <= most ? want : heading + Math.sign(turn) * most;
  if (isOurs) u.heading = next; else u.facing = next;
  u.isMoving = isMoving;
}
