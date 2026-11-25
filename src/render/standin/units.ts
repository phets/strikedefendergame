/**
 * The stand-in's vehicles and bursts (step A: plain boxes, the lead's "ugly first"): each vehicle a box on its heading,
 * never smaller on screen than LEAST_PX (balance before realism), red (the enemy) while it runs, black once knocked out; each
 * burst a sphere growing and fading by the game time, so a pause shows the same picture.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** A vehicle as the picture is handed it. */
export interface UnitPose { id: string; x: number; y: number; z: number; heading: number; isOut: boolean }
/** A burst as the picture is handed it: where, and when (game time, s). */
export interface BurstPose { x: number; y: number; z: number; t: number }

/** The most vehicles and bursts drawn at once. */
const MAX_UNITS = 400, MAX_BURSTS = 200;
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
  boxes.frustumCulled = false; bursts.frustumCulled = false;
  scene.add(boxes, bursts);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const live = new THREE.Color(0xc0392b), out = new THREE.Color(0x151515);
  return {
    /** Draws `units` and the bursts of the last BURST_S s before `time`; `perPx(p)` is the metres a pixel covers there. */
    update(units: readonly UnitPose[], recent: readonly BurstPose[], time: number, perPx: (x: number, y: number, z: number) => number) {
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
    dispose() { boxes.geometry.dispose(); bursts.geometry.dispose(); (boxes.material as THREE.Material).dispose(); (bursts.material as THREE.Material).dispose(); },
  };
}
