/**
 * Smoke over each hit (the AAA list's next item after the unit markers): a few soft puffs rising from where a bomb or
 * shell landed, drifting downwind, growing and thinning out over SMOKE_S s; dark brown-grey (earth and burnt
 * explosive), lit from above. Each puff a quad turned to the camera, its shape a soft round with a ragged edge from
 * noise; read from the landed hits (the snapshot's recent bursts reach back only some seconds), placed by a hash of the
 * hit so the same hit's smoke is the same every frame.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, mx_noise_float, smoothstep, uv, vec3 } from 'three/tsl';
import type { BurstPose } from '../view';

/** How long a hit's smoke lasts, s; its puffs; the most puffs drawn at once. */
const SMOKE_S = 14, PUFFS = 9, MAX = 3000;
/** The wind the smoke drifts on (east, north), m/s; how fast a puff rises at first, m/s, and how it slows. */
const WIND = [2.2, 1.1] as const, RISE = 10, RISE_DECAY = 0.16;
/** A puff's size over the hit's radius, at its birth and at its end; its darkest opacity. */
const SIZE = { from: 0.1, to: 0.38 } as const, DENSITY = 0.8;

/** A seeded number in 0 … 1 from a hit and a puff. */
const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

/** The smoke layer: added to `scene`, updated each frame. */
export function smoke(scene: THREE.Scene, heightAt: (x: number, y: number) => number) {
  const geo = new THREE.PlaneGeometry(1, 1), life = new Float32Array(MAX), seed = new Float32Array(MAX);
  geo.setAttribute('aLife', new THREE.InstancedBufferAttribute(life, 1));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const t = attribute<'float'>('aLife', 'float'), sd = attribute<'float'>('aSeed', 'float');
  const d = uv().sub(0.5).mul(2), r = d.length().add(mx_noise_float(vec3(d.mul(2.2), sd.mul(31))).mul(0.28));
  // Lighter on its top (the sky's light), darker below; fresh smoke darker than old.
  mat.colorNode = vec3(0.16, 0.14, 0.12).mul(d.y.mul(0.35).add(1)).mul(t.mul(0.6).add(0.75));
  // Thick while fresh, thinning to nothing; soft and ragged at its edge.
  mat.opacityNode = float(1).sub(smoothstep(0.35, 1, r)).mul(float(1).sub(t).pow(1.3)).mul(smoothstep(0, 0.04, t)).mul(DENSITY);
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.count = 0;
  mesh.renderOrder = 5;
  scene.add(mesh);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3();
  return {
    /** The smoke of every hit in `landed` younger than SMOKE_S s at `time`, turned to `camera`. */
    update(landed: readonly BurstPose[], time: number, camera: THREE.Camera) {
      let n = 0;
      for (let i = landed.length - 1; i >= 0 && n + PUFFS <= MAX; i--) {
        const h = landed[i]!, age = time - h.t;
        if (age < 0) continue;
        if (age > SMOKE_S) break;
        const ground = heightAt(h.x, h.y), key = h.x * 0.37 + h.y * 0.71 + h.t;
        for (let k = 0; k < PUFFS; k++) {
          // Each puff starts a little later and off the hit's middle; it rises (slowing), drifts, grows.
          // (Spread over the first seconds, so the column stands from the ground up.)
          const delay = (k / PUFFS) * 2.5 + hash(key, k) * 0.4, a = age - delay;
          if (a < 0) continue;
          const f = Math.min(1, a / (SMOKE_S - delay)), ox = (hash(key, k + 10) - 0.5) * h.radius * 0.5, oy = (hash(key, k + 20) - 0.5) * h.radius * 0.5;
          const rise = (RISE / RISE_DECAY) * (1 - Math.exp(-RISE_DECAY * a)) * (0.7 + hash(key, k + 30) * 0.6);
          const size = h.radius * (SIZE.from + (SIZE.to - SIZE.from) * Math.sqrt(f)) * (0.8 + hash(key, k + 40) * 0.4);
          const x = h.x + ox + WIND[0] * a, y = h.y + oy + WIND[1] * a;
          m.compose(p.set(x, ground + size * 0.4 + rise, -y), camera.quaternion, s.set(size, size, size));
          mesh.setMatrixAt(n, m);
          life[n] = f;
          seed[n] = hash(key, k + 50);
          n++;
        }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      (geo.getAttribute('aLife') as THREE.InstancedBufferAttribute).needsUpdate = true;
      (geo.getAttribute('aSeed') as THREE.InstancedBufferAttribute).needsUpdate = true;
    },
    dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); },
  };
}
