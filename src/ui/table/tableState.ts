/**
 * The chapter screen's state (a video game's endless table, tableScreen.ts): one plain object the screen's
 * parts read and write (the seats, the input, the frames), so none of them keeps a copy of another's: every chapter's
 * model, the seats, the chapter at its table, the view, the missions picked, focused, kept and played, the screen's
 * clock, and the room and table built.
 *
 * @module
 */
import type { ChapterModel } from '../../game/outerModel';
import type { TableControls } from '../../game/stage';
import type { Balance } from '../../rules/spec';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import type { BuildSweep } from './buildSweep';
import type { Room, Seat } from './room';
import type { TableScene } from './tableScene';
import { seatsOf, type createSeats } from './tableSeats';
import type * as THREE from 'three/webgpu';
import type { installTableHook } from './tableHook';
import type { createTableRenderer } from './tableRenderer';
import type { createCameraRig } from './cameraRig';
import type { createHitLayer } from './hitLayer';
import type { createWorldLayer } from './worldLayer';
import type { createTableTree } from './tableTree';
import type { createTableInput } from './tableInput';
import type { createTableFrames } from './tableFrames';
import type { createTableTrips } from './tableTrips';

/** The chapter screen's state. */
interface TableState {
  readonly chapters: readonly Chapter[];
  readonly missions: Readonly<Record<string, Mission>>;
  readonly balance: Balance;
  readonly controls: TableControls;
  /** Every chapter's model, by its id. */
  all: Readonly<Record<string, ChapterModel>>;
  /** The chooser's seats (tableSeats.ts seatsOf). */
  seats: Seat[];
  /** The seat of the chapter at its table. */
  at: number;
  /** Over a chapter's sand table, or on the chooser (its dossiers). */
  view: 'table' | 'chooser';
  /** Whether a sand table is rising or sinking (no press heard meanwhile); the seat whose unlocking waits for the
   * chooser (-1: none). */
  trip: boolean; pendingUnlock: number;
  /** The mission picked; the one the camera is on (null: over the whole table); the last told to the outer loop. */
  picked: string | null; focused: string | null; told: string | null;
  /** The press kept for a mission whose world is not ready yet; the last mission played (its flag the way back). */
  kept: string | null; played: string | null;
  /** The screen's time, s; held there by the checks (null: running). */
  nowS: number; heldS: number | null;
  /** Whether the camera is on a dive; whether the screen draws its frames. */
  busy: boolean; isDrawing: boolean;
  /** The endless table and the chapter's sand table in focus (null: freed after a dive, or not built yet). */
  room: Room | null; scene: TableScene | null;
  /** The table in focus's sweep of the world's build (buildSweep.ts). */
  sweep: BuildSweep | null;
  /** Whether the game's title's cut-out arrives from the lamp each time the chooser is bare (titleFocus.ts; off with
   * `?titleFocus=off`: at rest at once). */
  isTitlePulled: boolean;
}

/** The screen's state at its start: on the chooser (`view`), chapter `focus` the one in focus, its next mission picked. */
export function createTableState(chapters: readonly Chapter[], missions: Readonly<Record<string, Mission>>, balance: Balance, models: Readonly<Record<string, ChapterModel>>, focus: string, controls: TableControls, view: TableState['view'] = 'chooser'): TableState {
  const st: TableState = {
    chapters, missions, balance, controls, all: models, seats: seatsOf(chapters, models), at: Math.max(0, chapters.findIndex(c => c.id === focus)),
    view, trip: false, pendingUnlock: -1, picked: null, focused: null, told: null, kept: null, played: null, nowS: 0, heldS: null, busy: false, isDrawing: false,
    room: null, scene: null, sweep: null, isTitlePulled: true,
  };
  st.picked = nextOf(st, st.at);
  return st;
}

/** The model of the chapter at its table. */
export const modelAt = (st: TableState): ChapterModel => st.all[st.chapters[st.at]!.id]!;

/** The mission seat `k`'s table shows picked when it is not the one in focus (its next). */
export const nextOf = (st: TableState, k: number): string | null => st.all[st.chapters[k]!.id]?.missions.find(t => t.isNext)?.id ?? null;

/** The open mission `id` on the chapter at its table (none: not there, or locked). */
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
  seats: ReturnType<typeof createSeats>;
  tree: ReturnType<typeof createTableTree>;
  input: ReturnType<typeof createTableInput>;
  frames: ReturnType<typeof createTableFrames>;
  trips: ReturnType<typeof createTableTrips>;
}
