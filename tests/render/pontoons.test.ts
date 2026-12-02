/**
 * In the strike video game: the pontoon bridge's bays laid along a crossing made for the game
 * (src/render/units/pontoons.ts): over the water only, a bay's length apart, turned along the line, the ramps' banks
 * beyond the first and last bays.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { BAY, deckAt, layBays } from '../../src/render/units/pontoons';

describe('pontoon bays', () => {
  // (A river from x 40 to 250 across a line 290 m long, east to west, bending at its middle.)
  const link = [[0, 0], [145, 10], [290, 0]] as const, isWater = (x: number) => x > 40 && x < 250;

  it('stand on the water only, a bay apart, along the line', () => {
    const all = layBays(link, isWater).bays, bays = all.filter(b => !b.isCorner);
    expect(bays.length).toBeGreaterThan(25);
    // (And one at the bend, over the water, turned halfway.)
    expect(all.filter(b => b.isCorner)).toEqual([expect.objectContaining({ x: 145, y: 10, turn: 0 })]);
    for (const b of bays) expect(isWater(b.x)).toBe(true);
    for (let k = 1; k < bays.length; k++) expect(Math.hypot(bays[k]!.x - bays[k - 1]!.x, bays[k]!.y - bays[k - 1]!.y)).toBeLessThanOrEqual(BAY.length + 0.01);
    expect(bays[0]!.turn).toBeCloseTo(Math.atan2(10, 145));
    expect(bays.at(-1)!.turn).toBeCloseTo(Math.atan2(-10, 145));
  });

  it("lay a track on each bank from the ramp's head to the line's end, and none on dry land", () => {
    const { banks } = layBays(link, isWater);
    expect(banks![0][0]![0]).toBeLessThan(40);
    expect(banks![0].at(-1)).toEqual([0, 0]);
    expect(banks![1][0]![0]).toBeGreaterThan(250);
    expect(banks![1].at(-1)).toEqual([290, 0]);
    expect(layBays(link, () => false)).toEqual({ bays: [], banks: null });
  });

  it('give the ground a driving surface: the deck over the bays, a slope up each ramp, none beside them', () => {
    const decks = [{ ax: 0, ay: 0, za: 1.6, bx: 10, by: 0, zb: 1.6, half: 4 }, { ax: -9, ay: 0, za: 3, bx: 0, by: 0, zb: 1.6, half: 3.5 }];
    expect(deckAt(decks, 5, 3)).toBeCloseTo(1.6);
    expect(deckAt(decks, -4.5, 0)).toBeCloseTo(2.3);
    expect(deckAt(decks, 5, 5)).toBeNull();
    expect(deckAt(decks, 20, 0)).toBeNull();
  });
});
