/**
 * The map room's materials (a video game's chapter screen): the concrete of its floor, walls and ceiling, laid by the
 * world's own place with nothing seen to repeat, the wood's grain for the tables' tops, and the plaster and dust
 * sheet's colours.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, mix, mx_noise_float, normalMap, positionWorld, smoothstep, texture, vec2 } from 'three/tsl';
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { paint } from './tableArt';

/** The plaster under a locked table's sheet (sRGB), and the dust sheet's cloth. */
export const PLASTER = 0xc6c0b2, CLOTH = 0x6c6553;

/** The wood's grain for the tables' tops. */
export const woodGrain = (): THREE.Texture => {
  const t = paint(512, 512, p => {
    p.fill('#6a4a2c');
    for (let k = 0; k < 420; k++) { const y = (k * 97.3) % 512, l = 60 + ((k * 53) % 400), x = (k * 191) % 512; p.line(x, y, x + l, y + ((k % 5) - 2), k % 3 ? 'rgba(40,24,10,.16)' : 'rgba(150,110,70,.10)', 1 + (k % 3)); }
  }).texture;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1.8);
  return t;
};

/** The room's concrete maps, packed (tools/bake/pack.ts, from assets/room: generated, seamless), by their name. */
const CONCRETE: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(import.meta.glob<string>('../../../packed/room/*.ktx2', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.ktx2$/g, ''), url]));

/** A surface's concrete: its colour, normal, and occlusion-roughness maps. */
interface Maps { albedo: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture }

/** Surface `name`'s maps (floor, wall), read with `ktx2`, repeating. */
export async function mapsOf(ktx2: KTX2Loader, name: 'floor' | 'wall'): Promise<Maps> {
  const load = async (m: string, srgb: boolean) => {
    const t = await ktx2.loadAsync(CONCRETE[`${name}_${m}`]!);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };
  const [albedo, normal, orm] = await Promise.all([load('albedo', true), load('normal', false), load('orm', false)]);
  return { albedo, normal, orm };
}

/** Concrete laid by the world's own place (no stretched UVs: `plane` the two world axes it runs along), a tile every
 * `tileM` m, with nothing seen to repeat: a second reading of the maps turned and scaled, blended in under a slow noise
 * mask, and a broad tonal drift over the whole surface (the owner: "the repeating texture ... is dreadful"); `tone`
 * darkens or lightens it. */
export function concrete(maps: Maps, tileM: number, plane: 'xz' | 'xy' | 'zy', tone: number, contrast = 1): THREE.MeshStandardNodeMaterial {
  const p = positionWorld, at = plane === 'xz' ? p.xz : plane === 'xy' ? p.xy : p.zy, uv1 = at.div(tileM);
  const cos = Math.cos(0.61), sin = Math.sin(0.61);
  const uv2 = vec2(uv1.x.mul(cos).sub(uv1.y.mul(sin)), uv1.x.mul(sin).add(uv1.y.mul(cos))).mul(0.73).add(vec2(0.31, 0.17));
  const mask = smoothstep(0.3, 0.7, mx_noise_float(at.mul(0.21)).mul(0.5).add(0.5));
  const drift = mx_noise_float(at.mul(0.06).add(vec2(3.1, 7.7))).mul(0.5).add(0.5).mul(0.34).add(0.83);
  const material = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  // (`contrast` below 1 pulls the maps toward their own mean, read from their smallest level: a fine, quiet aggregate.)
  const mean = texture(maps.albedo, vec2(0.5, 0.5)).level(float(12)).rgb, read = mix(texture(maps.albedo, uv1), texture(maps.albedo, uv2), mask).rgb;
  material.colorNode = mix(mean, read, float(contrast)).mul(drift).mul(tone);
  const orm = mix(texture(maps.orm, uv1), texture(maps.orm, uv2), mask);
  material.roughnessNode = orm.g; material.aoNode = orm.r;
  // (The normals from the first reading only: the turned one's tangent frame is turned too.)
  material.normalNode = normalMap(texture(maps.normal, uv1).rgb);
  return material;
}
