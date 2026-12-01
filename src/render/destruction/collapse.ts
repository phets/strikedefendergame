/**
 * A house's collapse played back (a video game prototype, not in play; the owner, 2026-12-01: "Buildings, and floods
 * too"; destruction-prototypes.md, A): 3D Models' baked collapses (assets/proto/house-collapse: one house cut into 45
 * chunks, dropped by Bullet offline, each chunk's fall one animation) stood in place of map houses, stretched to each
 * footprint's box and height, and played on demand: the walls and roof break and fall, then the dust rises and hangs
 * about DUST.s; the rubble (the animation's last frame) stays for the battle.
 *
 * On with `?collapse=N`: the N houses of a common size nearest the patch's middle are left out of the village and stood as
 * collapses instead (`?collapseVariant=a|b|c`, by default each in turn). `window.__collapse.go(k?)` drops house k, or all;
 * `.at(t)` holds every one at t s (pictures).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { float, mix, normalWorld, smoothstep, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gltfLoader } from '../look/ktx2';
import { orientedBox, ringArea, type Footprint } from '../houses/houseShapes';
import type { LoosePuff } from '../units/smoke';

/** The baked house's size, m (house_12x10: 12 long, 10 deep, the ridge at 11). */
const BAKED = { length: 12, width: 10, ridge: 11 } as const;
/** A house a collapse may stand for: its outline's area, m². */
const COMMON = { from: 70, to: 260 } as const;
/** The dust: when it starts after the fall begins, s; how long it hangs, s; its puffs; their size (m) from and to; how
 * high it rises (m/s) and its colour (linear) and density. */
const DUST = { after: 0.6, s: 10, puffs: 26, from: 5, to: 22, rise: 0.9, colour: [0.5, 0.47, 0.42], density: 0.75 } as const;

/** One standing collapse: its group, its mixer and the time its fall began (null: standing). */
interface Standing { group: THREE.Group; mixer: THREE.AnimationMixer; action: THREE.AnimationAction; at: { x: number; y: number; z: number; r: number }; began: number | null }

/** The collapses on the patch: the houses left out of the village, the group to add, `update` (each frame, the battle's
 * wall clock, s), the dust's puffs this frame, and the counts (for the measures). */
export interface Collapses { kept: Footprint[]; group: THREE.Group; update(now: number): void; dust: LoosePuff[]; count: number; triangles: number }

/** The houses' walls and roofs (the bake's faces have no uvs: plaster walls, clay roofs by the faces' slope) and the cut
 * faces (broken brick and plaster). */
function materials(): { house: THREE.Material; core: THREE.Material } {
  const house = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  house.colorNode = mix(vec3(0.62, 0.58, 0.52), vec3(0.42, 0.16, 0.1), smoothstep(float(0.45), float(0.6), normalWorld.y));
  const core = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, color: new THREE.Color(0.42, 0.38, 0.33) });
  return { house, core };
}

/** `root` (the bake: a chunk node each, each one or two meshes, house and core) made two skinned meshes, a bone a chunk
 * named as the chunk (the animation drives the bones): two draws a house, not two a chunk (90: twenty houses standing
 * drew in 26 ms a frame on the 5080). The chunks' meshes left out of `root`, the bones and the two meshes put in. */
function skinned(root: THREE.Object3D, mats: { house: THREE.Material; core: THREE.Material }): number {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert(), parts: Record<'house' | 'core', THREE.BufferGeometry[]> = { house: [], core: [] }, bones: THREE.Bone[] = [];
  const chunks = [...root.children];
  chunks.forEach((chunk, i) => {
    const bone = new THREE.Bone();
    bone.name = chunk.name;
    bone.position.copy(chunk.position); bone.quaternion.copy(chunk.quaternion); bone.scale.copy(chunk.scale);
    bones.push(bone);
    chunk.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, m.matrixWorld)), n = g.getAttribute('position').count;
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4).map((_, k) => (k % 4 === 0 ? i : 0)), 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).map((_, k) => (k % 4 === 0 ? 1 : 0)), 4));
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(name)) g.deleteAttribute(name);
      parts[(m.material as THREE.Material).name === 'core' ? 'core' : 'house'].push(g.index ? g.toNonIndexed() : g);
    });
    root.remove(chunk);
  });
  for (const b of bones) root.add(b);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  let tris = 0;
  for (const key of ['house', 'core'] as const) {
    if (!parts[key].length) continue;
    const geo = mergeGeometries(parts[key])!, mesh = new THREE.SkinnedMesh(geo, mats[key]);
    tris += geo.getAttribute('position').count / 3;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
    mesh.bind(skeleton);
  }
  return tris;
}

/** The collapses for `count` houses of `footprints` nearest (`mx`, `my`), on the drawn ground `groundAt`, from the
 * baked variants at `urls` (a, b, c). */
export async function collapses(footprints: Footprint[], count: number, mx: number, my: number, urls: readonly string[], variant: string | null): Promise<Collapses> {
  const scored = footprints.map((f, k) => {
    const box = orientedBox(f.ring), area = ringArea(f.ring).area;
    return { f, k, box, area, d: Math.hypot(box.cx - mx, box.cy - my) };
  }).filter(q => q.area >= COMMON.from && q.area <= COMMON.to && q.box.fill > 0.8).sort((a, b) => a.d - b.d).slice(0, count);
  const chosen = new Set(scored.map(q => q.k)), kept = footprints.filter((_, k) => !chosen.has(k));
  const gltfs = await Promise.all(urls.map(u => gltfLoader().loadAsync(u)));
  const mats = materials(), group = new THREE.Group(), standing: Standing[] = [];
  group.name = 'collapses';
  let triangles = 0;
  scored.forEach((q, n) => {
    const v = variant ? 'abc'.indexOf(variant) : n % gltfs.length, gltf = gltfs[Math.max(0, v)]!;
    const scene = gltf.scene.clone(true), root = scene.getObjectByName(`collapse_${'abc'[Math.max(0, v)]}`) ?? scene.children[0]!, g = new THREE.Group();
    triangles += skinned(root, mats);
    // Stretched to the footprint's box (its long side along the bake's 12 m), its height to the map's.
    const f = q.f, base = f.ground?.min ?? f.base, height = Math.min(1.5, Math.max(0.6, (f.top - f.base + 2) / BAKED.ridge));
    root.scale.set(q.box.length / BAKED.length, height, q.box.width / BAKED.width);
    g.add(root);
    g.position.set(q.box.cx, base, -q.box.cy);
    g.rotation.y = Math.atan2(q.box.uy, q.box.ux);
    group.add(g);
    const mixer = new THREE.AnimationMixer(root), clip = gltf.animations.find(c => c.name === 'collapse') ?? gltf.animations[0]!, action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    action.paused = true;
    action.time = 0;
    mixer.update(0);
    standing.push({ group: g, mixer, action, at: { x: q.box.cx, y: q.box.cy, z: base, r: Math.max(q.box.length, q.box.width) / 2 }, began: null });
  });
  const dust: LoosePuff[] = [];
  let held: number | null = null;
  const hook = {
    go: (k?: number) => { for (const [n, s] of standing.entries()) if (k === undefined || k === n) { s.began = null; s.action.paused = false; s.action.time = 0; (s as { go?: boolean }).go = true; } },
    at: (t: number | null) => { held = t; },
    count: standing.length,
    /** Each house's middle (the area's frame) and its ground. */
    places: standing.map(q => [q.at.x, q.at.y, q.at.z]),
    /** The last frame's update, ms (the mixers and the dust). */
    updateMs: 0,
  };
  (globalThis as unknown as { __collapse: unknown }).__collapse = hook;
  return {
    kept, group, dust, count: standing.length, triangles,
    update(now) {
      const t0 = performance.now();
      dust.length = 0;
      for (const s of standing) {
        const go = (s as { go?: boolean }).go || held !== null;
        if (!go) continue;
        s.began ??= now;
        const t = held ?? now - s.began;
        s.action.paused = false;
        s.action.time = Math.min(t, s.action.getClip().duration);
        s.mixer.update(0);
        // The dust: puffs from the heap, rising slowly, spreading and thinning over DUST.s.
        const a = t - DUST.after;
        if (a < 0 || a > DUST.s) continue;
        const f = a / DUST.s;
        for (let k = 0; k < DUST.puffs; k++) {
          const h1 = Math.sin(k * 12.9898 + s.at.x) * 43758.5453, h2 = Math.sin(k * 78.233 + s.at.y) * 43758.5453, u = h1 - Math.floor(h1), w = h2 - Math.floor(h2);
          const ang = u * Math.PI * 2, rr = s.at.r * (0.3 + 1.4 * w) * (0.6 + 0.8 * Math.sqrt(f));
          dust.push({ x: s.at.x + Math.cos(ang) * rr + 2.2 * a * 0.4, y: s.at.y + Math.sin(ang) * rr + 1.1 * a * 0.4, z: s.at.z + 1 + DUST.rise * a * (0.4 + w), size: DUST.from + (DUST.to - DUST.from) * Math.sqrt(f), f, colour: DUST.colour, density: DUST.density * (1 - f) ** 0.7, seed: (u + w) % 1 });
        }
      }
      hook.updateMs = performance.now() - t0;
    },
  };
}
