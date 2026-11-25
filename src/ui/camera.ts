/**
 * The camera's input (the game track's; the projection and its limits are the view's, src/render/view.ts): the wheel
 * zooms, the right button's drag turns and tilts, the middle button's drag and W A S D pan. Always a tilted 3D view
 * (the owner's rule).
 *
 * @module
 */
import type { CameraState } from '../render/view';

/** How low and how high the view may tilt, rad, and how near and far it may be, m. */
const EL_MIN = 0.2, EL_MAX = 1.45, DIST_MIN = 150, DIST_MAX = 40000;
/** The keys that pan: right and forward. */
const PAN_KEYS: Record<string, [number, number]> = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] };

/** Listens for the camera's inputs on `el`, moving `v`; the held keys pan each frame by `keyPan`. */
export function listenCamera(el: HTMLElement, v: CameraState): { keyPan(dt: number): void } {
  const held = new Set<string>();
  let drag: { x: number; y: number; button: number } | null = null;
  const pan = (right: number, fwd: number) => {
    v.at.x += Math.cos(v.az) * right + Math.sin(v.az) * fwd;
    v.at.y += -Math.sin(v.az) * right + Math.cos(v.az) * fwd;
  };
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('wheel', e => { e.preventDefault(); v.dist = Math.min(DIST_MAX, Math.max(DIST_MIN, v.dist * Math.exp(e.deltaY * 0.0015))); }, { passive: false });
  el.addEventListener('pointerdown', e => { if (e.button === 1 || e.button === 2) { drag = { x: e.clientX, y: e.clientY, button: e.button }; el.setPointerCapture(e.pointerId); e.preventDefault(); } });
  el.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.button === 2) { v.az += (dx / el.clientWidth) * Math.PI * 2; v.el = Math.min(EL_MAX, Math.max(EL_MIN, v.el + (dy / el.clientHeight) * Math.PI)); return; }
    const mpp = (v.dist * 0.9) / el.clientHeight;
    pan(-dx * mpp, (dy * mpp) / Math.max(0.3, Math.sin(v.el)));
  });
  el.addEventListener('pointerup', e => { if (e.button === 1 || e.button === 2) drag = null; });
  window.addEventListener('keydown', e => { if (e.code in PAN_KEYS) held.add(e.code); });
  window.addEventListener('keyup', e => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());
  return {
    keyPan(dt) {
      for (const k of held) { const [r, f] = PAN_KEYS[k]!; pan(r * v.dist * 0.6 * dt, f * v.dist * 0.6 * dt); }
    },
  };
}
