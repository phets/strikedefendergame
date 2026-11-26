import { afterEach, describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { WeaponSpec } from '../src/rules/battle';
import { appear, asksLowGfx, MARKS, marksDefs, marksGroup, marksNow, mix, stroke } from '../src/ui/marks';
import { listenOrders, type OrderContext } from '../src/ui/order';
import { positionSvg } from '../src/ui/position';
import { spotsSvg } from '../src/ui/spots';
import { STYLES } from '../src/ui/style';
import { threatSvg } from '../src/ui/threat';

// A video game's interface: the marks drawn over the 3D scene take their whole look from one table a style
// (src/ui/marks.ts). The page is stood in for by a root element with the style's name.
const page = globalThis as { document?: unknown; window?: unknown };
const wear = (style: string, lowGfx = false) => { page.document = { documentElement: { dataset: { style, ...(lowGfx ? { lowgfx: '' } : {}) } } }; };
afterEach(() => { delete page.document; delete page.window; });

/** Every value's path in a table, with its type (`call.rgb: string`). */
const shape = (o: object, at = ''): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? shape(v, `${at}${k}.`) : [`${at}${k}: ${typeof v}`])).sort();

// A camera straight overhead: a metre is two pixels, the screen 1280 × 720.
const ground = { project: (p: { x: number; y: number }) => ({ x: 640 + 2 * p.x, y: 360 - 2 * p.y, isVisible: true }), heightAt: () => 0, view: () => ({ w: 1280, h: 720 }), az: () => 0 };

describe('the marks over the scene', () => {
  it('have a table for every style, with every value the first style has', () => {
    for (const name of Object.keys(STYLES)) expect(MARKS[name], name).toBeDefined();
    const first = shape(MARKS.kit!);
    expect(first.length).toBeGreaterThan(60);
    for (const [name, table] of Object.entries(MARKS)) {
      expect(shape(table), name).toEqual(first);
      for (const v of Object.values(table).flatMap(g => (typeof g === 'object' ? Object.values(g) : [g]))) expect(v === '' || v === 0 || v === false || !!v, name).toBe(true);
    }
  });
  it('keep the look they had as the kit’s and the glass’s values', () => {
    expect(MARKS.glass).toEqual(MARKS.kit);
    expect(MARKS.kit).toMatchObject({ casing: 0, glow: 0, appearMs: 0, call: { rgb: '255,210,74', shape: 'plain' }, position: { shape: 'disc', overWorld: false }, enemy: { group: false } });
  });
  it('are the style’s in use, and the first style’s for a name without a table', () => {
    wear('console');
    expect(marksNow()).toBe(MARKS.console);
    wear('chrome');
    expect(marksNow()).toBe(MARKS.kit);
  });
  it('lay every console stroke on a dark under-stroke 1.5 px wider each side, and the kit’s on none', () => {
    const paint = { rgb: '109,255,166', width: 2 };
    expect(stroke(MARKS.kit!, 'path d="M0,0L9,9"', paint)).toBe('<path d="M0,0L9,9" fill="none" stroke="rgba(109,255,166,1.00)" stroke-width="2"/>');
    const cased = stroke(MARKS.console!, 'path d="M0,0L9,9"', paint);
    expect(cased.startsWith('<path d="M0,0L9,9" fill="none" stroke="rgba(0,0,0,0.60)" stroke-width="5"')).toBe(true);
    expect(cased.match(/<path /g)).toHaveLength(2);
  });
  it('glow through one filter, left out on low graphics', () => {
    wear('console');
    expect(marksDefs().match(/<filter /g)).toHaveLength(1);
    expect(marksDefs().match(/feGaussianBlur/g)).toHaveLength(1);
    expect(marksGroup('<path/>')).toBe('<g filter="url(#marks-glow)"><path/></g>');
    wear('console', true);
    expect(marksDefs()).not.toContain('<filter');
    expect(marksGroup('<path/>')).toBe('<path/>');
    wear('kit');
    expect(marksDefs() + marksGroup('<path/>')).toBe('<path/>');
    expect([asksLowGfx('?lowgfx=1'), asksLowGfx('?rung=5'), asksLowGfx('?rung=0'), asksLowGfx('?mission=free')]).toEqual([true, true, false, false]);
  });
  it('appear over 120 to 250 ms in the console, at once in the kit', () => {
    const ms = MARKS.console!.appearMs;
    expect(ms).toBeGreaterThanOrEqual(120);
    expect(ms).toBeLessThanOrEqual(250);
    expect(appear(MARKS.console!, 'test mark', 1000)).toBe(0);
    const half = appear(MARKS.console!, 'test mark', 1000 + ms / 2);
    expect(half).toBeGreaterThan(0.5);
    expect(half).toBeLessThan(1);
    expect(appear(MARKS.console!, 'test mark', 1000 + ms)).toBe(1);
    // Gone for a while, it appears again.
    expect(appear(MARKS.console!, 'test mark', 5000)).toBe(0);
    expect(appear(MARKS.kit!, 'test mark', 0)).toBe(1);
    expect(mix('0,0,0', '100,200,50', 0.5)).toBe('50,100,25');
  });
  it('draw every mark in every style, the spot’s press the same square in each', () => {
    const drawn: Record<string, string> = {};
    for (const style of Object.keys(MARKS)) {
      wear(style);
      const position = positionSvg(ground, { x: 0, y: 0, radius: 60, hold: 0.6, inside: 2, time: 3 }) + positionSvg(ground, { x: 0, y: 0, radius: 60, hold: 0, inside: 0, time: 3 }) + positionSvg(ground, { x: 9000, y: 0, radius: 60, hold: 0.5, inside: 0, time: 3 });
      const spots = spotsSvg(ground, [{ id: 's1', at: { x: 50, y: 50 }, isPicked: false, unit: null }, { id: 's2', at: { x: 80, y: 50 }, isPicked: true, unit: null }, { id: 's3', at: { x: 110, y: 50 }, isPicked: false, unit: { health: 0.4, inS: 12 } }, { id: 's4', at: { x: 140, y: 50 }, isPicked: false, unit: { health: 0.4, inS: 0 } }]);
      const threat = threatSvg(ground, { aa: [{ at: { x: -50, y: 20 }, aa: { kind: 'gun', range: 80, ceiling: 500 } as never }], tracers: [], missiles: [], smoke: [], drawingHeight: 100, time: 3, planes: [{ x: 9000, y: 0, z: 300 }], view: ground.view(), outgoing: [],
        groups: [{ id: '0 0', at: { x: -100, y: -50 }, along: { x: 0, y: 1 }, half: 40, count: 4, ahead: Array.from({ length: 14 }, (_, k) => ({ x: -100, y: 20 + 12 * k })) }] });
      drawn[style] = position + spots + threat + callSvg();
      expect(drawn[style], style).not.toMatch(/undefined|NaN|null/);
      // The press on an empty spot: the same 22 px square in every style.
      expect(spots.match(/data-spot="s1">.*?<rect x="729\.0" y="249\.0" width="22" height="22"/)).not.toBeNull();
    }
    expect(drawn.glass).toBe(drawn.kit);
    expect(drawn.console).not.toBe(drawn.kit);
    // The console's own: the group's count, the call's letters and its countdown in seconds; no sentence anywhere.
    expect(drawn.console).toContain('>4</text>');
    expect(drawn.console).toContain('>A</text>');
    expect(drawn.console).toContain('>HOG 11</text>');
    expect(drawn.kit).toContain('>0:05</text>');
    for (const text of drawn.console!.match(/>[^<>]+<\/text>/g) ?? []) expect(text.slice(1, -7).trim().split(/\s+/).length, text).toBeLessThanOrEqual(2);
  });
});

/** A call being drawn (a strafe, press and drag) over one of our units, with a pass under fire, and one ordered. */
function callSvg(): string {
  const listeners: Record<string, (e: unknown) => void> = {};
  const el = { addEventListener: (type: string, f: (e: unknown) => void) => { listeners[type] = f; }, setPointerCapture: () => {} };
  page.window = { addEventListener: () => {} };
  const weapon = balance.assets[0]!.weapon as unknown as WeaponSpec;
  const pass = { from: { x: -300, y: 0 }, to: { x: 300, y: 0 }, heading: Math.PI / 2, path: Array.from({ length: 31 }, (_, k) => ({ x: -300 + 20 * k, y: 0 })), hot: [{ from: 100, to: 200, by: [{ id: 'v1', at: { x: -150, y: 60 } }] }], loss: 30, isDown: false, impactIn: 5 };
  const context: OrderContext = {
    ...ground, groundAt: (px, py) => ({ x: (px - 640) / 2, y: (360 - py) / 2, z: 0 }), metresPerPx: () => 0.5, readiness: () => 1, readyIn: () => 0, approach: () => 0, order: () => {}, target: () => null,
    vehiclesIn: () => [{ now: { x: 0, y: 0 }, then: { x: 30, y: 0 } }], forecast: () => pass, friendly: () => [{ at: { x: 60, y: 10 }, loss: 20, isDown: true }], rounds: () => 2, callsign: () => 'HOG 11',
    pending: () => [{ laid: { start: { x: -200, y: -100 }, heading: 1, length: 200, isAtMax: false }, aims: [{ x: -190, y: -95 }], inS: 3.2, name: 'HOG 11' }], inFlight: () => [pass],
  };
  const orders = listenOrders(el as unknown as HTMLElement, context, () => weapon);
  listeners.pointermove!({ clientX: 500, clientY: 300 });
  const cursor = orders.draw();
  listeners.pointerdown!({ button: 0, clientX: 500, clientY: 300, pointerId: 1 });
  listeners.pointermove!({ clientX: 900, clientY: 300 });
  expect(orders.isDrawing()).toBe(true);
  return cursor + orders.draw();
}
