/**
 * The video game's tests: the marks over the scene (src/ui/marks.ts).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { WeaponSpec } from '../src/rules/spec';
import { appearedShare, faintAlpha, MARKS, marksDefs, marksGroup, marksNow, mixRgb, strokeShape, tintRgba, wantsGlow } from '../src/ui/marks';
import { listenOrders, type OrderContext } from '../src/ui/order';
import { positionSvg } from '../src/ui/position';
import { STYLES } from '../src/ui/style';
import { PHOSPHOR } from '../src/ui/styles/console';
import { GEL_OURS_INK } from '../src/render/marks/projector';
import { threatSvg } from '../src/ui/threat';
import { markRecorder, middleOf, numbersOf, settled, type Drawn } from './support/markRecorder';

/** Ours in the console's marks (src/ui/styles/console.ts OURS: the projector's gel, lifted). */
const oursInk = (): string => MARKS.console!.position.calm;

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
    expect(strokeShape(MARKS.kit!, 'path d="M0,0L9,9"', paint)).toBe('<path d="M0,0L9,9" fill="none" stroke="rgba(109,255,166,1.00)" stroke-width="2"/>');
    const cased = strokeShape(MARKS.console!, 'path d="M0,0L9,9"', paint);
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
  });
  it('glow only where the address asks for it or the look’s rung is a strong machine’s; not known, no glow', () => {
    expect([wantsGlow('?glow=1', undefined), wantsGlow('?glow=1', 5), wantsGlow('', 0), wantsGlow('?mission=free', 2)]).toEqual([true, true, true, true]);
    expect([wantsGlow('', undefined), wantsGlow('?mission=free', 3), wantsGlow('', 5), wantsGlow('?glow=0', 0), wantsGlow('', Number.NaN)]).toEqual([false, false, false, false, false]);
  });
  it('wear the console HUD’s own green, amber and red', () => {
    const sheet = readFileSync('src/ui/styles/console.css', 'utf8');
    const token = (name: string) => { const hex = sheet.match(new RegExp(`--con-${name}:\\s*#([0-9a-f]{6})`))![1]!; return [0, 2, 4].map(k => parseInt(hex.slice(k, k + 2), 16)).join(','); };
    expect(PHOSPHOR).toEqual({ green: token('g'), greenCore: token('g-core'), amber: token('a'), amberCore: token('a-core'), red: token('r'), redCore: token('r-core') });
    const c = MARKS.console!;
    expect([c.call.rgb, c.position.calm, c.pass.rgb, c.count.rgb, c.warn.rgb, c.enemy.rgb]).toEqual([oursInk(), oursInk(), oursInk(), PHOSPHOR.amber, PHOSPHOR.amber, PHOSPHOR.red]);
  });
  it('wear our friendly blue, the projector’s, on every mark of ours and in the sheet (the owner, 2026-12-11)', () => {
    const c = MARKS.console!, [r, g, b] = GEL_OURS_INK.split(',').map(Number) as [number, number, number];
    // (Blue: its blue the most, its red the least, so it reads as a 1985 map's friendly blue and never as the green of "good".)
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
    // (The console's marks: the gel lifted a little toward white, each channel between the gel's and white.)
    oursInk().split(',').map(Number).forEach((v, k) => { expect(v).toBeGreaterThanOrEqual([r, g, b][k]!); expect(v).toBeLessThanOrEqual(255); });
    expect(oursInk()).not.toBe(GEL_OURS_INK);
    for (const ours of [c.call.rgb, c.position.calm, c.position.rim, c.position.flag, c.pass.rgb, c.air.headEdge, c.chip.arc, c.chip.plane]) expect(ours).toBe(oursInk());
    const sheet = readFileSync('src/ui/styles/console.css', 'utf8');
    expect(sheet.match(/--kit-ours-rgb:\s*([\d, ]+);/)![1]!.replace(/\s/g, '')).toBe(oursInk());
  });
  it('draw the console position’s ring at every distance, subtly: a faint tint, a thin rim, its quarters lit by the hold left', () => {
    wear('console');
    const p = MARKS.console!.position;
    // (A metre is two pixels: a 30 m ring is 120 px wide, a 300 m ring 1200 px, wider than the screen is high.)
    const far = positionSvg(ground, { x: 0, y: 0, radius: 30, hold: 0.6, inside: 0, time: 3 }), near = positionSvg(ground, { x: 0, y: 0, radius: 300, hold: 0.6, inside: 0, time: 3 });
    for (const svg of [far, near]) { expect(svg).toContain('stroke-dasharray="2 7"'); expect(svg).toContain('<rect x="618"'); expect(svg).not.toContain('0,30,12'); }
    // The tint: the ring's colour at the table's strength, 6 % at most; nothing dark is laid over the ground.
    expect(p.fill).toBeGreaterThan(0);
    expect(p.fill).toBeLessThanOrEqual(0.06);
    expect(far).toContain(`fill="${tintRgba(MARKS.console!, oursInk(), p.fill)}"`);
    // (Under the glow a flat fill is laid three times, so it is drawn fainter and seen as the table says; with no glow, as it is.)
    expect(1 - (1 - faintAlpha(MARKS.console!, 0.06)) ** 3).toBeCloseTo(0.06, 6);
    wear('console', true);
    expect(tintRgba(MARKS.console!, oursInk(), 0.06)).toBe(`rgba(${oursInk()},0.060)`);
    wear('console');
    // The rim: thin, at three quarters' strength, on a lighter under-stroke; with 60 % of the hold left three quarters
    // of it are lit and the fourth is dim; the dashed ring fainter still.
    expect([p.rimWidth, p.rimAlpha, p.under, p.innerAlpha]).toEqual([1.5, 0.75, 0.4, 0.45]);
    const rims = (alpha: number) => (far.match(new RegExp(`stroke="rgba\\(${oursInk()},${alpha.toFixed(2)}\\)" stroke-width="${p.rimWidth}"`, 'g')) ?? []).length;
    expect([rims(p.rimAlpha), rims(p.rimDim)]).toEqual([3, 1]);
    expect(far).toContain(`stroke="rgba(0,0,0,${p.under.toFixed(2)})" stroke-width="${p.rimWidth + 3}"`);
    expect(far).toContain(`stroke="rgba(${oursInk()},${p.innerAlpha.toFixed(2)})" stroke-width="1.2" stroke-dasharray="2 7"`);
    // From close inside, its lines are cut to the screen and its margin.
    const numbers = (near.match(new RegExp(`<path d="[^"]*" fill="none" stroke="rgba\\(${oursInk()},0\\.75\\)" stroke-width="1\\.5"`, 'g')) ?? []).join(' ').match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.max(...numbers)).toBeLessThanOrEqual(1280 * 1.25 + 1);
  });
  it('keep the enemy’s band and the call’s area faint, each by a value of the table', () => {
    const c = MARKS.console!;
    expect([c.enemy.bandFill, c.enemy.bandAlpha, c.enemy.bandWidth, c.enemy.bandUnder]).toEqual([0.1, 0.7, 1.5, 0.4]);
    // The area's tint and its hatching at their strongest (a line 1.4 px wide every `hatch` px, at 70 %): 12 % at most.
    expect(c.call.area + (c.call.fill + c.call.fillDense) * 0.7 * (1.4 / c.call.hatch)).toBeLessThanOrEqual(0.12);
    wear('console');
    const group = { id: '0 0', at: { x: 0, y: 0 }, along: { x: 0, y: 1 }, path: [{ x: 0, y: -40 }, { x: 0, y: 0 }, { x: 0, y: 40 }], count: 3, ahead: [] };
    const svg = threatSvg(ground, { aa: [], tracers: [], missiles: [], smoke: [], drawingHeight: null, time: 3, planes: [], view: ground.view(), outgoing: [], groups: [group] });
    expect(svg).toContain(`fill="${tintRgba(c, PHOSPHOR.red, 0.1)}" stroke="rgba(${PHOSPHOR.red},0.70)" stroke-width="1.5"`);
    // The diamond and its count stay crisp.
    expect(svg).toContain(`fill="rgba(46,0,0,0.72)" stroke="rgba(${PHOSPHOR.red},1.00)" stroke-width="2.8"`);
  });
  it('show one countdown window among several ordered calls, the newest’s or the one’s under the pointer, the others a tag', () => {
    wear('console');
    const rig = orderRig(3), frame = () => settled(() => { const r = markRecorder(); rig.orders.over(r.layer); return r.drawn; });
    const windows = (d: Drawn[]) => d.filter(s => s.kind === 'rect' && s.ink.rgb === '20,10,0').length, tags = (d: Drawn[]) => d.flatMap(s => s.text?.match(/^(\d+) s$/)?.[1] ?? []).sort();
    const big = (d: Drawn[], px: number) => d.find(s => s.kind === 'text' && s.px === px)?.text;
    // No pointer: the newest (3 s, 6 s, 9 s to go: the last ordered is the 9 s one).
    const newest = frame();
    expect(windows(newest)).toBe(1);
    expect(tags(newest)).toEqual(['3', '6', '9']);
    expect(big(newest, 18)).toBe('9 s');
    // The pointer on the first call: its window.
    rig.listeners.pointermove!({ clientX: 640 + 2 * -150, clientY: 360 - 2 * -100 });
    const pointed = frame();
    expect(windows(pointed)).toBe(1);
    expect(big(pointed, 18)).toBe('3 s');
    // While another call is drawn: the drawn one's window alone.
    rig.listeners.pointerdown!({ button: 0, clientX: 500, clientY: 300, pointerId: 1 });
    rig.listeners.pointermove!({ clientX: 900, clientY: 300 });
    const drawing = frame();
    expect(windows(drawing)).toBe(1);
    expect(big(drawing, 30)).toBe('5 s');
  });
  it('keep the countdown window on the side of the call away from another mark', () => {
    wear('console');
    const boxX = (rig: ReturnType<typeof orderRig>) => { const r = markRecorder(); settled(() => { r.layer.begin(); rig.orders.over(r.layer); }); return middleOf(r.drawn.find(s => s.kind === 'rect' && s.ink.rgb === '20,10,0')!).x; };
    // A call running up the screen at x = 640: a mark to its right sends the window left, one to its left, right.
    const laid = { start: { x: 0, y: -50 }, heading: 0, length: 100 };
    expect(boxX(orderRig(0, [{ x: 60, y: 0 }], laid))).toBeLessThan(620);
    expect(boxX(orderRig(0, [{ x: -60, y: 0 }], laid))).toBeGreaterThan(660);
  });
  it('draw a group’s band along its road, its chevrons standing still on low graphics', () => {
    const group = { id: '0 0', at: { x: -100, y: -50 }, along: { x: 0, y: 1 }, path: [{ x: -130, y: -90 }, { x: -110, y: -70 }, { x: -100, y: -50 }, { x: -100, y: -20 }], count: 4, ahead: Array.from({ length: 14 }, (_, k) => ({ x: -100, y: 20 + 12 * k })) };
    const draw = () => threatSvg(ground, { aa: [], tracers: [], missiles: [], smoke: [], drawingHeight: null, time: 3, planes: [], view: ground.view(), outgoing: [], groups: [group] });
    wear('console', true);
    const chevrons = (svg: string) => svg.match(/<path d="M[\d.,-]+L[\d.,-]+L[\d.,-]+" /g) ?? [], still = draw();
    expect(chevrons(still).length).toBeGreaterThan(2);
    expect(chevrons(draw())).toEqual(chevrons(still));
    // The band follows the road's bend: its outline starts beside the tail, west of the middle's line.
    expect(Number(still.match(/<path d="M([\d.]+),/)![1])).toBeLessThan(420);
    expect(still).toMatch(/font:normal 23px Kit Segments[^>]*>4<\/text>/);
    wear('kit');
    expect(draw()).toBe('');
  });
  it('appear over 120 to 250 ms in the console, at once in the kit', () => {
    const ms = MARKS.console!.appearMs;
    expect(ms).toBeGreaterThanOrEqual(120);
    expect(ms).toBeLessThanOrEqual(250);
    expect(appearedShare(MARKS.console!, 'test mark', 1000)).toBe(0);
    const half = appearedShare(MARKS.console!, 'test mark', 1000 + ms / 2);
    expect(half).toBeGreaterThan(0.5);
    expect(half).toBeLessThan(1);
    expect(appearedShare(MARKS.console!, 'test mark', 1000 + ms)).toBe(1);
    // Gone for a while, it appears again.
    expect(appearedShare(MARKS.console!, 'test mark', 5000)).toBe(0);
    expect(appearedShare(MARKS.kit!, 'test mark', 0)).toBe(1);
    expect(mixRgb('0,0,0', '100,200,50', 0.5)).toBe('50,100,25');
  });
  it('draw every mark in every style', () => {
    const drawn: Record<string, string> = {}, texts: Record<string, string[]> = {};
    for (const style of Object.keys(MARKS)) {
      wear(style);
      const position = positionSvg(ground, { x: 0, y: 0, radius: 60, hold: 0.6, inside: 2, time: 3 }) + positionSvg(ground, { x: 0, y: 0, radius: 60, hold: 0, inside: 0, time: 3 }) + positionSvg(ground, { x: 9000, y: 0, radius: 60, hold: 0.5, inside: 0, time: 3 });
      const threat = threatSvg(ground, { aa: [{ at: { x: -50, y: 20 }, aa: { kind: 'gun', range: 80, ceiling: 500 } as never }], tracers: [], missiles: [], smoke: [], drawingHeight: 100, time: 3, planes: [{ x: 9000, y: 0, z: 300 }], view: ground.view(), outgoing: [],
        groups: [{ id: '0 0', at: { x: -100, y: -50 }, along: { x: 0, y: 1 }, path: [{ x: -100, y: -90 }, { x: -100, y: -50 }, { x: -100, y: -10 }], count: 4, ahead: Array.from({ length: 14 }, (_, k) => ({ x: -100, y: 20 + 12 * k })) }] });
      const call = callDrawn();
      expect(numbersOf(call).some(Number.isNaN), style).toBe(false);
      texts[style] = call.flatMap(d => d.text ?? []);
      drawn[style] = position + threat + JSON.stringify(call);
      expect(drawn[style], style).not.toMatch(/undefined|NaN|null/);
    }
    expect(drawn.glass).toBe(drawn.kit);
    expect(drawn.console).not.toBe(drawn.kit);
    // The console's own: the group's count, the call's letters and its countdown in seconds; no sentence anywhere.
    expect(drawn.console).toContain('>4</text>');
    expect(texts.console).toContain('A');
    expect(texts.console).toContain('HOG 11');
    expect(texts.kit).toContain('0:05');
    for (const text of texts.console!) expect(text.trim().split(/\s+/).length, text).toBeLessThanOrEqual(2);
  });
});

/** A page for the orders: `queued` calls ordered (3 s, 6 s, 9 s to go, side by side; or the one `laid`), the other
 * marks at `others`, a strafe picked, one of our units and a pass under fire for a call being drawn. */
function orderRig(queued: number, others: { x: number; y: number }[] = [], laid?: { start: { x: number; y: number }; heading: number; length: number }) {
  const listeners: Record<string, (e: unknown) => void> = {};
  const el = { addEventListener: (type: string, f: (e: unknown) => void) => { listeners[type] = f; }, setPointerCapture: () => {} };
  page.window = { addEventListener: () => {} };
  const weapon = balance.assets[0]!.weapon as unknown as WeaponSpec;
  const pass = { from: { x: -300, y: 0 }, to: { x: 300, y: 0 }, heading: Math.PI / 2, path: Array.from({ length: 31 }, (_, k) => ({ x: -300 + 20 * k, y: 0 })), hot: [{ from: 100, to: 200, by: [{ id: 'v1', at: { x: -150, y: 60 } }] }], loss: 30, isDown: false, impactIn: 5 };
  const pending = laid ? [{ laid, aims: [], inS: 4, name: 'HOG 11' }] : Array.from({ length: queued }, (_, k) => ({ laid: { start: { x: -200 + 100 * k, y: -100 }, heading: Math.PI / 2, length: 80 }, aims: [{ x: -190 + 100 * k, y: -100 }], inS: 2.5 + 3 * k, name: 'HOG 11' }));
  const context: OrderContext = {
    ...ground, groundAt: (px, py) => ({ x: (px - 640) / 2, y: (360 - py) / 2, z: 0 }), metresPerPx: () => 0.5, readiness: () => 1, readyIn: () => 0, approach: () => 0, order: () => {}, target: () => null,
    forecast: () => pass, friendly: () => [{ at: { x: 60, y: 10 }, loss: 20, isDown: true }], rounds: () => 2, callsign: () => 'HOG 11', others: () => others,
    pending: () => pending, inFlight: () => [pass],
  };
  return { listeners, orders: listenOrders(el as unknown as HTMLElement, context, () => weapon) };
}

/** A call being drawn (a strafe, press and drag) over one of our units, with a pass under fire, and one ordered: the
 * cursor's frame, then the drawing's, each the calls' patterns and the marks over the rest. */
function callDrawn(): Drawn[] {
  const { listeners, orders } = orderRig(1), r = markRecorder(), frame = () => settled(() => { r.layer.begin(); orders.world(r.layer); orders.over(r.layer); return [...r.drawn]; });
  listeners.pointermove!({ clientX: 500, clientY: 300 });
  const cursor = frame();
  listeners.pointerdown!({ button: 0, clientX: 500, clientY: 300, pointerId: 1 });
  listeners.pointermove!({ clientX: 900, clientY: 300 });
  expect(orders.isDrawing()).toBe(true);
  return [...cursor, ...frame()];
}
