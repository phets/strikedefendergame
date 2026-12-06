/**
 * The pointer half of ordering a call (a video game's input, src/ui/orderInput.ts, split out of src/ui/order.ts): the
 * state it keeps for the marks and the aim, read straight off it. A press pins the start, a short move stays a click
 * (its end ahead along the screen), a longer one drags to the pointer; a call that picks several holds its picks; a
 * press while not ready is refused and remembered.
 *
 * @module
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { OrderContext } from '../src/ui/order';
import { listenOrderInput } from '../src/ui/orderInput';

const page = globalThis as { window?: unknown; performance?: Performance };
afterEach(() => { delete page.window; });

/** The input on a fake picture over a flat ground (2 px a metre, the middle of a 1280 × 720 screen at 0,0). */
function rig(over: Partial<OrderContext> = {}) {
  const on: Record<string, (e: unknown) => void> = {}, onWindow: Record<string, (e: unknown) => void> = {}, ordered: unknown[][] = [], refused: string[] = [];
  const el = { addEventListener: (type: string, f: (e: unknown) => void) => { on[type] = f; }, setPointerCapture: () => {} };
  // (A key's listener here is the keys' registry's first half, src/ui/keymap.ts, which offers Escape to the drag.)
  page.window = { addEventListener: (type: string, f: (e: unknown) => void, o?: { capture?: boolean }) => { if (!type.startsWith('key') || o?.capture) onWindow[type] ??= f; }, dispatchEvent: (e: Event) => { refused.push(e.type); return true; } };
  const c = {
    project: (p: { x: number; y: number }) => ({ x: 640 + 2 * p.x, y: 360 - 2 * p.y, isVisible: true }), heightAt: () => 0,
    groundAt: (px: number, py: number) => ({ x: (px - 640) / 2, y: (360 - py) / 2, z: 0 }), readiness: () => 1, approach: () => 0,
    order: (...a: unknown[]) => { ordered.push(a); }, target: () => null,
    ...over,
  } as unknown as OrderContext;
  return { input: listenOrderInput(el as unknown as HTMLElement, c), on, onWindow, ordered, refused };
}
const ev = (o: object) => ({ preventDefault() {}, stopImmediatePropagation() {}, pointerId: 1, ...o });

describe('the order\'s input', () => {
  it('follows the pointer, its preview ahead to the right along the screen', () => {
    const { input, on } = rig();
    expect(input.cursor).toBeNull();
    expect(input.endNow()).toBeNull();
    on.pointermove!(ev({ button: -1, buttons: 0, clientX: 700, clientY: 300 }));
    expect(input.cursor).toEqual({ x: 30, y: 30 });
    expect(input.start).toBeNull();
    const end = input.endNow()!;
    // (10 m ahead, east: to the right along this screen.)
    expect(end.x).toBeCloseTo(40, 9);
    expect(end.y).toBeCloseTo(30, 9);
    on.pointerleave!(ev({}));
    expect(input.cursor).toBeNull();
  });

  it('pins the press, stays a click within 6 px, drags beyond, and orders on the release', () => {
    const { input, on, ordered } = rig();
    on.pointerdown!(ev({ button: 0, buttons: 1, clientX: 600, clientY: 360 }));
    expect(input.start).toEqual({ x: -20, y: 0 });
    on.pointermove!(ev({ button: -1, buttons: 1, clientX: 604, clientY: 360 }));
    expect(input.endNow()!.x).toBeCloseTo(-10, 9);
    on.pointermove!(ev({ button: -1, buttons: 1, clientX: 640, clientY: 340 }));
    expect(input.endNow()).toEqual({ x: 0, y: 10 });
    on.pointerup!(ev({ button: 0, buttons: 0, clientX: 640, clientY: 340 }));
    expect(ordered).toEqual([[{ x: -20, y: 0 }, { x: 0, y: 10 }]]);
    expect(input.start).toBeNull();
  });

  it('holds the picks of a call that picks several, and orders them all on the last', () => {
    const { input, on, ordered } = rig({ picks: () => 2, target: (at: { x: number; y: number }) => at });
    on.pointerdown!(ev({ button: 0, buttons: 1, clientX: 600, clientY: 360 }));
    on.pointerup!(ev({ button: 0, buttons: 0, clientX: 600, clientY: 360 }));
    expect(input.picked).toEqual([{ x: -20, y: 0 }]);
    expect(ordered).toEqual([]);
    on.pointerdown!(ev({ button: 0, buttons: 1, clientX: 680, clientY: 360 }));
    on.pointerup!(ev({ button: 0, buttons: 0, clientX: 680, clientY: 360 }));
    expect(ordered).toHaveLength(1);
    expect(ordered[0]![0]).toEqual({ x: -20, y: 0 });
    expect(ordered[0]![2]).toEqual([{ x: 20, y: 0 }]);
    expect(input.picked).toEqual([]);
  });

  it('refuses a press while not ready, remembering where, and starts nothing', () => {
    const { input, on, refused } = rig({ readiness: () => 0.4 });
    on.pointerdown!(ev({ button: 0, buttons: 1, clientX: 600, clientY: 360 }));
    expect(input.start).toBeNull();
    expect(input.refusedFlash?.at).toEqual({ x: -20, y: 0 });
    expect(refused).toEqual(['strike:refused']);
  });

  it('lets Escape pass on when nothing is drawn, and takes it when a call is', () => {
    const { input, on, onWindow } = rig();
    let stopped = 0;
    const esc = () => ({ code: 'Escape', preventDefault() {}, stopImmediatePropagation() { stopped++; } });
    onWindow.keydown!(esc());
    expect(stopped).toBe(0);
    on.pointerdown!(ev({ button: 0, buttons: 1, clientX: 600, clientY: 360 }));
    onWindow.keydown!(esc());
    expect(stopped).toBe(1);
    expect(input.start).toBeNull();
  });
});
