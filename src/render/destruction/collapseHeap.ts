/**
 * The heap a big fallen building leaves (in the strike video game; the lead, 2026-12-02: "big footprints settle too
 * flat ... raise the heap toward the middle"). A bake's pieces spread a big building's walls and roof thin over its
 * footprint; under them a mound rises as it falls, toward HEAP.most m at the middle, in the house's own colours, sooted
 * toward the middle; as it finishes rising, #383's rubble kit is heaped on it as ruinPlan.ts lays a landmark's ruin
 * (its pieces heaped toward the middle, ragged wall stubs at the corners), in the house's own wall and roof strips and
 * tint, drawn by the one pool every heap shares (heapPool.ts).
 *
 * The mound is the heap's own geometry (as the ground's cover is) in one shared material, its values read from the mesh
 * as it draws (userData.heap): nothing new is built when a building falls.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, hash, mix, mx_noise_float, positionWorld, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import type { HousePaint, Trim } from '../houses/houseTypes';
import { rubbleMound } from './landmarkFall';
import { KIT, cornerStubs, ruinPieces, type Ring } from './ruinPlan';
import type { PoolPiece } from './heapPool';
import { sineHash } from '../hash';
import type { HeightFn } from '../types';

/** The heap: the least outline area that has one, m²; its height a square metre's root of the area, m, and at most, m;
 * how long its mound takes to rise, s (the bake's fall), and the share of that when its pieces come; its kit pieces at
 * most; and its soot at the middle. */
export const HEAP = { area: 150, perRoot: 0.11, most: 3.5, rise: 3, piecesAt: 0.8, pieces: 400, soot: 0.45 } as const;

/** The heap's height over an outline of `area` m², m (0: none). */
export function heapHeight(area: number): number {
  return area < HEAP.area ? 0 : Math.min(HEAP.most, HEAP.perRoot * Math.sqrt(area));
}

/** A mound's own values, read by the shared material as it draws: the band of the sheet it is drawn from (v from and
 * to), its tint, the heap's middle (three's axes) and reach (m), and a seed. */
interface MoundData { band: THREE.Vector2; tint: THREE.Vector3; middle: THREE.Vector3; reach: number; seed: number }

/** A heap: its mound (in the scene, risen by `rise`), its height, m, and its pieces for the pool (heapPool). */
export interface Heap { mound: THREE.Mesh; height: number; pieces: PoolPiece[] }

/** The band of strip `name` in `trim`, v from and to. */
function bandOf(trim: Trim, name: string): [number, number] {
  const s = trim.strips.find(q => q.name === name) ?? trim.strips[0]!;
  return [s.v0, s.v1];
}

/** The heap of a fallen building of outline `ring`, `height` m at its middle (heapHeight), in the look `paint` on the
 * trim sheet `albedo` (described by `trim`), on the drawn ground `groundAt`. */
export function collapseHeap(albedo: THREE.Texture, trim: Trim, paint: HousePaint | null, ring: Ring, height: number, groundAt: HeightFn, seed: number): Heap {
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const reach = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2, tint = paint?.wallTint ?? [1, 1, 1];
  const wall = bandOf(trim, paint?.wall ?? 'wall_plaster'), roof = bandOf(trim, paint?.roof ?? 'roof_clay');
  const mound = new THREE.Mesh(rubbleMound(ring, height * 0.85, groundAt, seed), moundMaterial(albedo));
  mound.userData.heap = { band: new THREE.Vector2(...wall), tint: new THREE.Vector3(...tint), middle: new THREE.Vector3(mx, 0, -my), reach, seed: seed % 997 } satisfies MoundData;
  mound.castShadow = mound.receiveShadow = true;
  mound.name = 'heap';
  // (Its pieces for the pool: their places, a place on their band each, their soot and tint.)
  const pieces: PoolPiece[] = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), at = new THREE.Vector3();
  const onBand = (band: [number, number], k: number) => [0.03 + 0.94 * sineHash(k, seed), band[0] + (band[1] - band[0]) * (0.15 + 0.7 * sineHash(k + 0.5, seed))] as const;
  ruinPieces(ring, height, seed, HEAP.pieces).forEach((p, k) => {
    const isRoof = p.kind === 3, [u, v] = onBand(isRoof ? roof : wall, k);
    pieces.push({ kind: p.kind, matrix: m.compose(at.set(p.x, groundAt(p.x, p.y) + p.z, -p.y), q.setFromEuler(e.set(p.rx, p.ry, p.rz)), s.setScalar(p.scale)).clone(), u, v, soot: p.soot, tint: isRoof ? [1, 1, 1] : tint });
  });
  for (const [n, w] of cornerStubs(ring, seed).entries()) {
    const dx = w.bx - w.ax, dy = w.by - w.ay, len = Math.hypot(dx, dy) || 1, step = len / w.heights.length, [u, v] = onBand(wall, 1000 + n);
    w.heights.forEach((h, k) => {
      const f = (k + 0.5) / w.heights.length, x = w.ax + dx * f, y = w.ay + dy * f, g = groundAt(x, y) - 0.3;
      pieces.push({ kind: KIT.length, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, g + (h + 0.3) / 2, -y), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dy, dx)), new THREE.Vector3(step + 0.02, h + 0.3, w.thick)), u, v, soot: w.soot, tint });
    });
  }
  return { mound, height, pieces };
}

/** The mounds' one material, made once for the trim sheet. */
let made: { albedo: THREE.Texture; material: THREE.Material } | null = null;
/** The mounds' cells' material (stillBatch.ts), made once for the trim sheet. */
let madeCells: { albedo: THREE.Texture; material: THREE.Material } | null = null;

/** A mound's values as nodes: its band on the trim sheet, tint, middle, reach and seed. */
interface MoundNodes { band: THREE.Node<'vec2'> & { x: THREE.Node<'float'>; y: THREE.Node<'float'> }; tint: THREE.Node<'vec3'>; middle: THREE.Node<'vec3'> & { xz: THREE.Node<'vec2'> }; reach: THREE.Node<'float'>; seed: THREE.Node<'float'> }

/** The mounds' shader on the trim sheet's colour `albedo` from mound values `v`: three places on the mound's band,
 * chosen by patches, tinted, sooted toward the middle. */
function moundShader(albedo: THREE.Texture, v: MoundNodes): THREE.Material {
  const soot = mix(float(HEAP.soot), float(1), smoothstep(0.1, 1, positionWorld.xz.sub(v.middle.xz).length().div(v.reach).add(mx_noise_float(positionWorld.div(3.1)).mul(0.15))));
  const n = mx_noise_float(positionWorld.div(4.5)), spot = (k: number) => texture(albedo, vec2(hash(v.seed.add(k * 7.3)).mul(0.94).add(0.03), v.band.x.add(v.band.y.sub(v.band.x).mul(0.5)))).rgb;
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  material.colorNode = n.greaterThan(0.2).select(spot(0), n.lessThan(-0.2).select(spot(1), spot(2))).mul(v.tint).mul(soot).mul(mx_noise_float(positionWorld.div(1.3)).mul(0.15).add(0.6));
  return material;
}

/** The mounds' material on the trim sheet's colour `albedo`, its values from the mesh as it draws (its userData.heap). */
function moundMaterial(albedo: THREE.Texture): THREE.Material {
  if (made?.albedo === albedo) return made.material;
  const none: MoundData = { band: new THREE.Vector2(0, 0.05), tint: new THREE.Vector3(1, 1, 1), middle: new THREE.Vector3(), reach: 10, seed: 0 };
  const of = <K extends keyof MoundData>(key: K) => uniform(none[key] as never).onObjectUpdate(({ object }) => ((object?.userData.heap as MoundData | undefined) ?? none)[key] as never);
  made = { albedo, material: moundShader(albedo, { band: of('band'), tint: of('tint'), middle: of('middle'), reach: of('reach'), seed: of('seed') } as unknown as MoundNodes) };
  return made.material;
}

/** The mounds' cells' attributes (stillBatch.ts): each mound's values on every vertex (heapValues). */
export const HEAP_ATTRS = { position: 3, normal: 3, aBand: 2, aTint: 3, aMiddle: 3, aRS: 2 } as const;

/** The mounds' cells' material on `albedo` (stillBatch.ts): the mounds' shader, each vertex's mound values its own
 * attributes (HEAP_ATTRS). */
export function moundCellMaterial(albedo: THREE.Texture): THREE.Material {
  if (madeCells?.albedo === albedo) return madeCells.material;
  const rs = attribute<'vec2'>('aRS', 'vec2') as unknown as { x: THREE.Node<'float'>; y: THREE.Node<'float'> };
  madeCells = { albedo, material: moundShader(albedo, { band: attribute('aBand', 'vec2'), tint: attribute('aTint', 'vec3'), middle: attribute('aMiddle', 'vec3'), reach: rs.x, seed: rs.y } as unknown as MoundNodes) };
  return madeCells.material;
}

/** Mound `m`'s values for its cell's vertices (HEAP_ATTRS). */
export function heapValues(m: THREE.Mesh): Record<string, number[]> {
  const h = m.userData.heap as MoundData;
  return { aBand: [h.band.x, h.band.y], aTint: [h.tint.x, h.tint.y, h.tint.z], aMiddle: [h.middle.x, h.middle.y, h.middle.z], aRS: [h.reach, h.seed] };
}

/** `mound` (its heap `height` m) risen `t` s into its fall: out of the ground, eased, over HEAP.rise s. */
export function rise(mound: THREE.Object3D, height: number, t: number): void {
  const u = Math.min(1, Math.max(0, t / HEAP.rise)), eased = u * u * (3 - 2 * u);
  mound.position.y = -(1 - eased) * (height + 1);
}
