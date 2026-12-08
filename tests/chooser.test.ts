/**
 * The chooser on the endless table (a video game's chapter screen, src/ui/table/chooser.ts): the six dossiers' places
 * and their stepped index tabs, what a press on one does by its chapter's state, the order of the trip to a sand map
 * and back, and the slots a map rises through.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { dossierPlaces, dossierPress, liftOf, ROW, slideOrder, slotsOf } from '../src/ui/table/chooser';
import { TABLE } from '../src/ui/table/tableScene';

const seats = [{ state: 'open' as const }, { state: 'open' as const }, { state: 'locked' as const }, { state: 'coming' as const }, { state: 'coming' as const }, { state: 'coming' as const }];

describe('the dossiers\' places', () => {
  it('lies six in one row, evenly spaced round the table\'s middle', () => {
    const p = dossierPlaces();
    expect(p).toHaveLength(6);
    expect(p[0]!.x + p[5]!.x).toBeCloseTo(0, 12);
    for (let k = 1; k < 6; k++) expect(p[k]!.x - p[k - 1]!.x).toBeCloseTo(ROW.wM + ROW.gapM, 12);
    expect(new Set(p.map(q => q.z)).size).toBe(1);
  });
  it('steps each index tab one cut further right, the first at the far left, the sixth at the far right', () => {
    const p = dossierPlaces();
    for (let k = 1; k < 6; k++) expect(p[k]!.tabX).toBeGreaterThan(p[k - 1]!.tabX);
    expect(p[0]!.tabX - ROW.tabM / 2).toBeCloseTo(-ROW.wM / 2 + 0.01, 12);
    expect(p[5]!.tabX + ROW.tabM / 2).toBeCloseTo(ROW.wM / 2 - 0.01, 12);
  });
  it('slides the left half out to the left and the right half to the right, the middle ones first', () => {
    const p = dossierPlaces();
    expect(p.map(q => q.side)).toEqual([-1, -1, -1, 1, 1, 1]);
    expect(slideOrder(p)).toEqual([2, 1, 0, 0, 1, 2]);
  });
});

describe('a press on a dossier', () => {
  it('opens an open chapter, refuses a locked one and one to come', () => {
    expect(dossierPress(1, seats, false)).toEqual({ kind: 'open', k: 1 });
    expect(dossierPress(2, seats, false)).toEqual({ kind: 'refuse', k: 2 });
    expect(dossierPress(4, seats, false)).toEqual({ kind: 'refuse', k: 4 });
  });
  it('does nothing while a map rises or sinks, or for a dossier that is not there', () => {
    expect(dossierPress(0, seats, true)).toEqual({ kind: 'none' });
    expect(dossierPress(7, seats, false)).toEqual({ kind: 'none' });
  });
});

describe('the trip between the dossiers and a sand map', () => {
  const order = slideOrder(dossierPlaces());
  const steps = Array.from({ length: 101 }, (_, k) => k / 100);
  it('starts with every dossier on its place and the map sunk, and ends with them off and the map up', () => {
    expect(liftOf(0, true, order)).toEqual({ out: [0, 0, 0, 0, 0, 0], up: 0 });
    expect(liftOf(1, true, order)).toEqual({ out: [1, 1, 1, 1, 1, 1], up: 1 });
  });
  it('slides the dossiers off before the map is half up, the middle ones first', () => {
    for (const u of steps) {
      const l = liftOf(u, true, order);
      if (l.up >= 0.5) expect(l.out.every(v => v === 1)).toBe(true);
      expect(l.out[2]).toBeGreaterThanOrEqual(l.out[1]!);
      expect(l.out[1]).toBeGreaterThanOrEqual(l.out[0]!);
    }
  });
  it('going back, sinks the map before the dossiers come back, and ends as the chooser began', () => {
    expect(liftOf(1, false, order)).toEqual({ out: [0, 0, 0, 0, 0, 0], up: 0 });
    expect(liftOf(0, false, order)).toEqual({ out: [1, 1, 1, 1, 1, 1], up: 1 });
    for (const u of steps) {
      const l = liftOf(u, false, order);
      if (l.out.some(v => v < 1)) expect(l.up).toBeLessThan(0.5);
    }
  });
  it('rises and sinks steadily, never back and forth', () => {
    let last = -1;
    for (const u of steps) { const up = liftOf(u, true, order).up; expect(up).toBeGreaterThanOrEqual(last); last = up; }
  });
});

describe('the slots a map rises through', () => {
  it('opens one under the relief\'s plinth and one under the shelf, each larger than what rises', () => {
    const [relief, shelf] = slotsOf(1.2);
    expect(relief).toMatchObject({ x: 0, z: TABLE.reliefZ });
    expect(relief!.w).toBeGreaterThan(TABLE.relief + 0.08);
    expect(relief!.d).toBeGreaterThan(1.28);
    expect(shelf!.z).toBeGreaterThan(relief!.z + relief!.d / 2);
  });
});
