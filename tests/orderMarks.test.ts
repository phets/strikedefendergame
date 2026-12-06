/**
 * The call's marks drawn in the 3D world (a video game; src/ui/orderMarks.ts): the countdown window placed on the side
 * of its call with room, kept there from frame to frame; the window, the cursor's ring and chip, and a pass's path and
 * chevrons as the marks layer's shapes, in the style's colours.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { WeaponSpec } from '../src/rules/battle';
import { MARKS } from '../src/ui/marks';
import { chipMarks, cursorRing, RING_PX } from '../src/ui/orderMarks';
import { lossText } from '../src/ui/orderMarkKit';
import { passMarks } from '../src/ui/passMarks';
import { EDGE, placeWindow, SWAP_PX, windowMarks } from '../src/ui/windowMarks';
import { markRecorder, middleOf, numbersOf } from './support/markRecorder';

const m = MARKS.console!, view = { w: 1366, h: 768 };
/** A call at the screen's middle running up it, nothing near, fully out. */
const call = { p: { x: 683, y: 400 }, dir: { x: 0, y: 1 }, clear: 0, key: 'a', text: '5 s', size: 30, alpha: 1, appearing: 1 };
/** A camera straight down: a metre is two pixels. */
const ground = { project: (p: { x: number; y: number }) => ({ x: 683 + 2 * p.x, y: 400 - 2 * p.y, isVisible: true }), heightAt: () => 0, metresPerPx: () => 0.5, view: () => view };

describe('the countdown window', () => {
  it('stands beside a call running up the screen, its leader from the call to its near edge', () => {
    const w = placeWindow(new Map(), [], view, call);
    expect(w.isBig).toBe(true);
    expect([w.w, w.h]).toEqual([Math.round(3 * 30 * 0.56 + 20), 39]);
    expect(w.from).toEqual(call.p);
    expect(Math.abs(w.mid.y - call.p.y)).toBeLessThan(1e-9);
    // Its near edge at the leader's end.
    expect(Math.abs(w.mid.x - call.p.x) - w.w / 2).toBeCloseTo(Math.abs(w.to.x - call.p.x), 9);
  });
  it('goes to the side away from another mark, and stays there until the other side has SWAP_PX more room', () => {
    const sides = new Map<string, number>();
    const right = placeWindow(sides, [{ x: 600, y: 400 }], view, call), left = placeWindow(new Map(), [{ x: 766, y: 400 }], view, call);
    expect(right.mid.x).toBeGreaterThan(call.p.x);
    expect(left.mid.x).toBeLessThan(call.p.x);
    // Kept: a mark as near the right side as the left's is now does not send it back across.
    const kept = placeWindow(sides, [{ x: 600, y: 400 }, { x: 766 + SWAP_PX / 4, y: 400 }], view, call);
    expect(kept.mid.x).toBeGreaterThan(call.p.x);
  });
  it('keeps clear of the consoles along the top: a call running across under them has its window below', () => {
    const across = { ...call, p: { x: 683, y: EDGE.top + 20 }, dir: { x: 1, y: 0 } };
    expect(placeWindow(new Map(), [], view, across).mid.y).toBeGreaterThan(across.p.y);
  });
  it('slides out as it appears, and is smaller and fainter for an ordered call', () => {
    const half = placeWindow(new Map(), [], view, { ...call, appearing: 0.5 }), out = placeWindow(new Map(), [], view, call);
    expect(Math.abs(half.to.x - call.p.x)).toBeLessThan(Math.abs(out.to.x - call.p.x));
    expect(half.opacity).toBeCloseTo(0.5, 9);
    const ordered = placeWindow(new Map(), [], view, { ...call, alpha: 0.5 });
    expect([ordered.isBig, ordered.size, ordered.opacity]).toEqual([false, 18, 0.75]);
  });
  it('is drawn as the world\'s shapes: its leader, a dark box and its amber edge, two lit corners, the seconds, the callsign', () => {
    const r = markRecorder();
    windowMarks(r.layer, m, placeWindow(new Map(), [], view, call), '5 s', 'HOG 11');
    expect(r.drawn.map(d => `${d.space} ${d.kind}`)).toEqual(['screen segment', 'screen rect', 'screen rect', 'screen polyline', 'screen polyline', 'screen text', 'screen text']);
    expect(r.drawn[1]!.ink.rgb).toBe('20,10,0');
    expect([r.drawn[2]!.ink.rgb, r.drawn[3]!.ink.rgb]).toEqual([m.count.rgb, m.count.core]);
    expect(r.drawn.filter(d => d.kind === 'text').map(d => [d.text, d.px])).toEqual([['5 s', 30], ['HOG 11', 14]]);
    // Nothing drawn while it has not begun to appear.
    const none = markRecorder();
    windowMarks(none.layer, m, placeWindow(new Map(), [], view, { ...call, appearing: 0 }), '5 s', 'HOG 11');
    expect(none.drawn).toEqual([]);
  });
});

describe('the cursor', () => {
  it('ready: a ring on the ground, lightly filled; not ready: a dim ring, an arc filled as far as it has rearmed, the seconds', () => {
    const ready = markRecorder();
    cursorRing(ready.layer, ground, m, { x: 0, y: 0 }, 1, 0, '');
    expect(ready.drawn.map(d => `${d.space} ${d.kind}`)).toEqual(['ground disc', 'ground arc']);
    expect(ready.drawn[1]!.args.slice(1, 4)).toEqual([RING_PX * 0.5, 0, 1]);
    const waiting = markRecorder();
    cursorRing(waiting.layer, ground, m, { x: 0, y: 0 }, 0.4, 0, '7 s');
    expect(waiting.drawn.map(d => `${d.space} ${d.kind}`)).toEqual(['ground arc', 'ground arc', 'screen text']);
    expect(waiting.drawn[1]!.args.slice(2, 4)).toEqual([0, 0.4]);
    expect([waiting.drawn[2]!.text, waiting.drawn[2]!.ink.rgb]).toEqual(['7 s', m.call.wait]);
  });
  it('carries the weapon\'s glyph and its rounds in a dark box, lit when ready', () => {
    const weapon = balance.assets[0]!.weapon as unknown as WeaponSpec, lit = markRecorder(), idle = markRecorder();
    chipMarks(lit.layer, m, { x: 100, y: 100 }, weapon, 3, true);
    chipMarks(idle.layer, m, { x: 100, y: 100 }, weapon, 3, false);
    expect(lit.drawn[0]!.kind).toBe('rect');
    expect(lit.drawn[0]!.ink.rgb).toBe(m.plate);
    expect(lit.drawn.at(-1)!.text).toBe('3');
    // (The strafe's glyph between them: a dashed line.)
    expect(lit.drawn.slice(1, -1).map(d => d.kind)).toEqual(['segment']);
    expect(lit.drawn.at(-1)!.ink.rgb).toBe(m.call.rgb);
    expect(idle.drawn.at(-1)!.ink.rgb).toBe(m.call.chipIdle);
  });
});

describe('a pass in the air', () => {
  const pass = { path: Array.from({ length: 31 }, (_, k) => ({ x: -300 + 20 * k, y: 0 })), hot: [{ from: 100, to: 200, by: [{ at: { x: -150, y: 60 } }] }], loss: 30, isDown: true };
  it('lies on the ground with its chevrons, its red stretch and the line from what reaches it, and its loss on a plate', () => {
    const r = markRecorder();
    passMarks(r.layer, ground, m, pass, 20);
    const ground_ = r.drawn.filter(d => d.space === 'ground');
    expect(ground_[0]!.kind).toBe('polyline');
    // A chevron every 120 m of a 600 m path, its end's too: five, each two segments.
    expect(ground_.filter(d => d.kind === 'segment' && d.ink.rgb === m.pass.rgb)).toHaveLength(m.pass.chevrons ? 10 : 0);
    expect(ground_.some(d => d.kind === 'polyline' && d.ink.rgb === m.pass.hot)).toBe(true);
    expect(r.drawn.find(d => d.kind === 'text')!.text).toBe('X -30');
    expect(numbersOf(r.drawn).some(Number.isNaN)).toBe(false);
    // (The plate just right of and below the red stretch's middle, 150 m along, its path's point at x -140 m, 403 px.)
    expect(middleOf(r.drawn.find(d => d.space === 'screen' && d.kind === 'rect')!)).toMatchObject({ x: expect.closeTo(403 + 14 + (10 + 9.5 * 5) / 2, 6), y: 419 });
  });
  it('writes a loss in the marks\' faces: a minus, an X when shot down', () => {
    expect([lossText(29.6, false), lossText(12, true)]).toEqual(['-30', 'X -12']);
  });
});
