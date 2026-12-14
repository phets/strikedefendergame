/**
 * How one stand of the unit shelf shows its unit (a video game): a slot's moments kept frame by frame from the panels'
 * model and the rules' cooldowns, and each frame's look from them: its acetate flap (its charges and cooldown in grease
 * pencil, flap.ts), its band, its stores popping back, its flight off or back, the picked hold, a gun's aim and kick,
 * the lift when it is ready again, its trail, shot, glow and smoke.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { AssetView } from '../../game/hudModel';
import { shownPartsOf, standX, type Stand } from './shelfScene';
import { BED } from './foamBed';
import { CUT, endStep, FLAP_END, flapKey, flapOf, type FlapLook } from './cutOut';
import { damageOf, type ShelfPaint } from './scorch';
import { AIM, decay, ease, FLY, flightPose, holdPose, kickOf, pose, RELOAD, type Pose } from './shelfMotion';
import { storesShown, type RearmView } from '../../rules/rearm';
import { chargesOf } from '../../rules/spec';
import type { CooldownView } from '../../rules/cooldown';
import { emitStrike } from '../../contract/events';
import { aimParts, spinParts, type Moving } from './unitParts';
import { fireFor, glowFor, smokeFor, trailFor, V, type Fire } from './shelfFx';
import { scalesOf } from '../../render/units/mergedStores';
import { hitForecast, shakeEased, shakeOf, type Tier } from './hitShake';

/** What one stand shows: its unit's model (loaded), its stores (shown back one by one), its smoke trails and the model's
 * smoke points they rise from (3D Models' `smoke_N` nodes, #269; none: one trail over the seat), its scorch's damage
 * (src/ui/shelf/scorch.ts; none for a gun); its look's key (`ringKey`, all a change of which draws the whole shelf again),
 * its flap's among it (`flapKey`, cutOut.ts). */
export interface Slot { id: string; unit: THREE.Group | null; stores: THREE.Object3D[];
  /** Its stores' scales as its merged meshes draw them (src/render/units/mergedStores.ts scaledMaterial: 0 hidden), one
   * array a merged mesh, its entries the stores' order; none for a model drawn unmerged (a gun's). */
  storeScales: number[][]; smoke: THREE.Group[]; points: THREE.Object3D[]; paint: ShelfPaint | null; isGun: boolean; ringKey: string; flapKey: string; isBuilt: boolean; parts: Moving; trail: THREE.Group; glow: THREE.Sprite[]; fire: Fire; m: Moment }

/** A stand's moments, from the panels' model frame by frame: whether its unit was seen and on it, its flight off or
 * back and when it began, the picked hold's and the gun's aim's share, how low it sits, when it last fired and came
 * ready, its rounds and stores shown and when each popped back, its propellers' turn; whether its flap was hatched (a
 * cooldown running), the share last hatched, and when its cooldown last ended (cutOut.ts FLAP_END). */
interface Moment { isSeen: boolean; wasOn: boolean; flight: 'launch' | 'back' | null; flightAt: number; hold: number; aim: number; low: number; lastAt: number; firedAt: number; readyAt: number; wasReload: boolean; rounds: number; shown: number; popAt: number[]; spun: number;
  wasCooling: boolean; wiped: number; endAt: number;
  /** The hit's shake: how strong (0 to 1, eased) and its tier (hitShake.ts). */
  shake: number; shakeTier: Tier }
/** A stand's moments before its unit is first seen. */
export const moment = (): Moment => ({ isSeen: false, wasOn: false, flight: null, flightAt: 0, hold: 0, aim: 0, low: 0, lastAt: 0, firedAt: -9, readyAt: -9, wasReload: false, rounds: -1, shown: -1, popAt: [], spun: 0, wasCooling: false, wiped: 0, endAt: -9, shake: 0, shakeTier: 'light' });

/** Stand `st` (slot `s`, index `k`) for asset view `a`, the rules' turnaround `t` and its cooldown `c` (#648's
 * CooldownView, none for a unit on its way) at time `now`, its bay open or closed (`isOpen`); whether it moves (a
 * flight, the picked hold, a gun's aim or shot, a reload's pop, the ready lift, a cooldown's end). */
export function show(s: Slot, st: Stand, k: number, a: AssetView | undefined, t: RearmView | undefined, c: CooldownView | undefined, isOpen: boolean, now: number): boolean {
  const unit = s.unit, state = a?.state.kind ?? 'idle', p = shownPartsOf(st, s.isGun);
  // An empty bay: its recess only (room to buy); a stand, the aircraft's or the gun's, for a unit that exists.
  st.air.group.visible = !!a && !s.isGun; st.gun.group.visible = !!a && s.isGun; st.plug.visible = !isOpen; st.tag.visible = !!a;
  let kind: 'away' | 'reload' = 'away', onStand = !!a && state !== 'down' && !(a.state.kind === 'ready' && a.state.isAway), stored = 1;
  if (a?.state.kind === 'inbound' || a?.state.kind === 'arriving') onStand = false;
  // (Away exactly while its aircraft is in the world; on its stand only for the real rearm: the rules' own phases.)
  if (a?.state.kind === 'rearming') {
    if (a.state.phase === 'returning') onStand = false; else { kind = 'reload'; stored = a.state.done; }
  }
  const hurt = damageOf(a?.hp), gout = hurt >= 0.5 ? Math.floor(now / 1.4) % 4 + 1 : -1, lost = state === 'down';
  // (A gun never leaves its stand: firing, its rounds in flight, reloading, it stays there.)
  const isHome = onStand || (s.isGun && !!a && !lost);
  if (s.paint?.damage) s.paint.damage.value = hurt;
  // (The flap: the rules' cooldown, or an arriving unit's time to come, every charge to come with it; none once lost.)
  const isEnding = flapFor(s, st, lost || !a || !isOpen ? null : flapOf(c ?? arrivalOf(a)), now);
  const ringKey = `${kind}${state}${a?.isPicked ? 'p' : ''}${a?.weapon.rounds ?? 0}${onStand ? 's' : ''}${a ? '' : 'x'}${Math.round(hurt * 20)}g${gout}${isOpen ? '' : 'c'}${t ? storesShown(t, 24) : ''}f${s.flapKey}`;
  if (ringKey !== s.ringKey) {
    p.band.visible = lost; if (p.rod) p.rod.visible = !lost; st.lost(lost);
    p.wood.forEach(w => w.color.copy(w.userData.base as THREE.Color).multiplyScalar(lost ? 0.13 : 1));
    s.ringKey = ringKey;
  }
  // (Its print on the ruler: the call sign, the slot dashed when empty, blanked when closed, the pick underlined.)
  st.slate(!!a, isOpen, !!a?.isPicked && !lost);
  // (A gun's rack and an aircraft's stores: the rules' own count where they give it (rearm.ts storesShown), one back
  // each n-th of the rearm, each popping in as it seats; none once lost.)
  const shells = t ? storesShown(t, p.shells.length) : Math.ceil(stored * p.shells.length);
  if (!unit) { p.shells.forEach((q, j) => { q.visible = !lost && j < shells; }); return isEnding; }
  const m = s.m, dt = Math.min(0.1, Math.max(0, now - m.lastAt)), picked = !!a?.isPicked && state === 'ready';
  m.lastAt = now;
  noticeFlight(s, onStand, lost, now);
  const n = t ? storesShown(t, s.stores.length) : Math.ceil(stored * s.stores.length), isReload = kind === 'reload' || m.wasReload;
  let isMoving = s.isGun ? pops(m, p.shells, shells, lost, isReload, now) : pops(m, s.stores, n, lost, isReload, now);
  // (The merged stores drawn as their nodes stand: hidden at 0, each its pop's scale over its rest.)
  for (const scales of s.storeScales) scalesOf(s.stores, scales);
  if (s.isGun) s.stores.forEach((o, j) => { o.visible = j < n; });
  // (Reloading: low and dim, easing there once it has landed; ready again: the lift.)
  if (m.flight) m.low = 0;
  else m.low = Math.min(1, Math.max(0, m.low + (kind === 'reload' && isHome ? dt : -dt) / 0.3));
  if (s.paint) s.paint.light.value = 1 - (1 - RELOAD.dim) * ease(m.low);
  if (m.wasReload && kind !== 'reload' && state === 'ready' && isHome) m.readyAt = now;
  m.wasReload = kind === 'reload';
  const since = now - m.readyAt, lift = since >= 0 && since < RELOAD.readyS ? Math.sin((Math.PI * since) / RELOAD.readyS) * RELOAD.lift : 0;
  isMoving = isEnding || lift > 0 || isMoving || (m.low > 0 && m.low < 1);
  // Its pose: a flight's, the picked hold's, or at rest.
  const P = POSE, seat = BED.top;
  if (m.flight && !flightPose(m.flight, now - m.flightAt, P)) m.flight = null;
  if (!m.flight) {
    m.hold = s.isGun ? 0 : Math.min(1, Math.max(0, m.hold + ((picked ? dt : -dt) / FLY.liftS)));
    holdPose(m.hold, now, P);
  } else if (m.flight === 'launch') P.y += ease(m.hold) * FLY.up * (1 - ease((now - m.flightAt) / 0.3)); // (From the hold it was in.)
  unit.visible = s.isBuilt && (isHome || m.flight === 'launch');
  // (The pass being drawn under fire: the picked aircraft shakes in its cut-out, harder for a worse forecast.)
  const tier = picked && !s.isGun ? hitForecast() : null;
  if (tier) m.shakeTier = tier;
  m.shake = shakeEased(m.shake, !!tier, dt);
  const q = m.shake > 0 ? shakeOf(m.shakeTier, m.shake, now) : NO_SHAKE;
  unit.position.set(standX(k) + P.x + q.x, seat + P.y - SINK * ease(m.low) + lift + q.y, CUT.z + P.z + q.z);
  unit.rotation.set(P.pitch + q.pitch, P.yaw, P.roll + q.roll);
  isMoving = m.shake > 0 || isMoving;
  isMoving = !!m.flight || (!s.isGun && m.hold > 0) || isMoving;
  if (s.isGun) isMoving = aimGun(s, picked, a?.weapon.rounds ?? 0, now, dt) || isMoving;
  else spin(s, dt);
  unit.updateMatrixWorld(true);
  trailFor(s, k, seat, now);
  fireFor(s, k, now);
  glowFor(s, now);
  // (Each smoke trail from one of the model's smoke points, where it is this frame: flying, swaying; one over the
  // seat when the model has none.)
  const isHurt = unit.visible && !!a?.hp && a.hp.now < a.hp.max;
  s.smoke.forEach((tr, j) => {
    const at = s.points[j];
    tr.visible = isHurt && (j < s.points.length || (j === 0 && !s.points.length));
    if (tr.visible && at) at.getWorldPosition(tr.position);
    if (tr.visible) smokeFor(tr, hurt, gout);
  });
  return isMoving;
}

/** No shake (the pose as it is). */
const NO_SHAKE = { x: 0, y: 0, z: 0, roll: 0, pitch: 0 } as const;

/** The pose written each frame (never one made a frame). */
const POSE: Pose = pose();
/** How far a unit reloading sinks into its cut-out's floor, m (pressed into the foam: shelfMotion.ts RELOAD.low was its sink on a stand). */
const SINK = 0.003;

/** Slot `s`'s flight noticed as its aircraft leaves its stand or comes back to it (`onStand`, at `now`): never for its
 * first sight (it was there, or on its way), a gun, or one lost (its flight cut short). */
function noticeFlight(s: Slot, onStand: boolean, lost: boolean, now: number): void {
  const m = s.m;
  if (lost) m.flight = null;
  if (!s.isBuilt || s.isGun) return;
  if (!m.isSeen) { m.isSeen = true; m.wasOn = onStand; return; }
  if (m.wasOn === onStand) return;
  m.wasOn = onStand;
  if (lost) return;
  m.flight = onStand ? 'back' : 'launch'; m.flightAt = now;
  if (onStand) m.hold = 0;
}

/** The parts `list` shown up to `n` (none once `lost`), those come back while reloading (`isReload`) popping in;
 * whether one still pops. */
function pops(m: Moment, list: readonly THREE.Object3D[], n: number, lost: boolean, isReload: boolean, now: number): boolean {
  // (Each seated with the rack's click, src/audio/audio.ts: one for those seated in the same frame.)
  if (m.shown >= 0 && isReload && n > m.shown) { for (let j = m.shown; j < n; j++) m.popAt[j] = now; emitStrike('strike:seat'); }
  m.shown = n;
  let isPopping = false;
  list.forEach((o, j) => {
    o.visible = !lost && j < n;
    const rest = (o.userData.rest ??= o.scale.clone()) as THREE.Vector3, b = decay(now - (m.popAt[j] ?? -9), RELOAD.popS);
    o.scale.copy(rest).multiplyScalar(1 + RELOAD.pop * b * (1 - b) * 4);
    isPopping = isPopping || b > 0;
  });
  return isPopping;
}

/** A unit arriving (bought, on its way: no cooldown of its own yet) as the flap shows it: a cooldown running for its
 * time to come, none of its charges ready until it lands, all of them then. */
function arrivalOf(a: AssetView): Parameters<typeof flapOf>[0] {
  if (a.state.kind !== 'arriving') return null;
  return { phase: 'cooldown', charges: 0, full: chargesOf(a.spec), gapDone: 1, cooldownDone: a.state.done, leftS: a.state.inS };
}

/** Slot `s`'s flap on stand `st` showing `look` (none: hidden) at `now`: painted again only when its key moves on
 * (cutOut.ts flapKey); a cooldown just ended (hatched, now clear) plays its end (FLAP_END). Whether the end runs. */
function flapFor(s: Slot, st: Stand, look: FlapLook | null, now: number): boolean {
  const m = s.m;
  if (look && look.hatch > 0) { m.wasCooling = true; m.wiped = look.hatch; } else if (look && m.wasCooling) { m.wasCooling = false; m.endAt = now; } else if (!look) m.wasCooling = false;
  const step = look ? endStep(now - m.endAt) : 0, key = `${flapKey(look)}e${step}`;
  st.flap.mesh.visible = !!look;
  if (look && key !== s.flapKey) st.flap.paint(look, step / FLAP_END.steps, m.wiped);
  s.flapKey = key;
  return step > 0;
}

/** Slot `s`'s gun picked or not (`picked`) with `rounds` left, at `now` (`dt` s since the last frame): its turret
 * traversed and barrel raised as it is picked, kicked back as a round goes; whether it moves. */
function aimGun(s: Slot, picked: boolean, rounds: number, now: number, dt: number): boolean {
  const m = s.m, r = s.parts;
  m.aim = Math.min(1, Math.max(0, m.aim + (picked ? dt : -dt) / AIM.s));
  aimParts(r, m.aim);
  if (m.rounds >= 0 && rounds < m.rounds) m.firedAt = now;
  m.rounds = rounds;
  if (r.slide) {
    // (The barrel's own slide is in its mount's frame; the mount itself slides along its bore as raised.)
    V.copy(r.back); if (r.slide === r.gun) V.applyQuaternion(r.gun.quaternion);
    r.slide.position.copy(r.rest.at).addScaledVector(V, kickOf(now - m.firedAt));
  }
  return (m.aim > 0 && m.aim < 1) || now - m.firedAt < AIM.puffS;
}

/** Slot `s`'s propellers and rotors turned for `dt` s while it flies (held or on a flight). */
function spin(s: Slot, dt: number): void {
  if (!s.m.flight && s.m.hold <= 0) return;
  spinParts(s.parts, dt * (s.m.flight ? 1 : ease(s.m.hold)));
}
