/**
 * A fallen house's broken walls and roof in its own look (in the strike video game; the lead, 2026-12-02: "the wall
 * pieces come out pale white or grey plaster whatever the building was"). A bake's house faces lie on the trim sheet
 * in its archetype's own strips (house1's plaster, the barn's boards, a clay or slate roof); here each of those strips
 * is moved, in the shader, onto the strip the village drew that house with (its wall and its roof, trim.json's
 * horizontal bands), tinted with that house's own tints, and darkened with soot toward the heap's middle. One material
 * for every fallen house, each mesh's paint read from the mesh as it draws (onObjectUpdate). The bakes' cut faces
 * (`core`: broken masonry, the roof's undersides, the gables' insides) are charred (charredCore): near black-brown in a
 * grain, glowing like embers while their house burns (PaintData.heat; the lead, 2026-12-02: the roof holes "read as
 * stickers", the piles pale grey-white slabs).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { mix, mx_noise_float, normalMap, positionWorld, smoothstep, texture, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { TrimTextures } from '../houses/houseMaterial';
import type { HousePaint, Strip, Trim } from '../houses/houseTypes';

/** A band of the trim sheet: its v from and to. */
export type Band = readonly [number, number];
/** A bake's own strips: up to two wall bands and a roof band ((-1, -1): none). */
export interface Bands { wallA: Band; wallB: Band; roof: Band }

/** No band (a v no face has). */
const NONE: Band = [-1, -1];
/** The soot: how dark at the heap's middle, and the share of the reach where it starts to lift. */
const SOOT = { middle: 0.45, from: 0.15 } as const;

/** The strip of `trim` whose band holds `v`, or null. */
function stripAt(trim: Trim, v: number): Strip | null {
  return trim.strips.find(s => v >= s.v0 && v <= s.v1) ?? null;
}

/** The bands a bake's house faces use (`uvs`: the faces' first corners' uv pairs): its two commonest wall strips and its
 * commonest roof strip. */
export function bandsOf(trim: Trim, uvs: ArrayLike<number>): Bands {
  const count = new Map<Strip, number>();
  for (let k = 1; k < uvs.length; k += 2) { const s = stripAt(trim, uvs[k]!); if (s) count.set(s, (count.get(s) ?? 0) + 1); }
  const by = (prefix: string) => [...count].filter(([s]) => s.name.startsWith(prefix)).sort((a, b) => b[1] - a[1]).map(([s]) => [s.v0, s.v1] as Band);
  const walls = by('wall_'), roofs = by('roof_');
  return { wallA: walls[0] ?? NONE, wallB: walls[1] ?? NONE, roof: roofs[0] ?? NONE };
}

/** The band of strip `name` in `trim`, or NONE. */
function bandOf(trim: Trim, name: string | undefined): Band {
  const s = name ? trim.strips.find(q => q.name === name) : undefined;
  return s ? [s.v0, s.v1] : NONE;
}

/** A fallen house's paint for its pieces' faces: its bake's own bands, the house's wall and roof bands they move onto,
 * the house's tints, the heap's middle (three's axes) and reach, m. Carried on each mesh (userData.paint) and read by
 * the one shared material as it draws (painter). */
export interface PaintData { wallA: THREE.Vector2; wallB: THREE.Vector2; roof: THREE.Vector2; toWall: THREE.Vector2; toRoof: THREE.Vector2; wallTint: THREE.Vector3; roofTint: THREE.Vector3; middle: THREE.Vector3; reach: number;
  /** How hot its broken insides glow, 0 to 1 (its house burning: houseStages.ts). */ heat: number }

/** The painter: the one material every fallen house's faces share (a material made for each fallen house was built from
 * its nodes as it first drew, a frame of 200 ms and more), and `dataFor`, a house's paint (PaintData) from its bake's
 * own `bands`, its `paint` (null: the bake as it is), the heap's middle and reach. */
export interface Painter { material: THREE.Material; dataFor(bands: Bands, paint: HousePaint | null, middle: THREE.Vector3, reach: number): PaintData }

/** Charred timber's colour (linear), its embers' colour and brightness. */
const CHAR = { colour: [0.05, 0.04, 0.032], glow: [1, 0.35, 0.08], bright: 6 } as const;
/** The bakes' cut faces charred: near black-brown in a grain (streaked along the timbers, patchy on the masonry), its
 * embers glowing while the house burns (the mesh's own PaintData.heat, as the painter reads it; none: cold). One
 * material for every fallen house. */
export function charredCore(heatOf?: THREE.Node<'float'>): THREE.Material {
  // (The mesh's own heat as it draws; or `heatOf`'s, a merged pile's per vertex: settledBatch.ts.)
  const heat = heatOf ?? uniform(0).onObjectUpdate(({ object }) => (object?.userData.paint as PaintData | undefined)?.heat ?? 0);
  const grain = mx_noise_float(positionWorld.mul(vec3(0.6, 3.2, 0.6))).mul(0.5).add(0.5), patches = mx_noise_float(positionWorld.mul(0.45)).mul(0.5).add(0.5);
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  material.colorNode = vec3(...CHAR.colour).mul(grain.mul(0.7).add(0.5)).mul(patches.mul(0.6).add(0.7));
  const embers = smoothstep(0.55, 0.9, mx_noise_float(positionWorld.mul(1.7).add(vec3(0, time.mul(0.4), 0)))).mul(heat);
  material.emissiveNode = vec3(...CHAR.glow).mul(embers.mul(CHAR.bright));
  return material;
}

/** A staged bake's insides (its `inside` material: the walls' inner sides and the roof's undersides on roof_felt, the
 * attic floor and battens on wall_planks_rough) charred: the sheet's own grain at that place (`albedo`), darkened to
 * soot, its embers glowing while the house burns, as charredCore's. One material for every fallen house. */
export function charredInside(albedo: THREE.Texture, heatOf?: THREE.Node<'float'>): THREE.Material {
  const heat = heatOf ?? uniform(0).onObjectUpdate(({ object }) => (object?.userData.paint as PaintData | undefined)?.heat ?? 0);
  const grain = texture(albedo, uv()).rgb, patches = mx_noise_float(positionWorld.mul(0.6)).mul(0.5).add(0.5);
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  material.colorNode = grain.mul(INSIDE.dark).mul(patches.mul(0.5).add(0.75)).add(vec3(...CHAR.colour).mul(0.5));
  const embers = smoothstep(0.6, 0.92, mx_noise_float(positionWorld.mul(1.3).add(vec3(0, time.mul(0.35), 0)))).mul(heat);
  material.emissiveNode = vec3(...CHAR.glow).mul(embers.mul(CHAR.bright * 0.7));
  return material;
}

/** How dark an inside's grain is charred (a share of the sheet's colour). */
const INSIDE = { dark: 0.22 } as const;

/** The painter on trim sheet `t` (`trim` its description). */
export function painter(t: TrimTextures, trim: Trim): Painter {
  const v2 = (b: Band) => new THREE.Vector2(b[0], b[1]);
  const dataFor: Painter['dataFor'] = (bands, paint, middle, reach) => {
    const wall = paint ? bandOf(trim, paint.wall) : NONE, roof = paint ? bandOf(trim, paint.roof) : NONE;
    return {
      wallA: v2(bands.wallA), wallB: v2(bands.wallB), roof: v2(bands.roof), toWall: v2(wall[0] >= 0 ? wall : bands.wallA), toRoof: v2(roof[0] >= 0 ? roof : bands.roof),
      wallTint: new THREE.Vector3(...(paint?.wallTint ?? [1, 1, 1])), roofTint: new THREE.Vector3(...(paint?.roofTint ?? [1, 1, 1])), middle: middle.clone(), reach: Math.max(1, reach), heat: 0,
    };
  };
  const none = dataFor({ wallA: NONE, wallB: NONE, roof: NONE }, null, new THREE.Vector3(), 1);
  // (Each value the drawn mesh's own: read from its userData.paint as it draws.)
  const of = <K extends keyof PaintData>(key: K) => uniform(none[key] as never).onObjectUpdate(({ object }) => ((object?.userData.paint as PaintData | undefined) ?? none)[key] as never);
  const u = { wallA: of('wallA'), wallB: of('wallB'), roof: of('roof'), toWall: of('toWall'), toRoof: of('toRoof'), wallTint: of('wallTint'), roofTint: of('roofTint'), middle: of('middle'), reach: of('reach') } as unknown as PaintNodes;
  return { material: paintedMaterial(t, u), dataFor };
}

/** A fallen house's paint as shader values: from the drawn mesh's own (painter's uniforms) or a merged pile's vertices
 * (settledBatch.ts). */
export type PaintNodes = Record<'wallA' | 'wallB' | 'roof' | 'toWall' | 'toRoof', THREE.Node<'vec2'> & { x: THREE.Node<'float'>; y: THREE.Node<'float'> }> & Record<'wallTint' | 'roofTint', THREE.Node<'vec3'>> & { middle: THREE.Node<'vec3'> & { xz: THREE.Node<'vec2'> }; reach: THREE.Node<'float'> };

/** The fallen houses' faces' material on trim sheet `t`, its paint read from `u` (the painter's, and a merged pile's:
 * the same look). */
export function paintedMaterial(t: TrimTextures, u: PaintNodes): THREE.MeshStandardNodeMaterial {
  const v = uv().y, inBand = (b: typeof u.roof) => v.greaterThanEqual(b.x).and(v.lessThanEqual(b.y));
  const onto = (b: typeof u.roof, to: typeof u.roof) => to.x.add(v.sub(b.x).div(b.y.sub(b.x).max(1e-6)).mul(to.y.sub(to.x)));
  const isWallA = inBand(u.wallA), isWallB = inBand(u.wallB), isRoof = inBand(u.roof);
  const moved = vec2(uv().x, isWallA.select(onto(u.wallA, u.toWall), isWallB.select(onto(u.wallB, u.toWall), isRoof.select(onto(u.roof, u.toRoof), v))));
  const px = texture(t.albedo, moved), tint = isWallA.or(isWallB).select(u.wallTint, isRoof.select(u.roofTint, vec3(1, 1, 1)));
  // (Soot: darker toward the heap's middle, in patches.)
  const out = positionWorld.xz.sub(u.middle.xz).length().div(u.reach), patches = mx_noise_float(positionWorld.div(3.1)).mul(0.15);
  const soot = mix(SOOT.middle, 1, smoothstep(SOOT.from, 1, out.add(patches)));
  const material = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide });
  material.colorNode = px.rgb.mul(mix(vec3(1, 1, 1), tint, px.a)).mul(soot);
  material.roughnessNode = texture(t.orm, moved).g.clamp(0.3, 1);
  material.normalNode = normalMap(texture(t.normal, moved));
  return material;
}
