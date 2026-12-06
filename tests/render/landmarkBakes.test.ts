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
  it("name 3D Models' eleven bakes, every one in the assets the packer copies: every summit building its own collapse", () => {
    const all = Object.values(LANDMARK_BAKES).flatMap(m => Object.values(m));
    expect(all.sort()).toEqual(['andreasberg-church', 'brocken-gru', 'brocken-hvamast', 'brocken-moschee', 'brocken-newtower', 'brocken-oldtower', 'brocken-post', 'brocken-station', 'brocken-weather', 'brocken-wolkenhaeuschen', 'geisa-church']);
    for (const bake of all) for (const v of ['a', 'b', 'c']) expect(existsSync(`assets/destruction/house-collapse/landmarks/${bake}/collapse_${v}.glb`)).toBe(true);
    // (The summit's model's every building, its gate and wall apart, falls in its own collapse: none left to sink.)
    for (const n of ['gru', 'hvamast', 'moschee', 'newtower', 'oldtower', 'post', 'station', 'weather', 'wolkenhaeuschen']) expect(LANDMARK_BAKES['patch-brocken']![`summit:${n}`]).toBe(`brocken-${n}`);
  });

  it('fall one of a, b and c by the name, the same every time, and not all the same', () => {
    const names = ['church', 'summit:station', 'summit:post', 'summit:weather', 'summit:moschee', 'summit:wolkenhaeuschen', 'summit:oldtower', 'summit:newtower', 'summit:hvamast', 'summit:gru'];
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

describe('landmarks over the buildings the village leaves out', () => {
  it('give a rules blow on the church\'s building to the church, and leave every drawn house its own', async () => {
    const { landmarksOver, createLandmarkFalls } = await import('../../src/render/destruction/landmarkFall');
    const THREE = await import('three/webgpu');
    // (Three buildings: 0 a house the village draws, 1 under the church (left out), 2 far from any landmark.)
    const square = (x: number, y: number) => [x - 5, y - 5, x + 5, y - 5, x + 5, y + 5, x - 5, y + 5];
    const ring = new Float32Array([...square(0, 0), ...square(100, 0), ...square(900, 900)]);
    const over = landmarksOver([0, 4, 8, 12], ring, new Set([0]), [{ name: 'church', x: 102, y: 3 }], { x0: -50, y0: -50, size: 1000 });
    expect([...over]).toEqual([[1, 'church']]);
    // (The battle's fallen names building 1 at 12 s: the church falls then, its standing model gone once its time comes.)
    const church = new THREE.Group();
    church.add(new THREE.Mesh(new THREE.BoxGeometry(10, 20, 10)));
    church.position.set(100, 0, 0);
    const falls = createLandmarkFalls([{ name: 'church', object: church }], () => 0);
    expect(falls.fall(over.get(1)!, 12)).toBe(true);
    falls.update(12 + 10);
    expect(church.visible).toBe(false);
    falls.stand();
    expect(church.visible).toBe(true);
  });
});
