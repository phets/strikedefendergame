/**
 * The operations room as the bounce's bake sees it (in the strike video game; the ops-room main screen, `?room=ops`,
 * P6): the room's meshes as the game laid them out (world positions, their lightmap UV `uv1`), and its bright areas
 * (the see-through map's glowing perspex, the screen's picture on its fabric, the table's pool over the map, the
 * troughs' lit covers: the owner's York round, 2026-12-18; the felt's wash under the map and the side desk's lamp, the
 * AAA round, 2026-12-19), for tools/bake/roomBake.py to bake each kind's bounce into one lightmap's channel (R the map's
 * glow and the felt's wash, G the screen, B the table, A the troughs and the desk lamp). Each bright area's strength is
 * its radiance over its channel's (the live layout's levels, opsLayout.json `liveLight`: the map's `board.nits`, the
 * troughs' `trough.nits`), so one tint a channel lights them all as the live lights do.
 * Taken from the running game by the checks' hook (`window.__table.roomBake()`, tools/roomBakeExport.mjs), so the bake
 * and the game share one layout.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { opsLayout } from './opsLayout';

/** A mesh for the bake: its name (the lightmap's region is looked up by it), its triangles' world positions (x, y, z
 * a vertex), its lightmap UV (null: an occluder only, no lightmap), its triangles' vertex indices. */
interface BakeMesh { name: string; position: number[]; uv1: number[] | null; index: number[] }

/** A bright area: the lightmap's channel it bakes into (0 the see-through map's glow, 1 the screen, 2 the table, 3 the
 * troughs), its four corners (world, counter-clockwise seen from its lit side) and its radiance over its channel's (1:
 * the channel's own). */
interface BakeEmitter { channel: 0 | 1 | 2 | 3; corners: [number, number, number][]; strength?: number }

/** The felt's wash as the live light has it (roomLiveLights.ts WASH): the strip's depth, its place under the board's
 * foot, out from the felt, and its tilt up from shining straight at the felt, m and rad. */
const WASH = { depth: 0.04, under: 0.42, out: 0.36, tilt: 0.7 } as const;
/** The side desk's lamp as the live light has it (roomLiveLights.ts DESK_LAMP): its bulb's node, its candela down, and
 * the side of the square the bake lets it out of, just under the bulb, m. */
const DESK_LAMP = { group: 'ops room desk lamp', bulb: 'lamp_bulb', candela: 0.18, side: 0.08 } as const;

/** The bake's scene. */
export interface BakeScene { meshes: BakeMesh[]; emitters: BakeEmitter[] }

/** The share of a screen's height its picture takes (roomLights.ts: the board's picture, 4:3, in its frame). */
const PICTURE = { share: 0.84, aspect: 4 / 3 } as const;

/** The kept meshes laid out at full size whatever their roll (a screen's fabric and slat, rolled by their own scale). */
const ROLLED = / screen (fabric|slat)$/;

/** The lit flat meshes (the see-through map's perspex, the troughs' covers) and the channel each one's light bakes into. */
const LIT: readonly [RegExp, 0 | 3][] = [[/^ops room york board map$/, 0], [/^ops room trough diffuser \d+$/, 3]];

/** `v` rounded to a tenth of a millimetre (the file's size). */
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

/** The bake's mesh of `mesh` at matrix `m` (world). */
function bakeMeshOf(mesh: THREE.Mesh, m: THREE.Matrix4): BakeMesh {
  // (A mesh the game laid on its lightmap (roomLightmap.ts) gives the UV2 it had before: its file's, alone in 0..1.)
  const g = mesh.geometry, pos = g.getAttribute('position'), p = new THREE.Vector3(), position: number[] = [];
  const uv1 = (mesh.userData.bakeUv1 as THREE.BufferAttribute | undefined) ?? g.getAttribute('uv1');
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).applyMatrix4(m); position.push(r4(p.x), r4(p.y), r4(p.z)); }
  const uv: number[] | null = uv1 ? [] : null;
  if (uv && uv1) for (let i = 0; i < uv1.count; i++) uv.push(Math.round(uv1.getX(i) * 1e6) / 1e6, Math.round(uv1.getY(i) * 1e6) / 1e6);
  const index = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i);
  return { name: mesh.name, position, uv1: uv, index };
}

/** The picture's rectangle on the screen `fabric` (its full size, unrolled), raised `lift` m off it toward its front. */
function pictureOf(fabric: THREE.Mesh, channel: 1, lift: number): BakeEmitter {
  fabric.geometry.computeBoundingBox();
  const box = fabric.geometry.boundingBox!.clone().applyMatrix4(fabric.parent!.matrixWorld), mid = box.getCenter(new THREE.Vector3());
  const n = fabric.geometry.getAttribute('normal'), front = new THREE.Vector3(n.getX(0), 0, n.getZ(0)).normalize();
  const h = box.max.y - box.min.y, side = new THREE.Vector3(0, 1, 0).cross(front).normalize();
  const hw = (h * PICTURE.share * PICTURE.aspect) / 2, hh = (h * PICTURE.share) / 2, at = mid.addScaledVector(front, lift);
  const c = (s: number, u: number) => at.clone().addScaledVector(side, s * hw).add(new THREE.Vector3(0, u * hh, 0)).toArray() as [number, number, number];
  return { channel, corners: [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)] };
}

/** The rectangle of the flat mesh `mesh` (its world box, thin across its face), raised `lift` m off it toward the side
 * its face looks to (its first normal), its corners counter-clockwise seen from there. */
function rectOf(mesh: THREE.Mesh, channel: 0 | 3, lift: number): BakeEmitter {
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh), n = mesh.geometry.getAttribute('normal');
  const front = new THREE.Vector3(n.getX(0), n.getY(0), n.getZ(0)).transformDirection(mesh.matrixWorld);
  const ax = Math.abs(front.x) > Math.abs(front.y) && Math.abs(front.x) > Math.abs(front.z) ? 'x' : Math.abs(front.y) > Math.abs(front.z) ? 'y' : 'z';
  const [a, b] = (['x', 'y', 'z'] as const).filter(k => k !== ax) as ['x' | 'y' | 'z', 'x' | 'y' | 'z'], at = front[ax] > 0 ? box.max[ax] + lift : box.min[ax] - lift;
  const c = (u: 'min' | 'max', v: 'min' | 'max') => { const q = new THREE.Vector3(); q[ax] = at; q[a] = box[u][a]; q[b] = box[v][b]; return q; };
  let q = [c('min', 'min'), c('max', 'min'), c('max', 'max'), c('min', 'max')];
  // (Turned to wind counter-clockwise seen from the lit side.)
  if (q[1]!.clone().sub(q[0]!).cross(q[2]!.clone().sub(q[0]!)).dot(front) < 0) q = q.reverse();
  return { channel, corners: q.map(p => [r4(p.x), r4(p.y), r4(p.z)] as [number, number, number]) };
}

/** The least and the most of box `b`'s corners along `d`. */
function spanOf(b: THREE.Box3, d: THREE.Vector3): [number, number] {
  const ds = [b.min, b.max].flatMap(x => [b.min, b.max].flatMap(y => [b.min, b.max].map(z => d.x * x.x + d.y * y.y + d.z * z.z)));
  return [Math.min(...ds), Math.max(...ds)];
}

/** A rectangle `w` along unit `along` by `h` across it, at `mid`, shining along unit `shine`, as a bright area of
 * `channel` at `strength` (its corners counter-clockwise seen from where it shines). */
function stripOf(mid: THREE.Vector3, along: THREE.Vector3, shine: THREE.Vector3, w: number, h: number, channel: 0 | 3, strength: number): BakeEmitter {
  const across = new THREE.Vector3().crossVectors(shine, along).normalize();
  const c = (s: number, t: number) => mid.clone().addScaledVector(along, (s * w) / 2).addScaledVector(across, (t * h) / 2);
  let q = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)];
  if (q[1]!.clone().sub(q[0]!).cross(q[2]!.clone().sub(q[0]!)).dot(shine) < 0) q = q.reverse();
  return { channel, corners: q.map(p => [r4(p.x), r4(p.y), r4(p.z)] as [number, number, number]), strength };
}

/** The felt's wash under the see-through map (roomLiveLights.ts: as wide as its pane, under its foot, out from the felt,
 * shining back at the felt and up it), in the map's channel at the wash's radiance over the map's (null: no board). */
function washOf(room: THREE.Object3D): BakeEmitter | null {
  const lay = opsLayout(), board = room.getObjectByName('ops room york board map'), felt = room.getObjectByName('ops room board felt');
  if (!board || !felt) return null;
  const isNorth = lay.board.wall === 'north', along = isNorth ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const front = isNorth ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(-1, 0, 0), up = new THREE.Vector3(0, 1, 0);
  const pane = new THREE.Box3().setFromObject(board), cloth = new THREE.Box3().setFromObject(felt);
  const [a0, a1] = spanOf(pane, along), clothFront = spanOf(cloth, front)[1];
  const mid = along.clone().multiplyScalar((a0 + a1) / 2).addScaledVector(front, clothFront + 0.01 + WASH.out).setY(pane.min.y - WASH.under);
  const shine = front.clone().negate().multiplyScalar(Math.cos(WASH.tilt)).addScaledVector(up, Math.sin(WASH.tilt));
  return stripOf(mid, along, shine, a1 - a0, WASH.depth, 0, lay.liveLight.wash.nits / lay.liveLight.board.nits);
}

/** The side desk's lamp: a small square under its bulb shining down, in the troughs' channel at its radiance (its
 * candela over the square's area) over theirs (null: no lamp). */
function deskLampOf(room: THREE.Object3D): BakeEmitter | null {
  const bulb = room.getObjectByName(DESK_LAMP.group)?.getObjectByName(DESK_LAMP.bulb);
  if (!bulb) return null;
  const box = new THREE.Box3().setFromObject(bulb), mid = box.getCenter(new THREE.Vector3()).setY(box.min.y - 0.005), s = DESK_LAMP.side;
  return stripOf(mid, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0), s, s, 3, DESK_LAMP.candela / (s * s) / opsLayout().liveLight.trough.nits);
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
  const fabric = room.getObjectByName('ops room middle screen fabric') as THREE.Mesh | undefined;
  if (fabric?.isMesh) emitters.push(pictureOf(fabric, 1, 0.002));
  room.traverse(o => {
    const lit = LIT.find(([re]) => re.test(o.name));
    if (lit && (o as THREE.Mesh).isMesh) emitters.push(rectOf(o as THREE.Mesh, lit[1], 0.003));
  });
  for (const e of [washOf(room), deskLampOf(room)]) if (e) emitters.push(e);
  const map = new THREE.Box3().setFromObject(relief), y = map.max.y;
  emitters.push({ channel: 2, corners: [[map.min.x, y, map.max.z], [map.max.x, y, map.max.z], [map.max.x, y, map.min.z], [map.min.x, y, map.min.z]] });
  return { meshes, emitters };
}
