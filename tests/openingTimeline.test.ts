/**
 * The opening's timeline (a video game's first screen, src/ui/table/openingTimeline.ts; the owner's opening and his
 * loading, 2026-12-11: "The world must be built when the scene is static and only the 1985 is being filled in"): the
 * logo slide in from the right and out again, the case dropped and settled, the year's slide on; then a still title
 * frame, 1985 filled at the loading's true share; once done the slide off, the latches, the lid and the camera (about
 * 3 s); a click skipping to the title frame.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { HAND_TAIL_S } from '../src/ui/board/handPush';
import { BEATS, CLOSING_S, OPENED, typedOrderOf, openingAt, SWITCH, switchAt, TITLE_AT, TRACE_S, wallSlideOf, type OpeningInput } from '../src/ui/table/openingTimeline';

const at = (o: Partial<OpeningInput> & { t: number }) => openingAt({ share: 0, doneAt: null, skippedAt: null, ...o });

describe('the opening', () => {
  it('opens on the wall\'s screen, and stays up there until the title is full and the loading done', () => {
    for (const t of [0, 2, 5, 7, 30]) expect(at({ t, share: 0.5 }).wall).toBe(1);
  });
  it('puts FEZ GAMES on the wall from the clock\'s start, even after the later beats were drawn behind the olive screen', () => {
    // (Those beats, 4.7 s, 6 s and 12 s done, are drawn first; the clock then starts at 0.)
    for (const t of [4.7, 6, 12]) expect(wallSlideOf(t, at({ t, share: t > 10 ? 1 : 0, doneAt: t > 10 ? 0 : null }))).toBe('title');
    for (const t of [0, 0.4, 1, 2.6, 3.9]) expect(wallSlideOf(t, at({ t }))).toBe('logo');
    expect(at({ t: 2.6 }).logo).toBeGreaterThan(0.99);
    expect(wallSlideOf(BEATS.logoOut[1], at({ t: BEATS.logoOut[1] }))).toBe('title');
  });
  it('puts the title up at once on a skip during the logo', () => {
    expect(wallSlideOf(1.2, at({ t: 1.2, skippedAt: 1 }))).toBe('title');
  });
  it('starts on the bare light: no slide, no case', () => {
    const s = at({ t: 0 });
    expect([s.logo, s.year, s.isTitle]).toEqual([0, 0, false]);
    expect(s.caseUp).toBe(Infinity);
  });
  it("pushes the logo slide in from the right by a hand, square on its place by its push's end, then pulls it back out", () => {
    expect(at({ t: (BEATS.logoIn[0] + BEATS.logoIn[1]) / 2 }).logo).toBeGreaterThan(0.2);
    // (The hand's error (handPush.ts) landed, then squared within the push's beats: the title frame still from TITLE_AT.)
    const hands = { logo: { along: -0.015, across: 0.008, turn: -0.012, pauseS: 0.15, fixS: 0.25 }, year: { along: 0.01, across: -0.005, turn: 0.01, pauseS: 0.15, fixS: 0.25 } };
    const landed = at({ t: BEATS.logoIn[1] - HAND_TAIL_S + 0.05, hands });
    expect(landed.logo).toBeCloseTo(1 + 0.015 / 1.15, 9); expect(landed.logoDown).toBeCloseTo(0.008, 9); expect(landed.logoTurn).toBeCloseTo(-0.012, 9);
    expect(at({ t: BEATS.logoIn[1], hands })).toMatchObject({ logo: 1, logoDown: 0, logoTurn: 0 });
    expect(at({ t: TITLE_AT, hands })).toMatchObject({ year: 1, yearDown: 0, yearTurn: 0 });
    expect(at({ t: BEATS.logoIn[1] + 0.1 }).logo).toBe(1);
    // (At rest square to the light; a slight turn only while it moves.)
    expect(at({ t: BEATS.logoIn[1] + 0.1 }).logoTurn).toBeCloseTo(0, 12);
    expect(Math.abs(at({ t: BEATS.logoIn[0] + 0.2 }).logoTurn)).toBeGreaterThan(0);
    expect(at({ t: BEATS.logoOut[1] }).logo).toBe(0);
  });
  it('drops the case from above, a thud, a small rock, settled', () => {
    expect(at({ t: BEATS.drop - 0.01 }).caseUp).toBe(Infinity);
    expect(at({ t: BEATS.drop + 0.05 }).caseUp).toBeGreaterThan(0.3);
    const rocks = Array.from({ length: 30 }, (_, k) => Math.abs(at({ t: BEATS.drop + BEATS.fallS + (k / 29) * BEATS.rockS }).caseRock));
    expect(Math.max(...rocks)).toBeGreaterThan(0.005);
    const settled = at({ t: BEATS.drop + BEATS.fallS + BEATS.rockS + 0.01 });
    expect([settled.caseUp, settled.caseRock]).toEqual([0, 0]);
  });
  it('stands still on the title frame from TITLE_AT, the loading\'s time, nothing filled before it', () => {
    expect(at({ t: TITLE_AT - 0.01, share: 0.5 }).isTitle).toBe(false);
    expect(at({ t: TITLE_AT - 0.01, share: 0.5 }).fill).toBe(0);
    const a = at({ t: TITLE_AT + 1, share: 0.3 }), b = at({ t: TITLE_AT + 9, share: 0.3 });
    expect(a.isTitle).toBe(true);
    expect({ ...a, fill: 0, trace: 0 }).toEqual({ ...b, fill: 0, trace: 0 });
    expect(a.year).toBeCloseTo(1, 1);
  });
  it('traces 1985\'s outline first, digit after digit, the fill never ahead of the tracing', () => {
    expect(at({ t: TITLE_AT - 0.1 }).trace).toBe(0);
    expect(at({ t: TITLE_AT + TRACE_S / 2, share: 0.9 }).trace).toBeCloseTo(0.5, 9);
    expect(at({ t: TITLE_AT + TRACE_S / 2, share: 0.9 }).fill).toBeCloseTo(0.5, 9);
    expect(at({ t: TITLE_AT + TRACE_S, share: 0 }).trace).toBeCloseTo(1, 9);
  });
  it('fills 1985 at the loading\'s true share, never more', () => {
    expect(at({ t: TITLE_AT + 2, share: 0.3 }).fill).toBeCloseTo(0.3, 12);
    expect(at({ t: TITLE_AT + 2, share: 0.7 }).fill).toBeCloseTo(0.7, 12);
    expect(at({ t: TITLE_AT + 2, share: 0.7, doneAt: TITLE_AT + 2 }).fill).toBe(1);
  });
  it('types the title\'s line out one character after another: none at the start, the whole at the end', () => {
    expect(typedOrderOf(0, 40)).toBeGreaterThan(0);
    expect(typedOrderOf(19, 40)).toBeCloseTo(0.5, 12);
    expect(typedOrderOf(39, 40)).toBe(1);
    for (let k = 1; k < 40; k++) expect(typedOrderOf(k, 40)).toBeGreaterThan(typedOrderOf(k - 1, 40));
  });
  it('never opens the case before the loading is done', () => {
    const s = at({ t: 90, share: 0.99 });
    expect([s.latches, s.lid, s.camera, s.done]).toEqual([0, 0, 0, false]);
  });
  it('once done: the slide off, the camera down from the wall, the latches, the lid, the camera\'s ease, about 3 s in all', () => {
    const doneAt = 20, from = Math.max(doneAt, TITLE_AT + TRACE_S) + BEATS.fullHoldS, go = (dt: number) => at({ t: from + dt, share: 1, doneAt });
    const down = BEATS.slideOffS + BEATS.wallS;
    expect(go(-0.01).year).toBeCloseTo(1, 1);
    expect(go(-0.01).wall).toBe(1);
    expect(go(BEATS.slideOffS).year).toBeCloseTo(0, 9);
    expect(go(BEATS.slideOffS).wall).toBeCloseTo(1, 9);
    expect(go(BEATS.slideOffS + BEATS.wallS / 2).wall).toBeCloseTo(0.5, 9);
    expect(go(down).wall).toBeCloseTo(0, 9);
    expect(go(down).latches).toBeCloseTo(0, 9);
    expect(go(down + BEATS.latchesS).latches).toBeCloseTo(1, 9);
    expect(go(down + BEATS.latchesS).lid).toBeCloseTo(0, 9);
    expect(go(down + BEATS.latchesS + BEATS.lidS).lid).toBeCloseTo(1, 9);
    expect(CLOSING_S).toBeGreaterThan(2.5);
    expect(CLOSING_S).toBeLessThan(3.5);
    expect(go(CLOSING_S - 0.05).done).toBe(false);
    expect(go(CLOSING_S).done).toBe(true);
  });
  it('skips the first part on a click: the title frame at once', () => {
    const s = at({ t: 1 + TRACE_S, share: 0.2, skippedAt: 1 });
    expect(s.logo).toBe(0);
    expect([s.caseUp, s.caseRock]).toEqual([0, 0]);
    expect(s.isTitle).toBe(true);
    expect(s.fill).toBeCloseTo(0.2, 12);
  });
  it('stands open at its end', () => {
    expect(OPENED).toMatchObject({ lid: 1, latches: 1, camera: 1, logo: 0, year: 0, fill: 1, done: true, caseUp: 0, isTitle: false });
  });
});

describe('a map\'s switch from the wall\'s menu', () => {
  it('pulls the mission slide off the map, then loads, the camera still up at the wall', () => {
    expect(switchAt(0, null)).toMatchObject({ missions: 1, isLoading: false, isDown: false, done: false });
    expect(switchAt(SWITCH.slideS, null)).toMatchObject({ isLoading: true, isDown: false });
    expect(switchAt(SWITCH.slideS, null).missions).toBeCloseTo(0, 12);
    expect(switchAt(60, null)).toMatchObject({ missions: 0, isLoading: true, isDown: false, done: false });
  });
  it('once loaded: the camera down from the wall, then the new map\'s mission slide on', () => {
    const doneAt = 3, from = doneAt + SWITCH.holdS;
    expect(switchAt(from - 1e-6, doneAt)).toMatchObject({ isDown: false });
    expect(switchAt(from, doneAt)).toMatchObject({ isDown: true, missions: 0, done: false });
    expect(switchAt(from + SWITCH.wallS + SWITCH.missionsS / 2, doneAt).missions).toBeCloseTo(0.5, 9);
    expect(switchAt(from + SWITCH.wallS + SWITCH.missionsS, doneAt)).toMatchObject({ missions: 1, done: true });
    // (Loaded before the old slide was even off: the camera stays up until it is.)
    expect(switchAt(SWITCH.slideS, 0.1)).toMatchObject({ isDown: false });
  });
});
