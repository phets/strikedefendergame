/**
 * The chapter screen's camera views (a video game's case chooser, tableScreen.ts): the opening's over the shut case,
 * the chooser's over the open case, the battle's camera on the table; and the ease the camera moves with.
 * Pure: each takes what it looks at as its arguments.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { CameraState } from '../../contract/snapshot';
import { EXAGGERATION } from './relief';
import type { TableScene } from './tableScene';
import { ZARGES, type ZargesLayout } from './zargesLayout';

/** A view of the camera: where it stands, what it looks at, its field of view (deg). */
export interface Shot { pos: THREE.Vector3; look: THREE.Vector3; fov: number }

/** The battle's field of view (src/render/view.ts), deg. */
export const BATTLE_FOV = 35;

/** The room camera's near plane, m: `share` of its height over the model's highest ground (TABLE.top + `model`),
 * between `least` (the dive's end, at the model's ground) and `most`. */
export const NEAR_PLANE = { model: 0.12, share: 0.25, least: 0.008, most: 0.2 } as const;

/** Eases 0 to 1 (smoother step). */
export const ease = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * v * (v * (6 * v - 15) + 10); };

/** The table's relief as tableCamera reads it. */
export const reliefFrame = (scene: TableScene) => ({ mesh: scene.relief.mesh, w: scene.relief.w, d: scene.relief.d, scale: scene.relief.scale, low: scene.relief.low, exaggeration: EXAGGERATION, cut: scene.relief.cut });

/** The battle's camera `c` (the area's frame) as a camera on the table, the heights raised `exaggeration` times. */
export function onTable(scene: TableScene, c: CameraState, exaggeration: number): Shot {
  const r = scene.relief, h = Math.cos(c.el) * c.dist, at = r.at(c.at.x, c.at.y, 0, exaggeration);
  const from = r.at(c.at.x - Math.sin(c.az) * h, c.at.y - Math.cos(c.az) * h, 0, exaggeration);
  from.y = at.y + Math.sin(c.el) * c.dist * r.scale;
  return { pos: scene.world(from), look: scene.world(at), fov: BATTLE_FOV };
}

/** The chooser's view of the open case (the owner, 2026-12-11: forward, zoomed in, tilted down; the space below the
 * cut-outs to the screen's foot equal to the space above them to the map's edge; the case's lower part out of view):
 * its look down, deg, its field of view, deg, and the map's far edge's margin under the frame's top (a share of the
 * frame's half height). */
export const CASE_VIEW = { pitch: 54, fov: 40, margin: 0.035 } as const;

/** Where `q` lands on the screen's height (-1 foot, 1 top) from a camera at `c` looking down `pitchRad`, field `fovDeg`. */
function screenY(q: THREE.Vector3, c: THREE.Vector3, pitchRad: number, fovDeg: number): number {
  const fwd = new THREE.Vector3(0, -Math.sin(pitchRad), -Math.cos(pitchRad)), up = new THREE.Vector3(0, Math.cos(pitchRad), -Math.sin(pitchRad)), d = q.clone().sub(c);
  return d.dot(up) / (d.dot(fwd) * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2)));
}

/** The chooser's view of case `L` on the table at `topY` (CASE_VIEW): the gap from the map's near edge down to the
 * cut-outs' row equal to the gap from the row's foot to the frame's foot, and the map's far edge just under the frame's
 * top, or where the row's ends would then leave the frame's sides at `aspect`, those ends just inside them (two
 * conditions on the camera's height and place along the table, met by Newton's steps). */
export function caseShot(L: ZargesLayout, topY: number, aspect = 16 / 9): Shot {
  const p = THREE.MathUtils.degToRad(CASE_VIEW.pitch), fov = CASE_VIEW.fov, fwd = new THREE.Vector3(0, -Math.sin(p), -Math.cos(p));
  const far = new THREE.Vector3(0, topY + L.hingeY, L.lidZ - L.innerD / 2), near = new THREE.Vector3(0, topY + L.hingeY, L.hingeZ);
  const rowTop = new THREE.Vector3(0, topY + L.foamY, L.rowTop), rowFoot = new THREE.Vector3(0, topY + L.foamY, L.rowFoot);
  // (The row's outer ends at its foot, the nearest: where they land across, 1 the frame's side.)
  const half = L.pockets.length ? Math.max(...L.pockets.map(q => Math.abs(q.x) + q.w / 2)) + 0.03 : L.innerW / 2;
  const across = (c: THREE.Vector3) => half / (Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect * rowFoot.clone().sub(c).dot(fwd));
  const gaps = (c: THREE.Vector3) => (screenY(near, c, p, fov) - screenY(rowTop, c, p, fov)) - (screenY(rowFoot, c, p, fov) + 1);
  const solve = (first: (c: THREE.Vector3) => number) => {
    const fit = (c: THREE.Vector3) => [first(c), gaps(c)] as const, c = new THREE.Vector3(0, topY + 3, L.hingeZ + 2);
    for (let k = 0; k < 40; k++) {
      const f = fit(c), e = 1e-4, fy = fit(c.clone().setY(c.y + e)), fz = fit(c.clone().setZ(c.z + e));
      const a = (fy[0] - f[0]) / e, b = (fz[0] - f[0]) / e, cc = (fy[1] - f[1]) / e, d = (fz[1] - f[1]) / e, det = a * d - b * cc;
      if (Math.abs(det) < 1e-12) break;
      const dy = (d * f[0] - b * f[1]) / det, dz = (a * f[1] - cc * f[0]) / det;
      c.y -= dy; c.z -= dz;
      if (Math.abs(dy) + Math.abs(dz) < 1e-9) break;
    }
    return c;
  };
  let c = solve(q => screenY(far, q, p, fov) - (1 - 2 * CASE_VIEW.margin));
  if (across(c) > 1 - CASE_VIEW.margin) c = solve(q => across(q) - (1 - CASE_VIEW.margin));
  const dist = (c.y - topY - L.foamY) / Math.sin(p);
  return { pos: c, look: c.clone().addScaledVector(fwd, dist), fov };
}

/** The opening's view: steeply down onto the shut case in the projector's light (CASE_VIEW's field), the case about
 * TITLE_VIEW.share of the frame's width (or of its height, on a narrow window). */
const TITLE_VIEW = { pitch: 72, share: 0.7, lidUp: 0.6 } as const;

/** The opening's view of case `L` on the table at `topY` at window `aspect`. */
export function titleShot(L: ZargesLayout, topY: number, aspect = 16 / 9): Shot {
  const p = THREE.MathUtils.degToRad(TITLE_VIEW.pitch), t = Math.tan(THREE.MathUtils.degToRad(CASE_VIEW.fov / 2));
  const look = new THREE.Vector3(0, topY + TITLE_VIEW.lidUp, L.baseZ + 0.08);
  const dist = Math.max(ZARGES.w / TITLE_VIEW.share / (2 * t * aspect), (ZARGES.d * Math.sin(p)) / TITLE_VIEW.share / (2 * t));
  return { pos: look.clone().add(new THREE.Vector3(0, Math.sin(p), Math.cos(p)).multiplyScalar(dist)), look, fov: CASE_VIEW.fov };
}

/** A shot `u` of the way from `a` to `b` (eased by the caller). */
export function shotBetween(a: Shot, b: Shot, u: number): Shot {
  return { pos: a.pos.clone().lerp(b.pos, u), look: a.look.clone().lerp(b.look, u), fov: a.fov + (b.fov - a.fov) * u };
}
