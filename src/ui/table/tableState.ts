/**
 * The chapter screen's state (a video game's case chooser, tableScreen.ts): one plain object the screen's parts read
 * and write (the table, the input, the frames, the opening), so none of them keeps a copy of another's: every
 * chapter's model, the chapter in the case, the view, the missions hovered, hatched (picked), kept and played, the
 * screen's clock, and the room and table built.
 *
 * @module
 */
import type { Whiteboard } from '../board/whiteboard';
import type { ChapterModel } from '../../game/outerModel';
import type { TableControls } from '../../game/stage';
import type { Balance } from '../../rules/spec';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import type { BuildSweep } from './buildSweep';
import type { Room } from './room';
import type { TableScene } from './tableScene';
import type * as THREE from 'three/webgpu';
import type { installTableHook } from './tableHook';
import type { createTableRenderer } from './tableRenderer';
import type { createCameraRig } from './cameraRig';
import type { createHitLayer } from './hitLayer';
import type { createWorldLayer } from './worldLayer';
import type { createTableInput } from './tableInput';
import type { createTableFrames } from './tableFrames';
import type { createTableTrips } from './tableTrips';
import type { createChapterTable } from './chapterTable';
import type { createOpening } from './tableOpening';
import type { createTableBrief } from './tableBrief';

/** The chapter screen's state. */
interface TableState {
  readonly chapters: readonly Chapter[];
  readonly missions: Readonly<Record<string, Mission>>;
  readonly balance: Balance;
  readonly controls: TableControls;
  /** Every chapter's model, by its id. */
  all: Readonly<Record<string, ChapterModel>>;
  /** The chapter in the case (its index in `chapters`). */
  at: number;
  /** The opening playing, or the open case (the chooser). */
  view: 'opening' | 'table';
  /** The mission picked (its world built behind the table: the chapter's next at first); the one whose area the
   * player hatched (null: none yet; a press on an area brings its briefing down: tableBrief.ts); the mission area under the pointer (null:
   * none); the last told to the outer loop. */
  picked: string | null; hatched: string | null; hovered: string | null; told: string | null;
  /** When the picked area's hatching began (the screen's clock, s), and the area wiped for it and when. */
  hatchedAt: number; wiped: string | null; wipedAt: number;
  /** The press kept for a mission whose world is not ready yet; the last mission played. */
  kept: string | null; played: string | null;
  /** The screen's time, s; held there by the checks (null: running). */
  nowS: number; heldS: number | null;
  /** Whether the camera is on a dive; whether the screen draws its frames. */
  busy: boolean; isDrawing: boolean;
  /** The room (the table, the projector, the case) and the chapter's open case (null: freed after a dive, or not built
   * yet). */
  room: Room | null; scene: TableScene | null;
  /** The table's sweep of the world's build (buildSweep.ts). */
  sweep: BuildSweep | null;
}

/** The screen's state at its start: chapter `focus` in the case, nothing picked yet (the opening first, unless `view`
 * says the case is open). */
export function createTableState(chapters: readonly Chapter[], missions: Readonly<Record<string, Mission>>, balance: Balance, models: Readonly<Record<string, ChapterModel>>, focus: string, controls: TableControls, view: TableState['view']): TableState {
  const st: TableState = {
    chapters, missions, balance, controls, all: models, at: Math.max(0, chapters.findIndex(c => c.id === focus)),
    view, picked: null, hatched: null, hovered: null, told: null, hatchedAt: -Infinity, wiped: null, wipedAt: -Infinity, kept: null, played: null, nowS: 0, heldS: null, busy: false, isDrawing: false,
    room: null, scene: null, sweep: null,
  };
  st.picked = nextOf(st);
  return st;
}

/** The name chapter `c`'s slide writes on the shut case in a map's switch (the owner, 2026-12-12: "when it closes
 * for a transition it reads geisa and then changes to lubeck, harz or whatever"). */
export const chapterNameOf = (c: Chapter): string => c.name ?? c.id.toUpperCase();

/** The model of the chapter in the case. */
export const modelAt = (st: TableState): ChapterModel => st.all[st.chapters[st.at]!.id]!;

/** The mission the case opens on picked: the chapter's next. */
export const nextOf = (st: TableState): string | null => st.all[st.chapters[st.at]!.id]?.missions.find(t => t.isNext)?.id ?? null;

/** The open mission `id` in the case (none: not there, or locked). */
export const openMission = (st: TableState, id: string) => modelAt(st).missions.find(q => q.id === id && q.isOpen);

/** The screen's parts, wired once by tableScreen.ts: each part reads the others through this object when it acts, never
 * at its making, so they can be made in any order. */
export interface TableParts {
  st: TableState;
  root: HTMLElement;
  camera: THREE.PerspectiveCamera;
  hook: ReturnType<typeof installTableHook>;
  rd: ReturnType<typeof createTableRenderer>;
  rig: ReturnType<typeof createCameraRig>;
  hitLayer: ReturnType<typeof createHitLayer>;
  world: ReturnType<typeof createWorldLayer>;
  table: ReturnType<typeof createChapterTable>;
  opening: ReturnType<typeof createOpening>;
  input: ReturnType<typeof createTableInput>;
  frames: ReturnType<typeof createTableFrames>;
  trips: ReturnType<typeof createTableTrips>;
  /** The mission briefing on the wall (tableBrief.ts). */
  brief: ReturnType<typeof createTableBrief>;
  /** The screen on the wall behind the table (src/ui/board): the opening's slides, the map's menu, the graphics panel;
   * made with the room's first frame, taken away with the table (null: none now). */
  wall: Whiteboard | null;
  /** The operations room's middle screen (`?room=ops`): the sheets the list on the left screen (`wall`) opens and the
   * missions' briefings; rolled up at rest (null or absent: none, the case room). */
  sheet?: Whiteboard | null;
}
