/**
 * What the game marks on the look (lookView.ts), in the world, never flat on the screen (the owner: the HUD "a
 * placeholder far from AAA"; the lead: overlays sit in the world, on the ground, with depth and soft edges):
 *
 * - **finding rings**: under a vehicle too small on the screen to find, a soft ring on the ground round it, a fixed size
 *   on the screen, its colour its health;
 * - **scorch marks**: where a hit landed, a crater burnt dark at its middle, the scorch falling off round it, its edge
 *   ragged and soft (no stain over the hit's area);
 * - **bursts**: the flash at the hit's true size, glowing at its middle and soft at its rim, growing then sinking.
 *
 * The rings and marks lie on the drawn ground's plane under their middle (tilted with its slope), lifted clear of its
 * relief across them.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { float, mix, mx_noise_float, normalView, positionViewDirection, positionWorld, smoothstep, uv, vec3 } from 'three/tsl';
import type { BurstPose, UnitPose } from '../view';

/** The most rings, bursts and marks drawn at once. */
const MAX_UNITS = 400, MAX_BURSTS = 200, MAX_MARKS = 4000;
/** Under this length on the screen, px, a vehicle gets its finding ring, this radius on the screen, px. */
const RING_FROM_PX = 14, RING_PX = 9;
/** A scorch mark's radius over the hit's (the hit's area itself is not drawn). */
const MARK_SIZE = 0.3;
/** How long a burst shows, s. */
const BURST_S = 1.6;
/** The vehicle's drawn length per metre of body radius (lookUnits.ts). */
const LENGTH_PER_BODY = 1.75;
/** The rings' colours by health (the stand-in's). */
const UNHURT = new THREE.Color(0xd03a2a), HURT = new THREE.Color(0x4a140c), OUT = new THREE.Color(0x121212);

/** A flat disc's soft opacity: 1 inside `inner` of its radius, fading to 0 at its rim (uv's centre at 0.5). */
const radial = () => uv().sub(0.5).length().mul(2);

/** The overlays' layer: added to `scene`, updated each frame. */
export function groundMarks(scene: THREE.Scene, surfaceAt: (x: number, y: number) => number) {
  const ringMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const r = radial();
  ringMat.opacityNode = smoothstep(0.62, 0.78, r).mul(float(1).sub(smoothstep(0.86, 1, r))).mul(0.9);
  const rings = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), ringMat, MAX_UNITS);
  const markMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  // Burnt dark in the middle, browner out to a ragged rim.
  const rag = mx_noise_float(positionWorld.mul(0.35)).mul(0.18), rm = radial().add(rag);
  // The crater burnt dark at its middle, the scorch falling off round it to nothing at the disc's rim (MARK_SIZE of the
  // hit's radius): damage where the bomb fell, no stain over the hit's area (the lead on the first cut).
  markMat.colorNode = mix(vec3(0.035, 0.03, 0.025), vec3(0.16, 0.13, 0.09), smoothstep(0.1, 0.55, rm));
  markMat.opacityNode = float(1).sub(smoothstep(0.15, 1, rm)).pow(1.4).mul(0.9);
  const marks = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), markMat, MAX_MARKS);
  // The flash: additive, bright where the sphere faces the eye, nothing at its rim.
  const burstMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const facing = normalView.dot(positionViewDirection).abs();
  burstMat.colorNode = vec3(1.0, 0.62, 0.22).mul(facing.pow(1.6)).mul(1.4);
  const bursts = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 12), burstMat, MAX_BURSTS);
  rings.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * 3), 3);
  bursts.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BURSTS * 3), 3);
  for (const o of [rings, marks, bursts]) { o.frustumCulled = false; o.count = 0; }
  marks.renderOrder = 1;
  rings.renderOrder = 2;
  bursts.renderOrder = 3;
  scene.add(marks, rings, bursts);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  /** A disc of radius `rad` at (x, y) laid on the ground's plane there, lifted clear of its relief. */
  const lay = (x: number, y: number, rad: number) => {
    const z0 = surfaceAt(x, y), zx = surfaceAt(x + rad, y) - surfaceAt(x - rad, y), zy = surfaceAt(x, y + rad) - surfaceAt(x, y - rad);
    n.set(-zx / (2 * rad), 1, zy / (2 * rad)).normalize();
    let off = 0;
    for (const [dx, dy] of [[0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]] as const) {
      const plane = z0 + (dx * zx) / 2 + (dy * zy) / 2;
      off = Math.max(off, surfaceAt(x + dx * rad, y + dy * rad) - plane);
    }
    m.compose(p.set(x, z0 + 0.25 + off, -y), q.setFromUnitVectors(up, n), sc.set(rad, 1, rad));
  };
  return {
    /** Draws the rings of `units` too small to find, the bursts of the last BURST_S s before `time` and a mark for
     * every hit landed; `perPx(x, y, z)` the metres a pixel covers there. */
    update(units: readonly UnitPose[], recent: readonly BurstPose[], landed: readonly BurstPose[], time: number, perPx: (x: number, y: number, z: number) => number) {
      let j = 0;
      for (const h of landed) {
        if (h.t > time || j >= MAX_MARKS) continue;
        lay(h.x, h.y, h.radius * MARK_SIZE);
        marks.setMatrixAt(j++, m);
      }
      marks.count = j;
      marks.instanceMatrix.needsUpdate = true;
      let k2 = 0;
      for (let k = 0; k < Math.min(MAX_UNITS, units.length); k++) {
        const u = units[k]!, mpp = perPx(u.x, u.y, u.z);
        if ((LENGTH_PER_BODY * u.body) / mpp >= RING_FROM_PX) continue;
        c.copy(u.health <= 0 ? OUT : HURT).lerp(UNHURT, Math.max(0, u.health));
        if (u.health <= 0) c.copy(OUT);
        lay(u.x, u.y, RING_PX * mpp);
        rings.setMatrixAt(k2, m);
        rings.setColorAt(k2++, c);
      }
      rings.count = k2;
      rings.instanceMatrix.needsUpdate = true;
      if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
      let b = 0;
      for (const h of recent) {
        const age = time - h.t;
        if (age < 0 || age > BURST_S || b >= MAX_BURSTS) continue;
        // The flash at the area's true size: it grows to it, then sinks and fades.
        const rad = h.radius * Math.min(1, 0.3 + age / 0.4) * (1 - 0.3 * (age / BURST_S)), glow = Math.max(0, 1 - age / BURST_S);
        m.compose(p.set(h.x, surfaceAt(h.x, h.y) + rad * 0.4, -h.y), q.identity(), sc.set(rad, rad * 0.8, rad));
        bursts.setMatrixAt(b, m);
        bursts.setColorAt(b++, c.setRGB(glow, glow, glow));
      }
      bursts.count = b;
      bursts.instanceMatrix.needsUpdate = true;
      if (bursts.instanceColor) bursts.instanceColor.needsUpdate = true;
    },
    dispose() { for (const o of [marks, rings, bursts]) { scene.remove(o); o.geometry.dispose(); (o.material as THREE.Material).dispose(); } },
  };
}
