/**
 * Each area's road graph made once on the page (a video game; src/game/roadGraphs.ts): made in pieces behind the sand
 * table it is the very graph made at once, and the battle then finds it made.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import type { Road } from '../src/area/area';
import { roadGraph, roadGraphInPieces } from '../src/rules/roadGraph';
import { graphOf, prepareGraph } from '../src/game/roadGraphs';

/** A town of crossing streets: 30 east-west and 30 north-south, each crossing the others at their points. */
const town = (): Road[] => [
  ...Array.from({ length: 30 }, (_, j) => ({ kind: 'minor' as const, pts: Array.from({ length: 31 }, (_, i) => [i * 50, j * 50] as [number, number]) })),
  ...Array.from({ length: 30 }, (_, i) => ({ kind: 'track' as const, pts: Array.from({ length: 31 }, (_, j) => [i * 50 + 25, j * 50] as [number, number]) })),
] as Road[];

describe('the road graph in pieces', () => {
  it('is the graph made at once', () => {
    const roads = [...town(), ...town(), ...town(), ...town()];
    let pieces = 0;
    const g = roadGraphInPieces(roads);
    let r = g.next();
    for (; !r.done; r = g.next()) pieces++;
    expect(pieces).toBeGreaterThan(0);
    expect(r.value).toEqual(roadGraph(roads));
  });

  it('is made behind the table once, and the battle finds it', async () => {
    const roads = town();
    let steps = 0;
    await prepareGraph(roads, { step: async () => { steps++; }, longest: () => 0 });
    const made = graphOf(roads);
    expect(made).toEqual(roadGraph(roads));
    expect(graphOf(roads)).toBe(made);
    await prepareGraph(roads, { step: async () => { steps++; }, longest: () => 0 });
    expect(steps).toBeLessThan(5);
  });
});
