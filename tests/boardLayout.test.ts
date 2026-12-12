/**
 * In the strike video game: the whiteboard's panels (a draft behind ?panels=whiteboard, src/ui/board): the slides'
 * layout, a tick dragged to its value, the word a press lands on, and the board fitted under the overlay's camera.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { FIGURE, graphicsSlide, hitAt, mapsSlide, mapWordOf, RESULT_REVEAL, revealAt, widthOf, pauseSlide, resultSlide, scaleBox, scaleOf, scaleU, scaleValue, VOLUME_STEPS, type Box, type Slide } from '../src/ui/board/boardLayout';
import { boardBounds, boardOfSlide, boardPose, KEYSTONE, PICTURE, slideOfBoard } from '../src/ui/board/boardPose';
import { presetOf, SETTINGS } from '../src/render/core/graphicsSettings';
import { resultKeys } from '../src/ui/board/boardKeys';

const result = (won: boolean, hasNext: boolean) => resultSlide({
  won, chapter: 'geisa', n: 3, name: 'South', time: '6:52', pay: 350, currency: 1450, hasNext,
  stars: [{ label: 'HOLD', now: '', target: 'TO END', state: won ? 'met' : 'failed', earned: won }, { label: 'NO LOSS', now: '0', target: '0 LOST', state: 'met', earned: won }, { label: 'AA DOWN', now: '124 s', target: '≤ 90 s', state: 'failed', earned: false }],
});
const wordsOf = (s: Slide) => s.items.flatMap(it => (it.kind === 'word' ? [it] : []));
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
  const slide = pauseSlide({ volumeStep: 6, isMuted: false });
  const boxes = new Map<string, Box>([['map', { u0: 0.14, v0: 0.73, u1: 0.22, v1: 0.79 }], ['again', { u0: 0.38, v0: 0.73, u1: 0.52, v1: 0.79 }], ['resume', { u0: 0.68, v0: 0.72, u1: 0.86, v1: 0.8 }], ['mute', { u0: 0.79, v0: 0.39, u1: 0.89, v1: 0.45 }]]);
  it('finds the word under the press, and a little round it', () => {
    expect(hitAt(slide, boxes, 0.45, 0.76)).toBe('again');
    expect(hitAt(slide, boxes, 0.87, 0.76)).toBe('resume');
    expect(hitAt(slide, boxes, 0.18, 0.795)).toBe('map');
  });
  it('finds a scale near its line, not far over it', () => {
    expect(hitAt(slide, boxes, 0.3, 0.43)).toBe('volume');
    expect(hitAt(slide, boxes, 0.3, 0.3)).toBeNull();
  });
  it('finds nothing on the bare board', () => {
    expect(hitAt(slide, boxes, 0.5, 0.6)).toBeNull();
    expect(hitAt(slide, boxes, 0.5, 0.15)).toBeNull();
  });
  it('a word not yet painted (no box) takes no press', () => {
    expect(hitAt(slide, new Map(), 0.45, 0.76)).toBeNull();
  });
});

describe('the slides\' layout', () => {
  it('the result: WON in blue, LOST in red; again, next and map; the likeliest last', () => {
    const won = result(true, true), lost = result(false, false);
    expect(won.items.find(it => it.kind === 'text' && it.text === 'WON')).toMatchObject({ ink: 'blue' });
    expect(lost.items.find(it => it.kind === 'text' && it.text === 'LOST')).toMatchObject({ ink: 'red' });
    expect(won.controls).toEqual(['again', 'map', 'next']);
    expect(lost.controls).toEqual(['map', 'again']);
    expect(wordsOf(lost).map(w => w.id)).not.toContain('next');
    expect(textsOf(won)).toEqual(expect.arrayContaining(['GEISA  3  SOUTH', '6:52', 'PAY  +350', 'FUNDS  1450', 'NO LOSS', '0 / 0 LOST']));
  });
  it('the result: earned stars filled, met ones ticked blue; a loss crosses the win only, fills none', () => {
    const won = result(true, true), lost = result(false, false);
    expect(won.items.filter(it => it.kind === 'star' && it.isFilled)).toHaveLength(2);
    expect(lost.items.filter(it => it.kind === 'star' && it.isFilled)).toHaveLength(0);
    expect(won.items.flatMap(it => (it.kind === 'tick' ? [it.ink] : []))).toEqual(['blue', 'blue']);
    expect(won.items.filter(it => it.kind === 'cross')).toHaveLength(1);
    expect(lost.items.filter(it => it.kind === 'cross')).toHaveLength(1);
    expect(lost.items.filter(it => it.kind === 'tick')).toHaveLength(0);
  });
  it('the pause: the volume\'s scale at its step, mute ringed when muted, go on the default', () => {
    const p = pauseSlide({ volumeStep: 4, isMuted: true });
    expect(scaleOf(p, 'volume')).toMatchObject({ min: 0, max: VOLUME_STEPS, step: 1, value: 4, figure: '4' });
    expect(scaleOf(p, 'volume')!.marks).toHaveLength(VOLUME_STEPS + 1);
    expect(wordsOf(p).find(w => w.id === 'mute')!.ring).toBe(true);
    expect(wordsOf(pauseSlide({ volumeStep: 4, isMuted: false })).find(w => w.id === 'mute')!.ring).toBe(false);
    expect(p.controls[p.controls.length - 1]).toBe('resume');
  });
  it('the graphics: every setting once, a scale for each lever, a word for each switch, ringed when on', () => {
    const rung = presetOf(0), g = graphicsSlide({ rung, preset: 0, stats: false, live: { gpuMs: null, cpuMs: 7.2, w: 1366, h: 768 } });
    for (const s of SETTINGS) {
      const it = g.items.filter(q => (q.kind === 'word' || q.kind === 'scale') && q.id === s.key);
      expect(it, s.key).toHaveLength(1);
      expect(it[0]!.kind).toBe(s.kind === 'lever' ? 'scale' : 'word');
      if (s.kind === 'cap' && it[0]!.kind === 'word') expect(it[0]!.ring).toBe(rung[s.key]);
    }
    expect(wordsOf(g).filter(w => w.id.startsWith('preset'))).toHaveLength(8);
    expect(wordsOf(g).find(w => w.id === 'preset0')!.ring).toBe(true);
    expect(wordsOf(g).find(w => w.id === 'preset1')!.ring).toBe(false);
    expect(textsOf(g)).toEqual(expect.arrayContaining(['MS 7.2', '1366×768']));
    expect(new Set(g.controls).size).toBe(g.controls.length);
  });
  it('everything stays on the board, inside the sheet', () => {
    const slides = [result(true, true), result(false, false), pauseSlide({ volumeStep: 10, isMuted: false }), graphicsSlide({ rung: presetOf(5), preset: 5, stats: true, live: { gpuMs: 3.1, cpuMs: 16.7, w: 2560, h: 1440 } })];
    for (const s of slides) for (const it of s.items) {
      const us = it.kind === 'scale' ? [it.u0, it.u1] : it.kind === 'rule' ? [it.u0, it.u1] : [it.u];
      const vs = it.kind === 'rule' ? [it.v0, it.v1] : [it.v];
      for (const u of us) { expect(u).toBeGreaterThanOrEqual(0.04); expect(u).toBeLessThanOrEqual(0.96); }
      for (const v of vs) { expect(v).toBeGreaterThanOrEqual(0.05); expect(v).toBeLessThanOrEqual(0.95); }
    }
  });
  it('the graphics columns\' rows never touch', () => {
    const g = graphicsSlide({ rung: presetOf(0), preset: 0, stats: false, live: { gpuMs: null, cpuMs: 1, w: 1, h: 1 } });
    const rows = new Map<number, number[]>();
    for (const it of g.items) if ((it.kind === 'word' || it.kind === 'text') && it.v > 0.2) rows.set(it.u, [...(rows.get(it.u) ?? []), it.v]);
    for (const vs of rows.values()) { const s = [...vs].sort((a, b) => a - b); for (let k = 1; k < s.length; k++) expect(s[k]! - s[k - 1]!).toBeGreaterThan(0.05); }
  });
  it('sized for the monospaced typewriter face: no two writings on a line run into each other, none past the sheet', () => {
    const slides = [result(true, true), pauseSlide({ volumeStep: 10, isMuted: true }), graphicsSlide({ rung: presetOf(0), preset: 0, stats: true, live: { gpuMs: 12.3, cpuMs: 16.7, w: 2560, h: 1440 } }),
      resultSlide({ won: true, chapter: 'geisa', n: 4, name: 'Town Square', time: '12:59', pay: 1200, currency: 99999, hasNext: true, stars: [{ label: 'SPARE TOWN', now: '0 LOST', target: '≤ 1 LOST', state: 'met', earned: true }, { label: 'ALL GROUND', now: '0/3', target: 'FAR EDGE', state: 'met', earned: true }, { label: 'OURS SAFE', now: '247 s', target: '≤ 720 s', state: 'met', earned: true }] })];
    for (const s of slides) {
      const spans = s.items.flatMap(it => {
        if (it.kind === 'scale') return [{ text: `${it.id} line`, v: it.v, u0: it.u0, u1: it.u1, size: FIGURE.size }, { text: `${it.id} ${it.figure}`, v: it.v, u0: it.u1 + FIGURE.gap, u1: it.u1 + FIGURE.gap + widthOf(it.figure, FIGURE.size), size: FIGURE.size }];
        if (it.kind !== 'text' && it.kind !== 'word') return [];
        const w = widthOf(it.text, it.size), u0 = it.align === 'left' ? it.u : it.align === 'right' ? it.u - w : it.u - w / 2;
        return [{ text: it.text, v: it.v, u0, u1: u0 + w, size: it.size }];
      });
      for (const a of spans) {
        expect(a.u0, a.text).toBeGreaterThanOrEqual(0.035); expect(a.u1, a.text).toBeLessThanOrEqual(0.955);
        // (Half a character apart at least: typed words that touch read as one.)
        for (const b of spans) if (a !== b && Math.abs(a.v - b.v) < 0.03) { const gap = (0.3 * Math.max(a.size, b.size)) / 1.333; expect(a.u1 + gap <= b.u0 || b.u1 + gap <= a.u0, `${a.text} | ${b.text}`).toBe(true); }
      }
    }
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
    expect(textsOf(s)).toEqual(expect.arrayContaining(['PAY  +100', 'FUNDS  1200', 'AGAIN', 'NEXT', 'MAP']));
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

describe('the map\'s menu on the wall', () => {
  const lines = [{ id: 'geisa', name: 'Geisa', year: 1985, isOpen: true, isHere: true }, { id: 'luebeck', name: 'Lübeck Bay', year: 1985, isOpen: true, isHere: false }, { id: 'harz', name: 'The Harz', year: null, isOpen: false, isHere: false }];
  it('a typed word for each open chapter, the one in the case ringed and last in the keys\' order', () => {
    const s = mapsSlide(lines), words = s.items.flatMap(it => (it.kind === 'word' ? [it] : []));
    expect(words.map(w => [w.id, w.text, !!w.ring])).toEqual([[mapWordOf('geisa'), 'GEISA', true], [mapWordOf('luebeck'), 'LÜBECK BAY', false]]);
    expect(s.controls).toEqual([mapWordOf('luebeck'), mapWordOf('geisa')]);
  });
  it('a chapter not yet open typed and struck through, taking no press; a year only where given', () => {
    const s = mapsSlide(lines);
    expect(s.items.some(it => it.kind === 'text' && it.text === 'THE HARZ')).toBe(true);
    expect(s.items.filter(it => it.kind === 'rule')).toHaveLength(1);
    expect(s.items.filter(it => it.kind === 'text' && it.text === '1985')).toHaveLength(2);
  });
  it('rings the chosen chapter while its map loads', () => {
    const words = mapsSlide(lines, 'luebeck').items.flatMap(it => (it.kind === 'word' ? [it] : []));
    expect(words.find(w => w.id === mapWordOf('luebeck'))!.ring).toBe(true);
    expect(words.find(w => w.id === mapWordOf('geisa'))!.ring).toBe(false);
  });
});
