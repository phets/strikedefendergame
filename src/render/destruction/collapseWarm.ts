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
import { steadyShadowKeys } from '../core/steadyCasters';
import { prepare, prepareFrom, type Bakes } from './collapseBakes';
import type { StagedBakes } from './stagedFalls';
import type { CollapseLook, Down } from './collapseShared';

/** The warm-up: how many frames it plays all at once, the time into the fall it shows (s, the dust risen), how far
 * under the ground it stands (m), and the battle's time the staged bakes' warm-up starts from (s): past the battle's
 * opening, whose first 2 s smoke:owner holds under 100 ms a frame (the strike video game, 2026-12-08: its steps ran
 * through the opening, and one of them, building the insides' pipelines again, made frames of 150 ms there). The
 * quickest blow lands 3 s after its call, and a staged house standing before its warm-up is done builds its own.
 * `stagedShown`: the frames each staged bake stays shown, then hidden (its pipelines built, its geometry uploaded): past
 * the shadow watch's relisting (15 frames, shadowWatch.ts), so the sun's shadows draw it too. All kept shown to the end,
 * their 512 bones' matrices were written again each frame and pass, 32 KB each: 840 writes and 28 MB a frame by its
 * end, frames of 60 to 140 ms (the RTX 3070 laptop, 2026-12-13). */
export const WARM = { frames: 4, at: 1.2, under: 5000, stagedFrom: 2.5, stagedShown: 17 } as const;

/** A warm-up piece: bake `name` of variant `v` stood in `down` (far under the ground, never culled), the `k`-th
 * archetype's `j`-th. */
function warmPiece(down: Down, bakes: Bakes, look: CollapseLook, k: number, j: number): void {
  const z = -WARM.under, name = ARCHETYPES[k]!, ready = prepare(bakes, name, (['a', 'b', 'c'] as const)[j]!, look), holder = new THREE.Group();
  holder.add(ready.root);
  holder.position.set(k * 40, z, j * 40);
  // (In the painted look a fallen house takes, so its pipeline is the one built.)
  const own = look.paint?.dataFor(bakes[name].bands, null, new THREE.Vector3(0, z, 0), 40), shared = look.paint?.material;
  if (own && shared) ready.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.face === 'house') { m.material = shared; m.userData.paint = own; } });
  steadyShadowKeys(ready.root);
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
 * time as its house fell, each side's bake its own pipelines, 50 to 200 ms frames as the flood brought the dam's foot
 * down): step `n` stands one piece in `into` (far under the ground, never culled), each archetype's sides in turn, each
 * side four ways (plain, mirrored, settled, settled and mirrored: a broken-up house's pieces are mirrored at random, and
 * each way draws its own pipelines, as warmUp's). One a frame in the battle's opening, as the collapses' own: four at
 * once held smoke:owner's start 134 ms. Each hidden after WARM.stagedShown frames; false once every one has stood and
 * been hidden. */
export function warmStaged(into: THREE.Group, staged: StagedBakes, bakes: Bakes, look: CollapseLook, n: number): boolean {
  // (The bakes shown long enough hidden: drawn no more, their bones written no more.)
  for (const h of into.children) if (h.visible && (h.userData.shownFor = ((h.userData.shownFor as number | undefined) ?? 0) + 1) > WARM.stagedShown) h.visible = false;
  const piece = Math.floor(n / 4), way = n % 4, name = ARCHETYPES[Math.floor(piece / 4)];
  // (Done once the last is hidden too: each given its frames.)
  if (!name) return into.children.some(h => h.visible);
  const ready = prepareFrom(Object.values(staged[name])[piece % 4]!, bakes.bones, look), holder = new THREE.Group();
  // (In the painted look a staged house takes, so its pipeline is the one built.)
  const own = look.paint?.dataFor(bakes[name].bands, null, new THREE.Vector3(0, -WARM.under, 0), 40), shared = look.paint?.material;
  if (own && shared) ready.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.face === 'house') { m.material = shared; m.userData.paint = own; } });
  if (way < 2) holder.add(ready.root);
  else ready.root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) holder.add(settledMesh(o as THREE.SkinnedMesh)); });
  holder.position.set((piece % 4) * 40, 0, Math.floor(piece / 4) * 40 + way * 400);
  if (way % 2) holder.scale.x = -1;
  holder.traverse(q => { q.frustumCulled = false; });
  // (The painted material too, with the casters' test: the pipeline a staged fall's shadow takes.)
  steadyShadowKeys(holder);
  into.add(holder);
  return true;
}
