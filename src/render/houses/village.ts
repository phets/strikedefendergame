/**
 * The patch's buildings drawn (the look trial's step 6): every building of the area package in the patch made by
 * houseShapes.ts as one mesh in the trim sheet's material (houseMaterial.ts), their chimneys instanced from the sheet's
 * chimneys.glb, and Geisa's parish church, the 3D MODELS expert's landmark, in place of the map's outline of it.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { houseShapes, type Footprint, type Trim } from './houseShapes';
import { houseMaterial, trimTextures } from './houseMaterial';

/** Geisa's church: its origin in the area's frame and its ground (assets/landmarks/geisa-church README), and how far
 * round it the map's own outline of it is left out, m. */
const CHURCH = { x: 705, y: -4459, ground: 293.8, clear: 20 };

/** The buildings of the area package (buildings.bin: rings as float pairs; buildings.json: offsets in points, base,
 * top) whose middle lies in `box`, less the church's. */
export function footprintsIn(bin: Float32Array, json: { offsets: number[]; base: number[]; top: number[] }, box: { x0: number; y0: number; size: number }): Footprint[] {
  const out: Footprint[] = [];
  for (let k = 0; k + 1 < json.offsets.length; k++) {
    const ring = bin.subarray(2 * json.offsets[k]!, 2 * json.offsets[k + 1]!);
    let cx = 0, cy = 0;
    for (let j = 0; j < ring.length; j += 2) { cx += ring[j]!; cy += ring[j + 1]!; }
    cx /= ring.length / 2;
    cy /= ring.length / 2;
    if (cx < box.x0 || cy < box.y0 || cx >= box.x0 + box.size || cy >= box.y0 + box.size) continue;
    if (Math.hypot(cx - CHURCH.x, cy - CHURCH.y) < CHURCH.clear) continue;
    out.push({ ring, base: json.base[k]!, top: json.top[k]! });
  }
  return out;
}

/** The village: the houses' mesh, the chimneys and the church, and the houses' counts by look. */
export async function village(footprints: Footprint[], dir: { houses: string; church: string }): Promise<{ group: THREE.Group; counts: Record<string, number>; triangles: number }> {
  const trim = (await (await fetch(`${dir.houses}/trim.json`)).json()) as Trim;
  const s = houseShapes(footprints, trim), tex = await trimTextures(dir.houses), group = new THREE.Group();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(s.position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(s.normal, 3));
  geo.setAttribute('aRect', new THREE.BufferAttribute(s.rect, 4));
  geo.setAttribute('aTile', new THREE.BufferAttribute(s.tile, 2));
  geo.setAttribute('aTint', new THREE.BufferAttribute(s.tint, 3));
  geo.setAttribute('aInfo', new THREE.BufferAttribute(s.info, 4));
  geo.setIndex(new THREE.BufferAttribute(s.index, 1));
  geo.computeBoundingSphere();
  const houses = new THREE.Mesh(geo, houseMaterial(tex));
  houses.castShadow = houses.receiveShadow = true;
  group.add(houses);
  group.add(await chimneys(`${dir.houses}/chimneys.glb`, s.chimneys));
  group.add(await church(`${dir.church}/geisa_church.glb`));
  return { group, counts: s.counts, triangles: s.index.length / 3 };
}

/** The chimneys at `at` (x, y, z, turn per chimney), alternately brick and plaster. */
async function chimneys(url: string, at: number[]): Promise<THREE.Group> {
  const gltf = await new GLTFLoader().loadAsync(url), group = new THREE.Group(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const kinds = ['chimney_brick', 'chimney_plaster'].map(n => gltf.scene.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o);
  kinds.forEach((node, kind) => {
    node.updateWorldMatrix(true, true);
    const mesh = node.getObjectsByProperty('isMesh', true)[0] as THREE.Mesh | undefined ?? (node as THREE.Mesh);
    if (!mesh.isMesh) return;
    const n = Math.ceil(at.length / 4 / kinds.length), inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, n);
    let c = 0;
    for (let k = kind; k < at.length / 4; k += kinds.length) {
      m.compose(new THREE.Vector3(at[4 * k]!, at[4 * k + 2]!, -at[4 * k + 1]!), q.setFromAxisAngle(up, at[4 * k + 3]!), new THREE.Vector3(1, 1, 1)).toArray(inst.instanceMatrix.array as Float32Array, 16 * c++);
    }
    inst.count = c;
    inst.castShadow = inst.receiveShadow = true;
    group.add(inst);
  });
  return group;
}

/** Geisa's church, its near level, in place (built in place: +X east, +Z south, the origin on its ground). */
async function church(url: string): Promise<THREE.Object3D> {
  const gltf = await new GLTFLoader().loadAsync(url), near = gltf.scene.getObjectByName('near') ?? gltf.scene;
  for (const name of ['middle', 'far']) { const o = gltf.scene.getObjectByName(name); if (o) o.visible = false; }
  gltf.scene.position.set(CHURCH.x, CHURCH.ground, -CHURCH.y);
  gltf.scene.traverse(o => { o.castShadow = o.receiveShadow = true; });
  void near;
  return gltf.scene;
}
