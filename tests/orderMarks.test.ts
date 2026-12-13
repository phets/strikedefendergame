/**
 * The call's marks drawn in the 3D world (a video game; src/ui/orderMarks.ts): the cursor's ring and a pass's path,
 * chevrons and loss as the marks layer's shapes, in the style's colours, and the owner's rule of 2026-12-12: none of
 * them on the screen (every mark lies on the ground as the projector's ink), our aim in the black aim (the default).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { AIM_BLACK_INK, MAP_MPP } from '../src/render/marks/projector';
import { MARKS } from '../src/ui/marks';
import { cursorRing, launchMarks, RING_PX, snapLine, warningMarks } from '../src/ui/orderMarks';
import { lossText } from '../src/ui/orderMarkKit';
import { timeGone } from '../src/ui/orderView';
import { passMarks } from '../src/ui/passMarks';
import { markRecorder, numbersOf } from './support/markRecorder';

const m = MARKS.console!, view = { w: 1366, h: 768 };
/** A camera straight down: a metre is two pixels. */
const ground = { project: (p: { x: number; y: number }) => ({ x: 683 + 2 * p.x, y: 400 - 2 * p.y, isVisible: true }), heightAt: () => 0, metresPerPx: () => 0.5, view: () => view };

describe('our aim', () => {
  it('is drawn in the black aim, on the ground only: the cursor, a launch, the snap line, a warning and its loss', () => {
    expect(m.call.rgb).toBe(AIM_BLACK_INK);
    const r = markRecorder();
    cursorRing(r.layer, ground, m, { x: 0, y: 0 }, 1, 0);
    cursorRing(r.layer, ground, m, { x: 0, y: 0 }, 0.4, 0);
    launchMarks(r.layer, ground, m, { x: -100, y: 0 }, { x: 0, y: 0 });
    snapLine(r.layer, m, { x: 0, y: 0 }, { x: 30, y: 10 });
    warningMarks(r.layer, ground, m, { x: 20, y: 0 }, lossText(40, true), 1);
    expect(r.drawn.filter(d => d.space === 'screen')).toEqual([]);
    // (Its loss typed on the ground in the sheets' typed face, in the warning's light.)
    expect(r.drawn.filter(d => d.kind === 'text').map(d => [d.space, d.text, (d.args[2] as { face: string }).face, d.ink.rgb])).toEqual([['ground', 'X -40', 'typed', m.warn.rgb]]);
  });
  it("fills an ordered call's time ring as its impact nears, from its first time seen", () => {
    expect([timeGone(10, 10), timeGone(5, 10), timeGone(0, 10), timeGone(3, 0)]).toEqual([0, 0.5, 1, 0]);
  });
});

describe('the cursor', () => {
  it('ready: a ring on the ground, lightly filled; not ready: a pale ring, an arc filled as far as it has rearmed, no seconds', () => {
    const ready = markRecorder();
    cursorRing(ready.layer, ground, m, { x: 0, y: 0 }, 1, 0);
    expect(ready.drawn.map(d => `${d.space} ${d.kind}`)).toEqual(['ground disc', 'ground arc']);
    // (On film, held to the map: its radius the map's metres, whatever the view's metres a px.)
    expect(ready.drawn[1]!.args.slice(1, 4)).toEqual([RING_PX * MAP_MPP, 0, 1]);
    const waiting = markRecorder();
    cursorRing(waiting.layer, ground, m, { x: 0, y: 0 }, 0.4, 0);
    // (On film: an inkless disc of film under the pale ring and the arc, which cut none.)
    expect(waiting.drawn.map(d => `${d.space} ${d.kind}`)).toEqual(['ground disc', 'ground arc', 'ground arc']);
    expect(waiting.drawn[0]!.ink).toMatchObject({ alpha: 0 });
    expect(waiting.drawn.slice(1).every(d => d.ink.filmUncut)).toBe(true);
    expect(waiting.drawn[2]!.args.slice(2, 4)).toEqual([0, 0.4]);
  });
});

describe('a pass in the air', () => {
  const pass = { path: Array.from({ length: 31 }, (_, k) => ({ x: -300 + 20 * k, y: 0 })), hot: [{ from: 100, to: 200, by: [{ at: { x: -150, y: 60 } }] }], loss: 30, isDown: true };
  it('lies on the ground with its chevrons, its red stretch, the line from what reaches it, and its loss written by it', () => {
    const r = markRecorder();
    passMarks(r.layer, ground, m, pass, 20);
    const ground_ = r.drawn.filter(d => d.space === 'ground');
    expect(ground_[0]!.kind).toBe('polyline');
    // A chevron every 120 m of a 600 m path, its end's too: five, each two segments.
    expect(ground_.filter(d => d.kind === 'segment' && d.ink.rgb === m.pass.rgb)).toHaveLength(m.pass.chevrons ? 10 : 0);
    expect(ground_.some(d => d.kind === 'polyline' && d.ink.rgb === m.pass.hot)).toBe(true);
    expect(numbersOf(r.drawn).some(Number.isNaN)).toBe(false);
    // (Its loss, X -30, typed on the ground in the red in the sheets' typed face; nothing on the screen.)
    expect(r.drawn.filter(d => d.space === 'screen')).toEqual([]);
    expect(r.drawn.filter(d => d.kind === 'text').map(d => [d.space, d.text, (d.args[2] as { face: string }).face, d.ink.rgb])).toEqual([['ground', 'X -30', 'typed', m.pass.hot]]);
  });
  it('writes a loss in the marks\' faces: a minus, an X when shot down', () => {
    expect([lossText(29.6, false), lossText(12, true)]).toEqual(['-30', 'X -12']);
  });
});
