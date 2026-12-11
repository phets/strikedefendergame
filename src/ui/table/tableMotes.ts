/**
 * A little dust floating in the projector's beam over the table (a video game's chapter screen; the owner,
 * 2026-12-11: "a tiny bit of dust floating in the projector's beam"): a few slow motes in the column of light between
 * the lens and the table, each a faint soft speck, lit only now and then as it turns and glints, never snow.
 *
 * One instanced draw of MOTES.count quads turned to the camera; their drift and glint in the vertex and fragment
 * shaders, the beam's frame read from uniforms (no upload a frame).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { cameraPosition, cross, float, fract, instancedBufferAttribute, length, normalize, positionLocal, sin, smoothstep, time, uniform, uv, vec3 } from 'three/tsl';
import type { Frame } from './projector';

/** The motes: how many, how high over the table they float (m), their size (m), their drift (m/s), their light at a
 * glint's top and the share of the time a mote is lit. */
const MOTES = { count: 22, lowM: 0.25, highM: 1.7, sizeM: 0.0045, driftM: 0.018, light: 0.55, lit: 0.3 } as const;

/** The motes in `scene` over the table's top at `topY`; `frame(f)` keeps them inside the light's frame. */
export function createTableMotes(scene: THREE.Scene, topY: number): { frame(f: Frame): void } {
  const seeds = new Float32Array(MOTES.count * 4);
  // (Seeded: the same dust every page.)
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < MOTES.count * 4; k++) seeds[k] = rnd();
  const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4)) as unknown as THREE.Node<'vec4'>;
  const box = uniform(new THREE.Vector4(-1, -1, 1, 1));
  const drift = time.mul(MOTES.driftM);
  const x = box.x.add(fract(seed.x.add(drift.mul(seed.w.sub(0.5)).div(box.z.sub(box.x)))).mul(box.z.sub(box.x)));
  const z = box.y.add(fract(seed.y.add(drift.mul(seed.z.sub(0.5)).mul(0.7).div(box.w.sub(box.y)))).mul(box.w.sub(box.y)));
  const y = float(topY + MOTES.lowM).add(fract(seed.z.add(drift.mul(0.4).mul(seed.x.sub(0.5)))).mul(MOTES.highM - MOTES.lowM));
  const centre = vec3(x, y, z), toCamera = cameraPosition.sub(centre), right = normalize(cross(toCamera, vec3(0, 1, 0))), upward = cross(normalize(toCamera), right);
  const w = float(MOTES.sizeM).mul(seed.w.mul(0.8).add(0.6));
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  material.positionNode = centre.add(right.mul(positionLocal.x.mul(w))).add(upward.mul(positionLocal.y.mul(w)));
  const r = length(uv().sub(0.5)).mul(2), turn = sin(time.mul(seed.z.mul(0.4).add(0.12)).add(seed.x.mul(30))).mul(0.5).add(0.5);
  material.colorNode = vec3(1, 0.96, 0.9).mul(smoothstep(1, 0, r).pow(2)).mul(smoothstep(1 - MOTES.lit, 1, turn)).mul(MOTES.light);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, MOTES.count);
  mesh.frustumCulled = false; mesh.renderOrder = 10; mesh.name = 'projector motes'; mesh.castShadow = false;
  scene.add(mesh);
  return { frame(f) { box.value.set(f.x - f.hx * 0.8, f.z - f.hz * 0.8, f.x + f.hx * 0.8, f.z + f.hz * 0.8); } };
}
