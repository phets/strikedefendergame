/**
 * A dam's model under the patch's ground (a video game's terrain bake; the owner on the Ecker dam, 2026-12-01: the
 * terrain drawn as the wall, "Absolutely dreadful"): 3D Models' wall (src/render/houses/damSites.ts) read here as its
 * triangles in the area's frame, and laid over the patch's material cells as two maps: the lowest point of the model
 * over each cell (the ground is cut below it, so the model stands in a gap down to its own foot and meets the rock at its
 * ends), and the cells of the wall that holds the water back (the reservoir is filled up to them, dams.ts).
 *
 * @module
 */

import { NodeIO } from '@gltf-transform/core';
import type { DamSite } from '../../src/render/houses/damSites.ts';

/** A model over a patch's cells (`wn` a side, `wstep` m apart from (x0, y0)): its lowest point over each cell (m; +∞ where
 * it is not), and whether the cell is under the wall that holds the water. */
export interface ModelUnder { under: Float32Array; holds: Uint8Array }

/** Triangles (x, y, z in the area's frame, nine numbers each) and whether each is the holding wall's. */
export interface ModelTriangles { tris: Float32Array; holds: Uint8Array }

/** The triangles of dam `site`'s model (its file at `path`), in the area's frame (the model's +X east, +Y up, +Z south,
 * its origin the crest's middle), its `notCut` nodes left out. */
export async function modelTriangles(site: DamSite, path: string): Promise<ModelTriangles> {
  const doc = await new NodeIO().read(path), tris: number[] = [], holds: number[] = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(), name = node.getName();
    if (!mesh || site.notCut.includes(name)) continue;
    const m = node.getWorldMatrix(), isHolding = site.holds.includes(name) ? 1 : 0;
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'), idx = prim.getIndices();
      if (!pos) continue;
      const n = idx ? idx.getCount() : pos.getCount(), v: number[] = [];
      for (let k = 0; k < n; k++) {
        const [px, py, pz] = pos.getElement(idx ? idx.getScalar(k) : k, []) as number[];
        const x = m[0]! * px! + m[4]! * py! + m[8]! * pz! + m[12]!, y = m[1]! * px! + m[5]! * py! + m[9]! * pz! + m[13]!, z = m[2]! * px! + m[6]! * py! + m[10]! * pz! + m[14]!;
        v.push(site.crest.x + x, site.crest.y - z, site.crest.z + y);
        if (v.length === 9) { tris.push(...v); holds.push(isHolding); v.length = 0; }
      }
    }
  }
  return { tris: new Float32Array(tris), holds: new Uint8Array(holds) };
}

/** Triangles `t` laid over the cells (`wn` a side, `wstep` m apart from (x0, y0)): ModelUnder. A cell takes a triangle
 * whose plan covers its middle (a face seen edge-on, a vertical one, covers none). */
export function underModel(t: ModelTriangles, x0: number, y0: number, wn: number, wstep: number): ModelUnder {
  const under = new Float32Array(wn * wn).fill(Infinity), holds = new Uint8Array(wn * wn);
  for (let k = 0; k < t.holds.length; k++) {
    const a = t.tris.subarray(9 * k, 9 * k + 9), [ax, ay, az, bx, by, bz, cx, cy, cz] = a as unknown as number[];
    const det = (by! - cy!) * (ax! - cx!) + (cx! - bx!) * (ay! - cy!);
    if (Math.abs(det) < 1e-9) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax!, bx!, cx!) - x0) / wstep)), i1 = Math.min(wn - 1, Math.floor((Math.max(ax!, bx!, cx!) - x0) / wstep));
    const j0 = Math.max(0, Math.ceil((Math.min(ay!, by!, cy!) - y0) / wstep)), j1 = Math.min(wn - 1, Math.floor((Math.max(ay!, by!, cy!) - y0) / wstep));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + i * wstep, y = y0 + j * wstep, l1 = ((by! - cy!) * (x - cx!) + (cx! - bx!) * (y - cy!)) / det, l2 = ((cy! - ay!) * (x - cx!) + (ax! - cx!) * (y - cy!)) / det, l3 = 1 - l1 - l2;
      if (l1 < 0 || l2 < 0 || l3 < 0) continue;
      const c = j * wn + i, z = l1 * az! + l2 * bz! + l3 * cz!;
      if (z < under[c]!) under[c] = z;
      if (t.holds[k]) holds[c] = 1;
    }
  }
  return { under, holds };
}
