/**
 * The far trees stay upright whatever the camera's tilt (a video game; the owner, 2026-12-21: "trees do a weird graphic
 * behavior where they change orientation as the camera changes inclination"): a stand-in's quad keeps the world's up
 * as its own up (never the camera's), its across level, and it shows its tree from the camera's own elevation, the two
 * pictured frames either side of it blended, each picture taken with the same up as the quad's.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { FRAME_STEP, FRAMES, PADDED, frameCamera, frameExtent, framesFor, quadAxes } from '../../src/render/trees/standInFrames';

/** The view from a tree to a camera `el` radians above the level, its bearing `az`. */
const toward = (el: number, az: number) => new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));

describe('stand-in quad', () => {
  it('keeps the world up as its up and its across level, whatever the pitch', () => {
    for (let deg = 0; deg <= 89; deg += 7) for (const az of [0, 1, 2.5, -2]) {
      const to = toward((deg * Math.PI) / 180, az), { right, up } = quadAxes(to);
      expect(right.y).toBeCloseTo(0, 9);
      expect(up.y).toBeGreaterThanOrEqual(0);
      expect(up.dot(to)).toBeCloseTo(0, 6);
      expect(up.dot(right)).toBeCloseTo(0, 6);
      // The world's up as the camera sees it: in the upright plane through the view, at the view's own tilt.
      const worldUpSeen = new THREE.Vector3(0, 1, 0).sub(to.clone().multiplyScalar(to.y)).normalize();
      expect(up.distanceTo(worldUpSeen)).toBeLessThan(1e-6);
    }
  });
  it('turns only about the upright as the camera goes round', () => {
    // Level, its up is the world's, from every bearing.
    for (const az of [0, 0.7, 2, 3.1]) expect(quadAxes(toward(0, az)).up.distanceTo(new THREE.Vector3(0, 1, 0))).toBeLessThan(1e-6);
  });
});

describe('stand-in frames', () => {
  it('blend the two frames either side of the camera elevation', () => {
    for (let deg = 0; deg <= 90; deg += 3) {
      const el = (deg * Math.PI) / 180, { lower, t } = framesFor(el);
      expect(lower).toBeGreaterThanOrEqual(0);
      expect(lower).toBeLessThanOrEqual(FRAMES - 2);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(1);
      expect((lower + t) * FRAME_STEP).toBeCloseTo(el, 9);
    }
  });
  it('picture the tree from the side at the lowest and from straight above at the highest', () => {
    expect(frameExtent(20, 8, 0)).toBeCloseTo(20 * PADDED, 9);
    expect(frameExtent(20, 8, (FRAMES - 1) * FRAME_STEP)).toBeCloseTo(8 * PADDED, 9);
  });
  it('each picture its frame with the quad up it is drawn on', () => {
    for (let k = 0; k < FRAMES; k++) {
      const camera = frameCamera(k, 20, 8), el = k * FRAME_STEP;
      const camUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const camBack = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2);
      const to = toward(el, 0), { right, up } = quadAxes(to);
      expect(camBack.distanceTo(to)).toBeLessThan(1e-6);
      expect(camUp.distanceTo(up)).toBeLessThan(1e-6);
      expect(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).distanceTo(right)).toBeLessThan(1e-6);
      // Its picture spans the tree's upright cylinder seen from there, with the margin.
      expect(camera.top - camera.bottom).toBeCloseTo(frameExtent(20, 8, el), 9);
    }
  });
});
