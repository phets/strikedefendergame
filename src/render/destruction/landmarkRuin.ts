/**
 * A fallen landmark's ruin drawn (in the strike video game): the pieces, stubs and tower base ruinPlan.ts lays out, in
 * the landmark's own colours. Each piece and each wall block is drawn from a place of the landmark's own texture picked
 * by what it was (a roof tile from the roofs, a wall piece from the walls), darkened by soot, more toward the heap's
 * middle, and by soot's patches in the world. The kit's seven pieces are seven instanced meshes, the stubs one mesh.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, mx_noise_float, positionWorld, texture, uv, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KIT, cornerStubs, ruinPieces, towerBase, type Ring, type Stub } from './ruinPlan';
import type { HeightFn } from '../types';

/** The texture places sampled from a landmark, a kind: how many. */
const SAMPLES = 400;
/** A tower: the share of the landmark's height its top band starts at (above a nave's ridge: the tower's clock stage); the most share of the footprint's box its band
 * covers (else it has no tower); its base's side, least and most, m. */
const TOWER_FIND = { band: 0.72, share: 0.3, side: [4, 12] } as const;

/** What a landmark is drawn with: its texture (null: its colour) and colour, places on it (uvs) of its walls, its roofs
 * and anything, and its tower's place and side (m) when it has one. */
interface LandmarkLook { map: THREE.Texture | null; colour: THREE.Color; wall: number[]; roof: number[]; any: number[]; tower: { x: number; y: number; side: number } | null }

/** Whether `o` and every parent are shown. */
const isShown = (o: THREE.Object3D | null): boolean => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

/** The look of `object` (a landmark standing, its world matrices up to date), with its footprint `ring`. */
export function landmarkLook(object: THREE.Object3D, ring: Ring): LandmarkLook {
  const look: LandmarkLook = { map: null, colour: new THREE.Color(0.6, 0.57, 0.52), wall: [], roof: [], any: [], tower: null };
  const p = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3(), points: number[] = [];
  object.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !isShown(m)) return;
    const material = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    look.map ??= material.map ?? null;
    if (material.color) look.colour.copy(material.color);
    const pos = m.geometry.getAttribute('position'), nor = m.geometry.getAttribute('normal'), tex = m.geometry.getAttribute('uv');
    nm.getNormalMatrix(m.matrixWorld);
    const every = Math.max(1, Math.floor(pos.count / (3 * SAMPLES)));
    for (let k = 0; k < pos.count; k += every) {
      p.fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld);
      points.push(p.x, p.y, -p.z);
      if (!tex || !nor) continue;
      n.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize();
      (Math.abs(n.y) < 0.35 ? look.wall : n.y > 0.35 ? look.roof : look.any).push(tex.getX(k), tex.getY(k));
      look.any.push(tex.getX(k), tex.getY(k));
    }
  });
  look.tower = towerOf(points, ring);
  return look;
}

/** The tower among `points` (x, height, y triples): the top band's box, when it covers a small share of `ring`'s box. */
function towerOf(points: number[], ring: Ring): LandmarkLook['tower'] {
  let lo = Infinity, hi = -Infinity;
  for (let k = 1; k < points.length; k += 3) { lo = Math.min(lo, points[k]!); hi = Math.max(hi, points[k]!); }
  const band = lo + (hi - lo) * TOWER_FIND.band, b = new THREE.Box2();
  for (let k = 0; k < points.length; k += 3) if (points[k + 1]! >= band) b.expandByPoint(new THREE.Vector2(points[k]!, points[k + 2]!));
  const xs = ring.map(q => q[0]), ys = ring.map(q => q[1]), whole = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  if (b.isEmpty() || (b.max.x - b.min.x) * (b.max.y - b.min.y) > TOWER_FIND.share * whole) return null;
  const side = Math.min(TOWER_FIND.side[1], Math.max(TOWER_FIND.side[0], b.max.x - b.min.x, b.max.y - b.min.y));
  return { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, side };
}

/** A place on `look`'s texture for a piece: from `from` (uv pairs), by `u` in 0 … 1. */
function placeOn(look: LandmarkLook, from: number[], u: number): [number, number] {
  const list = from.length ? from : look.any, k = Math.min(list.length / 2 - 1, Math.floor(u * (list.length / 2)));
  return list.length ? [list[2 * k]!, list[2 * k + 1]!] : [0.5, 0.5];
}

/** The ruins' materials made, by their landmark's texture (or colour, with none): one for every piece and stub of every
 * ruin drawn from it, so a ruin's first draw builds one material's pipelines and not one for each of its kit's pieces
 * (2026-12-12: seven landmarks falling together built some 120 materials and shadow variants in one frame). */
const ruinMaterials = new Map<THREE.Texture | string, THREE.MeshStandardNodeMaterial>();

/** The material drawing ruins in `look`'s colours, each piece by its `aPick` attribute (per instance for the kit's
 * pieces, per vertex for the stubs: its place on the texture, its soot). */
function ruinMaterial(look: LandmarkLook): THREE.MeshStandardNodeMaterial {
  const key = look.map ?? `#${look.colour.getHexString()}`;
  let material = ruinMaterials.get(key);
  if (!material) { material = pickedMaterial(look, attribute('aPick', 'vec4')); ruinMaterials.set(key, material); }
  return material;
}

/** A material drawing the ruin in `look`'s colours from `pick` (its place on the texture, its soot): the texture at the
 * place, a little of the piece's own uvs for its grain, darkened by its soot and by soot's patches in the world. */
function pickedMaterial(look: LandmarkLook, pick: THREE.Node): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 }), p = pick as unknown as THREE.Node<'vec4'> & { xy: THREE.Node<'vec2'>; z: THREE.Node<'float'> };
  const base = look.map ? texture(look.map, p.xy.add(uv().sub(0.5).mul(0.02))).rgb : vec3(look.colour.r, look.colour.g, look.colour.b);
  const patches = mx_noise_float(positionWorld.div(3.5)).mul(0.25).add(0.85).clamp(0.55, 1);
  material.colorNode = base.mul(p.z).mul(patches).mul(float(0.92));
  return material;
}

/** The ruin of a landmark of `look` over `ring`, heaped `height` m, from the kit's pieces `kit` (KIT's order), on the
 * drawn ground `groundAt` (three's axes: x, height, −y). */
export function landmarkRuin(kit: readonly THREE.BufferGeometry[], look: LandmarkLook, ring: Ring, height: number, groundAt: HeightFn, seed: number): THREE.Group {
  const group = new THREE.Group(), pieces = ruinPieces(ring, height, seed), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), at = new THREE.Vector3();
  group.name = 'ruin';
  KIT.forEach((_, kind) => {
    const mine = pieces.filter(p => p.kind === kind), geometry = kit[kind];
    if (!mine.length || !geometry) return;
    // (The kit's geometry shared, its picks its own: per instance, under the name the shared material reads.)
    const picks = new Float32Array(4 * mine.length), own = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(geometry.attributes)) own.setAttribute(name, attr);
    own.setIndex(geometry.index);
    own.setAttribute('aPick', new THREE.InstancedBufferAttribute(picks, 4));
    const inst = new THREE.InstancedMesh(own, undefined, mine.length);
    mine.forEach((p, k) => {
      inst.setMatrixAt(k, m.compose(at.set(p.x, groundAt(p.x, p.y) + p.z, -p.y), q.setFromEuler(e.set(p.rx, p.ry, p.rz)), s.setScalar(p.scale)));
      picks.set([...placeOn(look, kind === 3 ? look.roof : look.wall, p.pick), p.soot, 0], 4 * k);
    });
    inst.material = ruinMaterial(look);
    inst.castShadow = inst.receiveShadow = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });
  const t = look.tower, longest = longestTurn(ring), stubs = [...cornerStubs(ring, seed), ...(t ? towerBase(t.x, t.y, t.side, longest, seed) : [])];
  if (stubs.length) {
    const walls = new THREE.Mesh(stubsGeometry(stubs, look, groundAt), ruinMaterial(look));
    walls.castShadow = walls.receiveShadow = true;
    group.add(walls);
  }
  return group;
}

/** The turn of `ring`'s longest edge, rad (a tower is square to its church). */
function longestTurn(ring: Ring): number {
  let best = 0, turn = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const dx = ring[i]![0] - ring[j]![0], dy = ring[i]![1] - ring[j]![1], d = Math.hypot(dx, dy);
    if (d > best) { best = d; turn = Math.atan2(dy, dx); }
  }
  return turn;
}

/** The stubs' blocks as one geometry: each block a box from 0.3 m under the drawn ground to its height, its uvs and its
 * pick (its place on the texture, its soot) its wall's. */
function stubsGeometry(stubs: readonly Stub[], look: LandmarkLook, groundAt: HeightFn): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const w of stubs) {
    const dx = w.bx - w.ax, dy = w.by - w.ay, len = Math.hypot(dx, dy) || 1, step = len / w.heights.length, turn = Math.atan2(dy, dx), [pu, pv] = placeOn(look, look.wall, w.pick);
    w.heights.forEach((h, k) => {
      const s = (k + 0.5) / w.heights.length, x = w.ax + dx * s, y = w.ay + dy * s, g = groundAt(x, y) - 0.3, box = new THREE.BoxGeometry(step + 0.02, h + 0.3, w.thick);
      box.applyMatrix4(m.compose(new THREE.Vector3(x, g + (h + 0.3) / 2, -y), q.setFromAxisAngle(up, turn), new THREE.Vector3(1, 1, 1)));
      const n = box.getAttribute('position').count;
      box.setAttribute('aPick', new THREE.Float32BufferAttribute(new Float32Array(4 * n).map((_, i) => [pu, pv, w.soot, 0][i % 4]!), 4));
      parts.push(box.index ? box.toNonIndexed() : box);
    });
  }
  return mergeGeometries(parts)!;
}

/** The mounds' materials made, by their landmark's texture (or colour): one for every mound drawn from it, each mound's
 * places its own attributes (moundPlaces). */
const moundMaterials = new Map<THREE.Texture | string, THREE.MeshStandardNodeMaterial>();

/** Mound `geometry`'s three places on `look`'s walls, chosen by `seed`, given every vertex (`aPlaces`: the first two,
 * `aPlace3`: the third), as the mounds' shared material reads them. */
export function moundPlaces(geometry: THREE.BufferGeometry, look: LandmarkLook, seed: number): THREE.BufferGeometry {
  const places = [0.17, 0.5, 0.83].map(u => placeOn(look, look.wall, (u + seed * 0.37) % 1)), n = geometry.getAttribute('position').count;
  const a = new Float32Array(4 * n), b = new Float32Array(2 * n);
  for (let k = 0; k < n; k++) { a.set([...places[0]!, ...places[1]!], 4 * k); b.set(places[2]!, 2 * k); }
  geometry.setAttribute('aPlaces', new THREE.BufferAttribute(a, 4));
  geometry.setAttribute('aPlace3', new THREE.BufferAttribute(b, 2));
  return geometry;
}

/** The heap under the pieces in `look`'s colours: three places on its walls (its geometry's, moundPlaces), chosen by
 * patches a few metres across, dark with soot and dust. */
export function moundMaterial(look: LandmarkLook): THREE.MeshStandardNodeMaterial {
  const key = look.map ?? `#${look.colour.getHexString()}`;
  let material = moundMaterials.get(key);
  if (material) return material;
  material = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const map = look.map, ab = attribute('aPlaces', 'vec4') as unknown as { xy: THREE.Node<'vec2'>; zw: THREE.Node<'vec2'> }, places = [ab.xy, ab.zw, attribute('aPlace3', 'vec2') as unknown as THREE.Node<'vec2'>];
  const n = mx_noise_float(positionWorld.div(4.5)), pick = (k: number) => (map ? texture(map, places[k]!).rgb : vec3(look.colour.r, look.colour.g, look.colour.b));
  const base = n.greaterThan(0.2).select(pick(0), n.lessThan(-0.2).select(pick(1), pick(2)));
  material.colorNode = base.mul(mx_noise_float(positionWorld.div(1.3)).mul(0.15).add(0.5));
  moundMaterials.set(key, material);
  return material;
}
