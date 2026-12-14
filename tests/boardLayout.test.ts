/**
 * In the strike video game: the whiteboard's panels (src/ui/board): the slides' layout in their two sizes, a tick dragged to its value, the word a press lands on, and the board fitted under the overlay's camera.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { ASPECT, capOf, confirmSlide, CONTROLS, controlsSlide, escListIds, escListSlide, logoSlide, FIGURE, graphicsSlide, HANDS, hitAt, lettersAt, mapsSlide, mapWordOf, optionsSlide, RESULT_REVEAL, revealAt, SLIDE_CHANGE, slideChangeAt, titleSlide, uOfMm, vOfMm, widthOf, resultSlide, scaleBox, scaleOf, scaleU, scaleValue, VOLUME_STEPS, type Box, type Item, type Slide } from '../src/ui/board/boardLayout';
import { boardBounds, boardOfSlide, boardPose, KEYSTONE, PICTURE, slideOfBoard } from '../src/ui/board/boardPose';
import { presetOf, SETTINGS } from '../src/render/core/graphicsSettings';
import { resultKeys } from '../src/ui/board/boardKeys';

const HEAD = { left: 'POINT ALPHA - SOUTH BRIDGE', right: 'HELD 4:12' };
const options = (volumeStep: number, isMuted: boolean, aimPrediction = true, projectorLight = false) => optionsSlide({ head: { left: 'POINT ALPHA', right: 'OPTIONS' }, volumeStep, isMuted, aimPrediction, projectorLight });
const confirmReset = () => confirmSlide({ head: { left: 'OPTIONS', right: 'RESET PROGRESS' }, title: 'RESET PROGRESS', lines: ['ALL CHAPTERS, STARS AND MONEY GO BACK TO THE START.', 'THIS CANNOT BE UNDONE.'], yes: { id: 'confirm', text: 'RESET' }, no: { id: 'keep', text: 'KEEP' } });
const result = (won: boolean, hasNext: boolean) => resultSlide({
  won, chapter: 'geisa', n: 3, name: 'South', time: '6:52', pay: 350, currency: 1450, hasNext,
  stars: [{ label: 'HOLD', now: '', target: 'TO END', state: won ? 'met' : 'failed', earned: won }, { label: 'NO LOSS', now: '0', target: '0 LOST', state: 'met', earned: won }, { label: 'AA DOWN', now: '124 s', target: '≤ 90 s', state: 'failed', earned: false }],
});
const wordsOf = (s: Slide) => s.items.flatMap(it => (it.kind === 'word' ? [it] : []));
/** A writing's box as painted (boardArt.ts lays it so): from its aligned end, its capitals' height about its middle. */
const boxOfWriting = (it: Extract<Item, { kind: 'text' | 'word' }>): Box => {
  const w = widthOf(it.text, it.hand), u0 = it.align === 'left' ? it.u : it.align === 'right' ? it.u - w : it.u - w / 2;
  return { u0, v0: it.v - capOf(it.hand) / 2, u1: u0 + w, v1: it.v + capOf(it.hand) / 2 };
};
const boxesOf = (s: Slide) => new Map(wordsOf(s).map(w => [w.id, boxOfWriting(w)]));
const textsOf = (s: Slide) => s.items.flatMap(it => (it.kind === 'text' || it.kind === 'word' ? [it.text] : []));

describe('a scale: the tick dragged to its value', () => {
  const s = { u0: 0.2, u1: 0.6, min: 0, max: 10, step: 1 };
  it('takes the share of the line, to the step', () => {
    expect(scaleValue(s, 0.2)).toBe(0);
    expect(scaleValue(s, 0.6)).toBe(10);
    expect(scaleValue(s, 0.4)).toBe(5);
    expect(scaleValue(s, 0.41)).toBe(5);
    expect(scaleValue(s, 0.43)).toBe(6);
  });
  it('holds to the line\'s ends past them (a drag off the board)', () => {
    expect(scaleValue(s, -3)).toBe(0);
    expect(scaleValue(s, 9)).toBe(10);
  });
  it('rounds a fractional step cleanly (the resolution, the trees)', () => {
    const res = { u0: 0, u1: 1, min: 0.38, max: 1, step: 0.01 };
    expect(scaleValue(res, 0.5)).toBe(0.69);
    expect(scaleValue({ u0: 0, u1: 1, min: 0, max: 1, step: 0.05 }, 0.33)).toBe(0.35);
  });
  it('puts the tick back where its value is', () => {
    for (const v of [0, 3, 7, 10]) expect(scaleValue(s, scaleU({ ...s }, v))).toBe(v);
    expect(scaleU(s, 99)).toBe(0.6);
  });
});

describe('the word a press lands on', () => {
  const slide = options(6, false), boxes = boxesOf(slide), mid = (id: string) => { const b = boxes.get(id)!; return [(b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2] as const; };
  it('finds the word under the press, and a little round it', () => {
    expect(hitAt(slide, boxes, ...mid('graphics'))).toBe('graphics');
    expect(hitAt(slide, boxes, boxes.get('reset')!.u1 + 0.005, mid('reset')[1])).toBe('reset');
    expect(hitAt(slide, boxes, mid('back')[0], boxes.get('back')!.v1 + 0.008)).toBe('back');
    expect(hitAt(slide, boxes, ...mid('aim-off'))).toBe('aim-off');
    expect(hitAt(slide, boxes, ...mid('mute-on'))).toBe('mute-on');
    expect(hitAt(slide, boxes, ...mid('mute-off'))).toBe('mute-off');
  });
  it('finds a scale near its line, not far over it', () => {
    const s = scaleOf(slide, 'volume')!;
    expect(hitAt(slide, boxes, (s.u0 + s.u1) / 2, s.v + 0.01)).toBe('volume');
    expect(hitAt(slide, boxes, (s.u0 + s.u1) / 2, s.v - 0.06)).toBeNull();
  });
  it('finds nothing on the bare board', () => {
    expect(hitAt(slide, boxes, 0.8, vOfMm(190))).toBeNull();
    expect(hitAt(slide, boxes, 0.5, vOfMm(30))).toBeNull();
  });
  it('a word not yet painted (no box) takes no press', () => {
    expect(hitAt(slide, new Map(), ...mid('graphics'))).toBeNull();
  });
});

describe('the slides\' layout', () => {
  it('the result: WON or LOST, told by the word alone; map, again and next; the likeliest last', () => {
    const won = result(true, true), lost = result(false, false);
    expect(won.items.find(it => it.kind === 'text' && it.text === 'WON')).toMatchObject({ ink: 'black', hand: 'lettered' });
    expect(lost.items.find(it => it.kind === 'text' && it.text === 'LOST')).toMatchObject({ ink: 'black', hand: 'lettered' });
    expect(won.controls).toEqual(['map', 'again', 'next']);
    expect(lost.controls).toEqual(['map', 'again']);
    expect(wordsOf(lost).map(w => w.id)).not.toContain('next');
    const typed = won.items.flatMap(it => (it.kind === 'text' && it.hand === 'typed' ? [it.text] : []));
    expect(typed).toEqual(expect.arrayContaining(['POINT ALPHA - GEISA 3', '6:52']));
    expect(typed.find(t => t.startsWith('NO LOSS '))).toMatch(/^NO LOSS \.+ 0 \/ 0 LOST$/);
    expect(typed.find(t => t.startsWith('PAY '))).toMatch(/^PAY \.+ \+350$/);
    expect(typed.find(t => t.startsWith('FUNDS '))).toMatch(/^FUNDS \.+ 1450$/);
    // (The leaders end their figures on one column: typed on the pitch.)
    expect(new Set(won.items.flatMap(it => (it.kind === 'text' && /\.\.\. /.test(it.text) ? [it.text.length] : []))).size).toBe(1);
    expect(won.items.filter(it => it.kind === 'text' && it.hand === 'lettered').map(it => it.kind === 'text' && it.text)).toEqual(['SOUTH', 'WON']);
  });
  it('the result: earned stars filled, met ones ticked; a loss crosses the win only, fills none', () => {
    const won = result(true, true), lost = result(false, false);
    expect(won.items.filter(it => it.kind === 'star' && it.isFilled)).toHaveLength(2);
    expect(lost.items.filter(it => it.kind === 'star' && it.isFilled)).toHaveLength(0);
    expect(won.items.flatMap(it => (it.kind === 'tick' ? [it.ink] : []))).toEqual(['black', 'black']);
    expect(won.items.filter(it => it.kind === 'cross')).toHaveLength(1);
    expect(lost.items.filter(it => it.kind === 'cross')).toHaveLength(1);
    expect(lost.items.filter(it => it.kind === 'tick')).toHaveLength(0);
  });
  it('OPTIONS: the volume\'s scale at its step; mute\'s and the aim prediction\'s value set underlined; then GRAPHICS, RESET PROGRESS, BACK', () => {
    const p = options(4, true);
    expect(scaleOf(p, 'volume')).toMatchObject({ min: 0, max: VOLUME_STEPS, step: 1, value: 4, figure: '4' });
    expect(scaleOf(p, 'volume')!.marks).toHaveLength(VOLUME_STEPS + 1);
    expect(wordsOf(p).filter(w => w.chosen).map(w => w.id)).toEqual(['mute-on', 'aim-on', 'light-sun']);
    expect(wordsOf(options(4, false, false, true)).filter(w => w.chosen).map(w => w.id)).toEqual(['mute-off', 'aim-off', 'light-projector']);
    expect(p.controls).toEqual(['volume', 'mute-off', 'mute-on', 'aim-on', 'aim-off', 'light-sun', 'light-projector', 'graphics', 'reset', 'back']);
    // (The typed values on one column: the scale's start, OFF, ON.)
    const at = (id: string) => wordsOf(p).find(w => w.id === id)!.u;
    expect(at('mute-off')).toBeCloseTo(scaleOf(p, 'volume')!.u0, 9); expect(at('aim-on')).toBeCloseTo(at('mute-off'), 9); expect(at('aim-off')).toBeCloseTo(at('mute-on'), 9); expect(at('light-sun')).toBeCloseTo(at('mute-off'), 9); expect(at('light-projector')).toBeCloseTo(at('mute-on'), 9);
  });
  it('the ESC lists: the battle\'s and the map\'s entries in order, QUIT GAME only in the desktop build, all lettered', () => {
    expect(escListIds('battle', true)).toEqual(['resume', 'again', 'exit', 'options', 'controls', 'quit']);
    expect(escListIds('map', true)).toEqual(['resume', 'chapters', 'options', 'controls', 'quit']);
    expect(escListIds('battle', false)).not.toContain('quit');
    const s = escListSlide({ where: 'battle', head: HEAD, hasQuit: true });
    expect(wordsOf(s).map(w => [w.text, w.hand])).toEqual([['RESUME', 'lettered'], ['RESTART MISSION', 'lettered'], ['EXIT MISSION', 'lettered'], ['OPTIONS', 'lettered'], ['CONTROLS', 'lettered'], ['QUIT GAME', 'lettered']]);
    expect(textsOf(s)).toEqual(expect.arrayContaining(['POINT ALPHA - SOUTH BRIDGE', 'HELD 4:12']));
    expect(wordsOf(escListSlide({ where: 'map', head: HEAD, hasQuit: false })).map(w => w.text)).toEqual(['RESUME', 'CHAPTERS', 'OPTIONS', 'CONTROLS']);
  });
  it('CONTROLS: every binding typed in two columns, no G; BACK', () => {
    const s = controlsSlide({ left: 'POINT ALPHA', right: 'CONTROLS' }), typed = s.items.flatMap(it => (it.kind === 'text' && it.hand === 'typed' ? [it.text] : []));
    for (const [keys, does] of CONTROLS) { expect(typed).toContain(keys); expect(typed).toContain(does); }
    expect(CONTROLS.some(([keys]) => /\bG\b/.test(keys))).toBe(false);
    expect(s.controls).toEqual(['back']);
  });
  it('a confirmation: the title lettered, what it does typed, the two choices lettered, the safe one second', () => {
    const s = confirmReset();
    expect(wordsOf(s).map(w => [w.id, w.text, w.hand])).toEqual([['confirm', 'RESET', 'lettered'], ['keep', 'KEEP', 'lettered']]);
    expect(s.controls).toEqual(['confirm', 'keep']);
  });
  it('the graphics: every setting once, a scale for each lever, a word for each switch, underlined when on', () => {
    const rung = presetOf(0), g = graphicsSlide({ rung, preset: 0, stats: false, live: { gpuMs: null, cpuMs: 7.2, w: 1366, h: 768 } });
    for (const s of SETTINGS) {
      const it = g.items.filter(q => (q.kind === 'word' || q.kind === 'scale') && q.id === s.key);
      expect(it, s.key).toHaveLength(1);
      expect(it[0]!.kind).toBe(s.kind === 'lever' ? 'scale' : 'word');
      if (s.kind === 'cap' && it[0]!.kind === 'word') expect(it[0]!.chosen).toBe(rung[s.key]);
    }
    expect(wordsOf(g).filter(w => w.id.startsWith('preset'))).toHaveLength(8);
    expect(wordsOf(g).find(w => w.id === 'preset0')!.chosen).toBe(true);
    expect(wordsOf(g).find(w => w.id === 'preset1')!.chosen).toBe(false);
    expect(textsOf(g)).toEqual(expect.arrayContaining(['MS 7.2  1366×768']));
    expect(new Set(g.controls).size).toBe(g.controls.length);
  });
  const allSlides = () => [result(true, true), result(false, false), options(10, true), options(0, false, false),
    graphicsSlide({ rung: presetOf(0), preset: 0, stats: true, live: { gpuMs: 12.3, cpuMs: 16.7, w: 2560, h: 1440 } }), graphicsSlide({ rung: presetOf(5), preset: 5, stats: false, live: { gpuMs: null, cpuMs: 1, w: 1, h: 1 } }),
    resultSlide({ won: true, chapter: 'luebeck', n: 4, name: 'Front: Crossroads', time: '12:59', pay: 1200, currency: 99999, hasNext: true, stars: [{ label: 'SPARE TOWN', now: '0 LOST', target: '≤ 1 LOST', state: 'met', earned: true }, { label: 'ALL GROUND', now: '0/3', target: 'FAR EDGE', state: 'met', earned: true }, { label: 'OURS SAFE', now: '247 s', target: '≤ 720 s', state: 'met', earned: true }] }),
    mapsSlide([{ id: 'geisa', name: 'Geisa', year: 1985, isOpen: true, isHere: true }, { id: 'luebeck', name: 'Lübeck Bay', year: 1985, isOpen: true, isHere: false }, { id: 'harz', name: 'The Harz', year: null, isOpen: false, isHere: false }]),
    titleSlide('POINT ALPHA').slide, { items: [titleSlide('POINT ALPHA').line], controls: [] }, logoSlide(),
    escListSlide({ where: 'battle', head: HEAD, hasQuit: true }), escListSlide({ where: 'map', head: { left: 'POINT ALPHA - LÜBECK BAY', right: 'CHAPTER 2' }, hasQuit: true }),
    controlsSlide({ left: 'POINT ALPHA', right: 'CONTROLS' }), confirmReset(),
    confirmSlide({ head: HEAD, title: 'RESTART MISSION', lines: ['THIS BATTLE STARTS AGAIN AND IS NOT COUNTED.'], yes: { id: 'confirm', text: 'RESTART' }, no: { id: 'stay', text: 'STAY' } })];
  it('two sizes and no third: every writing typed or lettered, lettered in capitals; about 2.1 to 1', () => {
    expect(Object.keys(HANDS).sort()).toEqual(['lettered', 'typed']);
    expect(HANDS.lettered.capMm / HANDS.typed.capMm).toBeGreaterThan(2); expect(HANDS.lettered.capMm / HANDS.typed.capMm).toBeLessThan(2.2);
    for (const s of allSlides()) for (const it of s.items) if (it.kind === 'text' || it.kind === 'word') {
      expect(['typed', 'lettered']).toContain(it.hand);
      expect(Object.keys(it)).not.toContain('size');
      if (it.hand === 'lettered') expect(it.text).toBe(it.text.toUpperCase());
    }
  });
  it('lettered only the title, the names, the result\'s line and the choices pressed; one title a sheet', () => {
    const lettered = (s: Slide) => s.items.flatMap(it => ((it.kind === 'text' || it.kind === 'word') && it.hand === 'lettered' ? [it.kind === 'word' ? `[${it.text}]` : it.text] : []));
    const [won, lost, opts, , graphics] = allSlides();
    expect(lettered(won!)).toEqual(['SOUTH', 'WON', '[MAP]', '[AGAIN]', '[NEXT]']);
    expect(lettered(lost!)).toEqual(['SOUTH', 'LOST', '[MAP]', '[AGAIN]']);
    expect(lettered(opts!)).toEqual(['OPTIONS', '[GRAPHICS]', '[RESET PROGRESS]', '[BACK]']);
    expect(lettered(graphics!)).toEqual(['GRAPHICS', '[BACK]']);
    expect(lettered(controlsSlide({ left: 'POINT ALPHA', right: 'CONTROLS' }))).toEqual(['CONTROLS', '[BACK]']);
  });
  it('nothing outside the sheet\'s margins; no two writings on a line run into each other', () => {
    for (const s of allSlides()) {
      const spans = s.items.flatMap(it => {
        if (it.kind === 'scale') { const f0 = it.u1 + FIGURE.gap; return [{ text: `${it.id} line`, v: it.v, u0: it.u0, u1: it.u1 }, { text: `${it.id} ${it.figure}`, v: it.v, u0: f0, u1: f0 + widthOf(it.figure, 'typed') }]; }
        if (it.kind !== 'text' && it.kind !== 'word') return [];
        const b = boxOfWriting(it);
        return [{ text: it.text, v: it.v, u0: b.u0, u1: b.u1 }];
      });
      for (const a of spans) {
        expect(a.u0, a.text).toBeGreaterThanOrEqual(uOfMm(15)); expect(a.u1, a.text).toBeLessThanOrEqual(uOfMm(282));
        expect(a.v, a.text).toBeGreaterThanOrEqual(vOfMm(12)); expect(a.v, a.text).toBeLessThanOrEqual(vOfMm(198));
        // (A typed character and a half apart at least: words that touch read as one.)
        for (const b of spans) if (a !== b && Math.abs(a.v - b.v) < capOf('typed')) expect(a.u1 + uOfMm(1.5 * HANDS.typed.pitchMm) - uOfMm(0) <= b.u0 || b.u1 + uOfMm(1.5 * HANDS.typed.pitchMm) - uOfMm(0) <= a.u0, `${a.text} | ${b.text}`).toBe(true);
      }
      for (const it of s.items) if (it.kind === 'rule') for (const [u, v] of [[it.u0, it.v0], [it.u1, it.v1]] as const) { expect(u).toBeGreaterThanOrEqual(uOfMm(15)); expect(u).toBeLessThanOrEqual(uOfMm(282)); expect(v).toBeLessThanOrEqual(vOfMm(198)); }
    }
  });
  it('the graphics columns\' rows never touch: a typed line apart at least', () => {
    const g = graphicsSlide({ rung: presetOf(0), preset: 0, stats: false, live: { gpuMs: null, cpuMs: 1, w: 1, h: 1 } });
    const rows = new Map<number, number[]>();
    for (const it of g.items) if ((it.kind === 'word' || it.kind === 'text') && it.v > vOfMm(75)) rows.set(it.u, [...(rows.get(it.u) ?? []), it.v]);
    expect(rows.size).toBe(3);
    for (const vs of rows.values()) { const s = [...vs].sort((a, b) => a - b); for (let k = 1; k < s.length; k++) expect(s[k]! - s[k - 1]!).toBeGreaterThan(vOfMm(8.9) - vOfMm(0)); }
  });
  it('a lettered writing\'s letters spaced wide, a clear space between its words; typed on the pitch', () => {
    const l = lettersAt('GO ON', 'lettered'), t = lettersAt('GO ON', 'typed');
    expect(l.at[3]! - l.at[2]!).toBeGreaterThan(uOfMm(HANDS.lettered.wordMm + 3) - uOfMm(0));
    expect(t.at.map((a, k) => a - k * (t.at[1]! - t.at[0]!)).every(d => Math.abs(d) < 1e-12)).toBe(true);
    expect(widthOf('GO ON', 'lettered')).toBeGreaterThan(widthOf('GO ON', 'typed'));
  });
  it('a scale takes presses round its line', () => {
    const b = scaleBox({ u0: 0.2, u1: 0.6, v: 0.4 });
    expect(b.u0).toBeLessThan(0.2); expect(b.u1).toBeGreaterThan(0.6); expect(b.v0).toBeLessThan(0.4); expect(b.v1).toBeGreaterThan(0.4);
  });
});

describe('the board upright under the overlay\'s camera, and the projector\'s keystone', () => {
  const lens = { fov: 70, aspect: 1366 / 768 };
  it('fills the box at its tighter side, inside it, in its middle', () => {
    for (const box of [{ x0: -0.9, x1: 0.5, y0: -0.9, y1: 0.85 }, { x0: -0.95, x1: 0.95, y0: -0.3, y1: 0.3 }]) {
      const pose = boardPose(lens, 1.24, 0.93, box), b = boardBounds(lens, 1.24, 0.93, pose);
      expect(b.x0).toBeGreaterThanOrEqual(box.x0 - 1e-6); expect(b.x1).toBeLessThanOrEqual(box.x1 + 1e-6);
      expect(b.y0).toBeGreaterThanOrEqual(box.y0 - 1e-6); expect(b.y1).toBeLessThanOrEqual(box.y1 + 1e-6);
      expect(Math.min(Math.abs(b.x1 - b.x0 - (box.x1 - box.x0)), Math.abs(b.y1 - b.y0 - (box.y1 - box.y0)))).toBeLessThan(1e-6);
      expect((b.x0 + b.x1) / 2).toBeCloseTo((box.x0 + box.x1) / 2, 6);
      expect((b.y0 + b.y1) / 2).toBeCloseTo((box.y0 + box.y1) / 2, 6);
    }
  });
  it('stands square on: its width on the screen is its height\'s by its own proportion (no lean)', () => {
    const pose = boardPose(lens, 1.24, 0.93, { x0: -1, x1: 1, y0: -1, y1: 1 }), b = boardBounds(lens, 1.24, 0.93, pose);
    expect(((b.x1 - b.x0) * lens.aspect) / (b.y1 - b.y0)).toBeCloseTo(1.24 / 0.93, 6);
  });
  it('throws the slide smaller than the screen, a touch wider at its top than at its foot', () => {
    const [topU, topV] = boardOfSlide(1, 0), [footU, footV] = boardOfSlide(1, 1), [midU] = boardOfSlide(1, 0.5);
    expect(midU - 0.5).toBeCloseTo(0.5 * PICTURE, 9);
    expect(topU).toBeGreaterThan(midU); expect(footU).toBeLessThan(midU);
    expect((topU - 0.5) / (footU - 0.5)).toBeCloseTo((1 + KEYSTONE * PICTURE) / (1 - KEYSTONE * PICTURE), 9);
    expect(topV).toBeCloseTo(0.5 - 0.5 * PICTURE, 9); expect(footV).toBeCloseTo(0.5 + 0.5 * PICTURE, 9);
    expect(KEYSTONE).toBeLessThan(0.05); expect(PICTURE).toBeLessThan(1);
    // (Round it, the screen unlit: its edge is off the slide.)
    const [edgeU] = slideOfBoard(0.995, 0.5);
    expect(edgeU).toBeGreaterThan(1);
  });
  it('a press on the board finds the slide point the projector threw there', () => {
    for (const [u, v] of [[0.1, 0.1], [0.92, 0.92], [0.5, 0.3], [0.77, 0.05]] as const) {
      const [bu, bv] = boardOfSlide(u, v), [su, sv] = slideOfBoard(bu, bv);
      expect(su).toBeCloseTo(u, 9); expect(sv).toBeCloseTo(v, 9);
    }
  });
});

describe('the result drawn in: its stars one by one, its pay counted up, about 1.5 s', () => {
  it('shows no row at first, a row a beat, then counts the pay to the whole', () => {
    expect(revealAt(0, 3, 350)).toEqual({ rows: 0, pay: 0 });
    expect(revealAt(RESULT_REVEAL.firstS + 0.01, 3, 350).rows).toBe(1);
    expect(revealAt(RESULT_REVEAL.firstS + RESULT_REVEAL.rowS + 0.01, 3, 350).rows).toBe(2);
    const counting = revealAt(RESULT_REVEAL.firstS + 3 * RESULT_REVEAL.rowS + RESULT_REVEAL.payS / 2, 3, 350);
    expect(counting.rows).toBe(3); expect(counting.pay).toBe(175);
    expect(revealAt(RESULT_REVEAL.totalS, 3, 350)).toEqual({ rows: 3, pay: 350 });
    expect(revealAt(9, 3, 350)).toEqual({ rows: 3, pay: 350 });
    expect(RESULT_REVEAL.firstS + 3 * RESULT_REVEAL.rowS + RESULT_REVEAL.payS).toBeCloseTo(RESULT_REVEAL.totalS, 9);
  });
  it('lays out only the rows shown, the pay and the funds as counted so far', () => {
    const s = resultSlide({ won: true, chapter: 'geisa', n: 3, name: 'South', time: '6:52', pay: 350, currency: 1450, hasNext: true, stars: [{ label: 'HOLD', now: '', target: 'TO END', state: 'met', earned: true }, { label: 'NO LOSS', now: '0', target: '0 LOST', state: 'met', earned: true }, { label: 'AA DOWN', now: '1', target: '0', state: 'failed', earned: false }] }, { rows: 1, pay: 100 });
    expect(s.items.filter(it => it.kind === 'star')).toHaveLength(1);
    expect(textsOf(s)).toEqual(expect.arrayContaining(['AGAIN', 'NEXT', 'MAP']));
    expect(textsOf(s).some(t => /^PAY \.+ \+100$/.test(t))).toBe(true);
    expect(textsOf(s).some(t => /^FUNDS \.+ 1200$/.test(t))).toBe(true);
  });
});

describe('the result\'s keys', () => {
  const key = (code: string, o: Partial<KeyboardEvent> = {}) => ({ code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {}, ...o }) as unknown as KeyboardEvent;
  it('Enter again, M the map, N the next mission, while the result is on; nothing otherwise', () => {
    const pressed: string[] = [];
    let shown = true;
    const keys = resultKeys({ isShown: () => shown, has: id => id !== 'next' || pressed.length < 99, press: id => pressed.push(id) });
    expect(keys.down!(key('Enter'))).toBe(true);
    expect(keys.down!(key('KeyM'))).toBe(true);
    expect(keys.down!(key('KeyN'))).toBe(true);
    expect(keys.down!(key('KeyM', { repeat: true }))).toBe(false);
    expect(keys.down!(key('KeyM', { ctrlKey: true }))).toBe(false);
    expect(keys.down!(key('KeyX'))).toBe(false);
    shown = false;
    expect(keys.down!(key('Enter'))).toBe(false);
    expect(pressed).toEqual(['again', 'map', 'next']);
  });
  it('N does nothing after the last mission (no NEXT on the slide)', () => {
    const pressed: string[] = [];
    const keys = resultKeys({ isShown: () => true, has: id => id !== 'next', press: id => pressed.push(id) });
    expect(keys.down!(key('KeyN'))).toBe(false);
    expect(pressed).toEqual([]);
  });
});

describe('the opening\'s sheets', () => {
  it('FEZ GAMES: the fez outlined over FEZ, GAMES under it, lettered, on the middle line', () => {
    const s = logoSlide(), fez = s.items.find(it => it.kind === 'fez')!, words = s.items.flatMap(it => (it.kind === 'text' ? [it] : []));
    expect(words.map(w => [w.text, w.hand, w.align])).toEqual([['FEZ', 'lettered', 'center'], ['GAMES', 'lettered', 'center']]);
    expect(fez.u).toBeCloseTo(0.5, 9); expect(fez.v).toBeLessThan(words[0]!.v);
    // (A hat a little narrower than the word under it: its foot 0.92 of its height, 0.82 of FEZ's width.)
    expect(((fez.kind === 'fez' ? fez.size : 0) * 0.92) / ASPECT).toBeCloseTo(0.82 * widthOf('FEZ', 'lettered'), 4);
  });
  it('POINT ALPHA 1985: a typed head, the title and 1985 lettered, the typed line under them', () => {
    const t = titleSlide('POINT ALPHA'), texts = t.slide.items.flatMap(it => (it.kind === 'text' ? [[it.text, it.hand]] : []));
    expect(texts).toEqual([['EXERCISE ONLY', 'typed'], ['DTG 140430Z JUN 85', 'typed'], ['POINT ALPHA', 'lettered'], ['1985', 'lettered']]);
    expect([t.line.text, t.line.hand]).toEqual(['OBSERVATION POST ALPHA - RASDORF - GEISA', 'typed']);
  });
});

describe('one black pen', () => {
  it('every mark on every sheet in the black ink', () => {
    const lines = [{ id: 'geisa', name: 'Geisa', year: 1985, isOpen: true, isHere: true }];
    for (const s of [result(true, true), result(false, false), options(3, true), controlsSlide({ left: 'A', right: 'B' }), confirmReset(), graphicsSlide({ rung: presetOf(0), preset: 0, stats: true, live: { gpuMs: 1, cpuMs: 1, w: 1, h: 1 } }), mapsSlide(lines), titleSlide('POINT ALPHA').slide, logoSlide()])
      for (const it of s.items) if ('ink' in it) expect(it.ink).toBe('black');
  });
});

describe('the map\'s menu on the wall', () => {
  const lines = [{ id: 'geisa', name: 'Geisa', year: 1985, isOpen: true, isHere: true }, { id: 'luebeck', name: 'Lübeck Bay', year: 1985, isOpen: true, isHere: false }, { id: 'harz', name: 'The Harz', year: null, isOpen: false, isHere: false }];
  it('a lettered word for each open chapter, the one in the case underlined and last in the keys\' order', () => {
    const s = mapsSlide(lines), words = s.items.flatMap(it => (it.kind === 'word' && it.id !== 'back' ? [it] : []));
    expect(words.map(w => [w.id, w.text, w.hand, !!w.chosen])).toEqual([[mapWordOf('geisa'), 'GEISA', 'lettered', true], [mapWordOf('luebeck'), 'LÜBECK BAY', 'lettered', false]]);
    expect(s.controls).toEqual(['back', mapWordOf('luebeck'), mapWordOf('geisa')]);
    expect(wordsOf(s).filter(w => w.id === 'back').map(w => [w.text, w.hand])).toEqual([['BACK', 'lettered']]);
  });
  it('a chapter not yet open lettered and struck through, taking no press; a year typed only where given', () => {
    const s = mapsSlide(lines);
    expect(s.items.some(it => it.kind === 'text' && it.text === 'THE HARZ')).toBe(true);
    expect(s.items.filter(it => it.kind === 'rule')).toHaveLength(1);
    expect(s.items.filter(it => it.kind === 'text' && it.text === '1985')).toHaveLength(2);
  });
  it('underlines the chosen chapter while its map loads', () => {
    const words = mapsSlide(lines, 'luebeck').items.flatMap(it => (it.kind === 'word' ? [it] : []));
    expect(words.find(w => w.id === mapWordOf('luebeck'))!.chosen).toBe(true);
    expect(words.find(w => w.id === mapWordOf('geisa'))!.chosen).toBe(false);
  });
});

describe('the slide change between two sheets', () => {
  it('the old sheet out in 0.12 s eased in, 0.04 s of bare light, the new one in over 0.18 s: 0.34 s in all', () => {
    expect(SLIDE_CHANGE.outS + SLIDE_CHANGE.bareS + SLIDE_CHANGE.inS).toBeCloseTo(0.34, 9);
    expect(slideChangeAt(0, 1)).toMatchObject({ sheet: 'old', isDone: false }); expect(slideChangeAt(0, 1).x).toBeCloseTo(0, 9);
    // (Eased in: slow at first, the whole way by its end.)
    expect(-slideChangeAt(0.06, 1).x).toBeLessThan(SLIDE_CHANGE.travel * 0.2);
    expect(slideChangeAt(0.13, 1).sheet).toBe('none');
    expect(slideChangeAt(0.16, 1)).toMatchObject({ sheet: 'new' });
    expect(slideChangeAt(0.16, 1).x).toBeCloseTo(SLIDE_CHANGE.travel, 9);
    expect(slideChangeAt(0.34, 1)).toMatchObject({ sheet: 'new', isDone: true }); expect(slideChangeAt(0.34, 1).x).toBeCloseTo(0, 9); expect(slideChangeAt(0.34, 1).skew).toBeCloseTo(0, 9);
  });
  it('deeper: out to the left, in from the right; back the other way', () => {
    expect(slideChangeAt(0.1, 1).x).toBeLessThan(0); expect(slideChangeAt(0.2, 1).x).toBeGreaterThan(0);
    expect(slideChangeAt(0.1, -1).x).toBeGreaterThan(0); expect(slideChangeAt(0.2, -1).x).toBeLessThan(0);
  });
  it('slides the new sheet in as a hand pushes it: never past its place, slowing to rest, its 0.8° skew settling', () => {
    // (The owner, 2026-12-14: "remove the bounce". Each 60 fps frame nearer its place, by less than the frame before.)
    let last = Infinity, step = Infinity;
    for (let t = 0.16; t <= 0.34 + 1e-9; t += 1 / 60) {
      for (const dir of [1, -1] as const) expect(slideChangeAt(t, dir).x * dir).toBeGreaterThanOrEqual(0);
      const x = slideChangeAt(t, 1).x;
      if (last !== Infinity) { expect(last - x).toBeLessThanOrEqual(step + 1e-12); step = last - x; }
      last = x;
    }
    expect(slideChangeAt(0.16, 1).skew).toBeCloseTo((0.8 * Math.PI) / 180, 9);
    expect(Math.abs(slideChangeAt(0.3, 1).skew)).toBeLessThan(Math.abs(slideChangeAt(0.2, 1).skew));
  });
});
