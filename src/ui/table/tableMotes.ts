/**
 * A little dust floating in the projector's beam over the table (a video game's chapter screen; the owner,
 * 2026-12-11: "a tiny bit of dust floating in the projector's beam"): a few slow motes in the column of light between
 * the lens and the table, each a faint soft speck, a few of them lit as if caught glinting, never snow. **Still** (the
 * owner, 2026-12-14, of the wall's view: "a subtle breathing animation ... I don't want that"): they drifted and
 * glinted on a slow sine, seen through the dark room under the wall's screen; each now holds its place and its light
 * (as they stood at the clock's start).
 *
 * One instanced draw of MOTES.count quads turned to the camera; their places and glints in the vertex and fragment
 * shaders, the beam's frame read from uniforms (no upload a frame).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { cameraPosition, cross, float, instancedBufferAttribute, length, normalize, positionLocal, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { frameReach, type Frame } from './projector';

/** The motes: how many, how high over the table they float (m), their size (m), their light at a glint's top and the
 * share of the glint's turn that lights a mote. */
const MOTES = { count: 22, lowM: 1.6, highM: 3.6, sizeM: 0.0045, light: 0.55, lit: 0.3 } as const;

/** The motes in `scene` over the table's top at `topY`; `frame(f)` keeps them inside the light's frame, `lamp(on)` lights
 * them as far as the lamp is on (0 to 1; the ops room's opening switches it on). */
export function createTableMotes(scene: THREE.Scene, topY: number): { frame(f: Frame): void; lamp(on: number): void } {
  const seeds = new Float32Array(MOTES.count * 4);
  // (Seeded: the same dust every page.)
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < MOTES.count * 4; k++) seeds[k] = rnd();
  const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4)) as unknown as THREE.Node<'vec4'>;
  const box = uniform(new THREE.Vector4(-1, -1, 1, 1)), power = uniform(1);
  const x = box.x.add(seed.x.mul(box.z.sub(box.x)));
  const z = box.y.add(seed.y.mul(box.w.sub(box.y)));
  const y = float(topY + MOTES.lowM).add(seed.z.mul(MOTES.highM - MOTES.lowM));
  const centre = vec3(x, y, z), toCamera = cameraPosition.sub(centre), right = normalize(cross(toCamera, vec3(0, 1, 0))), upward = cross(normalize(toCamera), right);
  const w = float(MOTES.sizeM).mul(seed.w.mul(0.8).add(0.6));
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  material.positionNode = centre.add(right.mul(positionLocal.x.mul(w))).add(upward.mul(positionLocal.y.mul(w)));
  const r = length(uv().sub(0.5)).mul(2), turn = sin(seed.x.mul(30)).mul(0.5).add(0.5);
  material.colorNode = vec3(1, 0.96, 0.9).mul(smoothstep(1, 0, r).pow(2)).mul(smoothstep(1 - MOTES.lit, 1, turn)).mul(MOTES.light).mul(power);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, MOTES.count);
  mesh.frustumCulled = false; mesh.renderOrder = 10; mesh.name = 'projector motes'; mesh.castShadow = false;
  scene.add(mesh);
  return {
    // (In the room's axes: a turned frame's box round it.)
    frame(f) { const r = frameReach(f); box.value.set(f.x - r.hx * 0.8, f.z - r.hz * 0.8, f.x + r.hx * 0.8, f.z + r.hz * 0.8); },
    // (Not drawn at all when dark: drawn black, their quads still wrote the post chain's albedo and normal over what
    // lies behind them, and in the ops room (its own dust, roomAir.ts; these off) the occlusion read the quads' normals:
    // a few still pale-blue blots over the felt behind the see-through map, the owner's 2026-12-19 "dust specks".)
    lamp(on) { power.value = on; mesh.visible = on > 0; },
  };
}
