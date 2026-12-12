/**
 * @module
 * What the houses' collapses' parts share (collapse.ts and its parts): the measuring flags, a falling piece, a building
 * down, and the look the bakes are drawn in.
 */

import type { TrimTextures } from '../houses/houseMaterial';
import type * as THREE from 'three/webgpu';
import type { Trim } from '../houses/houseTypes';
import type { PaintData, Painter } from './collapsePaint';
import type { Archetype } from './collapsePlan';
import type { Burst } from './blowApart';
import type { Heap } from './collapseHeap';
import type { HeapPool } from './heapPool';
import type { BoneClip } from './boneClip';
import type { StagedTimes } from './stagedFalls';

/** (For the measures: `?collapseOff=load,pool,pieces,dust,cover,heap,settle,warm,shadow,anim,walks` leaves those parts out, one cost told from another;
 * `?collapseTiming` logs each bake's preparation.) */
export const TIMING = new URLSearchParams(globalThis.location?.search ?? '').has('collapseTiming');
export const OFF = new Set((new URLSearchParams(globalThis.location?.search ?? '').get('collapseOff') ?? '').split(',').filter(Boolean));

/** One piece falling: its bones' clip (boneClip.ts), the clip's length, s, and where it stands (its middle, its ground,
 * its half reach, m). */
export interface Piece { clip: BoneClip; duration: number; x: number; y: number; z: number; r: number; /** Its fall's start after the building's, s, and the time last posed (-1: never). */ delay: number; shown: number;
  /** Its bake's root (its skinned meshes), and whether it has settled into still meshes (settle.ts). */ root?: THREE.Object3D; isSettled?: boolean;
  /** A staged bake's stages before the collapse (stagedFalls.ts), and the clip and time (ms) last posed. */ stages?: { damaged: BoneClip; burning: BoneClip; posed: string; posedMs: number };
  /** A staged bake's fire points (fire_0 the blown wall, fire_1 the crumbling gable, fire_2 the roof's hole). */ fires?: THREE.Object3D[] }
/** A building down: its pieces' group, its pieces (or its burst, blown apart), when it fell (game time, s) and the time
 * last drawn. */
export interface Down { group: THREE.Group; pieces: Piece[]; burst: Burst | null; t: number; shown: number; /** Its house faces' paint (its look), one an archetype (the painter's one material reads it from each mesh). */ paints?: Map<Archetype, PaintData>; painted?: THREE.Material;
  /** A big building's heap (collapseHeap.ts), the pool its pieces go to, and whether they have. */ heap?: Heap & { pool: HeapPool | null; isHeaped: boolean };
  /** A staged building (stagedFalls.ts): its stages' times, and whether it has fallen (`t` its fall's time then; till
   * then Infinity). */ staged?: StagedTimes & { isFallen: boolean };
  /** Whether the village left its house out (false: it draws no such house; unset: not yet). */ hidden?: boolean }

/** The materials the bake's two are replaced by: `house`, its faces on the trim sheet; `core`, the cut faces, timbers and
 * rubble. */
export interface CollapseLook { house: THREE.Material; core: THREE.Material;
  /** A staged bake's insides (its walls' inner sides, the roof's undersides, the attic floor, the battens: its `inside`
   * material), charred on the sheet's own grain (collapsePaint.ts charredInside). */ inside: THREE.Material; /** The trim sheet's description and the
 * painter of a fallen house's own look (collapsePaint.ts), when the village gives it. */ trim?: Trim; paint?: Painter;
  /** The trim sheet's colour and the rubble kit (#383's), for a big building's heap (collapseHeap.ts), when loaded. */
  albedo?: THREE.Texture; kit?: readonly THREE.BufferGeometry[];
  /** The trim sheet's textures, for the settled piles' batch (settledBatch.ts). */ textures?: TrimTextures }
