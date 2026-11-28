/**
 * Each area's road graph, made once on the page (a video game; the one-page plan): the rules route every battle's
 * columns on it and never change it. Made behind the sand table while the place's world builds, a slice of the frame at
 * a time (src/game/worldBuild.ts), so the first battle on a place does not make it on the dive (about 120 ms in one go,
 * Rendering's profile of 2026-11-27); a battle that finds none makes it at once.
 *
 * @module
 */
import type { Road } from '../area/area';
import { roadGraph, roadGraphInPieces, type RoadGraph } from '../rules/roadGraph';
import type { Slicer } from './worldBuild';

/** The graphs made, by their area's roads (one array an area: src/game/loadArea.ts keeps each area once). */
const graphs = new WeakMap<readonly Road[], RoadGraph>();

/** The graph of `roads`, made now if it was not made before. */
export function graphOf(roads: readonly Road[]): RoadGraph {
  let g = graphs.get(roads);
  if (!g) graphs.set(roads, g = roadGraph(roads));
  return g;
}

/** Makes the graph of `roads` behind the page's frames, a piece between each of `slicer`'s steps (nothing when it is
 * made already). Rejects when the slicer is stopped. */
export async function prepareGraph(roads: readonly Road[], slicer: Slicer): Promise<void> {
  if (graphs.has(roads)) return;
  const g = roadGraphInPieces(roads);
  for (let r = g.next(); ; r = g.next()) {
    if (r.done) { if (!graphs.has(roads)) graphs.set(roads, r.value); return; }
    await slicer.step();
  }
}
