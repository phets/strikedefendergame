/**
 * The operations room's baked bounce (in the strike video game; the ops-room main screen, `?room=ops`, P6; since the
 * owner's York round of 2026-12-18 the troughs' and the see-through map's light too; since the AAA round of 2026-12-19
 * the indirect light alone, laid under the live lights' direct light and shadows, live page and build alike).
 *
 * - **The lightmap** (tools/bake/roomBake.py, assets/room/ops-room-bounce.{png,json}, ops-room-bounce-table.png):
 *   textures over the meshes' UV2 (`uv1`), the bounce only (the light arriving after one bounce or more, with its soft
 *   occlusion in corners and under things) over the room's own albedo, so it carries its colour (the felt's blue on the
 *   floor by the board): the main file's RGB the always-on light's (the troughs, the map's glow, the felt's wash, the
 *   desk lamp, at their live radiance, in colour), its A the screen's, the table file's R the table's (each at unit
 *   radiance, tinted here by its projector). A texel stores its irradiance over its kind's scale, as its square root.
 * - **The regions:** each lightmapped mesh (by name) has a rectangle of the texture; its UV2, alone in 0..1, is scaled
 *   into it here (`layLightmap`, on a copy of its geometry).
 * - **The slivers:** a face thinner in the lightmap than SLIVER_TEXELS (a frame's or a board's edge, a few millimetres
 *   to a few centimetres: under a texel or two of its prop's cell) is not baked to be read: its texels are the bake's
 *   margin, spread from its neighbours in the atlas, and the plotting board's frame read them as a bright rim round it
 *   in the opening (the owner's shot, 2026-12-18). Each such face's corners take the UV2 of the broad face they touch
 *   (the same corner's place: `mendSlivers`), so an edge is lit as the face beside it.
 * - **The light:** bounce = albedo × vertex colour (the carpet's wear, the grime) × Σ (the channel's irradiance / π) ×
 *   the bright area's radiance now (`bounceNode`: the tints roomBounce.ts gives from each projector's state and slide, a
 *   projector off, its bounce gone; the map's and the troughs' always on, at the live layout's levels: roomLights.ts),
 *   added as the material's emission over its live direct light. A mesh without a region keeps the live fill.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { materialColor, texture, uniform, uv, vec3, vertexColor } from 'three/tsl';
import { tuned } from '../../render/core/flags';
import bake from '../../../assets/room/ops-room-bounce.json';

/** The lightmap, packed, if this checkout has it: the main file and the table's. */
const BOUNCE_FILE: string | undefined = Object.values(import.meta.glob<string>('../../../packed/room/ops-room-bounce.png', { query: '?url', import: 'default', eager: true }))[0];
const TABLE_FILE: string | undefined = Object.values(import.meta.glob<string>('../../../packed/room/ops-room-bounce-table.png', { query: '?url', import: 'default', eager: true }))[0];

/** Whether the baked lightmap fits the room as it is laid out now (opsRoom.ts): baked again (the bounce alone) for the
 * AAA round's room (2026-12-19: lane A's light, lane B's props, the aged carpet); set it false whenever the layout
 * (opsLayout.json) moves until the bounce is baked again (tools/roomBakeExport.mjs, tools/bake/roomBake.py): the room
 * then keeps the live fill (roomLights.ts). */
const BAKE_FITS_ROOM = true;

/** The narrowest a face may be in the lightmap, texels (its least height over its longest side) and still read its own
 * texels; a thinner one reads its broad neighbour's (mendSlivers). (The plotting board's frame: its bars' faces 1.5
 * texels across read well; its sides, 0.1 to 0.3, and its bars' end caps, about 1.1, read the margin.) */
const SLIVER_TEXELS = tuned('sliverTexels', 1.3);

/** The always-on bounce's gain over the bake's (1: as baked, the room's own albedo; a knob, `?bounceAlways=`, for the
 * owner's eye). */
const ALWAYS_GAIN = tuned('bounceAlways', 1);

/** The lightmapped meshes' regions of the texture (u0, v0, size u, size v), by mesh name. */
const REGIONS: Readonly<Record<string, readonly number[]>> = bake.regions;

/** The projectors' bright areas' colours now (linear: the area's radiance): the screen's (its slide's colour times its
 * light), the table's. (The always-on light's colour is baked in.) */
interface BounceTints { middle: THREE.Color; table: THREE.Color }

/** The lightmap's texture, loaded once a page (the live mode's rebuilds take it again). */
let loading: Promise<THREE.Texture | null> | null = null;

/** The lightmap's main texture, loaded, the table's in its `userData.table` (null: no packed files, a bake that no
 * longer fits, or it failed: the room keeps the fill). The live page too (the AAA round): its direct light live, its
 * bounce baked. */
export function loadBounce(): Promise<THREE.Texture | null> {
  if (!BOUNCE_FILE || !TABLE_FILE || !BAKE_FITS_ROOM) return Promise.resolve(null);
  return (loading ??= Promise.all([fetchBounce(BOUNCE_FILE), fetchBounce(TABLE_FILE)]).then(([main, table]) => {
    if (!main || !table) return null;
    main.userData.table = table;
    return main;
  }));
}

/** A lightmap texture from `file` (null: it failed). */
async function fetchBounce(file: string): Promise<THREE.Texture | null> {
  try {
    // (Fetched, not an <img>: the one-file page answers fetches from inside itself, tools/lookGame.mjs; an <img> of a
    // file: URL is refused there.)
    const loader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(await loader.loadAsync(file));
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
    mendSlivers(g, bake.size);
    // (Its UV2 as the file has it, alone in 0..1 and not mended, kept for the bake's export (roomBakeScene.ts): a
    // mended sliver baked at its neighbour's place would write its own dark over the neighbour's texels.)
    mesh.geometry = g; mesh.userData.bakeUv1 = from;
    out.add(mesh);
  });
  return out;
}

/** The faces of geometry `g` thinner than SLIVER_TEXELS in its lightmap (UV2 `uv1`, over a texture `size` texels a
 * side) given, at each corner none but slivers use, the UV2 of the broadest face at the same place (to 0.1 mm); a
 * corner with no broad face there is left. */
export function mendSlivers(g: THREE.BufferGeometry, size: number): void {
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv1') as THREE.BufferAttribute | undefined;
  if (!pos || !uv) return;
  const n = g.index ? g.index.count : pos.count, at = (k: number) => (g.index ? g.index.getX(k) : k);
  // (Each vertex: whether a broad face uses it; each place: its broadest face's vertex there and that face's area.)
  const isBroad = new Uint8Array(pos.count), best = new Map<string, { v: number; area: number }>(), slivers: number[] = [];
  const key = (v: number) => `${Math.round(pos.getX(v) * 1e4)} ${Math.round(pos.getY(v) * 1e4)} ${Math.round(pos.getZ(v) * 1e4)}`;
  for (let k = 0; k + 2 < n; k += 3) {
    const a = at(k), b = at(k + 1), c = at(k + 2);
    const ux = (uv.getX(b) - uv.getX(a)) * size, uy = (uv.getY(b) - uv.getY(a)) * size, vx = (uv.getX(c) - uv.getX(a)) * size, vy = (uv.getY(c) - uv.getY(a)) * size;
    const area = Math.abs(ux * vy - uy * vx), longest = Math.max(Math.hypot(ux, uy), Math.hypot(vx, vy), Math.hypot(vx - ux, vy - uy));
    if (longest > 0 && area / longest >= SLIVER_TEXELS) {
      for (const v of [a, b, c]) {
        isBroad[v] = 1;
        const at2 = key(v), was = best.get(at2);
        if (!was || area > was.area) best.set(at2, { v, area });
      }
    } else slivers.push(a, b, c);
  }
  for (const v of slivers) {
    if (isBroad[v]) continue;
    const from = best.get(key(v));
    if (from) uv.setXY(v, uv.getX(from.v), uv.getY(from.v));
  }
  uv.needsUpdate = true;
}

/** The bounce's tints as uniforms, set each frame (BounceTints), and the node adding the baked bounce to a material's
 * light: its albedo (times its vertex colour: the carpet's wear, the steel's grime) times the always-on bounce (its
 * irradiance over π, in colour) and each projector's (its irradiance per unit radiance over π, times its tint). The
 * main texture `map` carries the table's in its `userData.table`. */
export function bounceNode(map: THREE.Texture): { tints: BounceTints; emissive: THREE.Node } {
  const tints = { middle: new THREE.Color(0, 0, 0), table: new THREE.Color(0, 0, 0) };
  const sc = bake.scale, lm = texture(map, uv(1)), tb = texture((map.userData.table as THREE.Texture | undefined) ?? map, uv(1));
  const always = lm.rgb.mul(lm.rgb).mul((sc.static / Math.PI) * ALWAYS_GAIN);
  const light = always.add(uniform(tints.middle).mul(lm.a.mul(lm.a).mul(sc.screen / Math.PI))).add(uniform(tints.table).mul(tb.r.mul(tb.r).mul(sc.table / Math.PI)));
  return { tints, emissive: vec3(materialColor.rgb.mul(vertexColor().rgb).mul(light)) as unknown as THREE.Node };
}

