/**
 * A Harz dam on its patch (a video game; the owner on the Ecker dam, 2026-12-01: "Absolutely dreadful", the terrain
 * drawn as the wall): 3D Models' model (#372; damSites.ts) stood at its crest's middle and height, in the gap the bake
 * cut under it (tools/bake/dams.ts), its ends meeting the rock. Lit, shadowed and graded as the world is.
 *
 * - Its plan (every structure of it, 2 m cells): the map's buildings under it are left out (the valve house and the
 *   foot house, OpenStreetMap's 179218342 and 179218438 at the Ecker, are the model's own).
 * - Its deck (the holding wall's level tops within DECK.below of the crest): what stands on the crest (a column on its
 *   walk) stands on the deck, not on the ground cut far below it.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { gltfLoader } from '../look/ktx2';
import type { DamSite } from './damSites';

/** The plan's cells, m; a level top: its normal's least upward share, and how far below the crest it may be, m. */
const DECK = { cell: 2, up: 0.9, below: 3 } as const;

/** A dam on its patch: its model stood in place, whether a point is under it, and its deck's height there (or null). */
export interface Dam { group: THREE.Group; inside(x: number, y: number): boolean; deckAt(x: number, y: number): number | null }

/** The plan and the deck of `root` (in the area's frame by `site`), on DECK.cell cells. */
function planOf(root: THREE.Object3D, site: DamSite): { inside(x: number, y: number): boolean; deckAt(x: number, y: number): number | null } {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), c = DECK.cell, x0 = box.min.x, y0 = -box.max.z;
  const nx = Math.ceil((box.max.x - box.min.x) / c) + 1, ny = Math.ceil((box.max.z - box.min.z) / c) + 1;
  const plan = new Uint8Array(nx * ny), deck = new Float32Array(nx * ny).fill(-Infinity);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  root.traverse(o => {
    const mesh = o as THREE.Mesh, pos = mesh.isMesh ? (mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined) : undefined;
    if (!pos) return;
    const idx = mesh.geometry.getIndex(), count = idx ? idx.count : pos.count, holds = site.holds.some(h => mesh.name === h || mesh.parent?.name === h);
    for (let k = 0; k + 2 < count; k += 3) {
      const at = (q: number) => (idx ? idx.getX(q) : q);
      a.fromBufferAttribute(pos, at(k)).applyMatrix4(mesh.matrixWorld); b.fromBufferAttribute(pos, at(k + 1)).applyMatrix4(mesh.matrixWorld); d.fromBufferAttribute(pos, at(k + 2)).applyMatrix4(mesh.matrixWorld);
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(d, a)).normalize();
      // (The area's frame: east x, north −z; a triangle's plan covers a cell's middle by its barycentric weights.)
      const det = (-b.z + d.z) * (a.x - d.x) + (d.x - b.x) * (-a.z + d.z);
      if (Math.abs(det) < 1e-9) continue;
      const isDeck = holds && Math.abs(n.y) >= DECK.up && Math.max(a.y, b.y, d.y) >= site.crest.z - DECK.below;
      const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x, d.x) - x0) / c)), i1 = Math.min(nx - 1, Math.ceil((Math.max(a.x, b.x, d.x) - x0) / c));
      const j0 = Math.max(0, Math.floor((Math.min(-a.z, -b.z, -d.z) - y0) / c)), j1 = Math.min(ny - 1, Math.ceil((Math.max(-a.z, -b.z, -d.z) - y0) / c));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = x0 + i * c, y = y0 + j * c, l1 = ((-b.z + d.z) * (x - d.x) + (d.x - b.x) * (y + d.z)) / det, l2 = ((-d.z + a.z) * (x - d.x) + (a.x - d.x) * (y + d.z)) / det, l3 = 1 - l1 - l2;
        if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue;
        plan[j * nx + i] = 1;
        if (isDeck) deck[j * nx + i] = Math.max(deck[j * nx + i]!, l1 * a.y + l2 * b.y + l3 * d.y);
      }
    }
  });
  const cell = (x: number, y: number) => { const i = Math.round((x - x0) / c), j = Math.round((y - y0) / c); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  return {
    inside: (x, y) => { const k = cell(x, y); return k >= 0 && plan[k] === 1; },
    deckAt: (x, y) => { const k = cell(x, y); return k >= 0 && deck[k]! > -Infinity ? deck[k]! : null; },
  };
}

/** Dam `site`'s model loaded from `url`, stood at its crest (the area's frame: x east, y north; three's −z north). */
export async function dam(url: string, site: DamSite): Promise<Dam> {
  const gltf = await gltfLoader().loadAsync(url), root = gltf.scene.getObjectByName(site.root) ?? gltf.scene, group = new THREE.Group();
  group.name = 'dam';
  group.position.set(site.crest.x, site.crest.z, -site.crest.y);
  group.add(root);
  group.traverse(o => { o.castShadow = o.receiveShadow = true; });
  return { group, ...planOf(group, site) };
}
