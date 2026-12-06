/**
 * The tracks' runs and the vehicles' levels (src/render/units/trackScroll.ts, lookUnits.ts).
 *
 * @module
 */

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HIGHLIGHT, LEVEL_PX, highlightAt, levelAt, motionOf } from '../../src/render/units/lookUnits';
import { VEHICLE_MODEL_OF as MODELS } from '../../src/render/units/modelIds';
import { linkLength, createTrackRuns } from '../../src/render/units/trackScroll';

const pose = (x: number, y: number, heading: number) => ({ id: 'u1', type: 't72', x, y, z: 0, heading, turret: 0, gun: 0, speed: 0, number: 0, health: 1, body: 5.7 });

describe('track runs', () => {
  it('runs both tracks forward as the vehicle drives ahead, and back as it reverses', () => {
    const runs = createTrackRuns();
    runs.of(pose(0, 0, 0), 1.4);
    expect(runs.of(pose(0, 3, 0), 1.4)).toMatchObject({ left: 3, right: 3 });
    expect(runs.of(pose(0, 2, 0), 1.4)).toMatchObject({ left: 2, right: 2 });
  });
  it('runs the left track further on a turn to the right (the heading growing)', () => {
    const runs = createTrackRuns();
    runs.of(pose(0, 0, 0), 1.4);
    const r = runs.of(pose(0, 0, 0.5), 1.4);
    expect(r.left).toBeCloseTo(0.7);
    expect(r.right).toBeCloseTo(-0.7);
  });
  it('starts again after a jump in time', () => {
    const runs = createTrackRuns();
    runs.of(pose(0, 0, 0), 1.4);
    runs.of(pose(0, 5, 0), 1.4);
    expect(runs.of(pose(500, 5, 0), 1.4)).toMatchObject({ left: 0, right: 0 });
  });
});

describe('levels', () => {
  it('takes the near level large on the screen, the far one small, the middle between', () => {
    expect(levelAt(LEVEL_PX.near)).toBe(0);
    expect(levelAt(LEVEL_PX.near - 1)).toBe(1);
    expect(levelAt(LEVEL_PX.far)).toBe(1);
    expect(levelAt(LEVEL_PX.far - 1)).toBe(2);
  });
});

describe('link length', () => {
  it('is the length of track one link tile covers', () => {
    // A strip 0.4 m long mapped onto the whole outer tile (v 0.894531 … 0.925781) along its length.
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.6, 0, 0, 0, 0, 0.4, 0.6, 0, 0.4], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0.4, 0.894531, 0.5, 0.894531, 0.4, 0.925781, 0.5, 0.925781], 2));
    geo.setIndex([0, 2, 1, 1, 2, 3]);
    expect(linkLength(geo)).toBeCloseTo(0.4, 1);
  });
});

describe('highlight', () => {
  it('is full small on the screen, faint at FAINT_PX, and gone from twice that', () => {
    expect(highlightAt(HIGHLIGHT.FULL_PX)).toBe(1);
    expect(highlightAt(HIGHLIGHT.FAINT_PX)).toBeCloseTo(HIGHLIGHT.faint);
    expect(highlightAt(HIGHLIGHT.FAINT_PX * 1.5)).toBeCloseTo(HIGHLIGHT.faint / 2);
    expect(highlightAt(HIGHLIGHT.FAINT_PX * 2)).toBe(0);
  });
});

describe('vehicle models', () => {
  it('draws each type the waves send with its own model', () => {
    expect(MODELS).toMatchObject({ t72: 't72', zsu234: 'zsu23_4', sa9: 'sa9' });
  });
  it('turns the turret, raises the gun, the guns and the launcher, spins the dish, and moves nothing else', () => {
    expect(motionOf('turret')).toBe('turret');
    expect(motionOf('turret_2')).toBe('turret');
    for (const n of ['gun', 'guns', 'launcher_1']) expect(motionOf(n)).toBe('raise');
    expect(motionOf('radar')).toBe('spin');
    for (const n of ['hull', 'box_1', 'tracks_L', 'muzzle_3']) expect(motionOf(n)).toBeNull();
  });
});
