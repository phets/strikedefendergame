/**
 * The orders' wiring (a video game): the player's press and drag on the map (src/ui/order.ts listenOrders) given what
 * it asks of the battle: the picked asset's readiness, rounds and callsign, the rules' forecasts (kept by the battle's
 * memos, src/game/battleMemos.ts), the refusals shown at the pointer, and the order itself, which the rules take or
 * refuse (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import { flightAt, flightEnd } from '../rules/air';
import { approachOf, orderStrike } from '../rules/order';
import { forecastFlights, forecastFriendly, forecastPass } from '../rules/forecast';
import { guidedTarget, isReady, picksOf, refusalOf } from '../rules/refusal';
import { positionsOf } from '../rules/spec';
import { vehiclePlace } from '../rules/vehicles';
import type { PassForecast } from '../rules/forecast';
import type { Refusal } from '../rules/refusal';
import type { AssetSpec, Balance, WeaponSpec } from '../rules/spec';
import type { Battle } from '../rules/state';
import { listenOrders, PATH_STEP_M, type OrderContext, type PassView } from '../ui/order';
import type { RefusedWhy } from '../ui/orderMarks';
import { marksNow } from '../ui/marks';
import type { View } from '../render/view';
import { guidedSidesOf } from './aimView';
import type { BattleMemos } from './battleMemos';
import { readiness } from './hudModel';
import { emitStrike } from '../contract/events';

/** The refusals the order's refusal mark shows at the pointer (or at the covered or smoked vehicle): the rest have their
 * own cue (the cursor ring's rearm arc; the drop's roofless teams; the result). */
const SHOWN_REFUSALS: readonly Refusal[] = ['covered', 'inSmoke', 'noTarget', 'noMoney', 'noRounds'];

/** An asset's callsign as a mark writes it: an aircraft's whole name, a battery's first word. */
export const callsignOf = (a: AssetSpec): string => (a.pass ? a.name : a.name.split(' ')[0]!);

/** A pass's forecast as the order draws it (src/ui/order.ts PassView), for weapon `w`. */
export function passView(f: PassForecast, w: WeaponSpec): PassView {
  const fl = f.flight, n = Math.ceil((fl.speed * (fl.endAt - fl.t0)) / PATH_STEP_M);
  const path = Array.from({ length: n + 1 }, (_, k) => flightAt(fl, fl.t0 + Math.min(k * PATH_STEP_M, fl.speed * (fl.endAt - fl.t0)) / fl.speed));
  return { from: fl.from, to: flightEnd(fl), heading: fl.heading, path, hot: f.hot, loss: f.loss, lossBy: f.lossBy, isDown: f.isDown, impactIn: f.impactAt - f.flight.t0, ...(w.guided ? { launch: flightAt(f.flight, f.flight.releaseAt) } : {}) };
}

/** How often a forecast is worked out again for the same drawing while the clock runs, s of battle time (the lead,
 * 2026-12-08: a quarter second old is lost in the pass's own spread). */
export const FORECAST_EVERY_S = 0.25;

/** When a forecast is due again (the strike video game, 2026-12-08: the pass's forecast steps a copy of the battle to
 * the pass's end, 6 ms a frame on the 3070 with 20 vehicles on the map, and was worked out again every frame while
 * the clock ran): `due(drawing)` is true for a new drawing (its asset, weapon and points), at once when the clock
 * pauses, runs again or changes speed, when the battle's time goes back (a new battle), and while it runs every
 * FORECAST_EVERY_S s of battle time (at the first step at or past it: the time is a sum of steps); paused, the time
 * stands still and the forecast is exact. */
export function forecastCadence(clock: () => { time: number; isPaused: boolean; speed: number }) {
  let was: { drawing: string; time: number; isPaused: boolean; speed: number } | null = null;
  return {
    due(drawing: string): boolean {
      const c = clock(), now = { drawing, time: c.time, isPaused: c.isPaused, speed: c.speed };
      const isDue = !was || was.drawing !== drawing || was.isPaused !== now.isPaused || was.speed !== now.speed || now.time < was.time
        || (now.isPaused ? now.time !== was.time : now.time - was.time >= FORECAST_EVERY_S - 1e-6);
      if (isDue) was = now;
      return isDue;
    },
  };
}

/** What the orders are wired to: the battle laid over `table`, its memos and clock, the map's ground and view, the
 * picked asset, the frame's number (for the enemy's groups), the columns' marks (let go at an order) and where the
 * pass's "!" stands on the screen (kept clear). */
interface OrderPage {
  canvas: HTMLElement;
  ground: Pick<OrderContext, 'project' | 'heightAt' | 'view'>;
  view: Pick<View, 'groundAt' | 'metresPerPx'>;
  battle: Battle;
  table: Balance;
  memos: BattleMemos;
  clock: { readonly isPaused: boolean; readonly speed: number };
  asset(): AssetSpec;
  frame(): number;
  columns: { release(): void };
  signAt(): { x: number; y: number } | null;
  signal: AbortSignal;
}

/** The orders listened for on `page`'s map, and the last order released (window.__strike.lastOrder). */
export function createOrderPanel(page: OrderPage) {
  const { battle, table, memos, clock, asset, view, columns } = page;
  // (The pass's and the friendly fire's forecasts, each worked out again on its cadence: forecastCadence.)
  const now = () => ({ time: battle.time, isPaused: clock.isPaused, speed: clock.speed }), passDue = forecastCadence(now), friendlyDue = forecastCadence(now);
  /** The picked asset's one weapon. */
  const weapon = () => asset().weapon;
  /** The last order released: whether the rules took it, whether the asset was ready and the money then, its asset,
   * line and game time. */
  let lastOrder: unknown = null;
  const orders = listenOrders(page.canvas, {
    ...page.ground, groundAt: (x, y) => view.groundAt(x, y), metresPerPx: p => view.metresPerPx(p),
    readiness: () => readiness(battle, asset()),
    readyIn: () => Math.max(0, (battle.readyAt[asset().id] ?? 0) - battle.time),
    rounds: () => battle.rounds[asset().id]?.[weapon().id] ?? 0,
    callsign: () => callsignOf(asset()),
    others: () => [...(table.front ? [] : positionsOf(table)).map(p => ({ x: p.x, y: p.y })), ...(table.spots ?? []).filter(sp => sp.kind === 'field').map(sp => ({ x: sp.x, y: sp.y })), ...(marksNow().enemy.group ? memos.groupsOf(page.frame()).map(g => g.at) : [])],
    approach: () => approachOf(asset()), order: (a, z, more) => {
      const ready = isReady(battle, asset(), weapon()), money = battle.money;
      const ok = orderStrike(battle, asset(), weapon(), a, z, more ?? []);
      lastOrder = { ok, ready, money, asset: asset().id, start: a, end: z, time: battle.time };
      // (Every refused press sounds the refusal, the owner's "silent refusals are bugs": src/rules/refusal.ts refusalOf.)
      if (!ok && ready && refusalOf(battle, asset(), weapon(), a)) emitStrike('strike:refused');
      columns.release();
    },
    // (A call that picks several vehicles, the VIPER's and the WEASEL's nodes: the page collects that many presses.)
    picks: () => picksOf(battle, asset(), weapon()),
    crowdPx: () => { const p = page.signAt(); return p ? [p] : []; },
    // (The vehicle under forest that refuses a call pressed at the pointer, one that picks a vehicle: src/rules/cover.ts.)
    hidden: at => {
      const r = refusalOf(battle, asset(), weapon(), at), w = weapon();
      if (!r || !SHOWN_REFUSALS.includes(r.why)) return null;
      // (None of its class: the missing class's picture, the SA-9 for a weapon that takes only anti-aircraft.)
      return { at: r.at ?? at, why: r.why as RefusedWhy, ...(r.why === 'noTarget' ? { of: w.guided?.only === 'aa' ? 'sa9' : 't72' } : {}) };
    },
    // (The vehicle the call aimed would take, lit by where its missile would hit it: src/game/aimView.ts guidedSidesOf.)
    hitOn: at => { const aim = orders.aim(), t = aim?.target; return t && Math.hypot(t.x - at.x, t.y - at.y) < 1 ? guidedSidesOf(aim, battle, weapon())?.values().next().value ?? null : null; },
    target: at => { if (!weapon().guided) return null; const v = guidedTarget(battle, at, weapon()); if (!v) return null; const p = vehiclePlace(battle, v); return { x: p.x, y: p.y }; },
    forecast: (a, z) => {
      // The rules' own forecast for the exact drawing: a few metres can decide whether a bomb silences a gun, so the
      // drawing is never rounded. It steps a copy of the battle to the pass's end (6 ms on the 3070 with 20 vehicles on
      // the map), so while the clock runs it is worked out again every FORECAST_EVERY_S s of battle time, and at once for
      // a new drawing, a pause or a new speed (forecastCadence); paused, it is the exact moment's.
      const key = `${asset().id} ${weapon().id} ${a.x} ${a.y} ${z.x} ${z.y}`;
      if (passDue.due(key) || !memos.forecast.holds(key)) {
        const f = forecastPass(battle, table, asset(), weapon(), a, z);
        memos.forecast.keep(key, f ? passView(f, weapon()) : null);
      }
      return memos.forecast.value;
    },
    pending: () => battle.strikes.map(k => { const a = battle.fleet.find(q => q.id === k.asset); return { laid: k.laid, aims: k.aims, inS: k.at - battle.time, name: a ? callsignOf(a) : '', weapon: a?.weapon }; }),
    friendly: (a, z) => {
      // (On the pass's cadence: it steps two copies of the battle until the order's hits land.)
      const key = `${asset().id} ${a.x} ${a.y} ${z.x} ${z.y}`;
      if (friendlyDue.due(key) || !memos.friendly.holds(key)) memos.friendly.keep(key, forecastFriendly(battle, table, asset(), weapon(), a, z).map(h => ({ at: h.at, loss: h.loss, isDown: h.isDown })));
      return memos.friendly.value;
    },
    inFlight: () => {
      // While paused only: the time stands still, so the forecast is worked out once for the orders given so far.
      if (!clock.isPaused) return [];
      const key = `${battle.time} ${battle.flights.map(f => f.id).join(' ')}`;
      if (!memos.flights.holds(key)) memos.flights.keep(key, forecastFlights(battle, table).flatMap(f => { const a = battle.fleet.find(q => q.id === f.flight.asset); return a ? [passView(f, a.weapon)] : []; }));
      return memos.flights.value;
    },
  }, weapon, page.signal);
  return { orders, lastOrder: () => lastOrder };
}
