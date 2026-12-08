/**
 * The Ecker dam's model in place of the stand-in wall (in the strike video game; 3D Models'
 * assets/landmarks/ecker-dam: the real gravity dam, its crest and parapets, the spillway's ribs and drum gates, the
 * intake tower). The model is built in its crest's own frame (X along, Y up from the road, Z
 * across, +Z downstream); this bends it onto the patch's drawn crest and stands it on the drawn ground:
 * - every vertex at its point along the crest and across it, the road at the drawn dam's `top`;
 * - the valley face lifted clear of the drawn bank where the bank stands over it (the survey's bank is less steep than
 *   the real 1:0.68 face): by its own face point's ground (`_liftz`), so the ribs stay proud of the face.
 * - the valve house (node `valve_house`) at the drawn dam's `valve`, the map's building at the face's foot; the face
 *   ending a few metres short of it, as the real face meets its back wall.
 * The map's buildings there and on the crest (generic houses in the places of the valve house and the intake house)
 * are the model's, so the village leaves them out (onDamCrest, atDamFoot).
 *
 * Its wear and breach as the stand-in's (damFace.ts), on the same rules: cracks, spalling and seeping round the heavy
 * hits; the gap opening from the breach's point at WIDEN, now block by block (the model's blocks, about 9 m), each
 * block's broken end shown where the block beside it is gone.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, Discard, float, Fn, If, max, mix, mx_noise_float, smoothstep, texture, uniform, vec3, vertexColor } from 'three/tsl';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { createGltfLoader } from '../core/ktx2';
import type { HeightFn } from '../types';
import { GAP_REACH, HITS } from '../flood/damFace';
import { WIDEN } from '../flood/floodWater';

/** The drawn dam the model is placed on (floodLayer.ts DrawnDam's crest and road). */
interface Crest { crest: readonly (readonly [number, number])[]; top: number; valve?: readonly [number, number] }

/** The model's crest length, m (gen_dam.py L: the patch's drawn crest), its concrete tile, m (gen_dam.py TILE), how far
 * over the ground a lifted face stands, m; the wear's stages (shares of the dam's hit points). */
const MODEL_CREST = 197.5, TILE = 6, CLEAR = 0.5, SPALL = 0.4, SEEP = 0.7;
/** How far either side along the crest the drawn bank is read for the face's lift, m: the face lifted over the highest
 * (an average let the bank's bumps through it, the bank's own bumps under one point waved its lifts). */
const LIFT_SPAN = 4;
/** The attributes' value for none (gen_dam.py NONE, NOLIFT). */
const NONE = -1, NOLIFT = -998;

/** The dam's model, loaded (packed/landmarks/ecker_dam.glb). */
export async function loadDamModel(url: string): Promise<GLTF> {
  return createGltfLoader().loadAsync(url);
}

/** A point along polyline `crest` at `s` m, and its direction there. */
function along(crest: Crest['crest'], s: number): { x: number; y: number; dx: number; dy: number } {
  let left = s;
  for (let k = 1; k < crest.length; k++) {
    const [ax, ay] = crest[k - 1]!, [bx, by] = crest[k]!, l = Math.hypot(bx - ax, by - ay);
    if (left <= l || k === crest.length - 1) { const u = left / (l || 1); return { x: ax + (bx - ax) * u, y: ay + (by - ay) * u, dx: (bx - ax) / (l || 1), dy: (by - ay) / (l || 1) }; }
    left -= l;
  }
  return { x: crest[0]![0], y: crest[0]![1], dx: 1, dy: 0 };
}

/** How near the drawn crest a map building is the dam's own (its intake house, drawn by the model), m. */
const CREST_OWN = 10;
/** How near the valve house a map building is its own, m; how far short of the house's middle the valley face ends,
 * m (the real face meets its back wall: the house half 3.5 m deep, and a step). */
const FOOT_OWN = 12, FACE_SHORT = 6;

/** Whether the model draws the dams: not with ?damModel=0 (the stand-in wall, to compare). */
export const DAM_MODEL_ON = new URLSearchParams(globalThis.location?.search ?? '').get('damModel') !== '0';

/** Whether a map building at (x, y) stands on drawn crest `crest` (within CREST_OWN m of it): the dam's intake house,
 * which the model draws, so the village leaves the map's out. */
export function onDamCrest(crest: Crest['crest'], x: number, y: number): boolean {
  return distanceTo(crest, x, y) < CREST_OWN;
}

/** The distance from (x, y) to polyline `crest`, m. */
function distanceTo(crest: Crest['crest'], x: number, y: number): number {
  let best = Infinity;
  for (let k = 1; k < crest.length; k++) {
    const [ax, ay] = crest[k - 1]!, [bx, by] = crest[k]!, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}

/** Whether a map building at (x, y) is the dam's valve house at `valve` (within FOOT_OWN m): drawn by the model, so the
 * village leaves the map's generic house out. */
export function atDamFoot(valve: readonly [number, number], x: number, y: number): boolean {
  return Math.hypot(x - valve[0], y - valve[1]) < FOOT_OWN;
}

/** The crest's length, m. */
function lengthOf(crest: Crest['crest']): number {
  let l = 0;
  for (let k = 1; k < crest.length; k++) l += Math.hypot(crest[k]![0] - crest[k - 1]![0], crest[k]![1] - crest[k - 1]![1]);
  return l;
}

/** The dam mesh `geo` (the model's frame) bent onto `dam` over `heightAt`, downstream on `downSign`'s side: positions
 * in the world, `along` (m along the drawn crest), the blocks' and caps' places scaled to it, normals made again. */
function bend(geo: THREE.BufferGeometry, dam: Crest, heightAt: HeightFn, downSign: number, scale: number, faceMost: number): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute, lift = geo.getAttribute('_liftz') as THREE.BufferAttribute | undefined;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute | undefined, nrm = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const alongs = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    // (The valley face folded at faceMost across, the valve house's back: its rows past it lie on it.)
    const lz0 = lift ? lift.getX(i) : NOLIFT, cut = lz0 > NOLIFT ? Math.max(0, lz0 - faceMost) : 0;
    const s = pos.getX(i) * scale, up = pos.getY(i), across = pos.getZ(i) - cut, p = along(dam.crest, s), ex = p.dy * downSign, ey = -p.dx * downSign;
    const x = p.x + ex * across, y = p.y + ey * across;
    let h = dam.top + up;
    const lz = lz0 > NOLIFT ? lz0 - cut : NOLIFT;
    if (lz > NOLIFT) {
      const g = Math.max(...[-LIFT_SPAN, 0, LIFT_SPAN].map(o => { const q = along(dam.crest, s + o); return heightAt(q.x + q.dy * downSign * lz, q.y - q.dx * downSign * lz); }));
      h += Math.max(0, g + CLEAR - (dam.top + up));
    }
    pos.setXYZ(i, x, h, -y);
    // (An upright or battered face's tile by its height as drawn: the concrete's lifts stay level where the face rides
    // the bank, as a real dam's do; the model's own uvs elsewhere.)
    if (uv && nrm && Math.abs(nrm.getY(i)) < 0.75) uv.setY(i, (h - dam.top) / TILE);
    alongs[i] = s;
  }
  for (const name of ['_block', '_cap']) {
    const a = geo.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (a) for (let i = 0; i < a.count; i++) if (a.getX(i) > NONE + 0.5) a.setX(i, a.getX(i) * scale);
  }
  geo.setAttribute('along', new THREE.BufferAttribute(alongs, 1));
  geo.deleteAttribute('_liftz');
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}

/** The dam's material: the model's concrete tile under its colours, the wear round the hits, the breach by blocks. */
function damMaterial(src: THREE.MeshStandardMaterial, length: number) {
  const wear = uniform(0), since = uniform(-1e6), gapAt = uniform(0);
  const hits = Array.from({ length: HITS }, () => uniform(new THREE.Vector4(0, 0, 0, 0)));
  const material = new THREE.MeshStandardNodeMaterial({ map: src.map, normalMap: src.normalMap, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  const s = attribute<'float'>('along', 'float'), y = attribute<'vec3'>('position', 'vec3').y, block = attribute<'float'>('_block', 'float'), cap = attribute<'float'>('_cap', 'float');
  const near = Fn(() => {
    const most = float(0).toVar();
    for (const h of hits) most.assign(max(most, h.z.mul(smoothstep(float(8).add(wear.mul(45)), float(0), vec3(s.sub(h.x), y.sub(h.y), 0).length()))));
    return most;
  })();
  // The stages, as the stand-in's: cracks from the first wear, spalling from SPALL, seeping from SEEP.
  const reach = max(near, wear.mul(0.35));
  const ridge = abs(mx_noise_float(vec3(s.div(7), y.div(9), 11)).add(mx_noise_float(vec3(s.div(2.3), y.div(3.1), 13)).mul(0.35)));
  const crack = smoothstep(float(0.05).mul(reach), float(0), ridge).mul(smoothstep(float(0), float(0.15), reach));
  const spall = smoothstep(float(SPALL), float(SPALL + 0.15), wear).mul(smoothstep(float(0.55), float(0.85), mx_noise_float(vec3(s.div(3.5), y.div(3.5), 17)).mul(0.5).add(0.5).add(near.mul(0.35))));
  const hole = spall.mul(smoothstep(float(0.72), float(0.9), mx_noise_float(vec3(s.div(1.6), y.div(1.6), 19)).mul(0.5).add(0.5)));
  const seep = smoothstep(float(SEEP), float(SEEP + 0.15), wear).mul(smoothstep(float(0.2), float(0.55), mx_noise_float(vec3(s.div(1.4), y.div(26), 23)).mul(0.5).add(0.5).add(near.mul(0.5)).sub(0.3)));
  const lin = (r: number, g: number, b: number) => vec3((r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2);
  // The breach: a block is gone once the gap's reach from where it broke passes its middle (the crest's middle stretch
  // only); a block's broken end shows where the block across it is gone and it stands.
  const opened = since.mul(WIDEN).add(6), lo = float(length * (0.5 - GAP_REACH)), hi = float(length * (0.5 + GAP_REACH));
  const gone = (m: THREE.Node<'float'>) => since.greaterThan(0).and(m.greaterThan(lo)).and(m.lessThan(hi)).and(abs(m.sub(gapAt)).lessThan(opened));
  const isCap = cap.greaterThan(NONE + 0.5);
  material.colorNode = Fn(() => {
    If(block.greaterThan(NONE + 0.5).and(gone(block)), () => { Discard(); });
    If(isCap.and(gone(cap).not()), () => { Discard(); });
    // (The surfaces' colours, linear, in the vertex colours; the concrete tile's grey, its lifts and streaks, over them.)
    const base = src.map ? vertexColor().rgb.mul(texture(src.map).rgb) : vertexColor().rgb;
    let colour = mix(base, lin(176, 168, 150), spall.mul(0.8));
    colour = mix(colour, lin(32, 30, 28), max(crack, hole.mul(0.9)));
    return colour.mul(float(1).sub(seep.mul(0.45)));
  })();
  material.roughnessNode = mix(float(0.9), float(0.35), seep);
  return {
    material,
    update(damage: number, breach: { since: number; along: number } | null, hitsNear: readonly { along: number; z: number; weight: number }[]): void {
      wear.value = damage;
      since.value = breach ? breach.since : -1e6;
      gapAt.value = breach ? breach.along : 0;
      for (let k = 0; k < HITS; k++) { const h = hitsNear[k]; hits[k]!.value.set(h ? h.along : 0, h ? h.z : 0, h ? h.weight : 0, 0); }
    },
  };
}

/** The dam's model `gltf` over `scene` in place of the stand-in wall (damFace.ts createDamFace's shape), on the drawn
 * dam `dam` over `heightAt`, downstream on `downSign`'s side. */
export function createDamModel(scene: THREE.Scene, heightAt: HeightFn, dam: Crest, downSign: number, gltf: GLTF) {
  const length = lengthOf(dam.crest), scale = length / MODEL_CREST, group = new THREE.Group();
  group.name = 'dam model';
  const damNode = gltf.scene.getObjectByName('dam') as THREE.Mesh | undefined, valveNode = gltf.scene.getObjectByName('valve_house') as THREE.Mesh | undefined;
  if (!damNode?.isMesh) throw new Error('dam model: no mesh named "dam"');
  const geometry = damNode.geometry.clone();
  // (The face ends short of the valve house: its distance from the crest, less FACE_SHORT; no house, no limit.)
  const faceMost = dam.valve ? distanceTo(dam.crest, dam.valve[0], dam.valve[1]) - FACE_SHORT : Infinity;
  bend(geometry, dam, heightAt, downSign, scale, faceMost);
  const look = damMaterial(damNode.material as THREE.MeshStandardMaterial, length);
  const mesh = new THREE.Mesh(geometry, look.material);
  mesh.name = 'dam face';
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  if (valveNode?.isMesh && dam.valve) {
    // The valve house at the face's foot, at the map's building's place: its +Z downstream (the crest's way there, turned
    // half round on its other side).
    const [vx, vy] = dam.valve, m = along(dam.crest, length / 2);
    const at = { x: vx, y: vy, z: heightAt(vx, vy), turn: Math.atan2(m.dy, m.dx) }, valve = new THREE.Mesh(valveNode.geometry, new THREE.MeshStandardNodeMaterial({ map: (valveNode.material as THREE.MeshStandardMaterial).map, vertexColors: true, roughness: 0.85, metalness: 0 }));
    valve.position.set(at.x, at.z, -at.y);
    valve.rotation.y = at.turn + (downSign > 0 ? 0 : Math.PI);
    valve.castShadow = valve.receiveShadow = true;
    valve.name = 'dam valve house';
    group.add(valve);
  }
  scene.add(group);
  return {
    mesh: group,
    update: look.update,
    dispose(): void { scene.remove(group); geometry.dispose(); look.material.dispose(); group.traverse(o => { if (o.name === 'dam valve house') ((o as THREE.Mesh).material as THREE.Material).dispose(); }); },
  };
}
