/**
 * The camera's input (the game track's; the projection and its limits are the view's, src/render/view.ts): the wheel
 * zooms, the right button's drag turns and tilts, the middle button's drag and W A S D pan. Always a tilted 3D view
 * (the owner's rule).
 *
 * @module
 */
import type { CameraState } from '../contract/snapshot';
import { bindKeys, type KeyListener } from './keymap';

/** How low and how high the view may tilt, rad. */
export const EL_MIN = 0.2, EL_MAX = 1.45;

/** The camera's limits for a mode (agreed with the engine track, 2026-11-25): how near and how far it may be, m, and,
 * when given, the box the point looked at is kept in (m, the area's frame), so a dressed patch's edge never reads. */
export interface CameraLimits { distMin: number; distMax: number; box?: { x0: number; y0: number; x1: number; y1: number } }

/** How near and how far the battle's camera may be over a dressed patch, m (the engine track's figures): the one
 * source for the look's limits (src/lookMain.ts) and the opening camera (src/game/opening.ts), so the table's dive never
 * lands where the wheel can't follow (the owner, 2026-12-15: BORDER opened at 3.3 km, the wheel's reach 2 km). */
export const BATTLE_REACH = { distMin: 150, distMax: 2000 } as const;

/** The stand-in's limits: the whole area. */
export const AREA_LIMITS: CameraLimits = { distMin: 150, distMax: 40000 };
/** The keys that pan: right and forward. */
const PAN_KEYS: Record<string, [number, number]> = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] };

/** The camera's pan keys: W, A, S, D held in `held` from their press to their release. */
export function panKeys(held: Set<string>): KeyListener {
  return { down: e => { if (e.code in PAN_KEYS) held.add(e.code); }, up: e => { held.delete(e.code); } };
}

/** Listens for the camera's inputs on `el`, moving `v`; the held keys pan each frame by `keyPan`. */
export function listenCamera(el: HTMLElement, v: CameraState, limits: CameraLimits = AREA_LIMITS, signal?: AbortSignal): { keyPan(dt: number): void } {
  const DIST_MIN = limits.distMin, DIST_MAX = limits.distMax;
  /** The point looked at, held inside the box. */
  const keep = () => { const b = limits.box; if (b) { v.at.x = Math.min(b.x1, Math.max(b.x0, v.at.x)); v.at.y = Math.min(b.y1, Math.max(b.y0, v.at.y)); } };
  const held = new Set<string>();
  let drag: { x: number; y: number; button: number } | null = null;
  const pan = (right: number, fwd: number) => {
    v.at.x += Math.cos(v.az) * right + Math.sin(v.az) * fwd;
    v.at.y += -Math.sin(v.az) * right + Math.cos(v.az) * fwd;
    keep();
  };
  el.addEventListener('contextmenu', e => e.preventDefault(), { signal });
  el.addEventListener('wheel', e => { e.preventDefault(); v.dist = Math.min(DIST_MAX, Math.max(DIST_MIN, v.dist * Math.exp(e.deltaY * 0.0015))); }, { passive: false, signal });
  el.addEventListener('pointerdown', e => { if (e.button === 1 || e.button === 2) { drag = { x: e.clientX, y: e.clientY, button: e.button }; el.setPointerCapture(e.pointerId); e.preventDefault(); } }, { signal });
  el.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.button === 2) { v.az += (dx / el.clientWidth) * Math.PI * 2; v.el = Math.min(EL_MAX, Math.max(EL_MIN, v.el + (dy / el.clientHeight) * Math.PI)); return; }
    const mpp = (v.dist * 0.9) / el.clientHeight;
    pan(-dx * mpp, (dy * mpp) / Math.max(0.3, Math.sin(v.el)));
  }, { signal });
  el.addEventListener('pointerup', e => { if (e.button === 1 || e.button === 2) drag = null; }, { signal });
  bindKeys('camera', panKeys(held), signal);
  window.addEventListener('blur', () => held.clear(), { signal });
  return {
    keyPan(dt) {
      for (const k of held) { const [r, f] = PAN_KEYS[k]!; pan(r * v.dist * 0.6 * dt, f * v.dist * 0.6 * dt); }
    },
  };
}
