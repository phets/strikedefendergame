/**
 * The houses' material (the look trial's step 6): the 3D MODELS expert's trim sheet (assets/houses, version 2) laid on
 * the shapes of houseShapes.ts, as trim.json says:
 *
 * - each face tiles its strip inside the strip's rectangle (fract of its place in tiles, sampled with the gradients of
 *   the unwrapped place, so the mip level does not jump at the wrap; the sheet's 16-texel gutters keep the mips from
 *   bleeding);
 * - the tint where the albedo's alpha allows it (plaster, the half-timbering's infill, clay and slate), in linear light;
 * - the weathering masks dialled by the house's wear: grime (and its two gradients under the eaves and at the foot),
 *   patches on the plaster, moss on the roofs and the walls' feet, each tile's or brick's tone; large, slow fades in the
 *   world (trim.json leaves those to the shader);
 * - behind the windows' glass, a room (windowRooms.ts);
 * - the sheet's normals (OpenGL's convention) in a frame built from the screen's derivatives of the place and the
 *   unwrapped uv, so walls and both slopes of a roof get theirs the right way round; the ORM's occlusion and roughness.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { ktx2Loader } from '../core/ktx2';
import { attribute, clamp, cross, dFdx, dFdy, dot, float, floor, fract, inverseSqrt, max, mix, mod, mx_noise_float, normalize, positionLocal, positionWorld, smoothstep, step, texture, time, transformNormalToView, vec2, vec3, vertexStage } from 'three/tsl';
import { BATTLE_LOOK, paintSurface } from '../core/battleLook';
import { windowRoom } from './windowRooms';

/** TSL values: a number, a colour. */
type F = THREE.Node<'float'>;
type V = THREE.Node<'vec3'>;

/** The sheet's textures. */
export interface TrimTextures { albedo: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture; weather: THREE.Texture }

/** The trim sheet's textures, packed (tools/bake/pack.ts: KTX2, its rows from the top as trim.json's v), from `dir`. */
export async function trimTextures(renderer: THREE.WebGPURenderer, dir: string): Promise<TrimTextures> {
  const loader = ktx2Loader(renderer), load = async (name: string) => {
    const t = await loader.loadAsync(`${dir}/trim_${name}.ktx2`);
    t.anisotropy = 8;
    return t;
  };
  const [albedo, normal, orm, weather] = await Promise.all(['albedo', 'normal', 'orm', 'weather'].map(load));
  return { albedo: albedo!, normal: normal!, orm: orm!, weather: weather! };
}

/** sRGB (0–255) as a linear colour node. */
const lin = (c: readonly number[]) => { const k = new THREE.Color().setRGB(c[0]! / 255, c[1]! / 255, c[2]! / 255, THREE.SRGBColorSpace); return vec3(k.r, k.g, k.b); };

/** Where the sheet's openings begin, v (trim.json `openings`: from row 3385 of 4096). */
const OPENINGS_FROM = 0.82;

/** The weathering's numbers (trim.json `weathering`): raised for the village study's B, the owner's pick of 2026-12-02
 * (3D Models' numbers: stronger grime and its eaves and foot gradients, more patches and moss). */
const W = {
  grime: { colour: [58, 52, 44], strength: 0.8, underEaves: 1.6, atFoot: 1.0, gradient: 0.9 },
  patches: { lighter: [214, 208, 194], darker: [150, 146, 138], strength: 0.4 },
  moss: { colour: [70, 82, 46], strength: 0.85 },
  toneStrength: 0.12,
} as const;

/** The houses hidden (a house's collapse stands in its place: src/render/destruction): one texel a house, its red over a
 * half hides it, HIDE_WIDE texels a row; its green the house's soot (its damage stages: houseStages.ts), its blue how
 * hard it burns (its windows lit by the fire inside). */
export const HIDE_WIDE = 1024;

/** A hidden-houses texture for `count` houses, none hidden (village.ts sets its texels). */
export function hiddenHouses(count: number): THREE.DataTexture {
  const rows = Math.max(1, Math.ceil(count / HIDE_WIDE)), t = new THREE.DataTexture(new Uint8Array(HIDE_WIDE * rows * 4), HIDE_WIDE, rows, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** A house's texel of `hidden` (read in the vertex stage: aTint's w its house). */
function houseTexel(hidden: THREE.DataTexture): THREE.Node<'vec4'> {
  const id = attribute<'vec4'>('aTint', 'vec4').w, rows = float(hidden.image.height);
  const at = vec2(mod(id, float(HIDE_WIDE)).add(0.5).div(HIDE_WIDE), floor(id.div(float(HIDE_WIDE))).add(0.5).div(rows));
  return texture(hidden, at).level(float(0));
}

/** The position of a house's vertex, folded to a point when `hidden` hides its house (no triangle left). */
function unlessHidden(hidden: THREE.DataTexture): THREE.Node<'vec3'> {
  return positionLocal.mul(float(1).sub(step(float(0.5), houseTexel(hidden).r)));
}

/** A damaged house's look (houseStages.ts): its soot (black, in patches, thickest high on the walls and on the roof,
 * where the fire's smoke rises), and its charred roof's black hole in the middle of its soot; a burning house's windows
 * lit orange by the fire inside, flickering. */
const BURN = { soot: [10, 9, 8], rim: [52, 34, 22], patch: 4.5, char: 0.6, glow: [255, 120, 40], bright: 7 } as const;

/** `color` sooted by the house's damage, and the fire in its windows (`glassy` where they are) as an emissive. */
function burnt(color: V, hidden: THREE.DataTexture, isRoof: F, up: F, wallTop: F, glassy: F): { color: V; glow: V } {
  const t = vertexStage(houseTexel(hidden).gb) as THREE.Node<'vec2'>, soot = t.x, heat = t.y;
  const patches = mx_noise_float(positionWorld.div(BURN.patch)).mul(0.5).add(0.5), high = mix(clamp(up.div(wallTop.max(1)), 0, 1), float(1), isRoof);
  const amount = clamp(soot.mul(patches.mul(0.8).add(0.4)).mul(high.mul(0.6).add(0.5)), 0, 1);
  // (A charred patch of roof where the fire broke through: a burnt brown rim fading in over the tiles, its middle black;
  // its edge broken by a finer noise, so it reads as burnt, not as spilt paint.)
  const edge = patches.add(mx_noise_float(positionWorld.div(0.9)).mul(0.06)), from = float(1).sub(soot.mul(BURN.char)), onRoof = isRoof.mul(step(float(0.3), soot));
  const rim = smoothstep(from.sub(0.12), from, edge).mul(onRoof), core = smoothstep(from.add(0.02), from.add(0.1), edge).mul(onRoof);
  const sooted = mix(mix(color, lin(BURN.rim), rim.mul(0.85)), lin(BURN.soot), max(amount.mul(0.92), core));
  const flicker = mx_noise_float(vec3(positionWorld.x.div(3), positionWorld.z.div(3), time.mul(2.5))).mul(0.35).add(0.75);
  return { color: sooted, glow: lin(BURN.glow).mul(glassy.mul(heat).mul(flicker).mul(BURN.bright)) };
}

/** The houses' material (the module comment); `hidden` the houses left out (hiddenHouses). */
export function houseMaterial(t: TrimTextures, hidden?: THREE.DataTexture): THREE.MeshStandardNodeMaterial {
  const rect = attribute<'vec4'>('aRect', 'vec4'), tile = attribute<'vec2'>('aTile', 'vec2'), tint = attribute<'vec4'>('aTint', 'vec4').xyz, info = attribute<'vec4'>('aInfo', 'vec4');
  // v1 (rect.w) is the strip's bottom, v0 (rect.z) its top.
  const place = (a: F, b: F) => vec2(rect.x.add(a.mul(rect.y.sub(rect.x))), rect.w.sub(b.mul(rect.w.sub(rect.z))));
  const uv = place(fract(tile.x), fract(tile.y)), uvFlat = place(tile.x, tile.y), gx = dFdx(uvFlat), gy = dFdy(uvFlat);
  const sample = (tex: THREE.Texture) => texture(tex, uv).grad(gx, gy);
  const px = sample(t.albedo), weather = sample(t.weather), orm = sample(t.orm);
  const wear = info.x, isRoof = info.y, up = info.z, wallTop = info.w;
  // The tint, where the sheet allows it.
  let color: V = px.rgb.mul(mix(vec3(1, 1, 1), tint, px.a));
  // Grime: its mask, and the gradients under the eaves and at the foot (walls only).
  const eaves = float(1).sub(clamp(wallTop.sub(up).div(W.grime.underEaves), 0, 1)), foot = float(1).sub(clamp(up.div(W.grime.atFoot), 0, 1));
  const wallOnly = float(1).sub(isRoof);
  color = mix(color, lin(W.grime.colour), clamp(wear.mul(weather.r.mul(W.grime.strength).add(max(eaves, foot).mul(W.grime.gradient).mul(wallOnly))), 0, 1));
  // Patches on the tintable walls: lighter or darker by place (a house's walls patched alike over a few metres).
  const side = mx_noise_float(vec3(positionWorld.x.div(9), positionWorld.z.div(9), 3)).greaterThan(0);
  color = mix(color, side.select(lin(W.patches.lighter), lin(W.patches.darker)), wear.mul(W.patches.strength).mul(weather.g).mul(px.a).mul(wallOnly));
  // Moss: on roofs, and the walls' feet.
  color = mix(color, lin(W.moss.colour), wear.mul(W.moss.strength).mul(weather.b).mul(mix(foot, float(1), isRoof)));
  // Each brick's or board's tone (the walls only: trim sheet v3 lays the roofs tile by tile, each its own); and the large,
  // slow fades in the world (sun-bleach, replaced tiles).
  color = color.mul(weather.a.sub(0.5).mul(2 * W.toneStrength).mul(wallOnly).add(1));
  color = color.mul(mx_noise_float(vec3(positionWorld.x.div(14), positionWorld.y.div(14), positionWorld.z.div(14))).mul(0.1).add(1));
  // Behind the windows' glass (the openings' band of the sheet, its smooth parts), a room (windowRooms.ts).
  const glassy = float(1).sub(smoothstep(0.17, 0.32, orm.g)).mul(step(float(OPENINGS_FROM), rect.z)).mul(wallOnly);
  color = windowRoom(color, glassy);
  // A damaged or burning house's soot and fire (houseStages.ts).
  const fire = hidden ? burnt(color, hidden, isRoof, up, wallTop, glassy) : null;
  if (fire) color = fire.color;
  const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, metalness: 0 });
  if (fire) material.emissiveNode = fire.glow;
  // (The painted model (battleLook.ts): a miniature's clean walls and one roof paint a house, no sheet.)
  const isModel = BATTLE_LOOK === 'painted';
  material.colorNode = isModel ? paintSurface(color) : color;
  material.roughnessNode = orm.g.clamp(0.3, 1);
  // Contact shading (the owner's "far from AAA" list): less of the sky's light reaches a wall's foot and the wall under
  // its eaves (the ambient only; the sun lights them as before).
  const contact = float(1).sub(clamp(float(1).sub(up.div(0.7)), 0, 1).mul(0.55)).mul(float(1).sub(clamp(float(1).sub(wallTop.sub(up).div(1.1)), 0, 1).mul(0.5)));
  material.aoNode = orm.r.mul(mix(float(1), contact, wallOnly));
  material.normalNode = transformNormalToView(sheetNormal(sample(t.normal).rgb, uvFlat));
  if (isModel) material.roughnessNode = float(0.9);
  // Its plain twin (the picture settings' low rungs): the sheet's colour and tint alone, the mesh's own normals.
  const plain = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, metalness: 0, roughness: 0.85 });
  const plainFire = hidden ? burnt(px.rgb.mul(mix(vec3(1, 1, 1), tint, px.a)), hidden, isRoof, up, wallTop, glassy) : null;
  plain.colorNode = isModel ? paintSurface(px.rgb.mul(mix(vec3(1, 1, 1), tint, px.a))) : plainFire?.color ?? px.rgb.mul(mix(vec3(1, 1, 1), tint, px.a));
  if (plainFire) plain.emissiveNode = plainFire.glow;
  // (The mesh's normals as the full material reads them: double sided, a face seen from behind went black.)
  plain.normalNode = transformNormalToView(normalize(attribute<'vec3'>('normal', 'vec3')));
  if (hidden) material.positionNode = plain.positionNode = unlessHidden(hidden);
  material.userData.plain = plain;
  return material;
}

/** The sheet's normal (tangent space, OpenGL: +y towards the image's top, which is v0, the strip's top) in the world,
 * in a frame from the screen's derivatives of the place and of `uvFlat` (a cotangent frame). */
function sheetNormal(rgb: V, uvFlat: THREE.Node<'vec2'>): V {
  const n = normalize(attribute<'vec3'>('normal', 'vec3')), p = positionWorld;
  const dp1 = dFdx(p), dp2 = dFdy(p), duv1 = dFdx(uvFlat), duv2 = dFdy(uvFlat);
  const dp2perp = cross(dp2, n), dp1perp = cross(n, dp1);
  const T = dp2perp.mul(duv1.x).add(dp1perp.mul(duv2.x)), B = dp2perp.mul(duv1.y).add(dp1perp.mul(duv2.y));
  const s = inverseSqrt(max(dot(T, T), dot(B, B)).max(1e-12));
  const ts = rgb.mul(2).sub(1);
  // v grows down the image, so the map's +y (up the image) is −B.
  return normalize(T.mul(s).mul(ts.x).sub(B.mul(s).mul(ts.y)).add(n.mul(ts.z)));
}
