/**
 * How the world is heard from the camera (a video game's audio): the camera's eye placed as the picture places it
 * (src/render/view.ts placeCamera), and for a point of the rules' frame its distance, its level (inverse distance from a
 * reference, and a little louder near the middle of the screen), its pan (left to right across the view), the air's
 * dulling with range, and its Doppler factor from how fast it closes. Pure: the audio's numbers, never its sound.
 *
 * @module
 */
import type { CameraState, Xyz } from '../render/view';

/** The speed of sound, m/s. */
export const SOUND_M_PER_S = 343;

/** The listener: the eye (the rules' frame, z up), the view's right on the ground (unit), and the point looked at. */
export interface Ear { eye: Xyz; right: { x: number; y: number }; at: Xyz }

/** How a point is heard: its distance, m; level 0 to 1; pan -1 to 1; the air's cutoff, Hz. */
export interface Heard { distM: number; gain: number; pan: number; lowHz: number }

/** The ear of camera `c`, the ground under it at `heightAt`. */
export function earOf(c: CameraState, heightAt: (x: number, y: number) => number): Ear {
  const z = heightAt(c.at.x, c.at.y), h = Math.cos(c.el) * c.dist;
  const x = c.at.x - Math.sin(c.az) * h, y = c.at.y - Math.cos(c.az) * h;
  const up = Math.max(z + Math.sin(c.el) * c.dist, heightAt(x, y) + 20);
  return { eye: { x, y, z: up }, right: { x: Math.cos(c.az), y: -Math.sin(c.az) }, at: { x: c.at.x, y: c.at.y, z } };
}

/** The air's cutoff at `distM`: open close by, a dull boom far off. */
export const airLowHz = (distM: number): number => Math.max(300, 18000 * Math.exp(-distM / 2500));

/** How point `p` is heard by `ear`, at full level within `refM` of the eye. */
export function heardAt(ear: Ear, p: Xyz, refM: number): Heard {
  const dx = p.x - ear.eye.x, dy = p.y - ear.eye.y, dz = p.z - ear.eye.z, distM = Math.hypot(dx, dy, dz);
  // Closer to the point looked at is a little louder: what is centred on the screen is what the player attends to.
  const off = Math.hypot(p.x - ear.at.x, p.y - ear.at.y), centre = 1 + 0.5 * Math.exp(-off / Math.max(200, distM * 0.4));
  const across = (dx * ear.right.x + dy * ear.right.y) / Math.max(1, Math.hypot(dx, dy));
  return { distM, gain: Math.min(1, (refM / Math.max(refM, distM)) * centre / 1.5), pan: Math.max(-1, Math.min(1, across * 0.8)), lowHz: airLowHz(distM) };
}

/** The Doppler factor of a source whose distance went from `d0` to `d1` m in `dt` s (above 1 closing), within 0.5 to 2. */
export function dopplerOf(d0: number, d1: number, dt: number): number {
  if (dt <= 0) return 1;
  const closing = Math.max(-0.8 * SOUND_M_PER_S, Math.min(0.8 * SOUND_M_PER_S, (d0 - d1) / dt));
  return Math.max(0.5, Math.min(2, SOUND_M_PER_S / (SOUND_M_PER_S - closing)));
}
