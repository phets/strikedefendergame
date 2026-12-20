/**
 * The stand-in's aircraft (until the engine track's models): each a flat arrowhead at its true height on its heading,
 * larger than life so it reads from far off (balance before realism), with a thin line straight down to its spot on
 * the ground and its shadow there, so low and high read at a glance. Blue-grey unhurt, darkening as it loses hit points;
 * one shot down is drawn falling (the page hands it in with its health 0).
 *
 * Where a model flies in the arrowhead's place (lookAircraft.ts), the arrowhead and its flat shadow are both left out:
 * the model casts its own shadow, and the arrowhead's, 140 m across under a 15 m aircraft, read as a big dark triangle
 * trailing every aircraft and helicopter (the owner, 2026-12-20). The drop line is kept for them.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { sharedGeometry } from '../disposeScene';
import type { AircraftPose } from '../../contract/snapshot';


/** The most aircraft drawn at once. */
const MAX = 16;
/** The arrowhead's length and span, m (faked larger than life, as the vehicles are). */
const LENGTH = 140, SPAN = 120;
/** The least length it is drawn on screen, px: an aircraft is never compared with a hit's area, so a floor on screen
 * is honest here. */
const LEAST_PX = 30;
/** The most it is drawn on screen, px (the lead: passing near the camera it filled a quarter of the frame and hid the
 * target). */
const MOST_PX = 60;

/** The aircraft layer: added to a scene (on camera layer `layer`; the arrowhead itself only if `arrow`), updated each
 * frame. */
export function createAircraftLayer(scene: THREE.Scene, layer = 0, arrow = true) {
  // An arrowhead pointing to −z (north at heading 0), flat in the horizontal plane, both faces drawn.
  const shape = new THREE.Shape([new THREE.Vector2(0, -LENGTH / 2), new THREE.Vector2(SPAN / 2, LENGTH / 2), new THREE.Vector2(0, LENGTH / 4), new THREE.Vector2(-SPAN / 2, LENGTH / 2)]);
  const geometry = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
  const planes = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), MAX);
  planes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  // The drop line: a thin upright box from the ground to the aircraft, scaled to the height each frame.
  const drops = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xdfe9f5, transparent: true, opacity: 0.45 }), MAX);
  // Its shadow: the same arrowhead flat on the ground under it, dark (the arrowhead's only: none under a model).
  const shadows = new THREE.InstancedMesh(sharedGeometry(geometry), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6 }), MAX);
  planes.frustumCulled = false; drops.frustumCulled = false; shadows.frustumCulled = false;
  for (const o of [planes, drops, shadows]) o.layers.set(layer);
  // (Without the arrowhead where a model flies in its place: the drop line kept; `update`'s `isModelled` hides the
  // arrowhead and its shadow for one aircraft at a time.)
  planes.visible = arrow;
  scene.add(planes, drops, shadows);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const unhurt = new THREE.Color(0xc9d6e6), hurt = new THREE.Color(0x3a3a40), c = new THREE.Color();
  return {
    /** Draws `aircraft`; `metresPerPx(p)` is the metres a pixel covers there (the drop line keeps a pixel or two); `groundAt`,
     * if given, the drawn ground's height under it (the look view's, not the rules' `ground`); `isModelled`, if given, the
     * aircraft drawn by a model instead (no arrowhead and no arrowhead's shadow for them: the arrowhead stands in only
     * where a model is missing). */
    update(aircraft: readonly AircraftPose[], metresPerPx: (x: number, y: number, z: number) => number, groundAt?: (x: number, y: number) => number, isModelled?: (a: AircraftPose) => boolean) {
      const n = Math.min(MAX, aircraft.length);
      for (let k = 0; k < n; k++) {
        const a = aircraft[k]!, ground = groundAt ? groundAt(a.x, a.y) : a.ground;
        q.setFromEuler(e.set(0, -a.heading, 0));
        const mpp = metresPerPx(a.x, a.y, a.z), k1 = Math.min(Math.max(1, (LEAST_PX * mpp) / LENGTH), (MOST_PX * mpp) / LENGTH);
        const shown = isModelled?.(a) ? 0 : k1;
        // (Folded to nothing with the arrowhead: its shadow is the arrowhead's, not the model's.)
        m.compose(p.set(a.x, a.z, -a.y), q, sc.set(shown, shown, shown));
        planes.setMatrixAt(k, m);
        m.compose(p.set(a.x, ground + 1.2, -a.y), q, sc.set(shown, 1, shown));
        shadows.setMatrixAt(k, m);
        planes.setColorAt(k, c.copy(hurt).lerp(unhurt, Math.max(0, a.health)));
        const w = 1.5 * metresPerPx(a.x, a.y, ground);
        m.compose(p.set(a.x, ground, -a.y), q.identity(), sc.set(w, Math.max(1, a.z - ground), w));
        drops.setMatrixAt(k, m);
      }
      planes.count = n; drops.count = n; shadows.count = n;
      planes.instanceMatrix.needsUpdate = true; drops.instanceMatrix.needsUpdate = true; shadows.instanceMatrix.needsUpdate = true;
      if (planes.instanceColor) planes.instanceColor.needsUpdate = true;
    },
    dispose() { for (const o of [planes, drops, shadows]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } },
  };
}
