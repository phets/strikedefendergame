/**
 * The operations room's baked bounce (in the strike video game; the ops-room main screen, `?room=ops`, P6; the owner's
 * rule of 2026-12-17: the room lit only by its three projectors, the rest by their bounce).
 *
 * - **The lightmap** (tools/bake/roomBake.py, assets/room/ops-room-bounce.{png,json}): one texture over the meshes'
 *   UV2 (`uv1`), a channel a bright area: R the left screen's bounce, G the middle screen's, B the table's, each baked
 *   alone as a white area of unit radiance over mid-grey surfaces. A texel stores its irradiance over its channel's
 *   scale, as its square root.
 * - **The regions:** each lightmapped mesh (by name) has a rectangle of the texture; its UV2, alone in 0..1, is scaled
 *   into it here (`layLightmap`, on a copy of its geometry).
 * - **The light:** room = albedo × Σ (the channel's irradiance / π) × the bright area's radiance now (`bounceNode`: the
 *   tints roomBounce.ts gives from each projector's state and slide; a projector off, its bounce gone), added as the
 *   material's emission. A mesh without a region keeps the point lights' fill (roomLights.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { materialColor, texture, uniform, uv, vec3 } from 'three/tsl';
import bake from '../../../assets/room/ops-room-bounce.json';

/** The lightmap, packed, if this checkout has it. */
const BOUNCE_FILE: string | undefined = Object.values(import.meta.glob<string>('../../../packed/room/ops-room-bounce.png', { query: '?url', import: 'default', eager: true }))[0];

/** The lightmapped meshes' regions of the texture (u0, v0, size u, size v), by mesh name. */
const REGIONS: Readonly<Record<string, readonly number[]>> = bake.regions;

/** The three bright areas' bounces' colours now (linear: the area's radiance, its slide's colour times its light). */
interface BounceTints { left: THREE.Color; middle: THREE.Color; table: THREE.Color }

/** The lightmap's texture, loaded (null: no packed file, or it failed: the room keeps the fill). */
export async function loadBounce(): Promise<THREE.Texture | null> {
  if (!BOUNCE_FILE) return null;
  try {
    // (Fetched, not an <img>: the one-file page answers fetches from inside itself, tools/lookGame.mjs; an <img> of a
    // file: URL is refused there.)
    const loader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(await loader.loadAsync(BOUNCE_FILE));
    // (Read as data, in glTF's UV order (the file's first row v = 0), no mipmaps: the regions sit side by side.)
    t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  } catch (e) {
    console.warn(`the ops room's bounce did not load, lit by the fill: ${String(e)}`);
    return null;
  }
}

/** The meshes of `room` the lightmap covers, each given a copy of its geometry with its UV2 moved into its region. */
export function layLightmap(room: THREE.Object3D): Set<THREE.Mesh> {
  const out = new Set<THREE.Mesh>();
  room.traverse(o => {
    const mesh = o as THREE.Mesh, r = REGIONS[mesh.name];
    if (!mesh.isMesh || r?.length !== 4 || !mesh.geometry.getAttribute('uv1')) return;
    const g = mesh.geometry.clone(), from = g.getAttribute('uv1') as THREE.BufferAttribute, to = new Float32Array(from.count * 2);
    for (let i = 0; i < from.count; i++) { to[i * 2] = r[0]! + from.getX(i) * r[2]!; to[i * 2 + 1] = r[1]! + from.getY(i) * r[3]!; }
    g.setAttribute('uv1', new THREE.BufferAttribute(to, 2));
    // (Its region kept: the bake's export reads its UV2 back out of it, roomBakeScene.ts.)
    mesh.geometry = g; mesh.userData.lightmapRegion = r;
    out.add(mesh);
  });
  return out;
}

/** The bounce's tints as uniforms, set each frame (BounceTints), and the node adding the baked bounce to a material's
 * light: its albedo times the lightmap's channels, each its irradiance per unit radiance over π, times its tint. */
export function bounceNode(map: THREE.Texture): { tints: BounceTints; emissive: THREE.Node } {
  const tints = { left: new THREE.Color(0, 0, 0), middle: new THREE.Color(0, 0, 0), table: new THREE.Color(0, 0, 0) };
  const [sl, sm, st] = bake.scale.map(s => s / Math.PI) as [number, number, number];
  const lm = texture(map, uv(1)).rgb, e = lm.mul(lm);
  const light = uniform(tints.left).mul(e.r.mul(sl)).add(uniform(tints.middle).mul(e.g.mul(sm))).add(uniform(tints.table).mul(e.b.mul(st)));
  return { tints, emissive: vec3(materialColor.rgb.mul(light)) as unknown as THREE.Node };
}
