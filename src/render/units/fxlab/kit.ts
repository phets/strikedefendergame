/**
 * What every explosion treatment of the look-dev shares (a video game's VFX lab), so the rivals differ only in their
 * fireball, debris and smoke: on the ground, the **scorch** (a ragged soot mark with radial streaks, its middle glowing
 * for its first seconds) and the **light splat** (the blast's light on the terrain: it multiplies the ground's own
 * colour, so grass lights up warm instead of being painted over, as a point light would); in the air, the **flash**
 * (a white-hot card for a few frames).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, mx_noise_float, uv, vec3 } from 'three/tsl';
import type { BurstPose } from '../../view';

/** The fireball's width for a hit of radius r, m. */
export const widthOf = (radius: number) => radius * 1.15;
/** The flash: its life, s, and size over the width; the splat's reach over the width and life, s; the scorch's size
 * over the width and its glow's life, s. */
export const FLASH = { s: 0.1, size: 1.7 } as const, SPLAT = { reach: 2.1, s: 0.7 } as const, SCORCH = { size: 1.25, glowS: 6 } as const;

/** A seeded number in 0 … 1. */
export const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

/** Instanced quads with a vec4 per instance (`aTint`), lying flat or turned to the camera. */
export function quads(scene: THREE.Scene, max: number, mat: THREE.MeshBasicNodeMaterial, isFlat: boolean, order: number) {
  const geo = new THREE.PlaneGeometry(1, 1);
  if (isFlat) geo.rotateX(-Math.PI / 2);
  const tint = new Float32Array(max * 4), attr = new THREE.InstancedBufferAttribute(tint, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aTint', attr);
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false;
  mesh.count = 1;
  mesh.renderOrder = order;
  scene.add(mesh);
  return { mesh, tint, attr, n: 0, max };
}

/** Premultiplied blending (One, OneMinusSrcAlpha): light adds with a coverage of 0, soot covers. */
export function premultiplied<T extends THREE.Material>(mat: T): T {
  mat.blending = THREE.CustomBlending;
  mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.blendSrcAlpha = THREE.OneFactor; mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return mat;
}

/** The shared ground and flash layer, added to `scene`; `heightAt` the drawn ground. */
export function groundKit(scene: THREE.Scene, heightAt: (x: number, y: number) => number) {
  const t = attribute<'vec4'>('aTint', 'vec4'), d = uv().sub(0.5).mul(2), r = d.length();
  // The scorch: soot, ragged at its edge, streaked outward; its middle glowing ember-red while hot (t.y).
  const scorchMat = premultiplied(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  const ang = d.y.atan(d.x);
  const ragged = mx_noise_float(vec3(d.mul(2.2), t.z.mul(9))).mul(0.5).add(mx_noise_float(vec3(d.mul(6), t.z.mul(5))).mul(0.25));
  const streaks = mx_noise_float(vec3(ang.sin().mul(5), ang.cos().mul(5), t.z.mul(3))).mul(0.5).add(0.5);
  const core = float(1).sub(r.add(ragged.mul(0.35)).smoothstep(0.25, 0.62));
  const rays = float(1).sub(r.smoothstep(0.35, 1)).mul(streaks.smoothstep(0.45, 0.8)).mul(0.75);
  const soot = core.max(rays).mul(t.w).mul(0.85);
  const ember = core.mul(float(1).sub(r.smoothstep(0, 0.4))).mul(mx_noise_float(vec3(d.mul(9), t.z)).mul(0.5).add(0.5)).mul(t.y);
  scorchMat.colorNode = vec3(0.018, 0.014, 0.011).mul(soot).add(vec3(1.6, 0.35, 0.05).mul(ember).mul(1.5));
  scorchMat.opacityNode = soot;
  const scorch = quads(scene, 256, scorchMat, true, 5);
  // The light splat: dst × (1 + light), the ground's own colour lifted.
  const splatMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  splatMat.blending = THREE.CustomBlending;
  splatMat.blendSrc = THREE.DstColorFactor; splatMat.blendDst = THREE.OneFactor;
  splatMat.blendSrcAlpha = THREE.ZeroFactor; splatMat.blendDstAlpha = THREE.OneFactor;
  splatMat.colorNode = vec3(t.x, t.y, t.z).mul(float(1).sub(r.smoothstep(0, 1)).pow(2.2)).mul(t.w);
  splatMat.opacityNode = float(1);
  const splat = quads(scene, 256, splatMat, true, 6);
  // The flash: a white-hot card, light only.
  const flashMat = premultiplied(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }));
  flashMat.colorNode = vec3(t.x, t.y, t.z).mul(float(1).sub(r.smoothstep(0, 1)).pow(3).add(float(1).sub(r.smoothstep(0, 0.25)).mul(2))).mul(t.w);
  flashMat.opacityNode = float(0);
  const flash = quads(scene, 128, flashMat, false, 12);

  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), toCam = new THREE.Vector3();
  /** A flat quad at (x, y), `rad` m in radius, laid on the ground's slope there. */
  const lay = (L: ReturnType<typeof quads>, x: number, y: number, rad: number, a: number, b: number, c: number, w: number) => {
    if (L.n >= L.max) return;
    const zx = heightAt(x + rad * 0.5, y) - heightAt(x - rad * 0.5, y), zy = heightAt(x, y + rad * 0.5) - heightAt(x, y - rad * 0.5);
    n.set(-zx / rad, 1, zy / rad).normalize();
    m.compose(p.set(x, heightAt(x, y) + 0.3, -y), q.setFromUnitVectors(up, n), s.set(2 * rad, 1, 2 * rad));
    L.mesh.setMatrixAt(L.n, m); L.tint.set([a, b, c, w], L.n * 4); L.n++;
  };
  const layers = [scorch, splat, flash];
  return {
    /** The hits' scorches, splats and flashes at game time `time`; `glow` an extra light on the ground over the
     * fireball's life (0 to 1, the treatment's fire), seen from `camera`. */
    update(hits: readonly BurstPose[], time: number, camera: THREE.Camera, fireLight?: (age: number) => number) {
      for (const L of layers) L.n = 0;
      for (const h of hits) {
        const age = time - h.t;
        if (age < 0) continue;
        const D = widthOf(h.radius), seed = hash(h.x, h.y);
        lay(scorch, h.x, h.y, D * SCORCH.size * (0.85 + 0.3 * seed), 0, Math.max(0, 1 - age / SCORCH.glowS) ** 1.5, seed, Math.min(1, age / 0.25));
        // The splat: the flash's white-yellow at once, then the fireball's orange as long as it burns.
        const flashK = Math.max(0, 1 - age / SPLAT.s) ** 2, fireK = fireLight ? fireLight(age) : 0;
        if (flashK + fireK > 0.003) lay(splat, h.x, h.y, D * SPLAT.reach, 1.6 * flashK + 1.5 * fireK, 1.1 * flashK + 0.5 * fireK, 0.5 * flashK + 0.08 * fireK, 1.2);
        if (age < FLASH.s && flash.n < flash.max) {
          const f = age / FLASH.s;
          toCam.set(camera.position.x - h.x, camera.position.y - h.z, camera.position.z + h.y).normalize();
          m.compose(p.set(h.x, h.z + D * 0.3, -h.y).addScaledVector(toCam, D), camera.quaternion, s.set(D * FLASH.size, D * FLASH.size, 1));
          flash.mesh.setMatrixAt(flash.n, m); flash.tint.set([3, 2.5, 1.9, (1 - f) ** 1.5], flash.n * 4); flash.n++;
        }
      }
      for (const L of layers) { L.mesh.count = Math.max(1, L.n); if (!L.n) L.tint.fill(0, 0, 4); L.mesh.instanceMatrix.needsUpdate = true; L.attr.needsUpdate = true; }
    },
    dispose() { for (const L of layers) { scene.remove(L.mesh); L.mesh.geometry.dispose(); (L.mesh.material as THREE.Material).dispose(); } },
  };
}

/** The effects of this frame for the GPU layers (three's frame), from the hits; reused, no allocation. */
export function effectsOf() {
  const list: { x: number; y: number; z: number; t: number; seed: number; scale: number }[] = [];
  return (hits: readonly BurstPose[]) => {
    list.length = 0;
    for (const h of hits) list.push({ x: h.x, y: h.z, z: -h.y, t: h.t, seed: hash(h.x, h.y), scale: widthOf(h.radius) });
    return list;
  };
}

