/**
 * Aiming a fixed footprint (a video game's input, src/ui/order.ts; the owner's option A, 2026-12-01): before a press
 * the footprint follows the pointer, its start under it, running to the right along the screen; the press pins the
 * start, a drag turns it about the start without stretching it, and a click orders it as shown. The screen here is
 * turned against the map (its right is the map's north) and the asset's approach points south, so a heading taken
 * from either would show.
 *
 * @module
 */
import { afterEach, describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { WeaponSpec } from '../src/rules/spec';
import { patternSizeOf } from '../src/rules/pattern';
import { listenOrders, type OrderContext } from '../src/ui/order';

const page = globalThis as { document?: unknown; window?: unknown };
afterEach(() => { delete page.document; delete page.window; });

const HOG = balance.assets.find(a => a.id === 'hog')!.weapon as unknown as WeaponSpec;

/** A page whose screen's right is the map's north (2 px a metre), with the orders listening and the calls ordered. */
function rig() {
  page.document = { documentElement: { dataset: { style: 'kit' } } };
  const on: Record<string, (e: unknown) => void> = {}, ordered: { x: number; y: number }[][] = [];
  const el = { addEventListener: (type: string, f: (e: unknown) => void) => { on[type] = f; }, setPointerCapture: () => {} };
  page.window = { addEventListener: () => {} };
  const context = {
    project: (p: { x: number; y: number }) => ({ x: 640 + 2 * p.y, y: 360 + 2 * p.x, isVisible: true }), heightAt: () => 0, view: () => ({ w: 1280, h: 720 }),
    groundAt: (px: number, py: number) => ({ x: (py - 360) / 2, y: (px - 640) / 2, z: 0 }), metresPerPx: () => 0.5, readiness: () => 1, readyIn: () => 0, approach: () => Math.PI,
    order: (a: { x: number; y: number }, b: { x: number; y: number }) => { ordered.push([a, b]); }, target: () => null, forecast: () => null, friendly: () => [], rounds: () => 2,
    callsign: () => 'HOG 11', others: () => [], pending: () => [], inFlight: () => [],
  } as unknown as OrderContext;
  return { on, ordered, orders: listenOrders(el as unknown as HTMLElement, context, () => HOG) };
}

const ev = (o: object) => ({ preventDefault() {}, stopImmediatePropagation() {}, pointerId: 1, button: -1, buttons: 0, ...o });
const north = 0, east = Math.PI / 2;

describe('aiming a fixed footprint', () => {
  it('previews it under the pointer before any press, its start there, along the screen to the right', () => {
    const { on, orders } = rig();
    on.pointermove!(ev({ clientX: 700, clientY: 300 }));
    const aim = orders.aim()!;
    expect(aim.laid.start).toEqual({ x: -30, y: 30 });
    expect(aim.laid.heading).toBeCloseTo(north, 9);
    expect(aim.laid.length).toBe(patternSizeOf(HOG.pattern));
  });

  it('orders a click as previewed, even if the pointer shook a little', () => {
    const { on, ordered } = rig();
    on.pointermove!(ev({ clientX: 700, clientY: 300 }));
    on.pointerdown!(ev({ button: 0, buttons: 1, clientX: 700, clientY: 300 }));
    on.pointermove!(ev({ buttons: 1, clientX: 703, clientY: 302 }));
    on.pointerup!(ev({ button: 0, clientX: 703, clientY: 302 }));
    const [[a, b]] = ordered as [[{ x: number; y: number }, { x: number; y: number }]];
    expect(a).toEqual({ x: -30, y: 30 });
    expect(Math.atan2(b.x - a.x, b.y - a.y)).toBeCloseTo(north, 9);
  });

  it('turns it about the pinned start with the drag, never stretching it', () => {
    const { on, orders, ordered } = rig();
    on.pointerdown!(ev({ button: 0, buttons: 1, clientX: 700, clientY: 300 }));
    for (const dy of [40, 400]) {
      on.pointermove!(ev({ buttons: 1, clientX: 700, clientY: 300 + dy }));
      const aim = orders.aim()!;
      expect(aim.laid.start).toEqual({ x: -30, y: 30 });
      expect(aim.laid.heading).toBeCloseTo(east, 9);
      expect(aim.laid.length).toBe(patternSizeOf(HOG.pattern));
    }
    on.pointerup!(ev({ button: 0, clientX: 700, clientY: 700 }));
    expect(ordered[0]).toEqual([{ x: -30, y: 30 }, { x: 170, y: 30 }]);
  });
});
