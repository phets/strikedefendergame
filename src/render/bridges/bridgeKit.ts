/**
 * A bridge over a river built as geometry (in the strike video game; the owner, 2026-12-13: Geisa's three bridges
 * "need to actually look like bridges over a river"): a deck at the road's level spanning the channel from bank to
 * bank, its carriageway and kerbs, its parapets or railings, an abutment on each bank with its wing walls down into the
 * channel, a pier in the water where the span is long, and room under the deck for the water to pass. Three kinds, as
 * the Rhön's bridges of 1985 were built:
 *
 * - `concrete`: a post-war road bridge, a concrete slab on concrete abutments, galvanised railings on its kerbs;
 * - `stone`: an old town's bridge of red Main sandstone, one or two low segmental arches over the water, solid
 *   parapets with a coping, wing walls stepping down into the bank (stoneBridge.ts);
 * - `truss`: an engineers' panel bridge (the Bailey's pattern), two steel trusses either side of a steel deck on short
 *   bank seats, olive drab: the front's crossing made for the game.
 *
 * Its parts are merged into one geometry a material, built once with the world (no per-frame work, no textures; a
 * shade a vertex and a weathering noise in the material). The picture only: the rules' roads and crossings are
 * unchanged (src/rules/frontRiver.ts, src/rules/mission.ts).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, positionWorld, vec3 } from 'three/tsl';
import { BATTLE_LOOK, PAINT as GROUND_PAINT } from '../core/battleLook';
import { sandstone, stoneBody } from './stoneBridge';

/** A bridge's kind (the module comment). */
export type BridgeKind = 'concrete' | 'stone' | 'truss';

/** A bridge to build: its deck's two ends (x, y, m, the area's frame) and the height of its driving surface at each,
 * m; its carriageway's width, m; its kind; the water's level and the channel's bed under it, m; and where the water's
 * two edges lie along it (m from end `a`). */
export interface BridgeSpec {
  a: readonly [number, number]; b: readonly [number, number]; za: number; zb: number; width: number; kind: BridgeKind;
  level: number; bed: number; shore: readonly [number, number];
}

/** A stretch of a bridge's driving surface, as the vehicles ride it: from (ax, ay) at za to (bx, by) at zb, m, and its
 * half width. */
export interface Deck { ax: number; ay: number; za: number; bx: number; by: number; zb: number; half: number }

/** The materials' names: the deck's and abutments' body, the driving surface, the railings or trusses. */
type Paint = 'body' | 'road' | 'metal';

/** A box part: its size (along, up, across), its middle (along, up, across: `up` from the deck's line, or from the
 * area's height zero with `isLevel`), its shade, its paint, and an optional shaping of its corners. */
interface Part { size: [number, number, number]; at: [number, number, number]; shade: number; paint: Paint; isLevel?: boolean; shape?: (p: THREE.Vector3) => void }

/** The kerbs' width and height, and the slab's depth by kind, m. */
const KERB = { width: 0.75, height: 0.22 }, SLAB = { concrete: 0.85, stone: 1.15, truss: 0.45 };

/** The parts of bridge `s`, its deck `length` m long, along x from end a, up y, across z (+z its left). */
function partsOf(s: BridgeSpec, length: number): Part[] {
  const half = s.width / 2 + KERB.width, slab = SLAB[s.kind], parts: Part[] = [];
  const body = (size: [number, number, number], at: [number, number, number], shade = 1, isLevel = false, shape?: (p: THREE.Vector3) => void) => parts.push({ size, at, shade, paint: 'body', isLevel, ...(shape ? { shape } : {}) });
  // The carriageway, a kerb each side.
  parts.push({ size: [length, 0.06, s.width], at: [length / 2, -0.03, 0], shade: 1, paint: 'road' });
  for (const side of [-1, 1]) body([length, KERB.height + 0.06, KERB.width], [length / 2, KERB.height / 2 - 0.03, side * (half - KERB.width / 2)], 1.05);
  // (The stone bridge's body, its arches and wing walls, is one piece of its own: stoneBridge.ts.)
  if (s.kind === 'stone') { parapets(parts, length, half); return parts; }
  // The deck's slab.
  body([length, slab, 2 * half], [length / 2, -slab / 2 - 0.06, 0], 0.92);
  // The edges along the deck's sides (a fascia, a shade darker), the drip under them.
  for (const side of [-1, 1]) body([length, slab + 0.1, 0.12], [length / 2, -slab / 2 - 0.02, side * (half + 0.04)], 0.82);
  // The abutments: from the deck's ends back past the water's edge, down to under the bed, wing walls each side.
  for (const end of [0, 1]) {
    const edge = s.shore[end]!, from = end ? Math.min(edge + 0.8, length) : 0, to = end ? length : Math.max(edge - 0.8, 0);
    const span = Math.max(0.8, to - from), mid = (from + to) / 2, top = (end ? s.zb : s.za) - slab - 0.06, bottom = s.bed - 0.6;
    body([span, top - bottom, 2 * half + 0.5], [mid, (top + bottom) / 2, 0], s.kind === 'truss' ? 0.7 : 0.95, true);
    // (Wing walls along the bank each side, their tops falling toward the bank's own slope.)
    if (s.kind !== 'truss') for (const side of [-1, 1]) {
      const face = end ? from : to;
      body([0.6, top - bottom + slab, 4], [face + (end ? 0.3 : -0.3), (top + slab + bottom) / 2, side * (half + 2.2)], 0.9, true, p => { if (p.y > 0) p.y -= (Math.abs(p.z) + p.z * side) * 0.35; });
    }
  }
  // A pier in the water where the opening is long: a wall with rounded noses up and down stream.
  const open = s.shore[1]! - s.shore[0]!;
  if (open > 16 && s.kind !== 'truss') {
    const mid = (s.shore[0]! + s.shore[1]!) / 2, top = s.za + ((s.zb - s.za) * mid) / length - slab - 0.06, bottom = s.bed - 0.6;
    body([1.1, top - bottom, 2 * half - 0.4], [mid, (top + bottom) / 2, 0], 0.88, true, p => { if (Math.abs(p.z) > half - 0.6) p.x *= 0.35; });
  }
  if (s.kind === 'truss') trusses(parts, length, half);
  else railings(parts, length, half);
  return parts;
}

/** Solid sandstone parapets on the kerbs, 0.95 m over the road, with a coping that overhangs both faces and a string
 * course along the outer face at the road's level. */
function parapets(parts: Part[], length: number, half: number): void {
  for (const side of [-1, 1]) {
    parts.push({ size: [length + 0.4, 0.95, 0.45], at: [length / 2, KERB.height + 0.95 / 2, side * (half - 0.22)], shade: 1, paint: 'body' });
    parts.push({ size: [length + 0.7, 0.16, 0.62], at: [length / 2, KERB.height + 1.03, side * (half - 0.22)], shade: 1.22, paint: 'body' });
    parts.push({ size: [length + 0.2, 0.18, 0.12], at: [length / 2, -0.25, side * (half + 0.1)], shade: 1.15, paint: 'body' });
  }
}

/** Galvanised railings on the kerbs: posts every 2 m, a top rail and a middle one, 1.0 m over the kerb. */
function railings(parts: Part[], length: number, half: number): void {
  for (const side of [-1, 1]) {
    const z = side * (half - 0.15);
    for (let x = 0.2; x <= length - 0.1; x += 2) parts.push({ size: [0.08, 1.0, 0.08], at: [x, KERB.height + 0.5, z], shade: 1, paint: 'metal' });
    for (const y of [1.0, 0.55]) parts.push({ size: [length, 0.07, 0.07], at: [length / 2, KERB.height + y, z], shade: y > 0.9 ? 1.1 : 0.95, paint: 'metal' });
  }
}

/** The panel bridge's two trusses, 2.3 m tall: top and bottom chords, a post every 3.05 m (a panel's length) and a
 * diagonal in each panel; transoms under the deck at each post. */
function trusses(parts: Part[], length: number, half: number): void {
  const tall = 2.3, panel = 3.05, n = Math.max(1, Math.round(length / panel)), p = length / n;
  for (const side of [-1, 1]) {
    const z = side * (half + 0.2);
    for (const y of [0.12, tall]) parts.push({ size: [length, 0.24, 0.3], at: [length / 2, KERB.height + y - 0.12, z], shade: y > 1 ? 1.08 : 0.92, paint: 'metal' });
    for (let k = 0; k <= n; k++) parts.push({ size: [0.2, tall, 0.26], at: [k * p, KERB.height + tall / 2, z], shade: 1, paint: 'metal' });
    for (let k = 0; k < n; k++) {
      const len = Math.hypot(p, tall), turn = Math.atan2(tall, p) * (k % 2 ? -1 : 1);
      parts.push({ size: [len, 0.14, 0.18], at: [k * p + p / 2, KERB.height + tall / 2, z], shade: 0.96, paint: 'metal', shape: q => { const x = q.x, y = q.y; q.x = x * Math.cos(turn) - y * Math.sin(turn); q.y = x * Math.sin(turn) + y * Math.cos(turn); } });
    }
  }
  for (let k = 0; k <= n; k++) parts.push({ size: [0.3, 0.35, 2 * half + 0.8], at: [k * p, -0.6, 0], shade: 0.85, paint: 'metal' });
}

/** Parts `parts` (of paint `paint`) merged into one geometry in the bridge's frame (its end a at the origin, the
 * deck's line rising `rise` m over `length`, heights measured from `za`): each part's shade its vertices' colour. */
function merged(parts: readonly Part[], paint: Paint, length: number, rise: number, za: number): THREE.BufferGeometry | null {
  const pos: number[] = [], nor: number[] = [], colour: number[] = [], v = new THREE.Vector3();
  for (const part of parts) {
    if (part.paint !== paint) continue;
    const g = new THREE.BoxGeometry(...part.size).toNonIndexed(), gp = g.getAttribute('position');
    for (let i = 0; i < gp.count; i++) {
      v.fromBufferAttribute(gp, i);
      part.shape?.(v);
      const x = v.x + part.at[0], y = v.y + part.at[1] - (part.isLevel ? za : 0) + (part.isLevel ? 0 : (rise * Math.min(length, Math.max(0, x))) / length);
      gp.setXYZ(i, x, y, v.z + part.at[2]);
    }
    g.computeVertexNormals();
    const gn = g.getAttribute('normal');
    for (let i = 0; i < gp.count; i++) { pos.push(gp.getX(i), gp.getY(i), gp.getZ(i)); nor.push(gn.getX(i), gn.getY(i), gn.getZ(i)); colour.push(part.shade, part.shade, part.shade); }
    g.dispose();
  }
  if (!pos.length) return null;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  return out;
}

/** Geometries `a` and `b` (positions, normals and shades, plain triangles) as one. */
function joined(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) out.setAttribute(name, new THREE.Float32BufferAttribute([...a.getAttribute(name).array, ...b.getAttribute(name).array], 3));
  a.dispose(); b.dispose();
  return out;
}

/** sRGB 0–255 as a linear colour. */
const srgb = (r: number, g: number, b: number) => new THREE.Color().setRGB((r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2);

/** The paints by kind: the body's colour, the metal's (the railings' galvanised grey, the trusses' olive drab). */
const PAINT: Record<BridgeKind, { body: THREE.Color; metal: THREE.Color }> = {
  concrete: { body: srgb(150, 146, 136), metal: srgb(140, 146, 148) },
  stone: { body: srgb(150, 92, 76), metal: srgb(120, 120, 116) },
  truss: { body: srgb(92, 88, 78), metal: srgb(72, 76, 52) },
};

/** A weathered material of colour `base`: the vertices' shade, broad stains and streaks of grime by the world's noise. */
function weathered(base: THREE.Color, rough: number, metal = 0): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: metal });
  const stain = mx_noise_float(positionWorld.mul(vec3(0.35, 0.9, 0.35))).mul(0.12).add(mx_noise_float(positionWorld.mul(1.7)).mul(0.06));
  m.colorNode = vec3(base.r, base.g, base.b).mul(attribute<'vec3'>('color', 'vec3')).mul(mix(float(0.92), float(1.08), stain.add(0.5)));
  return m;
}

/** The shared materials, made once a page: by kind, the body and the metal; the driving surface, one for all. */
let paints: { road: THREE.MeshStandardNodeMaterial; byKind: Record<BridgeKind, { body: THREE.MeshStandardNodeMaterial; metal: THREE.MeshStandardNodeMaterial }> } | null = null;
function materials() {
  // (The carriageway in the roads' own paint, so the road runs onto the deck in one colour: the painted model's white,
  // or the asphalt's grey in today's look.)
  const road = BATTLE_LOOK === 'painted' ? new THREE.Color(...GROUND_PAINT[4]!) : srgb(88, 87, 83);
  paints ??= {
    road: weathered(road, 0.95),
    byKind: Object.fromEntries((Object.keys(PAINT) as BridgeKind[]).map(k => [k, { body: k === 'stone' ? sandstone() : weathered(PAINT[k].body, 0.92), metal: weathered(PAINT[k].metal, k === 'truss' ? 0.75 : 0.55, k === 'truss' ? 0.2 : 0.6) }])) as Record<BridgeKind, { body: THREE.MeshStandardNodeMaterial; metal: THREE.MeshStandardNodeMaterial }>,
  };
  return paints;
}

/** Bridge `s` as a group of meshes (one a paint) placed in the world, and its driving surface for the vehicles. */
export function buildBridge(s: BridgeSpec): { group: THREE.Group; deck: Deck } {
  const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], length = Math.hypot(dx, dy) || 1, rise = s.zb - s.za, m = materials();
  const parts = partsOf(s, length), group = new THREE.Group();
  group.name = `bridge ${s.kind}`;
  for (const [paint, material] of [['body', m.byKind[s.kind].body], ['road', m.road], ['metal', m.byKind[s.kind].metal]] as const) {
    const plain = merged(parts, paint, length, rise, s.za);
    const g = s.kind === 'stone' && paint === 'body' && plain ? joined(plain, stoneBody({ length, half: s.width / 2 + KERB.width, za: 0, zb: rise, level: s.level - s.za, bed: s.bed - s.za, shore: s.shore })) : plain;
    if (!g) continue;
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = `bridge ${paint}`;
    group.add(mesh);
  }
  group.position.set(s.a[0], s.za, -s.a[1]);
  group.rotation.y = Math.atan2(dy, dx);
  group.updateMatrixWorld(true);
  return { group, deck: { ax: s.a[0], ay: s.a[1], za: s.za, bx: s.b[0], by: s.b[1], zb: s.zb, half: s.width / 2 + KERB.width } };
}

/** The height of the driving surface `decks` at (x, y), or null off them. */
export function deckHeight(decks: readonly Deck[], x: number, y: number): number | null {
  for (const d of decks) {
    const ex = d.bx - d.ax, ey = d.by - d.ay, len2 = ex * ex + ey * ey || 1, f = ((x - d.ax) * ex + (y - d.ay) * ey) / len2;
    if (f < 0 || f > 1) continue;
    if (Math.abs((x - d.ax) * ey - (y - d.ay) * ex) / Math.sqrt(len2) <= d.half) return d.za + (d.zb - d.za) * f;
  }
  return null;
}
