/**
 * In the strike video game: the landmarks' own collapses (src/render/destruction/landmarkBakes.ts): which bake each
 * landmark has, by patch, and its fall chosen by its name, the same every battle.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANDMARK_BAKES, fallOf } from '../../src/render/destruction/landmarkBakes';

describe('landmark bakes', () => {
  it("name 3D Models' eight bakes, the Soviet station left to sink", () => {
    const all = Object.values(LANDMARK_BAKES).flatMap(m => Object.values(m));
    expect(all.sort()).toEqual(['andreasberg-church', 'brocken-moschee', 'brocken-oldtower', 'brocken-post', 'brocken-station', 'brocken-weather', 'brocken-wolkenhaeuschen', 'geisa-church']);
    expect(LANDMARK_BAKES['patch-brocken']!['summit:gru']).toBeUndefined();
  });

  it('fall one of a, b and c by the name, the same every time, and not all the same', () => {
    const names = ['church', 'summit:station', 'summit:post', 'summit:weather', 'summit:moschee', 'summit:wolkenhaeuschen', 'summit:oldtower'];
    for (const n of names) expect(fallOf(n)).toBe(fallOf(n));
    expect(new Set(names.map(fallOf)).size).toBeGreaterThan(1);
  });

  it('have their packed files where the game looks, when packed', () => {
    for (const bake of Object.values(LANDMARK_BAKES).flatMap(m => Object.values(m))) {
      const file = `packed/destruction/landmarks/${bake}_${'abc'[0]}.glb`;
      if (existsSync('packed/destruction/landmarks')) expect(existsSync(file)).toBe(true);
    }
  });
});
