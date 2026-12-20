/**
 * The patch's buildings drawn (the look trial's step 6): every building of the area package in the patch made by
 * houseShapes.ts as one mesh in the trim sheet's material (houseMaterial.ts), their chimneys instanced from the sheet's
 * chimneys.glb, and a patch's landmark, made by the 3D MODELS expert, in place of the map's outline of it (Geisa's
 * parish church; a patch without one, as Lübeck's, draws the map's outlines alone). The old town round a patch's middle
 * of town is drawn as one (its plots' yards: tools/bake/plots.ts).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { createGltfLoader } from '../core/ktx2';
import { houseShapesInPieces, type HouseLevel } from './houseShapes';
import type { Footprint, HousePaint, Shapes, Trim } from './houseTypes';
import { boundingSphereInPieces, paced, type Pieces, type Step } from '../core/paced';
import { hiddenHouses, houseMaterial, trimTextures, type TrimTextures } from './houseMaterial';
import { wallFoot } from './wallFoot';
import { hideInstance } from '../hideInstance';
import { sharedGeometry } from '../disposeScene';
import { roofTops } from './roofTops';
import { FAR_FORCED } from '../farForced';
import type { HeightFn } from '../types';
import { AREA_SPECIALS } from '../areaSpecials';
import type { PatchBox } from '../../area/patchBox';

/** A patch's town: its landmark (its model in packed/, its origin in the area's frame, its ground, how far round it the
 * map's own outline of it is left out, m, and its outline round its origin) and its old town's middle, either none. */
export interface Town {
  landmark: { file: string; x: number; y: number; ground: number; clear: number; ring: readonly (readonly [number, number])[] } | null;
  oldTown: { x: number; y: number } | null;
}
/** Geisa's: its church and its old town's middle (areaSpecials.ts). */
export const GEISA_TOWN: Town = AREA_SPECIALS['patch-geisa']!.town!;
/** Patch `patch`'s town: its own where areaSpecials.ts gives one (Geisa's); another's, no landmark and its old town's
 * middle as its bake gives it (patch.json `oldTown`, tools/bake/patch.ts), if any. */
export function townOf(patch: string, oldTown?: { x: number; y: number }): Town {
  return AREA_SPECIALS[patch]?.town ?? { landmark: null, oldTown: oldTown ?? null };
}
/** The old town's reach round its middle, m (tools/bake/plots.ts OLD_TOWN_RADIUS). */
const OLD_TOWN = 260;

/** The buildings of the area package (buildings.bin: rings as float pairs; buildings.json: offsets in points, base,
 * top) whose middle lies in `box`, less `town`'s landmark's (Geisa's when absent). */
export function footprintsIn(bin: Float32Array, json: { offsets: number[]; base: number[]; top: number[] }, box: PatchBox, groundAt?: HeightFn, town: Town = GEISA_TOWN): Footprint[] {
  const mark = town.landmark, old = town.oldTown;
  const out: Footprint[] = [];
  for (let k = 0; k + 1 < json.offsets.length; k++) {
    const ring = bin.subarray(2 * json.offsets[k]!, 2 * json.offsets[k + 1]!);
    let cx = 0, cy = 0;
    for (let j = 0; j < ring.length; j += 2) { cx += ring[j]!; cy += ring[j + 1]!; }
    cx /= ring.length / 2;
    cy /= ring.length / 2;
    if (cx < box.x0 || cy < box.y0 || cx >= box.x0 + box.w || cy >= box.y0 + box.h) continue;
    if (mark && Math.hypot(cx - mark.x, cy - mark.y) < mark.clear) continue;
    // The drawn ground under the outline (its corners, its edges' middles and its middle), and the old town's reach.
    let min = Infinity, max = -Infinity;
    const probe = (x: number, y: number) => { const g = groundAt!(x, y); min = Math.min(min, g); max = Math.max(max, g); };
    if (groundAt) {
      probe(cx, cy);
      for (let j = 0, m = ring.length / 2; j < m; j++) { const i2 = (j + 1) % m; probe(ring[2 * j]!, ring[2 * j + 1]!); probe((ring[2 * j]! + ring[2 * i2]!) / 2, (ring[2 * j + 1]! + ring[2 * i2 + 1]!) / 2); }
    }
    out.push({ ring, base: json.base[k]!, top: json.top[k]!, ...(groundAt ? { ground: { min, max } } : {}), oldTown: !!old && Math.hypot(cx - old.x, cy - old.y) < OLD_TOWN, index: k });
  }
  return out;
}

/** The houses' shapes worked out elsewhere (a load worker: villagePart.ts), asked for once the trim sheet is read: the
 * patch's houses' (seed 1985, at `level`) and the far villages' (seed 1986), each null where they are to be built here. */
export type ShapesElsewhere = (trim: Trim, level: HouseLevel) => { near: Promise<Shapes | null>; far: Promise<Shapes | null> };

/** The village: the houses' mesh, the chimneys and `town`'s landmark (Geisa's when absent), the houses' counts by
 * look, the drawn roof's top at a place (roofTops.ts), and `hide` (a building of the area's, by its index in
 * buildings.json, left out of the picture or put back: its collapse stands in its place, src/render/destruction). */
export async function createVillage(renderer: THREE.WebGPURenderer, footprints: Footprint[], dir: { trim: string; packed: string }, groundAt?: HeightFn, roadAt?: (x: number, y: number) => number, beyond?: { footprints: Footprint[]; groundAt: HeightFn }, town: Town = GEISA_TOWN, step?: Step, elsewhere?: ShapesElsewhere): Promise<{ group: THREE.Group; counts: Record<string, number>; triangles: number; roofTopAt: (x: number, y: number) => number | null; hide(index: number, isHidden: boolean): boolean; damage(index: number, soot: number, heat: number): boolean; trim: TrimTextures; sheet: Trim; paintOf(index: number): HousePaint | null }> {
  const trim = (await (await fetch(dir.trim)).json()) as Trim, level = FAR_FORCED.has('houses') ? 'far' : 'near';
  // (The shapes asked for elsewhere first, so they are worked out while the sheet's textures load; built here, paced,
  // where they are not: the same shapes.)
  const off = elsewhere?.(trim, level), tex = await trimTextures(renderer, `${dir.packed}/houses`), group = new THREE.Group();
  const s = (await off?.near) ?? await paced(houseShapesInPieces(footprints, trim, 1985, groundAt, roadAt, level), step);
  const hidden = hiddenHouses(footprints.length), houses = await paced(houseMesh(s, tex, hidden), step);
  group.add(houses);
  // The villages beyond the patch (the look view's far ground): their houses by the same rules, on the area's grid,
  // without chimneys or the wall foot at that distance.
  if (beyond) { const far = await paced(houseMesh((await off?.far) ?? await paced(houseShapesInPieces(beyond.footprints, trim, 1986, beyond.groundAt), step), tex), step); far.name = 'beyond'; group.add(far); }
  // (A piece whose file is missing or broken is left out with a warning: the houses stand without it.)
  const chim = await orNone('chimneys', () => chimneys(`${dir.packed}/houses/chimneys.glb`, s.chimneys, tex));
  if (chim) { chim.group.name = 'chimneys'; group.add(chim.group); }
  const mark = town.landmark ? await orNone('landmark', () => landmark(`${dir.packed}/${town.landmark!.file}`, town.landmark!, groundAt)) : null;
  if (mark) { mark.name = 'landmark'; group.add(mark); }
  // The walls' feet: the wall-foot kit (wallFoot.ts), on the drawn ground (the ground shader draws the drip strip).
  const foot = groundAt ? await orNone('wall foot', () => wallFoot(`${dir.packed}/wallfoot/wallfoot_kit.glb`, s.feet, groundAt, roadAt, step)) : null;
  if (foot) { foot.group.name = 'wallfoot'; group.add(foot.group); }
  // A building's place among the footprints, by its index in the area's buildings.
  const slot = new Map<number, number>();
  footprints.forEach((f, n) => { if (f.index !== undefined) slot.set(f.index, n); });
  const hide = (index: number, isHidden: boolean) => {
    const n = slot.get(index);
    if (n === undefined) return false;
    (hidden.image.data as Uint8Array)[4 * n] = isHidden ? 255 : 0;
    hidden.needsUpdate = true;
    chim?.hide(n, isHidden);
    foot?.hide(n, isHidden);
    return true;
  };
  // A house's damage (houseStages.ts): its soot and its fire's heat, 0 to 1, in its texel's green and blue.
  const damage = (index: number, soot: number, heat: number) => {
    const n = slot.get(index);
    if (n === undefined) return false;
    const d = hidden.image.data as Uint8Array, g = Math.round(Math.max(0, Math.min(1, soot)) * 255), b = Math.round(Math.max(0, Math.min(1, heat)) * 255);
    if (d[4 * n + 1] === g && d[4 * n + 2] === b) return true;
    d[4 * n + 1] = g; d[4 * n + 2] = b;
    hidden.needsUpdate = true;
    return true;
  };
  // (Each house's look by its index in the area's buildings, for its collapse.)
  const paints = new Map(s.built.map(b => [footprints[b.n]?.index ?? -1, b.paint]));
  return { group, counts: { ...s.counts, ...foot?.counts }, triangles: s.index.length / 3, roofTopAt: roofTops(footprints, s.built), hide, damage, trim: tex, sheet: trim, paintOf: (index: number) => paints.get(index) ?? null };
}

/** A chimney's numbers in houseShapes' list: x, y, z, turn, kind, house. */
const CHIMNEY = 6;

/** What `make` makes, or none with a console warning when it fails (its model missing from packed/ or broken). */
async function orNone<T>(what: string, make: () => Promise<T>): Promise<T | null> {
  try { return await make(); } catch (e) { console.warn(`the village's ${what} did not load, left out: ${String(e)}`); return null; }
}

/** The houses' mesh of `s`, on the trim sheet; `hidden` the houses left out (none for the far villages). */
function* houseMesh(s: Shapes, tex: TrimTextures, hidden?: THREE.DataTexture): Pieces<THREE.Mesh> {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(s.position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(s.normal, 3));
  geometry.setAttribute('aAlong', new THREE.BufferAttribute(s.tangent, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(s.size, 2));
  geometry.setAttribute('aRect', new THREE.BufferAttribute(s.rect, 4));
  geometry.setAttribute('aTile', new THREE.BufferAttribute(s.tile, 2));
  geometry.setAttribute('aTint', new THREE.BufferAttribute(s.tint, 4));
  geometry.setAttribute('aInfo', new THREE.BufferAttribute(s.info, 4));
  geometry.setIndex(new THREE.BufferAttribute(s.index, 1));
  yield* boundingSphereInPieces(geometry, (x, y, z, r) => new THREE.Sphere(new THREE.Vector3(x, y, z), r));
  const houses = new THREE.Mesh(geometry, houseMaterial(tex, hidden));
  houses.castShadow = houses.receiveShadow = true;
  return houses;
}

/** The buildings of the area package round (`cx`, `cy`) within `reach` m and outside `box` (the far ground's villages),
 * on `groundAt`, less those in `skip` (by their index: drawn with the patch's houses, villagePart.ts). */
export function footprintsAround(bin: Float32Array, json: { offsets: number[]; base: number[]; top: number[] }, at: { x: number; y: number; reach: number }, box: PatchBox, groundAt: HeightFn, skip?: ReadonlySet<number>): Footprint[] {
  const out: Footprint[] = [];
  for (let k = 0; k + 1 < json.offsets.length; k++) {
    if (skip?.has(k)) continue;
    const ring = bin.subarray(2 * json.offsets[k]!, 2 * json.offsets[k + 1]!);
    let cx = 0, cy = 0, min = Infinity, max = -Infinity;
    for (let j = 0; j < ring.length; j += 2) { cx += ring[j]!; cy += ring[j + 1]!; const g = groundAt(ring[j]!, ring[j + 1]!); min = Math.min(min, g); max = Math.max(max, g); }
    cx /= ring.length / 2;
    cy /= ring.length / 2;
    if (Math.hypot(cx - at.x, cy - at.y) > at.reach || (cx >= box.x0 && cy >= box.y0 && cx < box.x0 + box.w && cy < box.y0 + box.h)) continue;
    out.push({ ring, base: json.base[k]!, top: json.top[k]!, ground: { min, max } });
  }
  return out;
}

/** The area package's buildings `indices` (by their index in it), on `groundAt`: those beyond the patch that a battle
 * on it can destroy (structures.json, tools/bake/structures.ts: BORDER's farm), drawn with the patch's houses so their
 * damage and collapse show. */
export function footprintsOf(bin: Float32Array, json: { offsets: number[]; base: number[]; top: number[] }, indices: Iterable<number>, groundAt: HeightFn): Footprint[] {
  const out: Footprint[] = [];
  for (const k of indices) {
    if (k + 1 >= json.offsets.length) continue;
    const ring = bin.subarray(2 * json.offsets[k]!, 2 * json.offsets[k + 1]!);
    let min = Infinity, max = -Infinity;
    // (The ground under its corners and its edges' middles, as footprintsIn probes it.)
    for (let j = 0, m = ring.length / 2; j < m; j++) {
      const i2 = (j + 1) % m;
      for (const g of [groundAt(ring[2 * j]!, ring[2 * j + 1]!), groundAt((ring[2 * j]! + ring[2 * i2]!) / 2, (ring[2 * j + 1]! + ring[2 * i2 + 1]!) / 2)]) { min = Math.min(min, g); max = Math.max(max, g); }
    }
    out.push({ ring, base: json.base[k]!, top: json.top[k]!, ground: { min, max }, oldTown: false, index: k });
  }
  return out;
}

/** The chimneys at `at` (x, y, z, turn, kind per chimney: 0 brick, 1 plaster; its house), and `hide` (a house's
 * chimneys folded to nothing, or put back). */
async function chimneys(url: string, at: number[], tex: TrimTextures): Promise<{ group: THREE.Group; hide(house: number, isHidden: boolean): void }> {
  // Packed without textures: drawn with the trim sheet's (they are mapped on it).
  const sheet = new THREE.MeshStandardNodeMaterial({ map: tex.albedo, normalMap: tex.normal, roughnessMap: tex.orm, aoMap: tex.orm, metalness: 0 });
  const gltf = await createGltfLoader().loadAsync(url), group = new THREE.Group(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const byHouse = new Map<number, { inst: THREE.InstancedMesh; c: number }[]>();
  ['chimney_brick', 'chimney_plaster'].forEach((name, kind) => {
    const node = gltf.scene.getObjectByName(name);
    const mesh = (node as THREE.Mesh | undefined)?.isMesh ? (node as THREE.Mesh) : (node?.getObjectsByProperty('isMesh', true)[0] as THREE.Mesh | undefined);
    if (!mesh) return;
    const mine = [];
    for (let k = 0; k < at.length / CHIMNEY; k++) if (at[CHIMNEY * k + 4] === kind) mine.push(k);
    const inst = new THREE.InstancedMesh(sharedGeometry(mesh.geometry), sheet, Math.max(1, mine.length));
    mine.forEach((k, c) => { m.compose(new THREE.Vector3(at[CHIMNEY * k]!, at[CHIMNEY * k + 2]!, -at[CHIMNEY * k + 1]!), q.setFromAxisAngle(up, at[CHIMNEY * k + 3]!), new THREE.Vector3(1, 1, 1)).toArray(inst.instanceMatrix.array as Float32Array, 16 * c); (byHouse.get(at[CHIMNEY * k + 5]!) ?? byHouse.set(at[CHIMNEY * k + 5]!, []).get(at[CHIMNEY * k + 5]!)!).push({ inst, c }); });
    inst.count = mine.length;
    inst.castShadow = inst.receiveShadow = true;
    group.add(inst);
  });
  return { group, hide: (house, isHidden) => { for (const { inst, c } of byHouse.get(house) ?? []) hideInstance(inst, c, isHidden); } };
}

/** A landmark `m` (Geisa's church), its near level, in place (built in place: +X east, +Z south, the origin on its
 * ground). */
async function landmark(url: string, m: NonNullable<Town['landmark']>, groundAt?: HeightFn): Promise<THREE.Object3D> {
  const gltf = await createGltfLoader().loadAsync(url), near = gltf.scene.getObjectByName('near') ?? gltf.scene;
  // (The far level instead, when the page asks for it: farForced.ts.)
  const shown = FAR_FORCED.has('landmarks') ? 'far' : 'near';
  for (const name of ['near', 'middle', 'far']) { const o = gltf.scene.getObjectByName(name); if (o) o.visible = name === shown || (name === 'near' && !gltf.scene.getObjectByName(shown)); }
  // On the drawn ground as the houses are (the lead: the houses round it stood nearly as high as its nave): its base at
  // the drawn ground's highest under its outline, which its 0.5 m skirt covers downhill; the model's own ground where the
  // drawing has none.
  const ground = groundAt ? Math.max(...m.ring.map(([dx, dy]) => groundAt(m.x + dx, m.y + dy)), groundAt(m.x, m.y)) : m.ground;
  gltf.scene.position.set(m.x, ground, -m.y);
  gltf.scene.traverse(o => { o.castShadow = o.receiveShadow = true; });
  void near;
  return gltf.scene;
}
