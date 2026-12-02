/**
 * Where the walls meet the ground (the owner on the look trial: the wall-ground line "far too sharp"): round every
 * wall's foot (houseShapes.ts `feet`),
 *
 * - **an apron** on the ground: a gravel drip strip 0.6 m wide, light (the lead: "wider, lighter gravel"), damp toward the wall, or on an old-town street front a pavement of concrete
 *   slabs up to 1.2 m (short of the road), its outer edge dissolved (alpha-hashed, TRAA resolves it);
 * - **a damp band**: the ground darkened from the wall out over 1.3 m (rain off the roof, the wall's shade);
 * - **the wall-foot kit** (3D MODELS' assets/wallfoot, packed/wallfoot/wallfoot_kit.glb), by rule and seed: a step
 *   under each door sill (one or two treads by the sill's height), weeds along the yards' and gardens' walls (fewer on
 *   the streets, no nettles there) and grass tufts at the very foot, both leaning over the plinth's edge, a shrub on some garden walls, ivy or a vine on a few walls.
 *
 * Every piece's origin is at the wall's foot with the wall toward −Z (the kit's form).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, fract, mx_noise_float, smoothstep, texture, vec2, vec3, float } from 'three/tsl';
import { gltfLoader } from '../look/ktx2';
import type { WallFoot } from './houseShapes';
import { sharedGeometry } from '../disposeScene';
import { hideInstance } from '../hideInstance';
import { boundingSphereInPieces, paced, type Pieces, type Step } from '../look/paced';

/** The kit atlas's tiling regions (assets/wallfoot/wallfoot_atlas.json: uv u0, v0, u1, v1 as glTF reads them, and the
 * metres a tile covers). */
const REGION = { slabs: { uv: [0.5, 0.25, 0.75, 0.5], metres: 1.2 }, gravel: { uv: [0.5, 0.5390625, 0.75, 0.7890625], metres: 1 } } as const;
/** The apron's widths, m: the drip strip, the pavement at most, and the room it leaves the road; the damp band's width
 * and its darkest. */
const DRIP_STRIP = 0.6, PAVEMENT = 1.2, ROAD_ROOM = 0.3, DAMP = 1.3, DAMP_DARK = 0.6;
/** The damp soil's colour (sRGB 0–1); the gravel's and slabs' darkening toward the ground's tone (dust, soil), and
 * how much darker still they are at the wall (damp). */
const DAMP_SOIL = [0.16, 0.14, 0.1] as const, APRON_TONE = 0.9, APRON_DAMP = 0.3;
/** The apron's and the band's lift over the drawn ground, m (over the ground's own relief between the samples). */
const LIFT = { apron: 0.07, damp: 0.04 } as const;

/** A seeded random from a wall's number. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The wall-foot layer over `feet`, on the drawn ground; `roadAt` the distance to the nearest road's edge. */
export async function wallFoot(url: string, feet: readonly WallFoot[], groundAt: (x: number, y: number) => number, roadAt?: (x: number, y: number) => number, step?: Step): Promise<{ group: THREE.Group; counts: Record<string, number>; hide(house: number, isHidden: boolean): void }> {
  const gltf = await gltfLoader().loadAsync(url), group = new THREE.Group();
  const kitMesh = (name: string) => { const n = gltf.scene.getObjectByName(name); return ((n as THREE.Mesh)?.isMesh ? n : n?.getObjectsByProperty('isMesh', true)[0]) as THREE.Mesh | undefined; };
  const sheet = kitMesh('step_1')!.material as THREE.MeshStandardMaterial;
  group.add(await paced(apron(feet, groundAt, roadAt, sheet), step), await paced(dampBand(feet, groundAt), step));
  const placed = place(feet, groundAt);
  await step?.();
  const counts: Record<string, number> = {}, byHouse = new Map<number, { inst: THREE.InstancedMesh; c: number }[]>();
  for (const [name, list] of Object.entries(placed)) {
    const mesh = kitMesh(name);
    if (!mesh || !list.length) continue;
    const inst = new THREE.InstancedMesh(sharedGeometry(mesh.geometry), mesh.material, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    list.forEach((p, k) => { m.compose(new THREE.Vector3(p.x, p.z, -p.y), q.setFromAxisAngle(up, p.turn), new THREE.Vector3(p.scale, p.scale, p.scale)).toArray(inst.instanceMatrix.array as Float32Array, 16 * k); (byHouse.get(p.house) ?? byHouse.set(p.house, []).get(p.house)!).push({ inst, c: k }); });
    inst.castShadow = !name.startsWith('weed');
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    group.add(inst);
    counts[name] = list.length;
    await step?.();
  }
  // (A house's pieces folded to nothing while its collapse stands in its place; its apron and damp band stay, under the
  // rubble.)
  return { group, counts, hide: (house, isHidden) => { for (const { inst, c } of byHouse.get(house) ?? []) hideInstance(inst, c, isHidden); } };
}

/** A kit piece's place: the area's frame, its turn about the vertical (its +Z out from the wall), its size, its house. */
interface Placed { x: number; y: number; z: number; turn: number; scale: number; house: number }

/** The kit's pieces by rule and seed along every wall's foot (the module comment). */
function place(feet: readonly WallFoot[], groundAt: (x: number, y: number) => number): Record<string, Placed[]> {
  const out: Record<string, Placed[]> = {};
  const put = (name: string, f: WallFoot, s: number, d: number, turn = 0, scale = 1) => {
    const len = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), ax = (f.b[0] - f.a[0]) / len, ay = (f.b[1] - f.a[1]) / len;
    const x = f.a[0] + ax * s + f.out[0] * d, y = f.a[1] + ay * s + f.out[1] * d;
    (out[name] ??= []).push({ x, y, z: groundAt(x, y), turn: Math.atan2(f.out[0], -f.out[1]) + turn, scale, house: f.house });
  };
  feet.forEach((f, n) => {
    const rnd = seeded(1985 * 31 + n), len = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), house = f.look === 'house';
    const nearDoor = (s: number, r: number) => !!f.door && Math.abs(s - f.door.s) < r;
    // The step under the door: one tread to 0.27 m of sill over the ground, two above.
    if (f.door) {
      const g = groundAt(f.a[0] + ((f.b[0] - f.a[0]) * f.door.s) / len, f.a[1] + ((f.b[1] - f.a[1]) * f.door.s) / len), h = f.door.z - g;
      if (h > 0.08) put(h > 0.27 ? 'step_2' : 'step_1', f, f.door.s, 0.035);
    }
    if (len < 1.5 || f.look === 'garage') return;
    // Weeds along the foot: a yard's or garden's wall one in three spots of 0.9 m, a street's one in eight (no nettles).
    const weeds = f.street ? ['weed_grass', 'weed_moss', 'weed_dandelion'] : ['weed_grass', 'weed_grass', 'weed_nettle', 'weed_dandelion', 'weed_moss'];
    // (Set close to the wall, so they lean over the plinth's 3.5 cm and break its edge.)
    for (let s = 0.4; s < len - 0.4; s += 0.9) {
      if (rnd() > (f.street ? 0.18 : 0.5) || nearDoor(s, 0.9)) continue;
      put(weeds[Math.floor(rnd() * weeds.length)]!, f, s + (rnd() - 0.5) * 0.5, 0.02 + rnd() * 0.1, (rnd() - 0.5) * 1.2, 0.9 + rnd() * 0.7);
    }
    // Grass tufts at the very foot, one in three spots of 0.5 m (one in six on a street), small.
    for (let s = 0.3; s < len - 0.3; s += 0.5) {
      if (rnd() > (f.street ? 0.16 : 0.34) || nearDoor(s, 0.7)) continue;
      put('weed_grass', f, s + (rnd() - 0.5) * 0.3, 0.01 + rnd() * 0.04, (rnd() - 0.5) * 2, 0.9 + rnd() * 0.5);
    }
    if (!house || f.street) return;
    // A shrub on some garden walls (box and lilac in the old town, privet too in the newer streets).
    if (len >= 4 && rnd() < 0.22) {
      const kinds = f.oldTown ? ['shrub_box', 'shrub_lilac'] : ['shrub_privet', 'shrub_lilac', 'shrub_box'], kind = kinds[Math.floor(rnd() * kinds.length)]!;
      const s = 1 + rnd() * (len - 2);
      if (!nearDoor(s, 1.6)) put(kind, f, s, kind === 'shrub_privet' ? 1.25 : kind === 'shrub_lilac' ? 1.0 : 0.6, (rnd() - 0.5) * 0.6, 0.85 + rnd() * 0.3);
    }
    // Ivy on a few walls, a vine on a trellis on a few newer houses' garden walls, near a corner (clear of the door).
    const r = rnd();
    if (len >= 4 && r < 0.05) { const s = rnd() < 0.5 ? 1.1 : len - 1.1; if (!nearDoor(s, 1.6)) put('climber_ivy', f, s, 0.045); }
    else if (len >= 5 && !f.oldTown && r < 0.1) { const s = 1.2 + rnd() * (len - 2.4); if (!nearDoor(s, 1.4)) put('climber_vine', f, s, 0.045); }
  });
  return out;
}

/** A strip along every wall's foot, out to `width(f)` m, sectioned at most every 0.75 m along to follow the ground, lifted
 * `lift` m; per point its metres along and out, and how far across it is (0 at the wall, 1 at its edge). */
function* footStrip(feet: readonly WallFoot[], groundAt: (x: number, y: number) => number, width: (f: WallFoot) => number, lift: number, extra?: (f: WallFoot) => number[]): Pieces<THREE.BufferGeometry> {
  const pos: number[] = [], tile: number[] = [], across: number[] = [], more: number[] = [], idx: number[] = [];
  for (const [k0, f] of feet.entries()) {
    if (k0 % 200 === 199) yield;
    const w = width(f);
    if (w <= 0.05) continue;
    const len = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), n = Math.max(1, Math.ceil(len / 0.75)), e = extra?.(f) ?? [];
    for (let k = 0; k <= n; k++) for (const d of [0, w]) {
      const s = (k / n) * len, x = f.a[0] + ((f.b[0] - f.a[0]) * k) / n + f.out[0] * d, y = f.a[1] + ((f.b[1] - f.a[1]) * k) / n + f.out[1] * d;
      pos.push(x, groundAt(x, y) + lift, -y);
      tile.push(s, d);
      across.push(d / w);
      more.push(...e);
    }
    // Wound to face up (along × out points down in the area frame).
    const base = pos.length / 3 - 2 * (n + 1);
    for (let k = 0; k < n; k++) { const v = base + 2 * k; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  geo.setAttribute('aTile', new THREE.Float32BufferAttribute(tile, 2));
  geo.setAttribute('aAcross', new THREE.Float32BufferAttribute(across, 1));
  if (extra) geo.setAttribute('aRegion', new THREE.Float32BufferAttribute(more, 4));
  geo.setIndex(idx);
  yield;
  yield* boundingSphereInPieces(geo, (x, y, z, r) => new THREE.Sphere(new THREE.Vector3(x, y, z), r));
  return geo;
}

/** The apron: gravel, or an old-town street front's slabs, on the kit's atlas. */
function* apron(feet: readonly WallFoot[], groundAt: (x: number, y: number) => number, roadAt: ((x: number, y: number) => number) | undefined, sheet: THREE.MeshStandardMaterial): Pieces<THREE.Mesh> {
  const paved = (f: WallFoot) => f.street && f.oldTown;
  const width = (f: WallFoot) => {
    if (!paved(f)) return DRIP_STRIP;
    const mx = (f.a[0] + f.b[0]) / 2, my = (f.a[1] + f.b[1]) / 2;
    return Math.min(PAVEMENT, (roadAt ? roadAt(mx, my) : PAVEMENT + ROAD_ROOM) - ROAD_ROOM);
  };
  const region = (f: WallFoot) => { const r = paved(f) ? REGION.slabs : REGION.gravel; return [...r.uv.slice(0, 2), r.uv[2] - r.uv[0], r.metres]; };
  const geo = yield* footStrip(feet, groundAt, width, LIFT.apron, region);
  const reg = attribute<'vec4'>('aRegion', 'vec4'), t = attribute<'vec2'>('aTile', 'vec2'), across = attribute<'float'>('aAcross', 'float');
  const flat = vec2(reg.x.add(t.x.div(reg.w).mul(reg.z)), reg.y.add(t.y.div(reg.w).mul(reg.z)));
  const uv = vec2(reg.x.add(fract(t.x.div(reg.w)).mul(reg.z)), reg.y.add(fract(t.y.div(reg.w)).mul(reg.z)));
  const sample = (tex: THREE.Texture) => texture(tex, uv).grad(flat.dFdx(), flat.dFdy());
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0, alphaHash: true });
  mat.colorNode = sample(sheet.map!).rgb.mul(APRON_TONE).mul(float(1).sub(float(1).sub(smoothstep(0, 0.45, across)).mul(APRON_DAMP)));
  mat.roughnessNode = sheet.roughnessMap ? sample(sheet.roughnessMap).g : float(0.9);
  // Its outer edge ragged: grass creeping in, stones spilt out.
  const ragged = mx_noise_float(vec3(t.x.mul(2.3), t.y.mul(2.3), 7)).mul(0.22);
  mat.opacityNode = float(1).sub(smoothstep(0.45, 0.9, across.add(ragged)));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/** The damp band: the ground darkened from the wall's foot out, fading to nothing at DAMP m. */
function* dampBand(feet: readonly WallFoot[], groundAt: (x: number, y: number) => number): Pieces<THREE.Mesh> {
  const geo = yield* footStrip(feet, groundAt, () => DAMP, LIFT.damp), across = attribute<'float'>('aAcross', 'float');
  // Damp soil, alpha-hashed over the ground (TRAA resolves the dither into a soft fade), lit as the ground is.
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 1, alphaHash: true, color: new THREE.Color(DAMP_SOIL[0], DAMP_SOIL[1], DAMP_SOIL[2]).convertSRGBToLinear() });
  mat.opacityNode = float(1).sub(smoothstep(0, 1, across)).pow(1.6).mul(DAMP_DARK);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}
