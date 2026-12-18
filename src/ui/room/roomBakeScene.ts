/**
 * The operations room as the bounce's bake sees it (in the strike video game; the ops-room main screen, `?room=ops`,
 * P6): the room's meshes as the game laid them out (world positions, their lightmap UV `uv1`), and the three bright
 * areas the projectors make (each screen's picture on its fabric, the table's pool over the map), for
 * tools/bake/roomBake.py to bake each one's bounce into one lightmap (R the left screen, G the middle, B the table).
 * Taken from the running game by the checks' hook (`window.__table.roomBake()`, tools/roomBakeExport.mjs), so the bake
 * and the game share one layout.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** A mesh for the bake: its name (the lightmap's region is looked up by it), its triangles' world positions (x, y, z
 * a vertex), its lightmap UV (null: an occluder only, no lightmap), its triangles' vertex indices. */
interface BakeMesh { name: string; position: number[]; uv1: number[] | null; index: number[] }

/** A bright area: the lightmap's channel it bakes into (0 the left screen, 1 the middle, 2 the table) and its four
 * corners (world, counter-clockwise seen from its lit side). */
interface BakeEmitter { channel: 0 | 1 | 2; corners: [number, number, number][] }

/** The bake's scene. */
export interface BakeScene { meshes: BakeMesh[]; emitters: BakeEmitter[] }

/** The share of a screen's height its picture takes (roomLights.ts: the board's picture, 4:3, in its frame). */
const PICTURE = { share: 0.84, aspect: 4 / 3 } as const;

/** The kept meshes laid out at full size whatever their roll (a screen's fabric and slat, rolled by their own scale). */
const ROLLED = / screen (fabric|slat)$/;

/** `v` rounded to a tenth of a millimetre (the file's size). */
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

/** The bake's mesh of `mesh` at matrix `m` (world). */
function bakeMeshOf(mesh: THREE.Mesh, m: THREE.Matrix4): BakeMesh {
  const g = mesh.geometry, pos = g.getAttribute('position'), uv1 = g.getAttribute('uv1'), p = new THREE.Vector3(), position: number[] = [];
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).applyMatrix4(m); position.push(r4(p.x), r4(p.y), r4(p.z)); }
  const uv: number[] | null = uv1 ? [] : null;
  // (A mesh the game already moved into its lightmap's region (roomLightmap.ts) read back out of it: alone in 0..1.)
  const r = (mesh.userData.lightmapRegion as readonly number[] | undefined) ?? [0, 0, 1, 1];
  const back = (v: number, k: 0 | 1) => Math.round(((v - r[k]!) / r[k + 2]!) * 1e6) / 1e6;
  if (uv && uv1) for (let i = 0; i < uv1.count; i++) uv.push(back(uv1.getX(i), 0), back(uv1.getY(i), 1));
  const index = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i);
  return { name: mesh.name, position, uv1: uv, index };
}

/** The picture's rectangle on the screen `fabric` (its full size, unrolled), raised `lift` m off it toward its front. */
function pictureOf(fabric: THREE.Mesh, channel: 0 | 1, lift: number): BakeEmitter {
  fabric.geometry.computeBoundingBox();
  const box = fabric.geometry.boundingBox!.clone().applyMatrix4(fabric.parent!.matrixWorld), mid = box.getCenter(new THREE.Vector3());
  const n = fabric.geometry.getAttribute('normal'), front = new THREE.Vector3(n.getX(0), 0, n.getZ(0)).normalize();
  const h = box.max.y - box.min.y, side = new THREE.Vector3(0, 1, 0).cross(front).normalize();
  const hw = (h * PICTURE.share * PICTURE.aspect) / 2, hh = (h * PICTURE.share) / 2, at = mid.addScaledVector(front, lift);
  const c = (s: number, u: number) => at.clone().addScaledVector(side, s * hw).add(new THREE.Vector3(0, u * hh, 0)).toArray() as [number, number, number];
  return { channel, corners: [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)] };
}

/** The bake's scene of the ops room `room` (buildOpsRoom's group, laid out) with the map's relief `relief` (its top
 * view's rectangle the table's bright area, at its highest ground: the well's sides below it unlit, as under the
 * relief). */
export function bakeSceneOf(room: THREE.Object3D, relief: THREE.Object3D): BakeScene {
  room.updateMatrixWorld(true);
  const meshes: BakeMesh[] = [], names = new Set<string>();
  room.traverseVisible(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = ROLLED.test(mesh.name) ? mesh.parent!.matrixWorld : mesh.matrixWorld, b = bakeMeshOf(mesh, m);
    // (A lightmapped mesh is found again by its name: one of each.)
    if (b.uv1 && names.has(b.name)) throw new Error(`the ops room bake: two lightmapped meshes named ${b.name}`);
    names.add(b.name);
    meshes.push(b);
  });
  // (The rolled-up screens' fabric too: the bake sees both screens down.)
  for (const name of ['left', 'middle'] as const) {
    const fabric = room.getObjectByName(`ops room ${name} screen fabric`) as THREE.Mesh | undefined;
    if (fabric?.isMesh && !fabric.visible) meshes.push(bakeMeshOf(fabric, fabric.parent!.matrixWorld));
  }
  const emitters: BakeEmitter[] = [];
  (['left', 'middle'] as const).forEach((name, k) => {
    const fabric = room.getObjectByName(`ops room ${name} screen fabric`) as THREE.Mesh | undefined;
    if (fabric?.isMesh) emitters.push(pictureOf(fabric, k as 0 | 1, 0.002));
  });
  const map = new THREE.Box3().setFromObject(relief), y = map.max.y;
  emitters.push({ channel: 2, corners: [[map.min.x, y, map.max.z], [map.max.x, y, map.max.z], [map.max.x, y, map.min.z], [map.min.x, y, map.min.z]] });
  return { meshes, emitters };
}
