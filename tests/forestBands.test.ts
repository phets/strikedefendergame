/**
 * The woods' middle bands by a tree's size on the screen (in the strike video game, G1 of the rendering plan): the
 * distance at which a grown tree stands so many CSS px tall, for the battle's view and a narrower one.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { treeDistanceFor } from '../src/render/trees/forest';

describe('the trees by their size on the screen', () => {
  it('puts a grown tree 80 px tall at about 430 m in the battle view (35°, 1,080 px)', () => {
    expect(treeDistanceFor(80, 35, 1080)).toBeGreaterThan(400);
    expect(treeDistanceFor(80, 35, 1080)).toBeLessThan(450);
  });
  it('halves the distance for twice the size, and reaches farther in a narrower view or a taller screen', () => {
    expect(treeDistanceFor(40, 35, 1080)).toBeCloseTo(2 * treeDistanceFor(80, 35, 1080), 6);
    expect(treeDistanceFor(80, 15, 1080)).toBeGreaterThan(2 * treeDistanceFor(80, 35, 1080));
    expect(treeDistanceFor(80, 35, 2160)).toBeCloseTo(2 * treeDistanceFor(80, 35, 1080), 6);
  });
});
