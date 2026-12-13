/**
 * The explosion's marks on the ground and its flash (the video game's blast VFX, drawn by blasts.ts): the **scorch**
 * (a ragged soot mark with radial streaks, its middle glowing ember-red for its first seconds), the **light splat**
 * (the blast's light on the terrain: it multiplies the ground's own colour, so grass lights up warm instead of being
 * painted over, as a point light would) and the **flash** (a yellow-orange card for a few frames, the glare's brightest
 * source).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, mx_noise_float, uv, vec3, vec4 } from 'three/tsl';
import { glowOf, premultiplied } from './gpuFx';
import type { HeightFn } from '../../types';

/** The flash: its life, s, and size over the fireball's width; the splat's reach over the width (the fireball's own
 * footprint) and life, s; the scorch's size over the width and its glow's life, s. (The pink glow round a bomb's foot,
 * the art director, 2026-12-13, was this ground light, not the bloom: it showed as much on a rung without the glare.
 * Red-orange light on the green ground went pink through AgX, and reached two fireball widths out; now amber, and no
 * wider than the fireball.) */
const FLASH = { s: 0.1, size: 0.6 } as const, SPLAT = { reach: 0.6, s: 0.4 } as const, SCORCH = { size: 1.25, glowS: 3 } as const;

/** A blast as the ground takes it: where (the area's frame, m), when (game time, s), its seed, its fireball's width, m. */
export interface GroundSpot { x: number; y: number; t: number; seed: number; width: number; wet?: boolean }

/** Instanced quads with a vec4 per instance (`aTint`), lying flat or turned to the camera. */
function quads(scene: THREE.Scene, max: number, material: THREE.MeshBasicNodeMaterial, isFlat: boolean, order: number) {
  const geometry = new THREE.PlaneGeometry(1, 1);
  if (isFlat) geometry.rotateX(-Math.PI / 2);
  const tint = new Float32Array(max * 4), attr = new THREE.InstancedBufferAttribute(tint, 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aTint', attr);
  const mesh = new THREE.InstancedMesh(geometry, material, max);
  mesh.frustumCulled = false;
  mesh.count = 1;
  mesh.renderOrder = order;
  scene.add(mesh);
  return { mesh, tint, attr, n: 0, max };
}

/** The materials: the scorch, the splat and the flash. */
function materials() {
  const t = attribute<'vec4'>('aTint', 'vec4'), d = uv().sub(0.5).mul(2), r = d.length();
  // The scorch: soot, ragged at its edge, streaked outward; its middle glowing ember-red while hot (t.y).
  const scorch = premultiplied(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  const ang = d.y.atan(d.x);
  const ragged = mx_noise_float(vec3(d.mul(2.2), t.z.mul(9))).mul(0.5).add(mx_noise_float(vec3(d.mul(6), t.z.mul(5))).mul(0.25));
  const streaks = mx_noise_float(vec3(ang.sin().mul(5), ang.cos().mul(5), t.z.mul(3))).mul(0.5).add(0.5);
  const middle = float(1).sub(r.add(ragged.mul(0.35)).smoothstep(0.25, 0.62));
  const rays = float(1).sub(r.smoothstep(0.35, 1)).mul(streaks.smoothstep(0.45, 0.8)).mul(0.75);
  const soot = middle.max(rays).mul(t.w).mul(0.88);
  const ember = middle.mul(float(1).sub(r.smoothstep(0, 0.4))).mul(mx_noise_float(vec3(d.mul(9), t.z)).mul(0.5).add(0.5)).mul(t.y);
  // (Amber, not red: red light on the ground went pink through AgX.)
  const emberLight = vec3(0.5, 0.22, 0.04).mul(ember).mul(0.8);
  scorch.colorNode = vec3(0.016, 0.012, 0.01).mul(soot).add(emberLight);
  scorch.opacityNode = soot;
  glowOf.set(scorch, vec4(emberLight, soot));
  // The light splat: dst × (1 + light), the ground's own colour lifted.
  const splat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  splat.blending = THREE.CustomBlending;
  splat.blendSrc = THREE.DstColorFactor; splat.blendDst = THREE.OneFactor;
  splat.blendSrcAlpha = THREE.ZeroFactor; splat.blendDstAlpha = THREE.OneFactor;
  splat.colorNode = vec3(t.x, t.y, t.z).mul(float(1).sub(r.smoothstep(0, 1)).pow(2.2)).mul(t.w);
  splat.opacityNode = float(1);
  // The flash: a hot card, light only, over everything near it.
  const flash = premultiplied(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }));
  const flashLight = vec3(t.x, t.y, t.z).mul(float(1).sub(r.smoothstep(0, 1)).pow(3).add(float(1).sub(r.smoothstep(0, 0.22)).mul(3))).mul(t.w);
  flash.colorNode = flashLight;
  flash.opacityNode = float(0);
  glowOf.set(flash, vec4(flashLight.mul(0.35), 0));
  return { scorch, splat, flash };
}

/** The ground's marks and the flashes, added to `scene`; `heightAt` the drawn ground. */
export function createBlastGround(scene: THREE.Scene, heightAt: HeightFn) {
  const mats = materials();
  const scorch = quads(scene, 256, mats.scorch, true, 5), splat = quads(scene, 256, mats.splat, true, 6), flash = quads(scene, 128, mats.flash, false, 13);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), toCamera = new THREE.Vector3();
  /** A flat quad at (x, y), `rad` m in radius, laid on the ground's slope there, its tint. */
  const lay = (L: ReturnType<typeof quads>, x: number, y: number, rad: number, a: number, b: number, c: number, w: number) => {
    if (L.n >= L.max) return;
    const zx = heightAt(x + rad * 0.5, y) - heightAt(x - rad * 0.5, y), zy = heightAt(x, y + rad * 0.5) - heightAt(x, y - rad * 0.5);
    n.set(-zx / rad, 1, zy / rad).normalize();
    m.compose(p.set(x, heightAt(x, y) + 0.3, -y), q.setFromUnitVectors(up, n), s.set(2 * rad, 1, 2 * rad));
    L.mesh.setMatrixAt(L.n, m);
    L.tint[L.n * 4] = a; L.tint[L.n * 4 + 1] = b; L.tint[L.n * 4 + 2] = c; L.tint[L.n * 4 + 3] = w;
    L.n++;
  };
  const layers = [scorch, splat, flash];
  return {
    meshes: layers.map(L => L.mesh),
    /** Begins a frame: no marks yet. */
    begin() { for (const L of layers) L.n = 0; },
    /** One blast `b`, `age` s old (its fire's light on the ground `fireK`, 0 to 1; its scorch faded to `keep`, 0 to 1,
     * as it is let go: groundMarks.ts's mark stays), seen from `camera`; `withFlash`. */
    add(b: GroundSpot, age: number, fireK: number, keep: number, camera: THREE.Camera, withFlash: boolean) {
      const D = b.width;
      // (No scorch on water: the blast's light on it only.)
      if (!b.wet) lay(scorch, b.x, b.y, D * SCORCH.size * (0.85 + 0.3 * b.seed), 0, Math.max(0, 1 - age / SCORCH.glowS) ** 1.5, b.seed, Math.min(1, age / 0.25) * keep);
      // The splat: the flash's yellow-orange at once, then the fireball's orange as long as it burns.
      const flashK = Math.max(0, 1 - age / SPLAT.s) ** 2;
      if (flashK + fireK > 0.003) lay(splat, b.x, b.y, D * SPLAT.reach, 0.7 * flashK + 0.9 * fireK, 0.45 * flashK + 0.5 * fireK, 0.1 * flashK + 0.1 * fireK, 1);
      if (withFlash && age < FLASH.s && flash.n < flash.max) {
        const f = age / FLASH.s, g = heightAt(b.x, b.y);
        toCamera.set(camera.position.x - b.x, camera.position.y - g, camera.position.z + b.y).normalize();
        m.compose(p.set(b.x, g + D * 0.3, -b.y).addScaledVector(toCamera, D), camera.quaternion, s.set(D * FLASH.size, D * FLASH.size, 1));
        flash.mesh.setMatrixAt(flash.n, m);
        const k = flash.n * 4, w = (1 - f) ** 1.5;
        // (Deep yellow-orange, never white: a white flash washed a bomb's close frames out, the art director, 2026-12-13.)
        flash.tint[k] = 1.4; flash.tint[k + 1] = 0.75; flash.tint[k + 2] = 0.15; flash.tint[k + 3] = w;
        flash.n++;
      }
    },
    /** Ends the frame: what was laid this frame sent to the GPU. */
    end() {
      for (const L of layers) {
        // (One unseen instance kept while there are none, so the warm-up builds the pipeline.)
        if (!L.n) L.tint.fill(0, 0, 4);
        L.mesh.count = Math.max(1, L.n);
        L.mesh.instanceMatrix.needsUpdate = true; L.attr.needsUpdate = true;
      }
    },
    dispose() { for (const L of layers) { scene.remove(L.mesh); L.mesh.geometry.dispose(); (L.mesh.material as THREE.Material).dispose(); } },
  };
}
