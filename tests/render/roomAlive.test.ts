/**
 * The ops room's working rhythms (src/ui/room/aliveTimes.ts; in the strike video game, the ops-room main screen alive,
 * the owner's of 2026-12-19): the clock keeps Zulu time with a stepping second hand; the tube falters rarely, briefly
 * and never goes out or strobes; a call
 * blinks a few times and stops; the map's lamps pulse within their range.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { CALLS, clockAngles, FLICKER, flickerAt, LAMP_PULSE, lampPulseAt, phoneLampAt, TV, tvAt, type ClockHands, type TvState } from '../../src/ui/room/aliveTimes';

const TURN = Math.PI * 2;
const hands = (): ClockHands => ({ hour: 0, minute: 0, second: 0 });

describe('the ops room clock', () => {
  it('shows Zulu time', () => {
    const h = clockAngles(Date.UTC(1985, 5, 1, 15, 30, 45, 500), hands());
    expect(h.hour).toBeCloseTo((3.5 + 45.5 / 3600) / 12 * TURN, 5);
    expect(h.minute).toBeCloseTo((30 + 45.5 / 60) / 60 * TURN, 5);
    expect(h.second).toBeCloseTo(45 / 60 * TURN, 5);
  });
  it('steps its second hand: still within a second, moved at its start', () => {
    const at = (ms: number) => clockAngles(Date.UTC(1985, 0, 1, 0, 0, 10) + ms, hands()).second;
    expect(at(200)).toBeCloseTo(at(900), 9);
    expect(at(0)).toBeCloseTo(9 / 60 * TURN, 5);
    expect(at(40)).toBeGreaterThan(at(0));
    expect(at(40)).toBeLessThan(at(200));
  });
  it('is at twelve at midnight', () => {
    const h = clockAngles(Date.UTC(1985, 0, 1) + 500, hands());
    expect(h.hour).toBeCloseTo(0, 3); expect(h.minute).toBeCloseTo(0, 2); expect(h.second).toBeCloseTo(0, 9);
  });
});

describe('the faltering tube', () => {
  const step = 0.005, until = 6000;
  it('never goes out, and is steady most of the time', () => {
    let low = 1, steady = 0, n = 0;
    for (let t = 0; t < until; t += step, n++) { const k = flickerAt(t); low = Math.min(low, k); if (k === 1) steady++; }
    expect(low).toBeGreaterThanOrEqual(1 - FLICKER.depth[1] - 1e-9);
    expect(steady / n).toBeGreaterThan(0.99);
  });
  it('falters at most once a slot, briefly, in at most three dips (no strobe)', () => {
    for (let slot = 0; slot < until / FLICKER.slotS; slot++) {
      let dips = 0, was = 1, first = Infinity, last = -Infinity;
      for (let t = slot * FLICKER.slotS; t < (slot + 1) * FLICKER.slotS; t += step) {
        const k = flickerAt(t);
        if (k < 1 && was === 1) dips++;
        if (k < 1) { first = Math.min(first, t); last = t; }
        was = k;
      }
      expect(dips).toBeLessThanOrEqual(FLICKER.dips[1]);
      if (dips) expect(last - first).toBeLessThanOrEqual(FLICKER.durS[1]);
    }
  });
  it('happens now and then', () => {
    let events = 0;
    for (let slot = 0; slot < 100; slot++) {
      let any = false;
      for (let t = slot * FLICKER.slotS; t < (slot + 1) * FLICKER.slotS && !any; t += step) any = flickerAt(t) < 1;
      if (any) events++;
    }
    expect(events).toBeGreaterThan(15); expect(events).toBeLessThan(75);
  });
});

describe('the phones\' line lamps', () => {
  it('ring one phone at a time, a few blinks and then out', () => {
    for (let slot = 0; slot < 60; slot++) {
      let ons = 0;
      const ringing = new Set<number>();
      let was = 0;
      for (let t = slot * CALLS.slotS; t < (slot + 1) * CALLS.slotS; t += 0.01) {
        let lit = 0;
        for (let p = 0; p < 3; p++) if (phoneLampAt(t, p, 3)) { lit++; ringing.add(p); }
        if (lit && !was) ons++;
        was = lit;
      }
      expect(ringing.size).toBeLessThanOrEqual(1);
      // (The blinks, and the line held steady after them when picked up elsewhere.)
      expect(ons).toBeLessThanOrEqual(CALLS.blinks[1] + 1);
      if (ons) expect(ons).toBeGreaterThanOrEqual(CALLS.blinks[0]);
    }
  });
});

describe('the map\'s mission lamps', () => {
  it('pulse slowly within their range, out of step with each other', () => {
    for (let t = 0; t < LAMP_PULSE.periodS; t += 0.05) {
      const k = lampPulseAt(t, 0);
      expect(k).toBeGreaterThanOrEqual(1 - LAMP_PULSE.dim - 1e-9); expect(k).toBeLessThanOrEqual(1 + 1e-9);
    }
    expect(lampPulseAt(1, 0)).not.toBeCloseTo(lampPulseAt(1, 1), 3);
  });
});

describe('the recon TV', () => {
  it('holds each picture, then rolls into the next, static only in the roll', () => {
    const s: TvState = { shown: 0, next: 0, roll: 0, noise: 0 };
    tvAt(1, s);
    expect([s.shown, s.next, s.roll, s.noise]).toEqual([0, 1, 0, 0]);
    tvAt(TV.holdS + TV.rollS / 2, s);
    expect(s.roll).toBeCloseTo(0.5); expect(s.noise).toBeCloseTo(1);
    tvAt(TV.holdS + TV.rollS + 0.01, s);
    expect([s.shown, s.next, s.roll]).toEqual([1, 2, 0]);
    tvAt(TV.pictures * (TV.holdS + TV.rollS) + 0.5, s);
    expect(s.shown).toBe(0);
  });
});
