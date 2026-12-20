/**
 * The operations room's layout as data (in the strike video game; the ops-room main screen, `?room=ops`; the owner,
 * 2026-12-18: layouts iterated in a live, real-time-lit view, the bake only once he approves): every placeable thing of
 * the room (the walls and their bays, the screen, the see-through map, the phones, the doorway, the cabinets, the
 * troughs, the desk and what is on it, the chairs, the gallery's camera) and the live mode's light levels, read from
 * one plain file, opsLayout.json. It is the one place a layout is changed (docs/roles/rendering.md, "The ops room
 * live"; `node tools/roomLayout.mjs <path> <value>` edits it from the command line).
 *
 * **Its measures:** metres, degrees. Places on the floor are from the map's middle (x east, z south), heights over the
 * room's floor. A thing hung on a wall gives `along` it (the north wall: x; the east wall: z); its depth off the wall is
 * the code's (opsRoom.ts PROP_OFF). The desk's phone, papers and bin are from the desk (turned with it).
 *
 * **Live:** in the dev server (`npm run dev`) a change to the file is sent to the open page (Vite's hot update):
 * `onOpsLayout`'s listeners are called with it (the room rebuilt in place, room.ts), no reload. Built pages read it
 * once.
 *
 * @module
 */
import { textFlag } from '../../render/core/flags';
import first from './opsLayout.json';
import { roomAsked } from './mainRoom';

/** A place on the floor from the map's middle (x east, z south), m, and a turn about the vertical, deg (0: the thing's
 * front to the south). */
interface FloorSpot { x: number; z: number; yaw: number }
/** A thing on the desk: its place from the desk's middle (turned with the desk), m, and its own turn, deg. */
interface OnDesk { dx: number; dz: number; yaw: number }
/** A light's colour (linear, 0 to 1). */
type Rgb = [number, number, number];
/** A wall the gallery sees, a thing can hang on: the north one (facing south) or the east one (facing west). */
export type OpsWall = 'north' | 'east';

/** The room's layout (opsLayout.json). */
/** A thing on a wall: the wall, along it, its middle's height over the floor (a board: its foot's). */
interface OnWall { wall: OpsWall; along: number; y: number }
/** A place on the phone panel or the desk: from its middle (x east, z south), m. */
interface OnTop { dx: number; dz: number }

/** The room's dressing's places (OpsLayout dressing). */
interface OpsDressing {
  clock: OnWall; tote: { wall: OpsWall; along: number; foot: number }; sign: OnWall; roster: OnWall; cork: OnWall;
  trays: { y: number }; duct: { z: number; y: number }; tv: FloorSpot; filing: number[];
  binders: OnDesk; sidePhone: OnDesk; lamp: OnDesk; chair2: FloorSpot; mugs: OnTop[]; pencilCup: OnTop; steamingMug: OnTop; ashtray: OnTop; clutter: OnTop;
  sockets: { wall: OpsWall; along: number; y: number; kind: 'socket' | 'socket_double' | 'socket_double_plugged' }[];
}

export interface OpsLayout {
  /** The walls' faces (east: x, north: z), the bays' width, the walls' and the ceiling's height, and how many bays the
   * room runs west and south of the north-east corner (behind the gallery). */
  walls: { east: number; north: number; bay: number; high: number; ceiling: number; westBays: number; southBays: number };
  /** The pull-down screen: its wall, along it, its top's height, its width and drop. */
  screen: { wall: OpsWall; along: number; top: number; w: number; h: number };
  /** The see-through map: its wall, along it (its middle), its foot's height, its size and frame depth, how much further
   * than the steelwork it stands off its wall (on its own feet: the owner, 2026-12-19, "keep the board where it is and
   * move the wall 2 feet back"), and the blue felt hanging on the wall behind it: its middle along the wall from the
   * board's, its rod off the wall, its rod's height (low enough to hide behind the frame's top rail from the gallery),
   * m. */
  board: { wall: OpsWall; along: number; foot: number; w: number; h: number; depth: number; out: number; felt: { along: number; off: number; top: number } };
  /** The phone on the map's right-hand stile (wherever the map hangs): its height over the map's foot. */
  boardPhone: { up: number };
  /** The phone on the north wall: along it, its height. */
  wallPhone: { along: number; y: number };
  /** The doorway in the north wall: along it (its middle), its size. */
  doorway: { along: number; w: number; h: number };
  /** The cabinets on the east wall, each along it with its clipboards' foot over the floor. */
  cabinets: { along: number; clipboards: number }[];
  /** The fluorescent troughs hung from the ceiling. */
  troughs: FloorSpot[];
  desk: FloorSpot;
  deskPhone: OnDesk;
  papers: OnDesk;
  bin: OnDesk;
  chairs: { orange: FloorSpot; green: FloorSpot };
  /** The room's dressing (the owner's "denser, alive" round, 2026-12-19; the lead's notes planning-room/york/
   * dressing-plan.md): wall things on a wall, along it, at a height; the cable trays' and the duct's heights (the duct
   * running east-west at z); the reconnaissance monitor's stand on the floor; the filing cabinets along the north wall; the binders and
   * the phone and the banker's lamp on the desk; the second chair; the mugs, the ashtray and the pencil cup on the map table's phone
   * panel (from its middle); the Schuko sockets on the walls (their middle's height). */
  dressing: OpsDressing;
  /** The gallery's camera: its look down and turn from south toward east round the point it looks at, deg, its
   * vertical field of view, deg, its distance, m, and that point from the map's middle (y over the map), m. */
  camera: { pitch: number; yaw: number; fov: number; dist: number; at: { x: number; y: number; z: number } };
  /** The live mode's light (roomLiveLights.ts): the troughs' covers' and the see-through map's radiance (colour, nits),
   * a trough's share thrown as a shadowed spot, the bounce's sky and ground (a hemisphere fill) and the projectors'
   * bounce's scale. */
  liveLight: {
    trough: { rgb: Rgb; nits: number; shadowed: number };
    board: { rgb: Rgb; nits: number };
    /** The hidden strip washing up the felt behind the see-through map. */
    wash: { rgb: Rgb; nits: number };
    /** The felt's even fill: a uniform light on the drape alone, colour `rgb` times `fill` (radiance, linear), so it
     * reads as a dim, even navy (roomLights.ts feltFill). */
    felt?: { rgb: Rgb; fill: number };
    sky: { rgb: Rgb; power: number };
    ground: { rgb: Rgb };
    bounce: number;
  };
}

/** The layout now (the file's, or its last hot update's). */
let now: OpsLayout = first as OpsLayout;
/** Who is told of a new layout. */
const listeners = new Set<(l: OpsLayout) => void>();

/** The room's layout now. */
export const opsLayout = (): OpsLayout => now;

/** `fn` called with each new layout the dev server sends; returns its removal. */
export function onOpsLayout(fn: (l: OpsLayout) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Whether the page asks for the ops room's live mode (`?live=1`, a dev page: the layout hot-updated and the room
 * rebuilt in place, the gallery's camera following it, the frame-time readout on its key; the light and the picture
 * are the default's). Never with the old sand table (`?room=table`). */
export const isLiveRoom = (): boolean => roomAsked(textFlag('room')) === 'ops' && (textFlag('live') ?? '0') !== '0';

/** Layout `l` made the one now, its listeners told. */
function setOpsLayout(l: OpsLayout): void {
  now = l;
  for (const fn of listeners) fn(l);
}

// (The dev server's hot update of the file accepted here: the page keeps its state, the room is rebuilt.)
if (import.meta.hot) import.meta.hot.accept('./opsLayout.json', mod => { if (mod) setOpsLayout(mod.default as OpsLayout); });
