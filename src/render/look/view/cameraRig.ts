/**
 * The battle view's camera (a video game; lookView.ts): placed where the game's camera state says, kept above the drawn
 * ground, shaken by the explosions; and the picture's measures the page reads (a point on the screen, metres a pixel,
 * the ground under the pointer), taken from the camera of the frame on the screen, not the one already moved for the
 * next frame (the page's marks and clicks follow the picture shown).
 *
 * Rendering decides nothing: the rules' x and y are drawn as they are; only heights come from the drawn ground.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import type { CameraState, Xyz } from '../../view';
import type { HeightFn } from '../../types';

/** How far the picking ray is marched, m, its first step, m, and how finely the hit is refined, m. */
const PICK_M: { far: number; step: number; fine: number } = { far: 12000, step: 2, fine: 0.05 };
/** The camera's least height over the ground under it, m (the stand-in view's). */
const CLEARANCE_M = 20;

/** The camera and the picture's measures. */
interface CameraRig {
  /** The canvas's size and place read again (once a frame: read for every streak, puff and mark, they were 8 % of a busy
   * minute's main thread, each read a layout query). */
  measure(): void;
  /** The canvas's box as last measured, CSS px. */
  readonly rect: DOMRect;
  /** The canvas's height as last measured, CSS px (at least 1). */
  readonly viewH: number;
  /** Metres a pixel at (x, y, z) (the area's frame) from the camera being moved for this frame. */
  metresPerPx(x: number, y: number, z: number): number;
  /** Metres a pixel at `p` in the frame on the screen. */
  shownPerPx(p: Xyz): number;
  /** The camera placed where the state says, kept above the drawn ground. */
  place(s: CameraState): void;
  /** The camera shaken by `px` pixels on the screen (the explosions'), round the point it looks at. */
  shake(px: number, s: CameraState): void;
  /** Where the ray from the frame on the screen's camera through page point (px, py) first meets the drawn ground. */
  pick(px: number, py: number): Xyz | null;
  /** `p` on the page (CSS px) in the frame on the screen, and whether it is in front of the camera. */
  project(p: Xyz): { x: number; y: number; isVisible: boolean };
  /** The camera this frame is drawn with, kept as the frame is sent. */
  sending(): void;
  /** The frame sent is on the screen now: its camera the one the measures read. */
  shown(): void;
}

/** The rig of camera `camera` drawing into `canvas` over the drawn ground `heightAt`. */
export function createBattleCameraRig(canvas: HTMLCanvasElement, camera: THREE.PerspectiveCamera, heightAt: HeightFn): CameraRig {
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), v = new THREE.Vector3(), w = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  let rect = canvas.getBoundingClientRect(), viewH = Math.max(1, rect.height);
  /** The camera of the frame on the screen, and of the frame being drawn. */
  const shown = camera.clone(), drawing = camera.clone();
  const metresPerPx = (x: number, y: number, z: number) => (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.distanceTo(w.set(x, z, -y))) / viewH;
  return {
    measure() { rect = canvas.getBoundingClientRect(); viewH = Math.max(1, rect.height); },
    get rect() { return rect; },
    get viewH() { return viewH; },
    metresPerPx,
    shownPerPx: p => (2 * Math.tan((shown.fov * Math.PI) / 360) * shown.position.distanceTo(w.set(p.x, p.z, -p.y))) / viewH,
    place(s) {
      const z = heightAt(s.at.x, s.at.y), h = Math.cos(s.el) * s.dist;
      const x = s.at.x - Math.sin(s.az) * h, y = s.at.y - Math.cos(s.az) * h;
      camera.position.set(x, Math.max(z + Math.sin(s.el) * s.dist, heightAt(x, y) + CLEARANCE_M), -y);
      camera.lookAt(s.at.x, z, -s.at.y);
      camera.updateMatrixWorld();
    },
    shake(px, s) {
      if (px <= 0.05) return;
      const mpp = metresPerPx(s.at.x, s.at.y, heightAt(s.at.x, s.at.y)), t = performance.now() / 1000;
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      camera.position.addScaledVector(right, (Math.sin(t * 83.1) + Math.sin(t * 47.3)) * 0.5 * px * mpp).addScaledVector(up, (Math.sin(t * 71.7) + Math.sin(t * 39.9)) * 0.5 * px * mpp);
      camera.updateMatrixWorld();
    },
    // (Marched, then halved down to PICK_M.fine.)
    pick(px, py) {
      const r = canvas.getBoundingClientRect();
      ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, shown);
      const o = ray.ray.origin, d = ray.ray.direction, at = (t: number) => ({ x: o.x + d.x * t, y: -(o.z + d.z * t), z: o.y + d.y * t });
      const above = (t: number) => { const p = at(t); return p.z - heightAt(p.x, p.y); };
      let t0 = 0, t1 = PICK_M.step;
      while (t1 < PICK_M.far && above(t1) > 0) { t0 = t1; t1 += Math.max(PICK_M.step, t1 * 0.01); }
      if (t1 >= PICK_M.far) return null;
      while (t1 - t0 > PICK_M.fine) { const mid = (t0 + t1) / 2; if (above(mid) > 0) t0 = mid; else t1 = mid; }
      const p = at(t1);
      return { x: p.x, y: p.y, z: heightAt(p.x, p.y) };
    },
    project(p) {
      const r = rect;
      v.set(p.x, p.z, -p.y).project(shown);
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, isVisible: v.z < 1 && v.z > -1 };
    },
    sending() { drawing.copy(camera); },
    shown() { shown.copy(drawing); },
  };
}
