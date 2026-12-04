// Where the patch's trees stand (tools/bake/trees.ts).
import { expect, test } from 'vitest';

import { seeded } from '../../tools/bake/fields';
import { placeTrees as place, VARIANTS, type TreeInputs } from '../../tools/bake/trees';

const placeTrees = (t: TreeInputs) => place(t, seeded(1985));

// A 200 m grid of 2 m cells, its west half forest.
const base: TreeInputs = {
  n: 101, step: 2, x0: 0, y0: 0,
  isForest: c => c % 101 < 50,
  heightAt: (x, y) => 300 + x * 0.01 + y * 0.02,
  isClear: () => true,
  lines: [],
  single: [],
};

test('a wood is filled about 6 m apart, inside its cover only, on the ground', () => {
  const trees = placeTrees(base);
  // 100 m × 200 m of forest at about 36 m² a tree, less the edge's gaps.
  expect(trees.length).toBeGreaterThan(400);
  expect(trees.length).toBeLessThan(600);
  for (const t of trees) {
    expect(t.x).toBeLessThan(101);
    expect(t.z).toBeCloseTo(300 + t.x * 0.01 + t.y * 0.02, 6);
    expect(t.variant).toBeGreaterThanOrEqual(0);
    expect(t.variant).toBeLessThan(VARIANTS.length);
  }
});

test("a wood's edge is lower and mostly broadleaved", () => {
  const trees = placeTrees(base), edge = trees.filter(t => t.x > 92), inner = trees.filter(t => t.x > 20 && t.x < 80 && t.y > 20 && t.y < 180);
  expect(edge.length).toBeGreaterThan(0);
  for (const t of edge) expect(t.scale).toBeLessThan(0.9);
  expect(edge.filter(t => t.variant >= 2).length).toBeGreaterThan(edge.length / 2);
  expect(inner.reduce((s, t) => s + t.scale, 0) / inner.length).toBeGreaterThan(0.9);
});

test('no tree where the ground is not clear, and the same trees every bake', () => {
  const clear = { ...base, isClear: (x: number, _y: number, fromHouses: number) => x < 50 && fromHouses > 0 };
  expect(placeTrees(clear).every(t => t.x < 50)).toBe(true);
  expect(placeTrees(base)).toEqual(placeTrees(base));
});

test('a line is planted along a share of its length, off to one side, by its spacing', () => {
  const line = { ...base, isForest: () => false, lines: [{ pts: [0, 100, 0, 2000, 100, 0], offset: 4, every: [10, 10] as [number, number], share: 1, broadleaf: true }] };
  const trees = placeTrees(line);
  expect(trees.length).toBeGreaterThan(180);
  expect(trees.length).toBeLessThanOrEqual(200);
  for (const t of trees) { expect(Math.abs(Math.abs(t.y - 100) - 4.75)).toBeLessThanOrEqual(0.76); expect(t.variant).toBeGreaterThanOrEqual(2); }
  const none = placeTrees({ ...line, lines: [{ ...line.lines[0]!, share: 0 }] });
  expect(none.length).toBe(0);
});

test("a line's spacing runs on over its points: a line of 1 m segments is planted no closer than its spacing", () => {
  const pts: number[] = [];
  for (let x = 0; x <= 200; x++) pts.push(x, 100, 0);
  const trees = placeTrees({ ...base, isForest: () => false, lines: [{ pts, offset: 4, every: [10, 10], share: 1, broadleaf: true }] });
  expect(trees.length).toBeGreaterThanOrEqual(19);
  expect(trees.length).toBeLessThanOrEqual(21);
});

test('the stands of spruce and beech mix at their borders, the same in the bake and as a world builds', async () => {
  const { blendStands } = await import('../../tools/bake/trees');
  const { blendStands: atRuntime } = await import('../../src/render/trees/stands');
  let spruceToBeech = 0, beechToSpruce = 0, same = 0;
  for (let y = 0; y < 3000; y += 7) for (let x = 0; x < 3000; x += 7) {
    const v = (x + y) % 14 < 7 ? 0 : 2;
    const a = blendStands(x, y, v);
    expect(atRuntime(x, y, v)).toBe(a);
    if (v === 0 && a >= 2) spruceToBeech++; else if (v === 2 && a < 2) beechToSpruce++; else same++;
    expect(blendStands(x, y, 4)).toBe(4);
  }
  // (Some trees trade near the borders, both ways; most, away from a border, stay.)
  expect(spruceToBeech).toBeGreaterThan(100);
  expect(beechToSpruce).toBeGreaterThan(100);
  expect(same).toBeGreaterThan(3 * (spruceToBeech + beechToSpruce));
});
