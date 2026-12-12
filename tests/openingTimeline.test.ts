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
import { BEATS, CLOSING_S, fillOrderOf, OPENED, openingAt, SWITCH, SWITCH_LOAD_AT, switchAt, TITLE_AT, TRACE_S, type OpeningInput } from '../src/ui/table/openingTimeline';

const at = (o: Partial<OpeningInput> & { t: number }) => openingAt({ share: 0, doneAt: null, skippedAt: null, ...o });

describe('the opening', () => {
  it('starts on the bare light: no slide, no case', () => {
    const s = at({ t: 0 });
    expect([s.logo, s.year, s.isTitle]).toEqual([0, 0, false]);
    expect(s.caseUp).toBe(Infinity);
  });
  it('pushes the logo slide in from the right past its place, settles it, then pulls it back out', () => {
    expect(at({ t: (BEATS.logoIn[0] + BEATS.logoIn[1]) / 2 }).logo).toBeGreaterThan(0.2);
    const pushes = Array.from({ length: 40 }, (_, k) => at({ t: BEATS.logoIn[0] + ((BEATS.logoIn[1] - BEATS.logoIn[0]) * k) / 39 }).logo);
    expect(Math.max(...pushes)).toBeGreaterThan(1);
    expect(at({ t: BEATS.logoNudge[1] + 0.1 }).logo).toBeCloseTo(1, 1);
    // (At rest square to the light; a slight turn only while it moves.)
    expect(at({ t: BEATS.logoNudge[1] + 0.1 }).logoTurn).toBeCloseTo(0, 12);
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
  it('fills the digits one after another, each from its top down', () => {
    expect(fillOrderOf(0, 0)).toBe(0);
    expect(fillOrderOf(0, 1)).toBeCloseTo(fillOrderOf(1, 0), 12);
    expect(fillOrderOf(2, 0.5)).toBeCloseTo(0.625, 12);
    expect(fillOrderOf(3, 1)).toBe(1);
  });
  it('never opens the case before the loading is done', () => {
    const s = at({ t: 90, share: 0.99 });
    expect([s.latches, s.lid, s.camera, s.done]).toEqual([0, 0, 0, false]);
  });
  it('once done: the slide off, the latches, the lid, the camera, about 3 s in all', () => {
    const doneAt = 20, from = Math.max(doneAt, TITLE_AT + TRACE_S) + BEATS.fullHoldS, go = (dt: number) => at({ t: from + dt, share: 1, doneAt });
    expect(go(-0.01).year).toBeCloseTo(1, 1);
    expect(go(BEATS.slideOffS).year).toBeCloseTo(0, 9);
    expect(go(BEATS.slideOffS + BEATS.latchesS).latches).toBeCloseTo(1, 9);
    expect(go(BEATS.slideOffS + BEATS.latchesS).lid).toBeCloseTo(0, 9);
    expect(go(BEATS.slideOffS + BEATS.latchesS + BEATS.lidS).lid).toBeCloseTo(1, 9);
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

describe('a map\'s switch', () => {
  const shutAt = SWITCH.slideS + SWITCH.lidS, swapAt = shutAt + SWITCH.holdS + SWITCH.nameS;
  it('pulls the mission slide off, then shuts the lid as the camera goes back to the title\'s, the old name pushed on', () => {
    expect(switchAt(0, null)).toMatchObject({ missions: 1, lid: 1, camera: 1, name: 0, isShut: false });
    expect(switchAt(SWITCH.slideS, null).missions).toBeCloseTo(0, 12);
    expect(switchAt(SWITCH.slideS + SWITCH.lidS / 2, null).lid).toBeCloseTo(0.5, 9);
    expect(switchAt(SWITCH.slideS + SWITCH.lidS / 2, null).camera).toBeCloseTo(0.5, 9);
    expect(switchAt(shutAt, null)).toMatchObject({ lid: 0, camera: 0, name: 1, isNew: false, isShut: false });
  });
  it('shut: the old name pulled off, the new one written while none is on, pushed on, then the load', () => {
    expect(switchAt(swapAt - 1e-6, null).name).toBeCloseTo(0, 5);
    expect(switchAt(swapAt, null)).toMatchObject({ name: 0, isNew: true, swap: true, isShut: false });
    expect(switchAt(SWITCH_LOAD_AT, null)).toMatchObject({ name: 1, isNew: true, swap: false, isShut: true });
    expect(switchAt(60, null)).toMatchObject({ lid: 0, name: 1, isShut: true, done: false });
  });
  it('once loaded: the name pulled off, the lid opened as the camera comes back, the mission slide pushed on', () => {
    const doneAt = 9, from = doneAt + SWITCH.holdS;
    expect(switchAt(from + SWITCH.nameS, doneAt)).toMatchObject({ name: 0, lid: 0 });
    expect(switchAt(from + SWITCH.nameS + SWITCH.lidS / 2, doneAt).lid).toBeCloseTo(0.5, 9);
    expect(switchAt(from + SWITCH.nameS + SWITCH.lidS, doneAt)).toMatchObject({ lid: 1, camera: 1, missions: 0 });
    expect(switchAt(from + SWITCH.nameS + SWITCH.lidS + SWITCH.slideS, doneAt)).toMatchObject({ lid: 1, missions: 1, done: true });
    // (Loaded before the new name was even on: the case stays shut until it is.)
    expect(switchAt(SWITCH_LOAD_AT, 0.1)).toMatchObject({ lid: 0, name: 1 });
  });
});
