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
  clock: { readonly isPaused: boolean };
  asset(): AssetSpec;
  frame(): number;
  columns: { release(): void };
  signAt(): { x: number; y: number } | null;
  signal: AbortSignal;
}

/** The orders listened for on `page`'s map, and the last order released (window.__strike.lastOrder). */
export function createOrderPanel(page: OrderPage) {
  const { battle, table, memos, clock, asset, view, columns } = page;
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
    others: () => [...positionsOf(table).map(p => ({ x: p.x, y: p.y })), ...(table.spots ?? []).filter(sp => sp.kind === 'field').map(sp => ({ x: sp.x, y: sp.y })), ...(marksNow().enemy.group ? memos.groupsOf(page.frame()).map(g => g.at) : [])],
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
    target: at => { if (!weapon().guided) return null; const v = guidedTarget(battle, at, weapon()); if (!v) return null; const p = vehiclePlace(battle, v); return { x: p.x, y: p.y }; },
    forecast: (a, z) => {
      // The rules' own forecast (about a millisecond), for the exact drawing at the exact moment: a few metres can decide
      // whether a bomb silences a gun, so nothing is rounded. Worked out again only when either changes.
      const key = `${asset().id} ${weapon().id} ${a.x} ${a.y} ${z.x} ${z.y} ${battle.time}`;
      if (!memos.forecast.holds(key)) {
        const f = forecastPass(battle, table, asset(), weapon(), a, z);
        memos.forecast.keep(key, f ? passView(f, weapon()) : null);
      }
      return memos.forecast.value;
    },
    pending: () => battle.strikes.map(k => { const a = battle.fleet.find(q => q.id === k.asset); return { laid: k.laid, aims: k.aims, inS: k.at - battle.time, name: a ? callsignOf(a) : '', weapon: a?.weapon }; }),
    friendly: (a, z) => {
      const key = `${asset().id} ${a.x} ${a.y} ${z.x} ${z.y} ${battle.time}`;
      if (!memos.friendly.holds(key)) memos.friendly.keep(key, forecastFriendly(battle, table, asset(), weapon(), a, z).map(h => ({ at: h.at, loss: h.loss, isDown: h.isDown })));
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
