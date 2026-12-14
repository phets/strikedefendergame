/**
 * The look trial's ground (step 1 on): the patch's baked heights as a mesh, and one material blending eight ground
 * materials by the baked weights (tools/bake/patch.ts). Each material is a layer of three texture arrays (colour,
 * normal, roughness: assets/ground/, CC0), laid by world position in metres. The colour is sampled at two scales and
 * a turn apart so the tiling doesn't show, and broken by a slow macro variation. The normals tilt the mesh's own,
 * and the roughness follows the same weights.
 *
 * Coordinates: the area's frame (x east, y north) is three's x and −z; heights are three's y.
 *
 * @module
 */
import { stripPixels } from './stripPixels';
import { vertexNormalsInPieces, type Pieces, type Step } from '../core/paced';

import * as THREE from 'three/webgpu';
import { fieldLook, type FieldTextures } from './fieldShading';
import { waterMaskOf } from './waterLook';
import { hardEdges, type EdgeTextures } from './hardEdges';
import { plotLook, type PlotTextures } from '../houses/gardens';
import { float, int, mix, smoothstep, mx_noise_float, normalize, positionWorld, texture, textureBicubicLevel, transformNormalToView, vec2, vec3, normalWorldGeometry, luminance, fract, vertexStage } from 'three/tsl';
import { BATTLE_LOOK, PAINT, reliefShade } from '../core/battleLook';
import { CHAR, scorchAt } from '../trees/scorch';
import { gridCounts, patchBox, type BoxFile, type CountsFile, type PatchBox } from '../../area/patchBox';

/** The houses' contact band on the ground: how dark at the wall, and how wide, m. */
const CONTACT = { dark: 0.45, width: 3 } as const;

/** patch.json as the code reads it: the baker's file with its box and its grids' counts as a rectangle's (patchOf). */
export interface PatchFile {
  box: PatchBox;
  heights: { step: number; nx: number; ny: number };
  weights: { step: number; nx: number; ny: number; layers: number };
  materials: { id: string; source: string }[];
  /** The old town's middle (a table's), m, the area's frame. */
  oldTown?: { x: number; y: number };
  /** The rivers' courses (tools/bake/riverCourse.ts): each its half width and its points (x, y, the water's level), m. */
  rivers?: { list: readonly { half: number; pts: readonly number[] }[] };
}

/** patch.json as the baker writes it: a square table by its side and one count a grid, a rectangle by both
 * (src/area/patchBox.ts). */
export interface PatchJson {
  box: BoxFile;
  heights: { step: number } & CountsFile;
  weights: { step: number; layers: number } & CountsFile;
  fields?: { step: number } & CountsFile;
  materials: { id: string; source: string }[];
}

/** The baker's file `f` as the code reads it (whatever else the file holds is kept). */
export function patchOf(f: PatchJson): PatchFile {
  const counted = <T extends CountsFile>(g: T) => ({ ...g, ...gridCounts(g) });
  return { ...f, box: patchBox(f.box), heights: counted(f.heights), weights: counted(f.weights), ...(f.fields ? { fields: counted(f.fields) } : {}) };
}

/** Each material's texture size on the ground, m (the baker's order: meadow, field, forest floor, gravel, asphalt,
 * rock, water, yard). */
const TILE_M = [3, 3, 4, 2, 3, 5, 12, 2];
/** How far the ground's normals tilt by the textures' (0: flat as the mesh). */
const NORMAL_STRENGTH = 1.0;

/** The patch's heights as a mesh, three's axes, built in pieces (src/render/core/paced.ts): its heights set and its
 * normals made a stretch at a time. */
export function* patchMeshInPieces(p: PatchFile, heights: Float32Array): Pieces<THREE.BufferGeometry> {
  const { nx, ny } = p.heights, { w, h } = p.box, geometry = new THREE.PlaneGeometry(w, h, nx - 1, ny - 1).rotateX(-Math.PI / 2);
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  // The plane's rows run from its far (north) edge; the heights' from the south.
  for (let r = 0; r < ny; r++) { for (let c = 0; c < nx; c++) pos.setY(r * nx + c, heights[(ny - 1 - r) * nx + c]!); if (r % 128 === 127) yield; }
  geometry.translate(p.box.x0 + w / 2, 0, -(p.box.y0 + h / 2));
  yield;
  yield* vertexNormalsInPieces(geometry, a => new THREE.BufferAttribute(a, 3));
  return geometry;
}

/** A strip of `layers` square images stacked top to bottom (one image file) as a texture array with its whole mip
 * chain. three r186's WebGPU backend uploads only the first level of a DataArrayTexture, and its own mipmap pass gave
 * flat colours here; so three makes the texture with room for every level, and the levels made on the CPU (mipChain)
 * are then written into it on the GPU, layer by layer. */
export async function arrayFromStrip(renderer: THREE.WebGPURenderer, url: string, layers: number, isColor: boolean, step?: Step): Promise<THREE.DataArrayTexture> {
  // (Read and filtered off the page's thread: src/render/ground/stripPixels.ts.)
  const chain = await stripPixels(await (await fetch(url)).blob(), layers), side = chain[0]!.width, data = chain[0]!.data;
  const tex = new THREE.DataArrayTexture(data, side, side, layers);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 16;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  // (Each upload in a slice of its own behind the sand table: three arrays of 33 MB in one frame held it.)
  await step?.();
  renderer.initTexture(tex);
  await step?.();
  writeMips(renderer, tex, chain, layers);
  return tex;
}

/** Levels 1 on of `chain` written over texture `tex`'s own on the GPU (WebGPU's queue: every layer of every level). */
function writeMips(renderer: THREE.WebGPURenderer, tex: THREE.Texture, chain: { data: Uint8Array; width: number }[], layers: number): void {
  type Queue = { writeTexture(dst: object, data: Uint8Array, layout: object, size: object): void };
  const backend = renderer.backend as unknown as { device: { queue: Queue }; get(t: THREE.Texture): { texture: { mipLevelCount: number } } };
  const gpuTexture = backend.get(tex).texture;
  for (let level = 1; level < Math.min(chain.length, gpuTexture.mipLevelCount); level++) {
    const { data, width } = chain[level]!, bytes = width * width * 4;
    for (let l = 0; l < layers; l++) {
      backend.device.queue.writeTexture({ texture: gpuTexture, mipLevel: level, origin: { x: 0, y: 0, z: l } }, data.subarray(l * bytes, (l + 1) * bytes), { offset: 0, bytesPerRow: width * 4, rowsPerImage: width }, { width, height: width, depthOrArrayLayers: 1 });
    }
  }
}

/** The baked weights (two RGBA8 layers, one after the other) as two textures over the patch. */
export function weightTextures(p: PatchFile, bytes: Uint8Array): [THREE.DataTexture, THREE.DataTexture] {
  const { nx, ny } = p.weights, layer = nx * ny * 4;
  return [0, 1].map(k => {
    const t = new THREE.DataTexture(bytes.slice(k * layer, (k + 1) * layer), nx, ny, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }) as [THREE.DataTexture, THREE.DataTexture];
}

/** TSL values: a number, a colour. */
type F = THREE.Node<'float'>;
type V = THREE.Node<'vec3'>;

/** Material `m`'s colour at (`east`, `north`) (the area's frame, m) from the ground's colour array, as the ground
 * draws it: three samples, its own scale, a quarter scale turned by about 37° (so two grids never line up), and a
 * sixteenth, whose structure still shows at a few hundred metres where the finer two have averaged to one colour.
 * `level`: a fixed mip level (for a vertex stage, which has no derivatives). */
export function groundSample(colors: THREE.DataArrayTexture, m: number, east: F, north: F, level?: number): V {
  const at = vec2(east, north), turned = vec2(at.x.mul(0.8).sub(at.y.mul(0.6)), at.x.mul(0.6).add(at.y.mul(0.8))).mul(0.27);
  const read = (uv: THREE.Node<'vec2'>, w: number) => { const t = texture(colors, uv).depth(int(m)); return (level === undefined ? t : t.level(float(level))).rgb.mul(w); };
  return read(at.div(TILE_M[m]!), 0.5).add(read(turned.div(TILE_M[m]!), 0.25)).add(read(at.div(TILE_M[m]! * 16), 0.25));
}

/** The ground's life between the textures and the map over `color` at (`east`, `north`): brightness wandering over
 * about 30 m and 140 m, and a slow drift towards dry, yellower ground over about 70 m, so no meadow or field is one
 * even colour. */
export function groundLife(color: V, east: F, north: F): V {
  const near = mx_noise_float(vec3(east.div(30), north.div(30), 1)), far = mx_noise_float(vec3(east.div(140), north.div(140), 2));
  const dry = mx_noise_float(vec3(east.div(70), north.div(70), 3)).mul(0.5).add(0.5).clamp(0, 1);
  return mix(color, color.mul(vec3(1.12, 1.04, 0.78)), dry.mul(0.7)).mul(near.mul(0.22).add(far.mul(0.28)).add(1));
}

/** A ground material's colour as the battle found it (`base`: no scorch) and the scorch's darkening over it (`burnt`, read
 * at the mesh's vertices): its colour is their product. The plain ground's bake is of `base`, so a scorch still shows
 * live over it (groundBake.ts). */
export const groundColourOf = new WeakMap<THREE.Material, { base: V; burnt: F }>();

/** The ground's material: the eight materials blended by the weights (the module comment). */
export function groundMaterial(p: PatchFile, w: [THREE.DataTexture, THREE.DataTexture], arrays: { color: THREE.DataArrayTexture; normal: THREE.DataArrayTexture; roughness: THREE.DataArrayTexture }, fields?: FieldTextures, edges?: EdgeTextures, cloudShadows = false, plots?: PlotTextures): THREE.MeshStandardNodeMaterial {
  // The area's frame from three's world position: x east, y north (three's −z).
  const east = positionWorld.x, north = positionWorld.z.negate();
  // The weights' lookup warped by smooth noise (about 1.5 m, wandering over about 12 m), so material borders run
  // organically without the saw-teeth of a cell-by-cell shift.
  const warp = vec2(mx_noise_float(vec3(east.div(12), north.div(12), 7)), mx_noise_float(vec3(east.div(12), north.div(12), 11))).mul(1.5);
  const wuv = vec2(east.add(warp.x).sub(p.box.x0).div(p.box.w), north.add(warp.y).sub(p.box.y0).div(p.box.h));
  // Bicubic between the weights' 2 m cells, so a footprint's or a road's edge is a curve, not a stair.
  const wa = textureBicubicLevel(texture(w[0], wuv), float(0)), wb = textureBicubicLevel(texture(w[1], wuv), float(0));
  const weight = [wa.r, wa.g, wa.b, wa.a, wb.r, wb.g, wb.b, wb.a];
  const at = vec2(east, north), layers = [0, 1, 2, 3, 4, 5, 6, 7], uvA = (m: number) => at.div(TILE_M[m]!);
  // (The painted model (battleLook.ts): each material one flat paint, a plaster grain from its texture's brightness.)
  const sample = (m: number) => (BATTLE_LOOK === 'painted' ? vec3(...PAINT[m]!).mul(luminance(groundSample(arrays.color, m, east, north)).mul(0.6).add(0.85)) : groundSample(arrays.color, m, east, north));
  // The farm layer (index 1): the fields' own look over its soil when the patch has fields (step 2), else the soil.
  // (In the painted look too, in its paints: field by field, each its own tone and its furrows' direction; without, the
  // farmland was one flat cream, plaster left unpainted.)
  const farm = fields ? fieldLook(fields, p, east, north, sample(1), sample(0)) : null;
  const layerColor = (m: number) => (m === 1 && farm ? farm.color : sample(m));
  const color = layers.map(m => layerColor(m).mul(weight[m]!)).reduce((a, b) => a.add(b));
  const normal = layers.map(m => texture(arrays.normal, uvA(m)).depth(int(m)).rgb.mul(2).sub(1).mul(weight[m]!)).reduce((a, b) => a.add(b));
  const rough = layers.map(m => texture(arrays.roughness, uvA(m)).depth(int(m)).r.mul(weight[m]!)).reduce((a, b) => a.add(b));
  const material = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const wild = groundLife(color, east, north);
  // From step 6b: the gardens' ground round the houses (lawns, yards, vegetable beds, orchard grass).
  // The distance to the nearest house's walls (the edges' signed distance), for the yards.
  const houseDist = edges ? texture(edges.roads, vec2(east.sub(p.box.x0).div(p.box.w), north.sub(p.box.y0).div(p.box.h))).a.mul(25.5).sub(12.8) : float(99);
  const natural = plots ? plotLook(plots, p, east, north, wild, { grass: sample(0), soil: sample(1), gravel: sample(3) }, houseDist) : wild;
  // From step 3: the hard features by their distance fields (water, roads, yards, gateways) over the natural ground.
  const hard = edges ? hardEdges(edges, p, east, north, natural, weight[1]!, { soil: sample(1), gravel: sample(3), asphalt: sample(4), grass: sample(0), yard: sample(7) }) : null;
  // From step 4: the shadows of fair-weather clouds drifting over the ground, a few hundred metres across.
  const cloud = smoothstep(float(0.12), float(0.42), mx_noise_float(vec3(east.div(650).add(3.1), north.div(650), 21)));
  const ground = hard ? hard.color : natural;
  // (The painted model (battleLook.ts): the table's relief shading, and its fields painted block by block, about 220 by 160 m.)
  const block = fract(mx_noise_float(vec3(east.div(220).floor(), north.div(160).floor(), 5)).mul(43.7)).mul(0.2).add(0.9);
  const painted = ground.mul(mix(float(1), block, weight[1]!)).mul(reliefShade(normalWorldGeometry));
  // (Blackened under a blast in the woods: scorch.ts.)
  // (Read at the mesh's vertices, a metre or two apart against the scorch's 4 m cells: the ground's fragment stage is at
  // its 16 textures.)
  const burnt = mix(float(1), float(CHAR.ground), vertexStage(scorchAt(east, north)));
  // (The ground darkened at the houses' walls, a soft contact band CONTACT.width m wide down to CONTACT.dark: the village
  // study's C, the owner's pick of 2026-12-02.)
  const contact = mix(float(CONTACT.dark), float(1), smoothstep(float(0), float(CONTACT.width), houseDist));
  const base = (BATTLE_LOOK === 'painted' ? painted : cloudShadows ? ground.mul(mix(float(1), float(0.58), cloud)) : ground).mul(contact);
  material.colorNode = base.mul(burnt);
  // (Its colour before the battle's scorch, and the scorch, for the plain ground's bake: groundBake.ts.)
  groundColourOf.set(material, { base, burnt });
  // The water's roughness its own (its glint is its own light, waterLook.ts).
  // (No smoother than 0.7 elsewhere: at 0.35 the meadows mirrored the sun as a white glare looking toward it.)
  material.roughnessNode = hard ? mix(rough.clamp(0.7, 1), hard.rough, hard.wet) : rough.clamp(0.7, 1);
  // (The sky and the sun mirrored in the water, waterLook.ts; and where it is, for the reflections.)
  if (hard) { material.emissiveNode = hard.light; waterMaskOf.set(material, hard.wet); }
  // The textures' normals (tangent space, the ground lying flat: x east, y north) tilting the mesh's own.
  let tilt = vec3(normal.x, float(0), normal.y.negate()).mul(BATTLE_LOOK === 'painted' ? 0.15 : NORMAL_STRENGTH);
  // The fields' rows and furrows tilt the ground across them (the field's direction turned a right angle).
  // The fields' relief (rows, tracks, lodging: their slope east and north) tilts the ground against its rise.
  if (farm) tilt = tilt.add(vec3(farm.tilt.x.negate(), float(0), farm.tilt.y).mul(weight[1]!));
  if (hard) tilt = tilt.add(vec3(hard.tilt.x.negate(), float(0), hard.tilt.y));
  material.normalNode = transformNormalToView(normalize(normalWorldGeometry.add(tilt)));
  return material;
}
