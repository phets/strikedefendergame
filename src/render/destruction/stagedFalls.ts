/**
 * A house's staged fall (in the strike video game; the owner, 2026-12-02: "have parts of them crumble before they
 * collapse completely"): 3D Models' staged bakes (assets/destruction/house-collapse, `<archetype>_staged_<side>.glb`),
 * one an archetype and a side of the hit (f the front, glTF +Z; b the back; l the −x gable, r the +x gable; the ridge
 * along +x), each one skinned mesh with three clips from one fracture, each starting where the last one ends:
 *
 * - `damaged`: part of the roof caved in over the hit and a wall section blown in at its side; held once done;
 * - `burning`: the corner or gable nearest the hit down to the ground floor, its beams showing; held once done;
 * - `collapse`: the rest, to the pile.
 *
 * Here: which side a piece was hit on, which clip shows at a time and how far into it, and the stages of the snapshot
 * by building (collapse.ts stands and plays them).
 *
 * @module
 */
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type * as THREE from 'three/webgpu';
import { createGltfLoader } from '../core/ktx2';
import { SKELETON } from './collapseBakes';
import { ARCHETYPES, type Archetype, type BakeSize, type CollapsePiece } from './collapsePlan';
import type { StagePose } from '../../contract/snapshot';

/** The hit's sides a bake is made for. */
const SIDES = ['f', 'b', 'l', 'r'] as const;
/** A side of the hit. */
type Side = (typeof SIDES)[number];

/** The staged bakes, by archetype and side. */
export type StagedBakes = Record<Archetype, Record<Side, GLTF>>;

/** Every archetype's staged bakes under `dir` (`<archetype>_staged_<side>.glb`). */
export async function loadStaged(dir: string): Promise<StagedBakes> {
  const entries = await Promise.all(ARCHETYPES.map(async name => {
    const sides = await Promise.all(SIDES.map(s => createGltfLoader().loadAsync(`${dir}/${name}_staged_${s}.glb`)));
    return [name, Object.fromEntries(SIDES.map((s, k) => [s, sides[k]!])) as Record<Side, GLTF>] as const;
  }));
  // (Each skeleton padded to the collapses' count (SKELETON): one with more bones draws in a shader of its own, built in
  // the battle as it first stands.)
  for (const [name, sides] of entries) for (const [side, g] of Object.entries(sides)) g.scene.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && m.skeleton.bones.length > SKELETON.bones) console.warn(`staged bake ${name}_${side}: ${m.skeleton.bones.length} bones, over the ${SKELETON.bones} every bake shares`); });
  return Object.fromEntries(entries) as StagedBakes;
}

/** The side of piece `p` (its bake's standing size `size`) the hit at `hit` came from (the area's frame, m): the hit
 * taken into the piece's own frame (turned by its turn, its stretch undone, each half size made 1), then the side its
 * larger axis points to. No hit (worn down by fire): a side chosen by the piece's place. */
export function sideOf(p: CollapsePiece, size: BakeSize, hit: { x: number; y: number } | null): Side {
  if (!hit) return SIDES[Math.floor(Math.abs(Math.sin(p.cx * 12.9898 + p.cy * 78.233)) * 4) % 4]!;
  // (Three's axes: x east, z south; the holder turned by `turn` about y.)
  const dx = hit.x - p.cx, dz = -(hit.y - p.cy), c = Math.cos(p.turn), s = Math.sin(p.turn);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  const u = lx / Math.max(1e-3, (size.length * Math.abs(p.sx)) / 2) * Math.sign(p.sx || 1), w = lz / Math.max(1e-3, (size.depth * p.sz) / 2);
  return Math.abs(u) > Math.abs(w) ? (u > 0 ? 'r' : 'l') : w > 0 ? 'f' : 'b';
}

/** A building's stages as the staged fall plays them: when it was damaged (its first stage), when it began to burn
 * (null: not yet), and where the blow that damaged it landed. */
export interface StagedTimes { tD: number; tB: number | null; hit: { x: number; y: number } | null }

/** The snapshot's stages `list` by building into `out` (cleared first), those reached by `time` only. */
export function stagesOf(list: readonly StagePose[], time: number, out: Map<number, StagedTimes>): Map<number, StagedTimes> {
  out.clear();
  for (const s of list) {
    if (time < s.t) continue;
    let e = out.get(s.index);
    if (!e) out.set(s.index, (e = { tD: s.t, tB: null, hit: s.x === null || s.y === null ? null : { x: s.x, y: s.y } }));
    if (s.t < e.tD) { e.tD = s.t; if (s.x !== null && s.y !== null) e.hit = { x: s.x, y: s.y }; }
    if (s.stage === 'burning') e.tB = s.t;
  }
  return out;
}

/** The clip a staged building shows at `time` before its fall, and how far into it, s (each held at its end: the next
 * starts from that pose). Burning starts no sooner than damaged has played out (`damagedS`, s): a blow that crossed
 * both at once plays them one after the other. */
export function stagedClipAt(st: StagedTimes, time: number, damagedS: number): { clip: 'damaged' | 'burning'; t: number } {
  const from = st.tB === null ? Infinity : Math.max(st.tB, st.tD + damagedS);
  return time >= from ? { clip: 'burning', t: time - from } : { clip: 'damaged', t: Math.max(0, time - st.tD) };
}

/** Within how long of its first stage a building's fall counts as one blow (no stages seen: the plain collapse), s. */
export const ONE_BLOW_S = 0.05;
