/**
 * The stopwatch's outline (in the strike video game; src/ui/watchOutline.ts): the hull of its shown meshes on its
 * picture, and the presses' block clipped to it, so a press beside the drawn watch reaches the map.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { clipPathOf, hullOf, outlineOf } from '../src/ui/watchOutline';

describe('the outline of the stopwatch on its picture', () => {
  it('a hull keeps the corners and drops the points inside', () => {
    const square = [{ u: 0, v: 0 }, { u: 1, v: 0 }, { u: 1, v: 1 }, { u: 0, v: 1 }];
    const hull = hullOf([...square, { u: 0.5, v: 0.5 }, { u: 0.2, v: 0.7 }, { u: 0.5, v: 0 }]);
    expect(hull).toHaveLength(4);
    for (const c of square) expect(hull).toContainEqual(c);
  });

  it('a disc seen straight on gives a round outline inside the picture, its box the disc\'s', () => {
    const root = new THREE.Group(), disc = new THREE.Mesh(new THREE.CircleGeometry(1, 48));
    const hidden = new THREE.Mesh(new THREE.PlaneGeometry(10, 10)); hidden.visible = false;
    root.add(disc, hidden);
    const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 10); camera.position.set(0, 0, 5);
    const hull = outlineOf(root, camera);
    expect(hull.length).toBeGreaterThan(40);
    const us = hull.map(q => q.u), vs = hull.map(q => q.v);
    // (The disc spans the middle half of the picture: the hidden plane, ten wide, is left out.)
    expect(Math.min(...us)).toBeCloseTo(0.25, 3); expect(Math.max(...us)).toBeCloseTo(0.75, 3);
    expect(Math.min(...vs)).toBeCloseTo(0.25, 3); expect(Math.max(...vs)).toBeCloseTo(0.75, 3);
    // (A corner of the picture's box is outside the outline: the old block's dead zone.)
    for (const q of hull) expect(Math.hypot(q.u - 0.5, q.v - 0.5)).toBeLessThan(0.2501);
  });

  it('its clip-path is a polygon in % of the block, none without an outline', () => {
    expect(clipPathOf([{ u: 0, v: 0 }, { u: 1, v: 0 }, { u: 0.5, v: 1.2 }])).toBe('polygon(0.00% 0.00%, 100.00% 0.00%, 50.00% 100.00%)');
    expect(clipPathOf([{ u: 0, v: 0 }])).toBe('none');
  });
});
