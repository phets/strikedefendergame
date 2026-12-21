/**
 * The moving front's fire (a video game's rules; src/rules/front.ts, "The fight" and "The line's shape"): where each
 * side's tanks may fire this step, both lines' shots, and what one of our own calls does to our tanks. Pure.
 *
 * @module
 */
import type { XY } from './pattern';
import { hitSideOf } from './armour';
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';
import type { FrontState, FrontTank } from './front';
import type { FrontSpec } from './frontFrame';
import { STEP } from './clock';
import { keyOf, noise } from './frontGround';
import { placeAlong } from './road';
import { standTarget } from './frontStand';

/** How long a line's shot is kept for the picture, s (as our units': src/rules/ground.ts). */
const SHOT_S = 8;
/** How long a tank with nothing to fire at waits before it looks again, s. */
const LOOK_S = 0.5;
/** The exposed stretches beside a stretch that each side's tanks on it may fire into this step, a bit a stretch, and
 * the stretch they fire into otherwise (aimStretches; kept between steps: no list is made in a step). */
const OURS_INTO: number[] = [], THEIRS_INTO: number[] = [], OURS_AT: number[] = [], THEIRS_AT: number[] = [];

/** A shot found this step, landed once every shot is found: on one of ours or one of theirs, its damage, who fired. */
interface Hit { ours?: FrontTank; theirs?: Vehicle; damage: number; by: string }

/** Where each side's tanks fire this step: the stretch they fire into (OURS_AT, THEIRS_AT: their own while the other
 * side has a tank running on it, else -1: never into another at a distance, or a stretch lost would cost its
 * neighbours at once), and each
 * neighbour stretch where the other side's line is exposed, `shape.flank` m or more past the one facing them
 * (OURS_INTO, THEIRS_INTO, a bit a stretch: a bulge takes fire from both sides). `oursOn` and `theirsOn` are the step's
 * counts of each side's running tanks on each stretch (src/rules/front.ts countTanks). */
export function aimStretches(f: FrontSpec, front: FrontState, oursOn: readonly number[], theirsOn: readonly number[]): void {
  const n = f.stretches, flank = f.shape.flank, line = front.line;
  for (let k = 0; k < n; k++) {
    const ours = (OURS_AT[k] = theirsOn[k]! > 0 ? k : -1), theirs = (THEIRS_AT[k] = oursOn[k]! > 0 ? k : -1);
    let a = 0, b = 0;
    for (let j = k - 1; j <= k + 1; j += 2) {
      if (j < 0 || j >= n) continue;
      // (The enemy's line on j stands nearer us than the one that faces us; ours on j stands past ours on k.)
      if (j !== ours && theirsOn[j]! > 0 && line[k]! - line[j]! >= flank) a |= 1 << j;
      if (j !== theirs && oursOn[j]! > 0 && line[j]! - line[k]! >= flank) b |= 1 << j;
    }
    OURS_INTO[k] = a;
    THEIRS_INTO[k] = b;
  }
}

/** The share of a shot its target takes, fired from (fx, fy) at the target at (tx, ty) facing `facing`: `standing`
 * of it while it stands, and the table's side share into its side or rear (src/rules/armour.ts). */
function shareOf(b: Balance, f: FrontSpec, isMoving: boolean, facing: number, tx: number, ty: number, fx: number, fy: number): number {
  const side = b.armour && hitSideOf(facing, Math.atan2(fx - tx, fy - ty), b.armour.frontDeg) === 'side' ? b.armour.sideShare : 1;
  return (isMoving ? 1 : f.fire.standing) * side;
}

/** Both lines' fire this step (the module's note): each running tank in a line whose reload is over at the most
 * hurt enemy in its reach on its own stretch, or the nearest of an exposed line beside it (aimStretches); every shot found before any lands. A shot is kept for the picture
 * with its two ends as they were when it was fired. */
export function fireFront(s: Battle, b: Balance, f: FrontSpec, front: FrontState, knockOut: (v: Vehicle, by: string) => void): void {
  if (s.unitShots.length && s.time - s.unitShots[0]!.t >= SHOT_S) s.unitShots = s.unitShots.filter(q => s.time - q.t < SHOT_S);
  const { range, damage } = f.fire, now = Math.round(s.time / STEP);
  // (Each shot's reload is its tank's own: sooner or later by a share, `stagger.reload`, so no two fire in step for long.)
  const reloadOf = (id: string): number => f.fire.reload * (1 + f.stagger.reload * (2 * noise(keyOf(front.seed, id), now, 17) - 1));
  let hits: Hit[] | null = null;
  for (const t of front.ours) {
    if (t.hp <= 0 || t.stretch < 0 || s.time < t.reloadAt) continue;
    const into = OURS_AT[t.stretch]!, beside = OURS_INTO[t.stretch]!;
    let target: Vehicle | null = null, least = Infinity, near = Infinity, flank: Vehicle | null = null, flankAt = Infinity;
    if (into >= 0 || beside) for (const v of s.vehicles) {
      if (v.hp <= 0 || v.stretch === undefined || !v.at) continue;
      const isBeside = v.stretch !== into && (beside & (1 << v.stretch)) !== 0;
      if (v.stretch !== into && !isBeside) continue;
      const d = Math.hypot(v.at.x - t.x, v.at.y - t.y);
      if (d > range) continue;
      if (isBeside) { if (d < flankAt) { flank = v; flankAt = d; } continue; }
      near = Math.min(near, d);
      if (v.hp < least) { target = v; least = v.hp; }
    }
    if (flank && flankAt < near) target = flank;
    // (A post's tank of the push controls its road: with no line tank to fire at, the nearest vehicle driving the road
    // in its reach, src/rules/frontPush.ts.)
    const onRoad = !target && t.post !== undefined ? roadTarget(s, t, range) : null;
    if (onRoad) target = onRoad;
    if (!target) { t.reloadAt = s.time + LOOK_S; continue; }
    const at = target.at ?? placeAlong(s.routes[target.route]!, target.along), facing = target.at ? target.facing ?? 0 : placeAlong(s.routes[target.route]!, target.along).heading;
    t.reloadAt = s.time + reloadOf(t.id);
    t.aim = Math.atan2(at.x - t.x, at.y - t.y);
    (hits ??= []).push({ theirs: target, damage: damage * shareOf(b, f, !target.at || !!target.isMoving, facing, at.x, at.y, t.x, t.y), by: t.id });
    s.unitShots.push({ unit: t.id, target: target.id, t: s.time, side: 'ours', from: { x: t.x, y: t.y }, to: { x: at.x, y: at.y } });
  }
  for (const v of s.vehicles) {
    // (One of his that stands off the strip fires at the nearest of ours in reach: src/rules/frontStand.ts.)
    if (v.stand && v.hp > 0 && v.at && s.time >= v.reloadAt && b.types[v.type]?.ground) {
      const target = standTarget(s, v, range);
      if (!target) { v.reloadAt = s.time + LOOK_S; continue; }
      v.reloadAt = s.time + reloadOf(v.id);
      v.aim = Math.atan2(target.x - v.at.x, target.y - v.at.y);
      (hits ??= []).push({ ours: target, damage: damage * shareOf(b, f, target.isMoving, target.heading, target.x, target.y, v.at.x, v.at.y), by: v.id });
      s.unitShots.push({ unit: v.id, target: target.id, t: s.time, side: 'theirs', from: { x: v.at.x, y: v.at.y }, to: { x: target.x, y: target.y } });
      continue;
    }
    if (v.hp <= 0 || v.stretch === undefined || !v.at || s.time < v.reloadAt || !b.types[v.type]?.ground) continue;
    const into = THEIRS_AT[v.stretch]!, beside = THEIRS_INTO[v.stretch]!, at = v.at;
    let target: FrontTank | null = null, least = Infinity, near = Infinity, flank: FrontTank | null = null, flankAt = Infinity;
    if (into >= 0 || beside) for (const t of front.ours) {
      if (t.hp <= 0 || t.stretch < 0) continue;
      const isBeside = t.stretch !== into && (beside & (1 << t.stretch)) !== 0;
      if (t.stretch !== into && !isBeside) continue;
      const d = Math.hypot(t.x - at.x, t.y - at.y);
      if (d > range) continue;
      if (isBeside) { if (d < flankAt) { flank = t; flankAt = d; } continue; }
      near = Math.min(near, d);
      if (t.hp < least) { target = t; least = t.hp; }
    }
    if (flank && flankAt < near) target = flank;
    if (!target) { v.reloadAt = s.time + LOOK_S; continue; }
    v.reloadAt = s.time + reloadOf(v.id);
    v.aim = Math.atan2(target.x - at.x, target.y - at.y);
    (hits ??= []).push({ ours: target, damage: damage * shareOf(b, f, target.isMoving, target.heading, target.x, target.y, at.x, at.y), by: v.id });
    s.unitShots.push({ unit: v.id, target: target.id, t: s.time, side: 'theirs', from: { x: at.x, y: at.y }, to: { x: target.x, y: target.y } });
  }
  if (!hits) return;
  for (const h of hits) {
    if (h.ours) { h.ours.hp = Math.max(0, h.ours.hp - h.damage); if (h.ours.hp <= 0) h.ours.isMoving = false; }
    const v = h.theirs;
    if (!v || v.hp <= 0) continue;
    v.hp -= h.damage;
    if (v.hp <= 0) { v.hp = 0; v.isMoving = false; knockOut(v, h.by); }
  }
}

/** The enemy's vehicle driving its road nearest our tank `t` within `range` m (a post's target: src/rules/frontPush.ts),
 * or null. */
function roadTarget(s: Battle, t: FrontTank, range: number): Vehicle | null {
  let best: Vehicle | null = null, least = range;
  for (const v of s.vehicles) {
    // (On its road, or one of his that stands off the strip: src/rules/frontStand.ts.)
    if (v.hp <= 0 || (v.at ? !v.stand : v.along < 0)) continue;
    const p = v.at ?? placeAlong(s.routes[v.route]!, v.along), d = Math.hypot(p.x - t.x, p.y - t.y);
    if (d <= least) { best = v; least = d; }
  }
  return best;
}

/** Our tanks an area hurts (our calls hurt our own: src/rules/step.ts applyBurst): each running tank on the map whose
 * body (radius `body`) the area of radius `radius` at `p` touches loses all of `damage`, and is marked as hurt by
 * our own call (the clean-hands star). */
export function hurtOurs(s: Battle, p: XY, radius: number, damage: number, body: number): void {
  if (!s.front) return;
  for (const t of s.front.ours) {
    if (t.hp <= 0 || (t.along !== undefined && t.along < 0) || Math.max(0, Math.hypot(t.x - p.x, t.y - p.y) - body) >= radius) continue;
    t.hp = Math.max(0, t.hp - damage);
    t.hurtByOwn = true;
    if (t.hp <= 0) t.isMoving = false;
  }
}
