/**
 * The combined strike (the owner, 2026-11-26: several anti-aircraft at once want several aircraft at once). While Shift
 * is held, each drawing is held instead of sent, and the next ready asset with the same weapon is picked for the next
 * one; every held drawing and the one being drawn are forecast together (src/rules/battle.ts forecastPlan: they share
 * the anti-aircraft's fire). Shift's release sends them all in the same instant, so the same weapons land together;
 * Escape drops the chain; nothing is ordered before the release. The page's state only: the rules take the orders.
 *
 * @module
 */
import { forecastPlan, isReady, orderStrike, type AssetSpec, type Balance, type Battle, type PassForecast, type WeaponSpec } from '../rules/battle';
import type { XY } from '../rules/pattern';

/** A drawing held in the chain: whose, with which weapon, from press to release. */
export interface Held { asset: string; weapon: string; start: XY; end: XY }

/** What the chain needs of the page: the battle, the table, and the pick (which asset and weapon draw next). */
export interface ChainContext {
  battle(): Battle;
  balance: Balance;
  /** The asset and weapon picked now. */
  asset(): AssetSpec;
  weapon(): WeaponSpec;
  /** Picks the fleet's asset `k` with its weapon `j`. */
  pick(k: number, j: number): void;
}

/** The chain of held drawings: hold, release, drop, and the plan's forecast for each (with the drawing in hand). */
export function chainOrders(c: ChainContext) {
  let held: Held[] = [];
  let cache: { key: string; value: (PassForecast | null)[] } = { key: '', value: [] };
  let last: { held: (PassForecast | null)[]; current: PassForecast | null } = { held: [], current: null };
  const specOf = (h: Held) => {
    const a = c.battle().fleet.find(q => q.id === h.asset), w = a?.weapons.find(q => q.id === h.weapon);
    return a && w ? { a, w } : null;
  };
  /** The held drawings that can still be given (their asset still in the fleet), as the rules' orders. */
  const orders = () => held.flatMap(h => { const s = specOf(h); return s ? [{ ...s, start: h.start, end: h.end }] : []; });

  return {
    /** The drawings held, oldest first. */
    held: (): readonly Held[] => held,
    /** Whether asset `id` already has a drawing in the chain. */
    has: (id: string) => held.some(h => h.asset === id),
    /** Holds the drawing from `start` to `end` for the asset picked, then picks the next ready asset that carries the
     * same weapon with rounds left and has no drawing yet (the fleet's order, after the one picked); none left, the pick
     * stays and the cursor shows it not ready. */
    hold(start: XY, end: XY): void {
      const a = c.asset(), w = c.weapon(), fleet = c.battle().fleet;
      held = [...held, { asset: a.id, weapon: w.id, start, end }];
      const from = fleet.findIndex(q => q.id === a.id);
      for (let n = 1; n < fleet.length; n++) {
        const k = (from + n) % fleet.length, q = fleet[k]!, j = q.weapons.findIndex(x => x.id === w.id);
        if (j >= 0 && !held.some(h => h.asset === q.id) && isReady(c.battle(), q, q.weapons[j]!)) { c.pick(k, j); return; }
      }
    },
    /** Sends every held drawing in the same instant, in the order held; returns how many the rules took. */
    release(): number {
      const n = orders().filter(o => orderStrike(c.battle(), o.a, o.w, o.start, o.end)).length;
      held = [];
      last = { held: [], current: null };
      return n;
    },
    /** Drops the chain: nothing is ordered. */
    drop(): void { held = []; last = { held: [], current: null }; },
    /** The plan's forecast at this moment: one for each held drawing (null where its asset is gone), and one for the
     * drawing in hand when given. */
    plan(current?: { start: XY; end: XY }): { held: (PassForecast | null)[]; current: PassForecast | null } {
      const s = c.battle(), specs = held.map(specOf);
      const all = [...held.flatMap((h, k) => { const q = specs[k]; return q ? [{ ...q, start: h.start, end: h.end }] : []; }), ...(current ? [{ a: c.asset(), w: c.weapon(), ...current }] : [])];
      const key = `${s.time} ${all.map(o => `${o.a.id} ${o.w.id} ${o.start.x} ${o.start.y} ${o.end.x} ${o.end.y}`).join(' ')}`;
      if (cache.key !== key) cache = { key, value: forecastPlan(s, c.balance, all) };
      let k = 0;
      last = { held: specs.map(q => (q ? cache.value[k++] ?? null : null)), current: current ? cache.value[k] ?? null : null };
      return last;
    },
    /** The plan as last worked out (with the drawing in hand, while one is drawn). */
    last: () => last,
  };
}
