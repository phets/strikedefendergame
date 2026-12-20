/**
 * The look's world parts (a video game; lookScene.ts builds them): the woods, the far ground, the village, the tank
 * column, the farm tracks and the near ground, each a `WorldPart` in one list in the order they are built. A part reads
 * what the patch's ground has made (`WorldContext`) and leaves what the scene hands on in `WorldState`; a new kind of
 * world part is its own file plus one entry in the list.
 *
 * @module
 */

import type * as THREE from 'three/webgpu';
import type { UniformNode } from 'three/webgpu';
import type { AreaFile } from '../../../area/area';
import type { PatchFile } from '../../ground/patchGround';
import type { Forest } from '../../trees/forest';
import type { AreaTrees } from '../../trees/areaForest';
import type { TreeStands } from '../../trees/treeStands';
import type { Scorch } from '../../trees/scorch';
import type { NearGround } from '../../ground/nearGround';
import type { FieldTextures } from '../../ground/fieldShading';
import type { EdgeTextures } from '../../ground/hardEdges';
import type { PlotTextures } from '../../houses/gardens';
import type { Box } from '../../trees/areaForest';
import type { Place } from '../../core/patchFiles';
import type { Step } from '../../core/paced';
import type { HeightFn } from '../../types';
import type { PatchStep } from '../lookScene';
import type { PatchUrls } from './patchData';
import type { Village } from './villagePart';
import type { Deck } from '../../bridges/bridgeKit';

/** The area's 30 m grid, decoded. */
type Grid = AreaFile['grid'] & { heights: Float32Array; classes: Uint8Array };

/** What the world parts are built over: the patch's ground and its textures, made first. */
export interface WorldContext {
  readonly renderer: THREE.WebGPURenderer;
  /** What the page asked for. */
  readonly s: PatchStep;
  /** The area and patch drawn. */
  readonly at: Place;
  readonly p: PatchFile;
  /** The patch's files. */
  readonly urls: PatchUrls;
  /** The patch's heights, and the area's grid round it. */
  readonly heights: Float32Array;
  readonly grid: Grid;
  /** The ground's height: the patch's nearest sample (the area's grid outside it), and the drawn surface, bilinear. */
  readonly groundAt: HeightFn;
  readonly bilinear: HeightFn;
  readonly scene: THREE.Scene;
  readonly sun: THREE.DirectionalLight;
  /** The full-area measure's play box, and how far round the patch's middle the far ground reaches, m. */
  readonly play: Box;
  readonly reach: number;
  /** The patch's ground textures (`fields`, `edges` and `plots` only where the step draws them). */
  readonly textures: { color: THREE.DataArrayTexture; weights: [THREE.DataTexture, THREE.DataTexture]; fields?: FieldTextures; edges?: EdgeTextures; plots?: PlotTextures };
  /** From how far the canopy hull is drawn (past the stand-ins'), m. */
  readonly hullFrom: UniformNode<'float', number>;
  /** Awaited between the build's pieces (the world's slicer behind the sand table). */
  readonly step?: Step;
  /** Told the full-area trees as soon as they are made (the marks start their woods' footprints off the page's thread). */
  readonly treesMade?: (trees: Float32Array) => void;
  /** The scene's parts by name (the picture settings hide some, ?hide= any). */
  readonly parts: Record<string, THREE.Object3D[]>;
  /** The step's numbers for the report. */
  readonly info: Record<string, unknown>;
  /** What the parts leave for the scene. */
  readonly world: WorldState;
}

/** What the world parts leave for the scene. */
export interface WorldState {
  /** The full-area trees (their bands and counts), or the patch's own stands. */
  woods?: Forest;
  /** The full-area trees' list (the marks' woods' footprint is baked from it). */
  areaTrees?: AreaTrees;
  stands?: TreeStands;
  /** The woods' scorch from the battle's bursts: null without the area's woods. */
  scorch: Scorch | null;
  /** The village: its houses, landmarks, collapses and props. */
  village: Village;
  /** The near ground (grass and stalks round the camera). */
  near?: NearGround;
  /** The road bridges' driving surfaces over the rivers (riverPart.ts), for the vehicles to ride. */
  decks?: Deck[];
  /** Each house mesh's material and its plain twin (houseMaterial.ts), for the picture settings. */
  readonly houseMats: { mesh: THREE.Mesh; full: THREE.Material; plain: THREE.Material }[];
}

/** One part of the world. */
export interface WorldPart {
  /** Its name, for the measures. */
  readonly name: string;
  /** Whether step `s` draws it. */
  isIn(s: PatchStep): boolean;
  /** Built into the context's scene, its results left in the context's world. */
  build(c: WorldContext): Promise<void>;
  /** The build stage it ends ('trees', 'far', 'houses'): a picture of the world so far is drawn there; when it is. */
  stage?(s: PatchStep): string | null;
}
