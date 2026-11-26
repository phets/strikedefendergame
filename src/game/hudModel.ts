/**
 * What the player's panels show, as plain data, apart from how it is drawn (the owner's direction of 2026-11-25: the
 * current cards, shop row, wave chip and status line are placeholders; a new presentation, picture-in-picture views of
 * the aircraft, slanted frames, replaces them without touching the rules). One pure function from the battle and the
 * player's picks to: each asset (ready, its strike inbound, turning or rearming, arriving, shot down), its weapons with
 * their rounds and which is picked, its hit points (and what a pass being drawn would leave), the money, the wave, the
 * next wave, and the shop's items with whether the money covers them. The DOM placeholders in src/ui read it; nothing
 * there reads the battle for these.
 *
 * @module
 */
import { isDown, isLost, isReady, vehiclePlace, waveMix, type AssetSpec, type Balance, type Battle, type WeaponSpec } from '../rules/battle';

/** An asset's state: ready; its strike on the way (seconds to impact); turning or rearming (seconds left, share done);
 * on its way after a purchase (seconds left, share done); shot down; or idle (the battle is lost). */
export type AssetState = { kind: 'ready' } | { kind: 'inbound'; inS: number } | { kind: 'rearming'; inS: number; done: number } | { kind: 'arriving'; inS: number; done: number } | { kind: 'down' } | { kind: 'idle' };

/** One asset as the player is shown it. */
export interface AssetView {
  spec: AssetSpec;
  state: AssetState;
  /** Whether it is the one picked (the cursor's). */
  isPicked: boolean;
  /** Its weapons: each with its rounds left, which is picked, and which a pass being drawn would spend a round of. */
  weapons: { spec: WeaponSpec; rounds: number; isPicked: boolean; isSpending: boolean }[];
  /** An aircraft's hit points: left, in all, and what a pass being drawn would leave (none for the guns). */
  hp: { now: number; max: number; after?: number } | null;
}

/** Everything the panels show for one frame. */
export interface HudModel {
  /** The fleet, then the assets on their way (not to be picked until they arrive). */
  assets: AssetView[];
  money: number;
  /** The waves sent so far (the current wave's number). */
  wave: number;
  /** The next wave: where it comes in, its seconds to come, its vehicles; none once the battle is lost. */
  next: { at: { x: number; y: number }; inS: number; mix: string[] } | null;
  /** Each wave in play (sent, not yet beaten): where its foremost running vehicle is (its entry before any has come
   * in), that vehicle's type and how many of the wave still run. Its chip holds on it until it is beaten. */
  inPlay: { wave: number; at: { x: number; y: number }; type: string; left: number }[];
  shop: { id: string; price: number; isAffordable: boolean }[];
  time: number;
  speed: number;
  isPaused: boolean;
  isLost: boolean;
}

/** The player's picks the model reads: the asset picked (an index into the fleet), each asset's weapon picked (by asset
 * id), whether a pass is being drawn, and the hit points it would cost (the rules' forecast), if known. */
export interface Picks { picked: number; weapon: Record<string, number>; isDrawing: boolean; forecastLoss: number | null;
  /** A combined strike being built (src/game/chain.ts): by asset id, the weapon each would spend and the hit points its
   * pass would cost in the plan; its card shows them as the picked one's do. */
  plan?: Record<string, { weapon: string; loss: number }> }

/** How ready asset `a` is, 0 (just ordered) to 1 (ready). */
export function readiness(s: Battle, a: AssetSpec): number {
  if (isReady(s, a)) return 1;
  if (s.strikes.some(k => k.asset === a.id) || s.missiles.some(m => m.asset === a.id)) return 0;
  // Turning between passes while it has rounds left; else rearming.
  const isTurning = Object.values(s.rounds[a.id] ?? {}).some(n => n > 0);
  return Math.max(0, 1 - ((s.readyAt[a.id] ?? 0) - s.time) / Math.max(1, isTurning ? a.turn : a.rearm));
}

/** Asset `a`'s state (in the fleet). */
function stateOf(s: Battle, a: AssetSpec): AssetState {
  if (isDown(s, a)) return { kind: 'down' };
  if (isLost(s)) return { kind: 'idle' };
  const landing = s.strikes.find(k => k.asset === a.id);
  if (landing) return { kind: 'inbound', inS: landing.at - s.time };
  // A guided missile due or in the air: its seconds to impact, estimated from where it is.
  const m = s.missiles.find(q => q.asset === a.id), g = m ? a.weapons.find(w => w.id === m.weapon)?.guided : undefined;
  if (m && g) {
    const v = s.vehicles.find(q => q.id === m.target), t = v ? vehiclePlace(s, v) : null;
    return { kind: 'inbound', inS: m.at && t ? Math.hypot(t.x - m.at.x, t.y - m.at.y, m.at.z) / g.speed : m.launchAt - s.time + g.standOff / g.speed };
  }
  return isReady(s, a) ? { kind: 'ready' } : { kind: 'rearming', inS: (s.readyAt[a.id] ?? 0) - s.time, done: readiness(s, a) };
}

/** The panels' model for this frame (the module comment). */
export function hudModel(s: Battle, b: Balance, p: Picks, clock: { speed: number; isPaused: boolean }): HudModel {
  const fleet = s.fleet.map((a, k): AssetView => {
    const isPicked = k === p.picked, wk = p.weapon[a.id] ?? 0, now = s.airHp[a.id] ?? 0;
    return {
      spec: a, state: stateOf(s, a), isPicked,
      weapons: a.weapons.map((w, j) => ({ spec: w, rounds: s.rounds[a.id]?.[w.id] ?? 0, isPicked: j === wk, isSpending: (isPicked && p.isDrawing && j === wk) || p.plan?.[a.id]?.weapon === w.id })),
      hp: a.pass ? { now, max: a.pass.hp, ...(isPicked && p.isDrawing && p.forecastLoss ? { after: Math.max(0, now - p.forecastLoss) } : p.plan?.[a.id] ? { after: Math.max(0, now - p.plan[a.id]!.loss) } : {}) } : null,
    };
  });
  const arriving = s.arriving.map((r): AssetView => {
    const item = b.shop?.find(i => i.asset === r.asset.id), left = r.at - s.time;
    return {
      spec: r.asset, state: { kind: 'arriving', inS: left, done: Math.max(0, 1 - left / Math.max(1, item?.delay ?? 1)) }, isPicked: false,
      weapons: r.asset.weapons.map(w => ({ spec: w, rounds: w.rounds, isPicked: false, isSpending: false })), hp: null,
    };
  });
  const route = s.routes[s.sent % s.routes.length], first = route?.pts[0];
  const inPlay = Array.from({ length: s.sent }, (_, n) => n).filter(n => !s.beaten.includes(n)).flatMap(n => {
    const running = s.vehicles.filter(v => v.wave === n && v.hp > 0);
    const lead = running.reduce<typeof running[number] | null>((m, v) => (!m || v.along > m.along ? v : m), null);
    if (!lead) return [];
    const p = vehiclePlace(s, { ...lead, along: Math.max(0, lead.along) });
    return [{ wave: n, at: { x: p.x, y: p.y }, type: lead.type, left: running.length }];
  });
  return {
    assets: [...fleet, ...arriving],
    money: s.money,
    wave: s.sent,
    inPlay,
    next: b.waves && !isLost(s) && first ? { at: { x: first[0], y: first[1] }, inS: s.nextColumn - s.time, mix: waveMix(b.waves, s.sent) } : null,
    shop: (b.shop ?? []).map(i => ({ id: i.id, price: i.price, isAffordable: s.money >= i.price })),
    time: s.time, speed: clock.speed, isPaused: clock.isPaused, isLost: isLost(s),
  };
}
