/**
 * The sand table's relief's baked look (a video game's chapter screen): the Architect's bake of each area, the look
 * world drawn straight down and lit as the day is, loaded once a page, and where on it a relief's cut reads its paint.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { Cut } from './cut';

/** Each area's baked look (the Architect's bake, packed/relief/<area>.ktx2 and .json): the look world drawn straight
 * down, lit as the day is, over the whole area, the far tables' paint and the main table's round the world laid in. None yet for an area:
 * the far table keeps its painted map. */
// (Two plain globs: the look build's check of packed names, tools/packedNames.mjs, reads no braces.)
const BAKED_FILES = {
  ...import.meta.glob<string>('../../../packed/relief/*.json', { query: '?url', import: 'default', eager: true }),
  ...import.meta.glob<string>('../../../packed/relief/*.ktx2', { query: '?url', import: 'default', eager: true }),
};
const bakedFile = (id: string, ext: 'json' | 'ktx2') => Object.entries(BAKED_FILES).find(([path]) => path.endsWith(`/${id}.${ext}`))?.[1];

/** A baked look: its picture, the box it covers (m in the area's frame), and its paint: what its picture is multiplied
 * by to be the table's albedo (a bake lit as the day is, at `lit` of its light: lifted back to the world laid in, its
 * light times WORLD_GAIN; an unlit one, the old paint's tone). */
interface Baked { map: THREE.Texture; box: { x0: number; y0: number; x1: number; y1: number }; paint: number; isLit: boolean }

/** The share of the world's own light it keeps on the sand table, under the lamp's (tableScreen.ts's world laid in, and a
 * lit bake's paint round it). */
export const WORLD_GAIN = 0.55;
/** An unlit bake's paint (the old far tables' tone). */
const UNLIT_PAINT = 0.72;

/** The baked looks loaded on this page, by area. */
const BAKED = new Map<string, Promise<Baked | null>>();

/** Area `id`'s baked look, read with `ktx2` once a page; null where the area has none (or it could not be read). */
export function bakedLook(id: string, ktx2: { loadAsync(url: string): Promise<THREE.Texture> }): Promise<Baked | null> {
  let q = BAKED.get(id);
  if (!q) {
    const json = bakedFile(id, 'json'), pic = bakedFile(id, 'ktx2');
    q = !json || !pic ? Promise.resolve(null) : (async () => {
      // (Its file: { box, width, height, patch, lit }; the box m in the area's frame, the picture's first row its north edge.)
      const { box, lit } = (await (await fetch(json)).json()) as { box: Baked['box']; lit?: number };
      const map = await ktx2.loadAsync(pic);
      map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
      return { map, box, paint: lit ? WORLD_GAIN / lit : UNLIT_PAINT, isLit: !!lit };
    })().catch(e => { console.error(e); return null; });
    BAKED.set(id, q);
  }
  return q;
}

/** Where on baked look `b` a relief cut to `cut` reads its paint: the relief's uv (u east, v north: makeRelief) scaled
 * and moved onto the bake's box, its picture's first row its north edge. */
export function bakedUv(b: Baked, cut: Cut): { scale: [number, number]; offset: [number, number] } {
  const bw = b.box.x1 - b.box.x0, bh = b.box.y1 - b.box.y0, mw = cut.x1 - cut.x0, mh = cut.y1 - cut.y0;
  return { scale: [mw / bw, -mh / bh], offset: [(cut.x0 - b.box.x0) / bw, (b.box.y1 - cut.y0) / bh] };
}
