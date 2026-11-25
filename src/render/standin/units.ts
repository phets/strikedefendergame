/**
 * The stand-in's vehicles and bursts (step A: plain boxes, the lead's "ugly first"): each vehicle a box on its heading,
 * never smaller on screen than LEAST_PX (balance before realism), red (the enemy) while it runs, black once knocked out; each
 * burst a sphere growing and fading by the game time, so a pause shows the same picture; and where each hit landed, a
 * dark scorch mark that stays for the mission.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** A vehicle as the picture is handed it. */
export interface UnitPose { id: string; x: number; y: number; z: number; heading: number; isOut: boolean }
/** A burst as the picture is handed it: where, and when (game time, s). */
export interface BurstPose { x: number; y: number; z: number; t: number }

/** The most vehicles and bursts drawn at once. */
const MAX_UNITS = 400, MAX_BURSTS = 200, MAX_MARKS = 4000;
/** A scorch mark's radius, m, and the least it is drawn on screen, px: where a hit landed stays readable. */
const MARK_R = 7, MARK_LEAST_PX = 4;
/** A vehicle's box, m (length, width, height), and the least length it is drawn on screen, px. */
const BOX = { l: 7, w: 3.4, h: 2.6 }, LEAST_PX = 10;
/** How long a burst shows, s, and its radius at its largest, m. */
const BURST_S = 1.6, BURST_R = 30;

/** The vehicles and bursts layer: added to a scene, updated each frame. */
export function unitsLayer(scene: THREE.Scene) {
  const boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(BOX.w, BOX.h, BOX.l), new THREE.MeshStandardMaterial({ roughness: 0.9 }), MAX_UNITS);
  const bursts = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.75, depthWrite: false }), MAX_BURSTS);
  // The colours made before the first draw, so the material is built with them.
  boxes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * 3), 3);
  // Where each hit landed, for the mission: a dark disc flat on the ground (the lead's note: "where a miss landed").
  const marks = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a1612, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), MAX_MARKS);
  boxes.frustumCulled = false; bursts.frustumCulled = false; marks.frustumCulled = false;
  scene.add(marks, boxes, bursts);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const live = new THREE.Color(0xc0392b), out = new THREE.Color(0x151515);
  return {
    /** Draws `units` and the bursts of the last BURST_S s before `time`; `perPx(p)` is the metres a pixel covers there. */
    update(units: readonly UnitPose[], recent: readonly BurstPose[], landed: readonly BurstPose[], time: number, perPx: (x: number, y: number, z: number) => number) {
      let j = 0;
      for (const r of landed) {
        if (r.t > time || j >= MAX_MARKS) continue;
        const rad = Math.max(MARK_R, MARK_LEAST_PX * perPx(r.x, r.y, r.z));
        m.compose(p.set(r.x, r.z + 0.8, -r.y), q.identity(), sc.set(rad, 1, rad));
        marks.setMatrixAt(j++, m);
      }
      marks.count = j;
      marks.instanceMatrix.needsUpdate = true;
      const n = Math.min(MAX_UNITS, units.length);
      for (let k = 0; k < n; k++) {
        const u = units[k]!, s = Math.max(1, (LEAST_PX * perPx(u.x, u.y, u.z)) / BOX.l);
        p.set(u.x, u.z + (BOX.h * s) / 2, -u.y);
        q.setFromEuler(e.set(0, -u.heading, 0));
        m.compose(p, q, sc.set(s, s, s));
        boxes.setMatrixAt(k, m);
        boxes.setColorAt(k, u.isOut ? out : live);
      }
      boxes.count = n;
      boxes.instanceMatrix.needsUpdate = true;
      if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true;
      let b = 0;
      for (const r of recent) {
        const age = time - r.t;
        if (age < 0 || age > BURST_S || b >= MAX_BURSTS) continue;
        const rad = BURST_R * Math.min(1, 0.3 + age / 0.4) * (1 - 0.3 * (age / BURST_S));
        m.compose(p.set(r.x, r.z + rad * 0.4, -r.y), q.identity(), sc.set(rad, rad * 0.8, rad));
        bursts.setMatrixAt(b++, m);
      }
      bursts.count = b;
      bursts.instanceMatrix.needsUpdate = true;
    },
    dispose() { marks.geometry.dispose(); (marks.material as THREE.Material).dispose(); boxes.geometry.dispose(); bursts.geometry.dispose(); (boxes.material as THREE.Material).dispose(); (bursts.material as THREE.Material).dispose(); },
  };
}
