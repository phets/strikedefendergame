/**
 * A call being drawn is cancelled by a right press or Escape (a video game's input, src/ui/order.ts), whichever way
 * the browser sends the right press: alone it comes as `pointerdown`, but pressed while the left is held (a chorded
 * press) the Pointer Events standard sends it as a `pointermove` with `button` 2 and the right's bit in `buttons`.
 * Cancelled, the left's release orders nothing. The same in every style.
 *
 * @module
 */
import { afterEach, describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { WeaponSpec } from '../src/rules/battle';
import { KEYMAP } from '../src/ui/keymap';
import { listenOrders, type OrderContext } from '../src/ui/order';
import { STYLES } from '../src/ui/style';

const page = globalThis as { document?: unknown; window?: unknown };
afterEach(() => { delete page.document; delete page.window; });

/** A page in style `style` with the orders listening: the listeners on the picture and on the window, and the calls
 * ordered. */
function rig(style: string) {
  page.document = { documentElement: { dataset: { style } } };
  const on: Record<string, (e: unknown) => void> = {}, onWindow: Record<string, (e: unknown) => void> = {}, ordered: unknown[] = [];
  const el = { addEventListener: (type: string, f: (e: unknown) => void) => { on[type] = f; }, setPointerCapture: () => {} };
  // (A key's listener here is the keys' registry's first half, src/ui/keymap.ts, which offers Escape to the drag.)
  page.window = { addEventListener: (type: string, f: (e: unknown) => void, o?: { capture?: boolean }) => { if (!type.startsWith('key') || o?.capture) onWindow[type] ??= f; } };
  const context = {
    project: (p: { x: number; y: number }) => ({ x: 640 + 2 * p.x, y: 360 - 2 * p.y, isVisible: true }), heightAt: () => 0, view: () => ({ w: 1280, h: 720 }), az: () => 0,
    groundAt: (px: number, py: number) => ({ x: (px - 640) / 2, y: (360 - py) / 2, z: 0 }), metresPerPx: () => 0.5, readiness: () => 1, readyIn: () => 0, approach: () => 0,
    order: (a: unknown, b: unknown) => { ordered.push([a, b]); }, target: () => null, vehiclesIn: () => [], forecast: () => null, friendly: () => [], rounds: () => 2,
    callsign: () => 'HOG 11', others: () => [], pending: () => [], inFlight: () => [],
  } as unknown as OrderContext;
  const orders = listenOrders(el as unknown as HTMLElement, context, () => balance.assets[0]!.weapon as unknown as WeaponSpec);
  return { on, onWindow, orders, ordered };
}

/** Events with nothing to stop. */
const ev = (o: object) => ({ preventDefault() {}, stopImmediatePropagation() {}, pointerId: 1, ...o });

describe('a call being drawn', () => {
  for (const style of Object.keys(STYLES)) {
    it(`is cancelled by a right press while the left is held, sent as a move (${style})`, () => {
      const { on, orders, ordered } = rig(style);
      on.pointerdown!(ev({ button: 0, buttons: 1, clientX: 500, clientY: 300 }));
      on.pointermove!(ev({ button: -1, buttons: 1, clientX: 700, clientY: 300 }));
      expect(orders.isDrawing()).toBe(true);
      // The right pressed with the left still down: a move, button 2, buttons 1 | 2.
      on.pointermove!(ev({ button: 2, buttons: 3, clientX: 700, clientY: 300 }));
      expect(orders.isDrawing()).toBe(false);
      on.pointerup!(ev({ button: 0, buttons: 2, clientX: 700, clientY: 300 }));
      expect(ordered).toEqual([]);
    });
  }

  it('is cancelled by a right press sent as a press, and by Escape; a drag let go orders', () => {
    const a = rig('kit');
    a.on.pointerdown!(ev({ button: 0, buttons: 1, clientX: 500, clientY: 300 }));
    a.on.pointerdown!(ev({ button: 2, buttons: 3, clientX: 600, clientY: 300 }));
    a.on.pointerup!(ev({ button: 0, buttons: 0, clientX: 600, clientY: 300 }));
    expect(a.ordered).toEqual([]);
    const b = rig('kit');
    b.on.pointerdown!(ev({ button: 0, buttons: 1, clientX: 500, clientY: 300 }));
    b.onWindow.keydown!(ev({ code: 'Escape' }));
    b.on.pointerup!(ev({ button: 0, buttons: 0, clientX: 600, clientY: 300 }));
    expect(b.ordered).toEqual([]);
    const c = rig('kit');
    c.on.pointerdown!(ev({ button: 0, buttons: 1, clientX: 500, clientY: 300 }));
    c.on.pointermove!(ev({ button: -1, buttons: 1, clientX: 600, clientY: 300 }));
    c.on.pointerup!(ev({ button: 0, buttons: 0, clientX: 600, clientY: 300 }));
    expect(c.ordered).toHaveLength(1);
  });

  it('takes Escape only while drawing, before the pause panel sees it', () => {
    const r = rig('kit');
    let isStopped = false;
    const escape = () => ({ code: 'Escape', preventDefault() {}, stopImmediatePropagation() { isStopped = true; } });
    // No drag: Escape passes on (the pause panel opens).
    r.onWindow.keydown!(escape());
    expect(isStopped).toBe(false);
    // During a drag: cancelled and stopped, so the pause panel never opens.
    r.on.pointerdown!(ev({ button: 0, buttons: 1, clientX: 500, clientY: 300 }));
    r.onWindow.keydown!(escape());
    expect(isStopped).toBe(true);
    expect(r.orders.isDrawing()).toBe(false);
    r.on.pointerup!(ev({ button: 0, buttons: 0, clientX: 600, clientY: 300 }));
    expect(r.ordered).toEqual([]);
  });

  it('hears Escape in the first half of the keys, as the pause panel does, and before it', () => {
    const ids = KEYMAP.map(r => r.id as string), drag = KEYMAP.find(r => r.id === 'orderDrag')!;
    expect(drag.phase).toBe('first');
    expect(ids.indexOf('orderDrag')).toBeLessThan(ids.indexOf('pause'));
    page.document = { documentElement: { dataset: { style: 'kit' } } };
    const options: unknown[] = [];
    page.window = { addEventListener: (type: string, _f: unknown, o: unknown) => { if (type === 'keydown') options.push(o); } };
    const el = { addEventListener: () => {}, setPointerCapture: () => {} };
    listenOrders(el as unknown as HTMLElement, {} as OrderContext, () => balance.assets[0]!.weapon as unknown as WeaponSpec);
    expect(options).toContainEqual({ capture: true });
  });
});
