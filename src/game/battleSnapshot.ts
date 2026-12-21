/**
 * The battle's snapshot for the picture (a video game): what the view draws and the audio hears this frame, made from
 * the rules' state (src/render/view.ts Snapshot): the vehicles and our units, the prepared spots, the bursts and the
 * marks they leave, the aircraft in the air, leaving and falling, the positions, the enemy's nests, the buildings and
 * bridges (from the battle's memos), and the HUD's model. It decides nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import { isFree, rowOf } from '../rules/ground';
import { isPickable, tacticalNumberOf, speedOf, typeOf, vehiclePlace } from '../rules/vehicles';
import { modelOf } from '../rules/shop';
import { positionsOf } from '../rules/spec';
import { cooldownOf } from '../rules/cooldown';
import type { BattleCtx } from './battleCtx';
import type { BattleMemos } from './battleMemos';
import { createAirSnapshot } from './airSnapshot';
import { createEgressTracker, FALL_S, flightPoseOf } from './egress';
import type { HudModel } from './hudModel';
import { nestsOf } from './nestView';
import { chordHalf, chordHeading, createDrawnHeadings } from './drawnHeading';
import type { Battle, Vehicle } from '../rules/state';
import type { Balance } from '../rules/spec';
import type { DamPose, FenceBreakPose } from '../contract/snapshot';

/** The one position's id (the rules have one position a battle for now; the snapshot's list has room for more). */
export const POSITION_ID = 'p0';

/** The battle's dam for the picture (Snapshot.dam): its wear and its breach, none when the mission has no dam. */
function damOf(battle: Battle, table: Balance): { dam?: DamPose } {
  const d = table.dam;
  return d ? { dam: { id: d.id, from: d.from, to: d.to, damage: Math.min(1, (battle.damDamage ?? 0) / d.hp), breach: battle.breach ?? null, flood: d.flood } } : {};
}

/** The snapshot maker of the battle `ctx`, its buildings and bridges from `memos`: keeps the marks every burst left
 * (made once each) and the aircraft leaving; each call is one frame's snapshot, with the HUD's model `hud`. */
export function snapshotMaker(ctx: Pick<BattleCtx, 'battle' | 'table' | 'area' | 'view' | 'clock' | 'camera'>, memos: BattleMemos) {
  const { battle, table, area, view, clock, camera } = ctx;
  /** The snapshot's air fields (the missiles, the guns' fire, the anti-aircraft missiles). */
  const air = createAirSnapshot(area.heightAt);
  /** The aircraft leaving after their passes (drawn only; src/game/egress.ts). */
  const egress = createEgressTracker(area.heightAt);
  /** Every hit landed, with its ground height (kept, not made again each frame). */
  const marks: { x: number; y: number; z: number; t: number; radius: number }[] = [];
  /** The border fence's breaks as the picture takes them (src/rules/fence.ts): kept, one added as the rules add one. */
  const breaks: FenceBreakPose[] = [];
  /** The vehicles' drawn headings, eased round their bends (drawnHeading.ts: the picture's, never the rules'). */
  const drawn = createDrawnHeadings();
  /** Enemy vehicle `v` at `p` (the rules' place): its drawn heading, along its road's chord where it drives one (back
   * down it once turned back, src/rules/frontCallOff.ts: it turns round on the road as any vehicle turns). */
  const theirHeading = (v: Vehicle, p: { heading: number }) =>
    drawn.of(v.id, v.type, v.at ? p.heading : chordHeading(battle.routes[v.route]!, v.along, chordHalf(table.column.body), p.heading) + (v.isTurned ? Math.PI : 0), battle.time);
  return (hud: HudModel) => {
    // (A line tank driving after its line, src/rules/front.ts: its tracks turn at the line's most.)
    const lineSpeed = table.front?.move.max ?? 0;
    const theirs = battle.vehicles.filter(v => v.along >= 0).map(v => { const p = vehiclePlace(battle, v), heading = theirHeading(v, p); return { id: v.id, type: v.type, side: 'theirs' as const, isCovered: !isPickable(battle, v), x: p.x, y: p.y, z: area.heightAt(p.x, p.y), heading, turret: v.aim === undefined ? 0 : v.aim - heading, gun: 0, speed: v.isMoving ? lineSpeed : speedOf(battle, table, v), number: tacticalNumberOf(v), health: v.hp / typeOf(table, v).hp, body: table.column.body }; });
    // Our ground units in place (by their row's model), facing out of their spot's entrance.
    // (A row without a model draws no unit.)
    const ours = battle.units.filter(u => battle.time >= u.readyAt && rowOf(table, u).model).map(u => { const r = rowOf(table, u), sp = table.spots!.find(q => q.id === u.spot)!; return { id: u.id, type: r.model, side: 'ours' as const, x: sp.x, y: sp.y, z: area.heightAt(sp.x, sp.y), heading: sp.heading, turret: 0, gun: 0, speed: 0, number: 0, health: u.hp / r.hp, body: table.column.body }; });
    // Our tanks at the front (src/rules/front.ts), by their type's model, those knocked out left as wrecks.
    const line = (battle.front?.ours ?? []).filter(t => t.along === undefined || t.along >= 0).map(t => { const heading = drawn.of(t.id, table.front!.ours.type, t.heading, battle.time); return { id: t.id, type: table.front!.ours.type, side: 'ours' as const, x: t.x, y: t.y, z: area.heightAt(t.x, t.y), heading, turret: t.aim === undefined ? 0 : t.aim - heading, gun: 0, speed: t.along !== undefined ? table.column.speed : t.isMoving ? lineSpeed : 0, number: 0, health: t.hp / (table.types[table.front!.ours.type]?.hp ?? 100), body: table.column.body }; });
    const units = [...theirs, ...ours, ...line];
    const prepared = (table.spots ?? []).filter(sp => sp.kind === 'field').map(sp => ({ id: sp.id, x: sp.x, y: sp.y, heading: sp.heading, isEmpty: isFree(battle, sp.id) }));
    const bursts = battle.bursts.filter(b => battle.time - b.t < 3).map(b => ({ ...b, z: area.heightAt(b.x, b.y) }));
    if (battle.bursts.length !== marks.length) for (const b of battle.bursts.slice(marks.length)) marks.push({ ...b, z: area.heightAt(b.x, b.y) });
    // An aircraft shot down falls for FALL_S, on along its heading, nose down to the ground (a plain shape for now).
    // (From where the picture drew it when it was hit: src/game/drawnPass.ts.)
    const leaving = egress.of(battle);
    const falling = battle.falls.filter(f => battle.time - f.t < FALL_S).map((f, k) => {
      const from = egress.fallFrom(f), age = battle.time - f.t, d = f.speed * 0.6 * age, x = from.x + Math.sin(from.heading) * d, y = from.y + Math.cos(from.heading) * d, g = area.heightAt(x, y);
      return { id: `fall${k}`, asset: f.asset, model: modelOf(battle, f.asset), x, y, z: g + from.height * Math.max(0, 1 - (age / FALL_S) ** 2), ground: g, heading: from.heading, health: 0 };
    });
    const aircraft = [...falling, ...leaving, ...battle.flights.map(f => flightPoseOf(battle, f, area.heightAt))];
    // Every position held (a mission may hold several, src/rules/mission.ts): the main one first. (A front's is
    // unmarked: its hold is the line's, src/contract/snapshot.ts PositionPose.)
    const positions = positionsOf(table).map((p, k) => ({ id: k ? p.id ?? `p${k}` : POSITION_ID, x: p.x, y: p.y, radius: p.radius, hold: Math.max(0, (battle.holds[k] ?? 0) / p.hold), inside: battle.insides[k] ?? 0, isUnmarked: !!table.front }));
    const nests = nestsOf(battle, table, k => view.footprint?.(k) ?? null, area.heightAt);
    // (Each as wide a way as a vehicle breaks: its drawn body's length over two, a tank's width to its length.)
    const fence = battle.fenceBreaks ?? [];
    if (fence.length < breaks.length) breaks.length = 0;
    for (let k = breaks.length; k < fence.length; k++) breaks.push({ ...fence[k]!, width: table.column.body / 2 });
    const snapshot = { clock: { time: battle.time, speed: clock.speed, isPaused: clock.isPaused }, camera, smokes: battle.smokes ?? [], units, bursts, marks, aircraft, ...air.of(battle), positions, prepared, unitShots: memos.unitShotsOf(), fallen: memos.fallenOf(), staged: memos.stagedOf(), bridges: memos.bridgesOf(), bridgesDown: battle.bridgesDown, bridgeHurt: memos.bridgeHurtOf(), crossings: memos.crossingsOf(), hud, cooldowns: battle.fleet.map(a => cooldownOf(battle, a)), nests, ...damOf(battle, table), fenceBreaks: breaks };
    return snapshot;
  };
}
