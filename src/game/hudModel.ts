/**
 * What the player's panels show, as plain data, apart from how it is drawn (the owner's direction of 2026-11-25: the
 * current cards, shop row, wave chip and status line are placeholders; a new presentation, picture-in-picture views of
 * the aircraft, slanted frames, replaces them without touching the rules). One pure function from the battle and the
 * player's picks to: each asset (ready, its strike inbound, turning or rearming, arriving, shot down), its one weapon
 * with its rounds, its hit points (and what a pass being drawn would leave), the money, the wave, the
 * next wave, and the shop's items with whether the money covers them. The DOM placeholders in src/ui read it; nothing
 * there reads the battle for these.
 *
 * @module
 */
import { isFree } from '../rules/ground';
import { canBuy, shopOf } from '../rules/shop';
import { isDown, isLost, isReady } from '../rules/refusal';
import { vehiclePlace } from '../rules/vehicles';
import { waveMix, waveRouteOf } from '../rules/state';
import { chargeGapOf, chargesOf, type AssetSpec, type Balance, type WeaponSpec } from '../rules/spec';
import type { Battle } from '../rules/state';
import { earlyBonus, isCallOpen } from '../rules/earlyCall';
import type { StarView } from './starView';

/** An asset's state: ready; its strike on the way (seconds to impact); turning or rearming (seconds left, share done;
 * `returning` while its aircraft is still in the world, flying out or turning between passes, the share its flight's;
 * `reloading` once it is back, from its landing to ready, a battery's whole rearm); ready, perhaps still in the world
 * (`isAway`: ready again before its last flight is back, a long run-out and a short turn);
 * on its way after a purchase (seconds left, share done); shot down; or idle (the battle is lost). */
type AssetState = { kind: 'ready'; isAway?: boolean } | { kind: 'inbound'; inS: number } | { kind: 'rearming'; inS: number; done: number; phase: 'returning' | 'reloading' } | { kind: 'arriving'; inS: number; done: number } | { kind: 'down' } | { kind: 'idle' };

/** One asset as the player is shown it. */
export interface AssetView {
  spec: AssetSpec;
  state: AssetState;
  /** Whether it is the one picked (the cursor's). */
  isPicked: boolean;
  /** Its one weapon: its charges left, and whether a pass being drawn would spend one. */
  weapon: { spec: WeaponSpec; rounds: number; isSpending: boolean };
  /** An aircraft's hit points: left, in all, and what a pass being drawn would leave (none for the artillery). */
  hp: { now: number; max: number; after?: number } | null;
}

/** Everything the panels show for one frame. */
export interface HudModel {
  /** The mission's stars, the win first, live (src/game/starView.ts; none outside a mission): set by the game from
   * the mission's tally. */
  stars: StarView[];
  /** The fleet, then the assets on their way (not to be picked until they arrive). */
  assets: AssetView[];
  money: number;
  /** The waves sent so far (the current wave's number); 0 in a front mission, whose columns have no end and are
   * not counted (the owner, 2026-12-09: the board shows the next column, never a count), as `beaten` is. */
  wave: number;
  /** The next wave: where it comes in, its seconds to come, its vehicles, and the early call (src/rules/earlyCall.ts):
   * whether it may be called now (the field clear, more than EARLY_MIN_S to come) and what calling it now would pay (0
   * when it may not; the wave card's time strip turns gold and pressable while `canCall`); none once the battle is lost. */
  next: { at: { x: number; y: number }; inS: number; mix: string[]; canCall: boolean; callBonus: number } | null;
  /** Each wave in play (sent, not yet beaten): where its foremost running vehicle is (its entry before any has come
   * in), that vehicle's type and how many of the wave still run. Its chip holds on it until it is beaten. */
  inPlay: { wave: number; at: { x: number; y: number }; type: string; left: number }[];
  /** The shop's items: each one's price, whether it can be bought now, and the money missing for it (0 when the money
   * covers it: then what stops it, if anything, is that no slot is free). */
  shop: { id: string; price: number; isAffordable: boolean; short: number }[];
  /** The main position's hold left, as a share (1 whole, 0 lost); the waves beaten so far; whether the battle is over
   * (lost, or the mission ended): the feedback's cues read these (src/game/hudCues.ts). */
  hold: number;
  beaten: number;
  isOver: boolean;
  time: number;
  speed: number;
  isPaused: boolean;
  isLost: boolean;
}

/** The player's picks the model reads: the asset picked (an index into the fleet), whether a pass is being drawn, and
 * the hit points it would cost (the rules' forecast), if known. */
interface Picks { picked: number; isDrawing: boolean; forecastLoss: number | null;
  /** Whether the mission has ended (the outer loop's, src/game/outerLoop.ts): the battle is then over though not lost. */
  isEnded?: boolean;
  /** The prepared spot picked for a ground unit, if any: the shop's units fill it (none is picked since the spots' boards
   * went with the field spots, 2026-11-28; this goes with the field-spot rules, src/rules/ground.ts). */
  spot?: string | null }

/** The shop's ground units (after the aircraft and the artillery, in the table's order): each lit when a free spot it
 * fits is picked and the money is there. */
function unitItems(s: Battle, b: Balance, spot: string | null): { id: string; price: number; isAffordable: boolean; short: number }[] {
  const sp = spot ? b.spots?.find(q => q.id === spot) : undefined;
  // (Paratroopers, the rows that fit a building, come by a C-130's drop, not from a spot's shop.)
  return (b.units ?? []).filter(r => r.fits !== 'building').map(r => ({ id: `unit-${r.id}`, price: r.price, isAffordable: !!sp && sp.kind === r.fits && isFree(s, sp.id) && s.money >= r.price && !isLost(s), short: Math.max(0, r.price - s.money) }));
}

/** How ready asset `a` is, 0 (just ordered) to 1 (ready). */
export function readiness(s: Battle, a: AssetSpec): number {
  if (isReady(s, a)) return 1;
  if (s.strikes.some(k => k.asset === a.id) || s.missiles.some(m => m.asset === a.id)) return 0;
  // In its charge gap while it has charges left; else in its cooldown (src/rules/cooldown.ts).
  const isTurning = Object.values(s.rounds[a.id] ?? {}).some(n => n > 0);
  return Math.max(0, 1 - ((s.readyAt[a.id] ?? 0) - s.time) / Math.max(1e-9, isTurning ? chargeGapOf(a) : a.cooldown));
}

/** Asset `a`'s state (in the fleet). */
function stateOf(s: Battle, a: AssetSpec): AssetState {
  if (isDown(s, a)) return { kind: 'down' };
  if (isLost(s)) return { kind: 'idle' };
  const landing = s.strikes.find(k => k.asset === a.id);
  if (landing) return { kind: 'inbound', inS: landing.at - s.time };
  // A guided missile due or in the air: its seconds to impact, estimated from where it is.
  const m = s.missiles.find(q => q.asset === a.id), g = m ? a.weapon.guided : undefined;
  if (m && g) {
    const v = s.vehicles.find(q => q.id === m.target), t = v ? vehiclePlace(s, v) : null;
    return { kind: 'inbound', inS: m.at && t ? Math.hypot(t.x - m.at.x, t.y - m.at.y, m.at.z) / g.speed : m.launchAt - s.time + g.standOff / g.speed };
  }
  // Still in the world (the unit shelf shows it away, src/ui/shelf): its latest flight on the map, or turning between
  // passes.
  const f = s.flights.filter(q => q.asset === a.id).reduce<typeof s.flights[number] | undefined>((m, q) => (!m || q.endAt > m.endAt ? q : m), undefined);
  if (isReady(s, a)) return f ? { kind: 'ready', isAway: true } : { kind: 'ready' };
  const isTurning = Object.values(s.rounds[a.id] ?? {}).some(n => n > 0);
  if (f) return { kind: 'rearming', inS: f.endAt - s.time, done: Math.min(1, Math.max(0, (s.time - f.t0) / Math.max(1e-6, f.endAt - f.t0))), phase: 'returning' };
  if (isTurning) return { kind: 'rearming', inS: (s.readyAt[a.id] ?? 0) - s.time, done: readiness(s, a), phase: 'returning' };
  // Reloading from its landing to ready (a battery, never in the air, its whole rearm).
  const from = s.landedAt?.[a.id], readyAt = s.readyAt[a.id] ?? 0;
  const done = from !== undefined && from < readyAt ? Math.min(1, Math.max(0, (s.time - from) / (readyAt - from))) : readiness(s, a);
  return { kind: 'rearming', inS: readyAt - s.time, done, phase: 'reloading' };
}

/** The panels' model for this frame (the module comment). */
export function hudModel(s: Battle, b: Balance, p: Picks, clock: { speed: number; isPaused: boolean }): HudModel {
  const fleet = s.fleet.map((a, k): AssetView => {
    const isPicked = k === p.picked, now = s.airHp[a.id] ?? 0;
    return {
      spec: a, state: stateOf(s, a), isPicked,
      weapon: { spec: a.weapon, rounds: s.rounds[a.id]?.[a.weapon.id] ?? 0, isSpending: isPicked && p.isDrawing },
      hp: a.pass ? { now, max: a.pass.hp, ...(isPicked && p.isDrawing && p.forecastLoss ? { after: Math.max(0, now - p.forecastLoss) } : {}) } : null,
    };
  });
  const arriving = s.arriving.map((r): AssetView => {
    const left = r.at - s.time;
    return {
      spec: r.asset, state: { kind: 'arriving', inS: left, done: Math.max(0, 1 - left / Math.max(1, r.asset.delay ?? 1)) }, isPicked: false,
      weapon: { spec: r.asset.weapon, rounds: chargesOf(r.asset), isSpending: false }, hp: null,
    };
  });
  const route = s.routes[waveRouteOf(s)], first = route?.pts[0];
  // (None in a front mission: its columns join the line and are never "beaten"; they are not counted.)
  const inPlay = Array.from({ length: b.front ? 0 : s.sent }, (_, n) => n).filter(n => !s.beaten.includes(n)).flatMap(n => {
    const running = s.vehicles.filter(v => v.wave === n && v.hp > 0);
    const lead = running.reduce<typeof running[number] | null>((m, v) => (!m || v.along > m.along ? v : m), null);
    if (!lead) return [];
    const p = vehiclePlace(s, { ...lead, along: Math.max(0, lead.along) });
    return [{ wave: n, at: { x: p.x, y: p.y }, type: lead.type, left: running.length }];
  });
  return {
    stars: [],
    assets: [...fleet, ...arriving],
    money: s.money,
    wave: b.front ? 0 : s.sent,
    inPlay,
    next: b.waves && !isLost(s) && first && Number.isFinite(s.nextColumn) ? { at: { x: first[0], y: first[1] }, inS: s.nextColumn - s.time, mix: waveMix(b.waves, s.sent), canCall: isCallOpen(s, b), callBonus: earlyBonus(s, b) } : null,
    shop: [...shopOf(b).map(i => ({ id: i.id, price: i.price, isAffordable: canBuy(s, i), short: Math.max(0, i.price - s.money) })), ...unitItems(s, b, p.spot ?? null)],
    hold: Math.max(0, s.hold / Math.max(1e-9, b.position.hold)), beaten: b.front ? 0 : s.beaten.length, isOver: isLost(s) || !!p.isEnded,
    time: s.time, speed: clock.speed, isPaused: clock.isPaused, isLost: isLost(s),
  };
}
