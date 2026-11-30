/**
 * The stand-in's vehicles, bursts and scorch marks. One rule, so what is seen is what happened (the lead's note of
 * 2026-11-25): everything the eye compares with everything else is drawn at its TRUE size: a vehicle's box at the
 * size of its body in the rules, a hit's scorch mark at the true radius of its area. So a mark that touches a box
 * means that vehicle was hurt (src/rules/battle.ts burst), and a box outside every mark was not. Far off, where a box
 * is a few pixels, a flat ring on the ground round it, a fixed size on screen, finds it: a marker, never a body.
 * A vehicle's colour says its state: red unhurt, darkening as it loses hit points, black once knocked out. Each burst is
 * a sphere growing and fading by the game time, so a pause shows the same picture.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** A vehicle as the picture is handed it (the snapshot agreed with the engine track); `health`: its hit points left as
 * a share (1 unhurt, 0 knocked out); `body`: the radius of its body in the rules, m (it is drawn to it). */
export interface UnitPose {
  id: string;
  /** Its model (src/balance.json column.type; 3D MODELS' assets/vehicles/<type>/). */
  type: string;
  /** Where (m, the area's frame, z its ground), its heading (rad, clockwise from north). */
  x: number; y: number; z: number; heading: number;
  /** Its turret's turn from the hull's heading and its gun's elevation, rad: 0 while no mechanic aims them. */
  turret: number; gun: number;
  /** Its ground speed, m/s (the tracks' scroll). */
  speed: number;
  /** Its tactical number, painted on it: its column's digit then its place in the column (e.g. 315). */
  number: number;
  health: number; body: number;
  /** Whether it is under forest, so a call can't pick it (src/rules/cover.ts): drawn dimmed. */
  isCovered?: boolean;
  /** Whose it is: the player's (`ours`, marked by its deck's recognition panel: src/render/units/recognitionPanels.ts)
   * or the enemy's (`theirs`, the same when not given). */
  side?: 'ours' | 'theirs';
}
/** A burst as the picture is handed it: where, when (game time, s), and its area's true radius, m. */
export interface BurstPose { x: number; y: number; z: number; t: number; radius: number }

/** The most vehicles, bursts and marks drawn at once. */
const MAX_UNITS = 400, MAX_BURSTS = 200, MAX_MARKS = 4000;
/** A vehicle's box for a body of radius 1 m (length, width, height): drawn scaled by the body's radius (balance.json
 * column.body), so the box is the body's true size. */
const BOX = { l: 1.75, w: 0.85, h: 0.65 };
/** Under this length on screen, px, a vehicle also gets its finding ring, this radius on screen, px. */
const RING_FROM_PX = 14, RING_PX = 9;
/** How long a burst shows, s. */
const BURST_S = 1.6;

/** The vehicles, bursts and marks layer: added to a scene, updated each frame. */
export function unitsLayer(scene: THREE.Scene) {
  const boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(BOX.w, BOX.h, BOX.l), new THREE.MeshStandardMaterial({ roughness: 0.9 }), MAX_UNITS);
  const rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.78, 1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }), MAX_UNITS);
  const bursts = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.75, depthWrite: false }), MAX_BURSTS);
  // The colours made before the first draw, so the materials are built with them.
  boxes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * 3), 3);
  rings.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * 3), 3);
  // Where each hit landed, for the mission: a dark disc flat on the ground at the true radius of the hit's area.
  const marks = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a1612, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), MAX_MARKS);
  for (const o of [boxes, rings, bursts, marks]) o.frustumCulled = false;
  scene.add(marks, rings, boxes, bursts);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const unhurt = new THREE.Color(0xd03a2a), hurt = new THREE.Color(0x4a140c), out = new THREE.Color(0x121212), c = new THREE.Color();
  return {
    /** Draws `units`, the bursts of the last BURST_S s before `time` and a mark for every hit landed; `perPx(p)` is
     * the metres a pixel covers there. */
    update(units: readonly UnitPose[], recent: readonly BurstPose[], landed: readonly BurstPose[], time: number, perPx: (x: number, y: number, z: number) => number) {
      let j = 0;
      for (const r of landed) {
        if (r.t > time || j >= MAX_MARKS) continue;
        m.compose(p.set(r.x, r.z + 0.8, -r.y), q.identity(), sc.set(r.radius, 1, r.radius));
        marks.setMatrixAt(j++, m);
      }
      marks.count = j;
      marks.instanceMatrix.needsUpdate = true;
      const n = Math.min(MAX_UNITS, units.length);
      let k2 = 0;
      for (let k = 0; k < n; k++) {
        const u = units[k]!, mpp = perPx(u.x, u.y, u.z);
        c.copy(u.health <= 0 ? out : hurt).lerp(unhurt, Math.max(0, u.health));
        if (u.health <= 0) c.copy(out);
        p.set(u.x, u.z + (BOX.h * u.body) / 2, -u.y);
        q.setFromEuler(e.set(0, -u.heading, 0));
        m.compose(p, q, sc.set(u.body, u.body, u.body));
        boxes.setMatrixAt(k, m);
        boxes.setColorAt(k, c);
        if ((BOX.l * u.body) / mpp < RING_FROM_PX) {
          const r = RING_PX * mpp;
          m.compose(p.set(u.x, u.z + 1, -u.y), q.identity(), sc.set(r, 1, r));
          rings.setMatrixAt(k2, m);
          rings.setColorAt(k2++, c);
        }
      }
      boxes.count = n;
      rings.count = k2;
      boxes.instanceMatrix.needsUpdate = true;
      rings.instanceMatrix.needsUpdate = true;
      if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true;
      if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
      let b = 0;
      for (const r of recent) {
        const age = time - r.t;
        if (age < 0 || age > BURST_S || b >= MAX_BURSTS) continue;
        // The flash at the area's true size: it grows to it, then sinks.
        const rad = r.radius * Math.min(1, 0.3 + age / 0.4) * (1 - 0.3 * (age / BURST_S));
        m.compose(p.set(r.x, r.z + rad * 0.4, -r.y), q.identity(), sc.set(rad, rad * 0.8, rad));
        bursts.setMatrixAt(b++, m);
      }
      bursts.count = b;
      bursts.instanceMatrix.needsUpdate = true;
    },
    dispose() { for (const o of [marks, rings, boxes, bursts]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } },
  };
}
