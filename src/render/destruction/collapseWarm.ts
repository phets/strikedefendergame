/**
 * @module
 * The houses' collapses' warm-up (collapse.ts): a piece of every bake, plain, mirrored and settled, a ground cover, a
 * burst and a heap stood far under the ground, so the first real fall finds its pipelines built.
 */

import * as THREE from 'three/webgpu';
import { ARCHETYPES } from './collapsePlan';
import { blowApart } from './blowApart';
import { rubbleGround } from './rubbleGround';
import { collapseHeap } from './collapseHeap';
import type { HeapPool } from './heapPool';
import { settledMesh } from './settle';
import { prepare, prepareFrom, type Bakes } from './collapseBakes';
import type { StagedBakes } from './stagedFalls';
import type { CollapseLook, Down } from './collapseShared';

/** The warm-up: how many frames it plays all at once, the time into the fall it shows (s, the dust risen), how far
 * under the ground it stands (m), and the wait between its pieces (ms, a frame or two). */
export const WARM = { frames: 4, at: 1.2, under: 5000 } as const;

/** A warm-up piece: bake `name` of variant `v` stood in `down` (far under the ground, never culled), the `k`-th
 * archetype's `j`-th. */
function warmPiece(down: Down, bakes: Bakes, look: CollapseLook, k: number, j: number): void {
  const z = -WARM.under, name = ARCHETYPES[k]!, ready = prepare(bakes, name, (['a', 'b', 'c'] as const)[j]!, look), holder = new THREE.Group();
  holder.add(ready.root);
  holder.position.set(k * 40, z, j * 40);
  // (In the painted look a fallen house takes, so its pipeline is the one built.)
  const own = look.paint?.dataFor(bakes[name].bands, null, new THREE.Vector3(0, z, 0), 40), shared = look.paint?.material;
  if (own && shared) ready.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.face === 'house') { m.material = shared; m.userData.paint = own; } });
  holder.traverse(q => { q.frustumCulled = false; });
  down.pieces.push({ clip: ready.clip, duration: ready.duration, x: k * 40, y: -j * 40, z, r: 10, delay: 0, shown: -1 });
  down.group.add(holder);
}

/** The warm-up laid into `down` (in the scene, far under the ground, never culled): one piece, a cover and a burst,
 * every material and pipeline a fall uses (every bake shares one skinned shader: padSkeleton). The view's own warm-up
 * behind the table (lookView.ts warmBehind: the world drawn off the screen through the battle's passes, its pipelines
 * built by the GPU's compiler in the background) builds them with the world's. (All 21 bakes there cost the table's
 * build 20 s: the rest come one a frame in the battle's opening, warmRest.) */
export function warmUp(down: Down, bakes: Bakes, look: CollapseLook, rubble: HeapPool | null): void {
  const z = -WARM.under, put = (o: THREE.Object3D) => { o.traverse(q => { q.frustumCulled = false; }); down.group.add(o); };
  warmPiece(down, bakes, look, 0, 0);
  // (A mirrored one too: a mirrored object draws with its faces' winding reversed, its own pipelines (brokenUp mirrors
  // a long building's pieces).)
  warmPiece(down, bakes, look, 0, 1);
  down.group.children[down.group.children.length - 1]!.scale.x = -1;
  // (Settled pieces too, plain and mirrored: still meshes in the same materials, their own pipelines.)
  for (const holder of down.group.children.slice(0, 2)) {
    const still = new THREE.Group();
    holder.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) still.add(settledMesh(o as THREE.SkinnedMesh)); });
    still.position.copy(holder.position).add(new THREE.Vector3(0, 0, 80));
    still.scale.copy(holder.scale);
    still.traverse(q => { q.frustumCulled = false; });
    down.group.add(still);
  }
  put(rubbleGround([0, 0, 10, 0, 10, 10, 0, 10], () => z));
  down.burst = blowApart([0, 0, 3, 0, 3, 3, 0, 3], 2.5, () => z, look.core, 1);
  put(down.burst.mesh);
  // (A heap's mound, and its pieces in the pool (freed again once the warm-up is done).)
  if (look.trim && look.albedo) {
    const heap = collapseHeap(look.albedo, look.trim, null, [[0, 0], [16, 0], [16, 14], [0, 14]], 1.6, () => z, 1);
    down.heap = { ...heap, pool: rubble, isHeaped: true };
    put(heap.mound);
    rubble?.add(heap.pieces);
  }
}

/** The warm-up's next bake (after the first, one a frame: each its own geometry, uploaded so, not on a fall), or false
 * when every bake has stood. */
export function warmRest(down: Down, bakes: Bakes, look: CollapseLook, n: number): boolean {
  const k = Math.floor(n / 3), j = n % 3;
  if (k >= ARCHETYPES.length) return false;
  if (k > 0 || j > 1) warmPiece(down, bakes, look, k, j);
  return true;
}

/** The staged bakes' warm-up (the strike video game's DAM flood, 2026-12-08: a staged house's bake drew for the first
 * time as its house took its first stage, each side's bake its own pipelines, 40 to 200 ms frames as the flood brought
 * the dam's foot down): staged bake `n` (each archetype's sides in turn) stood in `into` (far under the ground, never
 * culled), one a frame in the battle's opening as the collapses' own; false once every one has stood. */
export function warmStaged(into: THREE.Group, staged: StagedBakes, bakes: Bakes, look: CollapseLook, n: number): boolean {
  const name = ARCHETYPES[Math.floor(n / 4)];
  if (!name) return false;
  const sides = Object.values(staged[name]), ready = prepareFrom(sides[n % 4]!, bakes.bones, look), holder = new THREE.Group();
  holder.add(ready.root);
  holder.position.set((n % 4) * 40, 0, Math.floor(n / 4) * 40);
  // (In the painted look a staged house takes, so its pipeline is the one built.)
  const own = look.paint?.dataFor(bakes[name].bands, null, new THREE.Vector3(0, -WARM.under, 0), 40), shared = look.paint?.material;
  // (Mirrored too, and settled, plain and mirrored: a broken-up house's pieces are mirrored at random, and each way
  // draws its own pipelines (warmUp's own).)
  const mirrored = new THREE.Group(), settled = new THREE.Group();
  mirrored.add(prepareFrom(sides[n % 4]!, bakes.bones, look).root);
  mirrored.position.copy(holder.position).add(new THREE.Vector3(0, 0, 400));
  mirrored.scale.x = -1;
  if (own && shared) for (const g of [holder, mirrored]) g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.face === 'house') { m.material = shared; m.userData.paint = own; } });
  holder.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) settled.add(settledMesh(o as THREE.SkinnedMesh)); });
  settled.position.copy(holder.position).add(new THREE.Vector3(0, 0, 800));
  const settledMirrored = settled.clone();
  settledMirrored.position.z += 400;
  settledMirrored.scale.x = -1;
  for (const g of [holder, mirrored, settled, settledMirrored]) { g.traverse(q => { q.frustumCulled = false; }); into.add(g); }
  return true;
}
