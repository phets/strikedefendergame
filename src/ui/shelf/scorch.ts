/**
 * A damaged aircraft scorched on the shelf (a video game; the owner's brief, answer 15: "the model trails smoke and is
 * scorched while the real aircraft is damaged"). Each aircraft's damage mask (3D Models': R holes, G soot, B scorch,
 * each showing once the damage passes its value, packed/aircraft/<type>_damage.ktx2) read by its desk model's
 * materials, as the aircraft window reads it (src/render/cards/aircraftWindow.ts): soot and scorch darken where the
 * mask's value is under the damage, holes go black. The guns wait until the rules can damage them.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { color, float, step, texture, uniform, uv } from 'three/tsl';
import { ktx2Loader } from '../../render/look/ktx2';

/** Each aircraft's damage mask by its model's id. */
const MASKS: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(import.meta.glob<string>('../../../packed/aircraft/*_damage.ktx2', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|_damage\.ktx2$/g, ''), url]));
/** Each mask loaded once a page. */
const LOADED = new Map<string, Promise<THREE.Texture | null>>();

/** Mask `id` loaded on `renderer`, once a page. */
function maskOf(id: string, renderer: THREE.WebGPURenderer): Promise<THREE.Texture | null> {
  let q = LOADED.get(id);
  const url = MASKS[id];
  if (!q) { q = url ? ktx2Loader(renderer).loadAsync(url).catch(() => null) : Promise.resolve(null); LOADED.set(id, q); }
  return q;
}

/** Every aircraft's mask loaded and sent to the GPU on `renderer` (with the shelf, behind the table): read and sent at
 * the battle's start they froze it (112 ms). */
export async function preloadScorch(renderer: THREE.WebGPURenderer): Promise<void> {
  const maps = await Promise.all(Object.keys(MASKS).map(id => maskOf(id, renderer)));
  for (const t of maps) if (t) renderer.initTexture(t);
}

/** How dark soot and scorch make the paint, and holes. */
const DARK = { soot: 0.6, scorch: 0.35, hole: 0.92 } as const;

/** A unit's damage as the mask reads it: the share of its hit points lost (0 whole, 1 none left). */
export const damageOf = (hp: { now: number; max: number } | null | undefined): number => (hp && hp.max > 0 ? Math.min(1, Math.max(0, 1 - hp.now / hp.max)) : 0);

/** Desk model `g` (model `id`) given its damage mask on `renderer`: its materials read it at the returned uniform's
 * damage (0 to 1). Null when the model has no mask (the guns): it is left as it was. */
export async function scorched(g: THREE.Object3D, id: string, renderer: THREE.WebGPURenderer): Promise<{ value: number } | null> {
  if (!MASKS[id]) return null;
  const map = await maskOf(id, renderer);
  if (!map) return null;
  const damage = uniform(0), made = new Map<THREE.Material, THREE.Material>();
  const dressed = (src: THREE.Material): THREE.Material => {
    const was = src as THREE.MeshStandardMaterial;
    if (!was.isMeshStandardMaterial) return src;
    let mat = made.get(src);
    if (mat) return mat;
    const node = new THREE.MeshStandardNodeMaterial({ map: was.map, normalMap: was.normalMap, roughnessMap: was.roughnessMap, metalnessMap: was.metalnessMap, aoMap: was.aoMap, roughness: was.roughness, metalness: was.metalness, transparent: was.transparent, opacity: was.opacity, side: was.side });
    const mask = texture(map, uv()), base = was.map ? texture(was.map, uv()).rgb.mul(color(was.color)) : color(was.color);
    const soot = step(mask.g, damage).mul(DARK.soot), scorch = step(mask.b, damage).mul(DARK.scorch), hole = step(mask.r, damage);
    node.colorNode = base.mul(float(1).sub(soot).mul(float(1).sub(scorch))).mul(float(1).sub(hole.mul(DARK.hole)));
    node.name = src.name;
    made.set(src, node); mat = node;
    return mat;
  };
  g.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.material = Array.isArray(m.material) ? m.material.map(dressed) : dressed(m.material);
  });
  return damage;
}
