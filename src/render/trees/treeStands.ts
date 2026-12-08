/**
 * The patch's trees drawn: the six trees of assets/trees (spruce, beech and
 * oak in two shapes, each a `near` and a `middle` level, bark and leaves) instanced where the bake placed them
 * (tools/bake/trees.ts, trees.bin).
 *
 * - Levels by chunk: the trees are kept in CHUNK m squares; a chunk nearer the camera than NEAR (and its own half-diagonal) draws its trees at the
 *   near level, the rest at the middle one (a far stand-in, rendered from `near`, comes with the backdrop's work). The
 *   instance lists are rebuilt only when the camera has moved a few metres.
 * - Wind: each vertex of the near level sways by its `_wind` attribute (x: how far out on the tree, squared; y: its
 *   branch's phase), a slow lean and a quicker flutter, each tree in its own phase. The middle level stands still: from
 *   beyond NEAR its sway is less than a pixel, and moved the leaves' cut across the pixels from frame to frame, a
 *   shimmer that at a few frames a second (a laptop, rungs 1 and 2) was seen as the trees wobbling.
 * - Shadows: every tree casts and receives (the sun's cascades, daylight.ts); a leaf passes some light on (THROUGH),
 *   so a crown's shade side is dark green, not black.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, dFdx, dFdy, dot, float, hash, instanceIndex, log2, max, mix, normalViewGeometry, positionLocal, positionWorld, sin, texture, time, uv, vec3 } from 'three/tsl';
import { slopeShadeAt } from './slopeShade';
import { CHAR, charred, kept, scorchAt } from './scorch';
import { muddied, sweptAt, sweptKept } from './swept';
import { BATTLE_LOOK, paintTree } from '../core/battleLook';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { createGltfLoader } from '../core/ktx2';
import { uploadUsed } from '../uploadUsed';
import { sharedGeometry } from '../disposeScene';

/** The chunk's side, m, and the distance inside which a chunk draws its trees at the near level, m. */
const CHUNK = 100, NEAR = 140;
/** How far the camera moves before the levels are chosen again, m. */
const RECHOOSE = 4;
/** The sway at a tree's top, m: the slow lean and the flutter. */
const LEAN = 0.18, FLUTTER = 0.05;
/** The light a leaf passes on (the sky's and the sun's through and around the crown), as a share of its own colour:
 * without it a crown's shade side is black; a wood in shade is dark green. */
export const THROUGH = vec3(0.3, 0.34, 0.27);

/** One level of one tree: its meshes (bark, leaves), each with its geometry and material. */
type Level = { geometry: THREE.BufferGeometry; material: THREE.Material }[];

/** A tree file's two levels. */
export interface TreeFile { near: Level; middle: Level }

/** A material of the tree files as a node material, swaying in the wind if `isWindy`. */
function swaying(m: THREE.MeshStandardMaterial, isWindy: boolean): THREE.MeshStandardNodeMaterial {
  const out = new THREE.MeshStandardNodeMaterial({
    color: m.color, map: m.map, normalMap: m.normalMap, normalScale: m.normalScale, roughness: m.roughness, metalness: m.metalness,
    roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap, aoMap: m.aoMap, alphaTest: m.alphaTest, side: m.side, transparent: false,
  });
  out.name = m.name;
  // Leaves (alpha-tested cards): the light through them, unshadowed and soft.
  if (m.alphaTest > 0 && m.map) {
    // The crown (the models' convention, assets/trees README): NORMAL is the crown's ellipsoid's (85 %), on both sides of
    // a card (three's back-face flip would turn half the cards dark), and _CROWN.w how deep the card sits in the crown.
    const leaf = texture(m.map, uv()), depth = attribute<'vec4'>('_crown', 'vec4').w;
    out.normalNode = normalViewGeometry;
    // (Lit by the slope it stands on: slopeShade.ts.)
    // (Charred near a blast in the woods, its needles lost in clumps: scorch.ts.)
    const burnt = scorchAt(positionWorld.x, positionWorld.z.negate());
    out.colorNode = charred((BATTLE_LOOK === 'painted' ? paintTree(leaf.rgb).mul(mix(float(1), float(0.7), depth)) : leaf.rgb.mul(mix(float(1), float(0.55), depth))).mul(slopeShadeAt(positionWorld.x, positionWorld.z.negate())), burnt);
    // The light through and round the crown (wrap), less in its core (none through a charred one).
    out.emissiveNode = leaf.rgb.mul(THROUGH).mul(float(1).sub(depth.mul(0.7))).mul(float(1).sub(burnt));
    if (BATTLE_LOOK === 'painted') out.emissiveNode = vec3(0);
    // The cut firmer as the leaves' texture shrinks: its mips average the alpha down, and far crowns broke into
    // speckles against the sky. Each mip level below the first lifts the alpha a quarter.
    const size = m.map.image ? (m.map.image as { width: number }).width : 2048, d1 = dFdx(uv()).mul(size), d2 = dFdy(uv()).mul(size);
    const level = log2(max(dot(d1, d1), dot(d2, d2)).max(1e-8)).mul(0.5).max(0);
    // (Torn away where the flood sweeps the woods: swept.ts.)
    out.opacityNode = leaf.a.mul(level.mul(0.25).add(1)).mul(kept(positionWorld, burnt)).mul(sweptKept(positionWorld, sweptAt(positionWorld.x, positionWorld.z.negate())));
  } else if (m.map) {
    // Bark and the rest blackened near a blast in the woods (scorch.ts).
    // (And muddied where the flood swept past: swept.ts.)
    out.colorNode = muddied(texture(m.map, uv()).rgb.mul(vec3(m.color.r, m.color.g, m.color.b)).mul(mix(float(1), float(CHAR.bark), scorchAt(positionWorld.x, positionWorld.z.negate()))), sweptAt(positionWorld.x, positionWorld.z.negate()));
  }
  if (!isWindy) return out;
  const wind = attribute<'vec2'>('_wind', 'vec2'), phase = wind.y.mul(6.283).add(hash(instanceIndex).mul(40));
  const lean = sin(time.mul(0.7).add(phase.mul(0.3))).mul(LEAN), flutter = sin(time.mul(3.1).add(phase)).mul(FLUTTER);
  out.positionNode = positionLocal.add(vec3(lean.add(flutter), float(0), lean.mul(0.6).sub(flutter)).mul(wind.x));
  return out;
}

/** The files read (a species' file holds its shapes as scenes: tools/bake/pack.ts). */
const files = new Map<string, Promise<GLTF>>();

/** The tree at `ref` (a packed file and its scene, `file.glb#1`), its levels' meshes with swaying materials. */
export async function loadTree(ref: string): Promise<TreeFile> {
  const [url, n] = ref.split('#') as [string, string | undefined];
  if (!files.has(url)) files.set(url, createGltfLoader().loadAsync(url));
  const gltf = await files.get(url)!, scene = gltf.scenes[Number(n ?? 0)] ?? gltf.scene, levels: Record<string, Level> = {};
  for (const name of ['near', 'middle']) {
    const cache = new Map<THREE.Material, THREE.Material>();
    // three keeps node names unique across a file: the second shape's levels are `near_1`, `middle_1`.
    let node: THREE.Object3D | undefined;
    scene.traverse(o => { if (!node && (o.name === name || o.name.startsWith(`${name}_`))) node = o; });
    if (!node) throw new Error(`${ref}: no ${name} level`);
    const level: Level = [];
    node.updateWorldMatrix(true, true);
    node.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.MeshStandardMaterial;
      if (!cache.has(src)) cache.set(src, swaying(src, name === 'near'));
      level.push({ geometry: mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), material: cache.get(src)! });
    });
    levels[name] = level;
  }
  return { near: levels.near!, middle: levels.middle! };
}

/** The stands: the meshes to add to the scene, how many trees, and `update` (the levels chosen for the camera). */
export interface TreeStands { group: THREE.Group; count: number; update(camera: THREE.Camera): void }

/** The trees of `bin` (trees.bin: x, y, z, scale, turn, variant per tree, the area's frame) drawn with the files at
 * `urls` (in trees.bin's variant order). */
export async function treeStands(bin: Float32Array, urls: readonly string[]): Promise<TreeStands> {
  const files = await Promise.all(urls.map(loadTree)), count = bin.length / 6, group = new THREE.Group();
  // Each tree's matrix (three's axes: the area's y is −z), and the chunks' lists of trees by variant.
  const matrices = new Float32Array(count * 16), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const chunks = new Map<string, { x: number; z: number; byVariant: number[][] }>();
  for (let k = 0; k < count; k++) {
    const x = bin[6 * k]!, y = bin[6 * k + 1]!, z = bin[6 * k + 2]!, s = bin[6 * k + 3]!, variant = bin[6 * k + 5]!;
    m.compose(new THREE.Vector3(x, z, -y), q.setFromAxisAngle(up, bin[6 * k + 4]!), new THREE.Vector3(s, s, s)).toArray(matrices, 16 * k);
    const key = `${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`;
    let c = chunks.get(key);
    if (!c) chunks.set(key, (c = { x: (Math.floor(x / CHUNK) + 0.5) * CHUNK, z: -(Math.floor(y / CHUNK) + 0.5) * CHUNK, byVariant: files.map(() => []) }));
    c.byVariant[variant]!.push(k);
  }
  // One instanced mesh per variant, level and material, as large as that variant's trees.
  const perVariant = files.map((_, v) => [...chunks.values()].reduce((n, c) => n + c.byVariant[v]!.length, 0));
  const meshes = files.map((f, v) => ({
    near: f.near.map(p => instanced(p, perVariant[v]!)),
    middle: f.middle.map(p => instanced(p, perVariant[v]!)),
  }));
  for (const v of meshes) group.add(...v.near, ...v.middle);
  const last = new THREE.Vector3(Infinity, 0, 0);
  const update = (camera: THREE.Camera) => {
    if (camera.position.distanceTo(last) < RECHOOSE) return;
    last.copy(camera.position);
    files.forEach((_, v) => {
      let nNear = 0, nMiddle = 0;
      const near = meshes[v]!.near, middle = meshes[v]!.middle;
      for (const c of chunks.values()) {
        const isNear = Math.hypot(c.x - camera.position.x, c.z - camera.position.z) < NEAR + CHUNK * 0.71;
        for (const k of c.byVariant[v]!) {
          const target = isNear ? near : middle, slot = isNear ? nNear++ : nMiddle++;
          for (const mesh of target) (mesh.instanceMatrix.array as Float32Array).set(matrices.subarray(16 * k, 16 * k + 16), 16 * slot);
        }
      }
      for (const mesh of near) { mesh.count = nNear; uploadUsed(mesh.instanceMatrix, nNear); }
      for (const mesh of middle) { mesh.count = nMiddle; uploadUsed(mesh.instanceMatrix, nMiddle); }
    });
  };
  return { group, count, update };
}

/** An instanced mesh of part `p` for up to `n` trees, casting and receiving shadows. */
function instanced(p: Level[number], n: number): THREE.InstancedMesh {
  // (On a geometry of its own: freed with it, its instances go too, ../disposeScene.ts sharedGeometry.)
  const mesh = new THREE.InstancedMesh(sharedGeometry(p.geometry), p.material, Math.max(1, n));
  mesh.count = 0;
  mesh.castShadow = mesh.receiveShadow = true;
  // The stands span the patch; the lists are rebuilt for the camera, so three's own culling of the whole is not needed.
  mesh.frustumCulled = false;
  return mesh;
}
