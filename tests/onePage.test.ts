/**
 * The seams of the one-page game (a video game; src/game/stage.ts): a battle ended on the page leaves nothing
 * listening (the camera's and the orders' listeners, on the shared canvas and on the window, all go with the battle's
 * signal), and the page's balance table starts every battle fresh, never with the last one's mission laid over it.
 *
 * @module
 */
import { afterEach, describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { BALANCE, freshBalance } from '../src/game/pageBalance';
import type { WeaponSpec } from '../src/rules/battle';
import { listenCamera } from '../src/ui/camera';
import { listenOrders, type OrderContext } from '../src/ui/order';

const page = globalThis as { document?: unknown; window?: unknown };
afterEach(() => { delete page.document; delete page.window; });

/** A key event of code `code` (Node's own events: its EventTarget honours a listener's signal, as the browser's). */
const key = (type: string, code: string) => Object.assign(new Event(type), { code });

describe('a battle ended on the page', () => {
  it('stops the camera listening to the keys', () => {
    page.window = new EventTarget();
    const el = Object.assign(new EventTarget(), { clientWidth: 1280, clientHeight: 720, setPointerCapture: () => {} }) as unknown as HTMLElement;
    const v = { at: { x: 0, y: 0 }, az: 0, el: 0.6, dist: 1000 }, scope = new AbortController();
    const input = listenCamera(el, v, undefined, scope.signal);
    (page.window as EventTarget).dispatchEvent(key('keydown', 'KeyW'));
    input.keyPan(0.1);
    expect(v.at.y).toBeGreaterThan(0);
    (page.window as EventTarget).dispatchEvent(key('keyup', 'KeyW'));
    scope.abort();
    const y = v.at.y;
    (page.window as EventTarget).dispatchEvent(key('keydown', 'KeyW'));
    input.keyPan(0.1);
    expect(v.at.y).toBe(y);
  });

  it('gives every listener of the orders the battle\'s signal', () => {
    // (The keys' registry's own listeners live as long as the page: the drag's Escape is bound to it with the battle's
    // signal, src/ui/keymap.ts, whose test drops a listener whose signal aborts.)
    const signals: unknown[] = [], record = (type: string, __: unknown, o?: { signal?: AbortSignal }) => { if (!type.startsWith('key')) signals.push(o?.signal); };
    page.document = { documentElement: { dataset: { style: 'standard' } } };
    page.window = { addEventListener: record };
    const scope = new AbortController();
    listenOrders({ addEventListener: record, setPointerCapture: () => {} } as unknown as HTMLElement, {} as OrderContext, () => balance.assets[0]!.weapon as unknown as WeaponSpec, scope.signal);
    expect(signals.length).toBeGreaterThan(3);
    expect(signals.every(s => s === scope.signal)).toBe(true);
  });
});

describe('the page\'s balance table', () => {
  it('starts each battle from the shipped table, in place', () => {
    const held = BALANCE;
    Object.assign(BALANCE, { spots: [{ id: 'mission' }] });
    BALANCE.column.speed = -1;
    expect(freshBalance(false)).toBe(held);
    expect(BALANCE).toEqual(balance);
  });

  it('lays the look\'s own figures over it on the look\'s page', () => {
    freshBalance(true);
    expect(BALANCE.column).toEqual({ ...balance.column, ...(balance as { look?: { column?: object } }).look?.column });
  });
});
