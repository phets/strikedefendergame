/**
 * The unit shelf's motion (a video game): a flight off the shelf leaves the picture by its bottom edge, a flight back
 * ends on the rod at the stand's own heading, the picked hold rests at none and flies at all, a shot's kick runs out.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AIM, FLIGHT, FLY, flightPose, holdPose, kickOf, pose, REST } from '../src/ui/shelf/shelfMotion';

/** The shelf's own camera (src/ui/shelf/shelf.ts loadShelf). */
const camera = (() => { const c = new THREE.PerspectiveCamera(9.6, 6, 0.1, 20); c.position.set(0, 1.45, 2.14); c.lookAt(0, 0.075, 0); c.updateMatrixWorld(); return c; })();
/** Where a flight's pose `p` is on the picture (-1 bottom to 1 top), its seat 0.057 up. */
const onPicture = (p: { x: number; y: number; z: number }): number => new THREE.Vector3(p.x, 0.057 + p.y, -0.02 + p.z).project(camera).y;

describe('the shelf\'s motion', () => {
  it('flies a launch off the picture\'s bottom edge, nose first, and is done', () => {
    const p = pose();
    expect(flightPose('launch', 0, p)).toBe(true);
    expect(p.y).toBeCloseTo(0); expect(p.yaw).toBeCloseTo(REST.yaw);
    expect(flightPose('launch', FLIGHT.launchS, p)).toBe(false);
    expect(onPicture(p)).toBeLessThan(-1.1);
    // (Diving at the end, banked in its turn somewhere on the way.)
    expect(p.pitch).toBeLessThan(0);
    let most = 0;
    for (let t = 0; t < FLIGHT.launchS; t += 0.05) { flightPose('launch', t, p); most = Math.max(most, Math.abs(p.roll)); }
    expect(most).toBeGreaterThan(0.2);
  });

  it('brings a return in from below the picture onto its rod, at the stand\'s heading', () => {
    const p = pose();
    flightPose('back', 0, p);
    expect(onPicture(p)).toBeLessThan(-1.1);
    expect(flightPose('back', FLIGHT.returnS, p)).toBe(false);
    expect(Math.hypot(p.x, p.y, p.z)).toBeLessThan(1e-6);
    expect(p.yaw).toBeCloseTo(REST.yaw); expect(p.roll).toBeCloseTo(REST.roll);
  });

  it('holds a picked aircraft at rest at none and up and swaying at all', () => {
    const p = pose();
    holdPose(0, 3.2, p);
    expect(p).toMatchObject({ y: 0, yaw: REST.yaw, pitch: REST.pitch, roll: REST.roll });
    const rolls = new Set<number>();
    for (let t = 0; t < 4; t += 0.5) { holdPose(1, t, p); expect(p.y).toBeGreaterThan(FLY.up - 2 * FLY.bob); rolls.add(Math.round(p.roll * 100)); }
    expect(rolls.size).toBeGreaterThan(3);
  });

  it('kicks a gun back at once and runs it out again', () => {
    expect(kickOf(-0.1)).toBe(0);
    expect(kickOf(0.04)).toBeCloseTo(1);
    expect(kickOf(AIM.kickS)).toBeCloseTo(0);
  });
});
