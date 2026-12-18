/**
 * The operations room (in the strike video game; the owner's main screen of 2026-12-17: a 1985 operations room seen
 * from a gallery), P0: the room in grey boxes round today's map, behind `?room=ops` (nothing else changes without it).
 *
 * - **The map** stays where the chapter's sand table lies today (TABLE, the case's open lid: zargesLayout), in the
 *   game's own orientation (north is -z); the room is placed round it. The map table's top is the map's level, the
 *   room's floor a table's height under it; its well's bed just under the relief's lowest ground (roomModules.ts `bedUnder`).
 * - **The room** (the owner's of 2026-12-18: one pull-down screen, the room turned so the gallery looks north to
 *   north-east, BORDER on the far left, ULSTER on the far right, EAST QUARTER near): the floor; two walls (north, ahead
 *   and to the left: the plotting board's and the screen's; east, the frame's right, facing the screen across the
 *   table: the shelving's); the cream steel bays as posts and beams; the dark perspex plotting board in its frame, the
 *   one pull-down screen (`middle` in the code: the ESC list at rest, its sheets, UNITS, the briefings) hung in front of
 *   it, both centred on the table's north side, and its DISPLAY T plate under the board; the wall phone east of the
 *   board, a doorway west of it; the shelving and a bin on the east wall; the two chairs, the desk phone and papers. The
 *   west and south stay open, behind the gallery. No gallery railing (the owner, 2026-12-18) and no Zarges case.
 * - **The gallery shot** (`galleryShot`): fixed, from the raised gallery south-west of the table, looking north-north-
 *   east about 25° down, the screen in the frame's left third, the table and its four missions whole, the east wall
 *   closing the right. The missions are picked from it and START dives from it (the owner: gallery view only).
 *
 * P4: the shell (the teal carpet, the walls, the dark ceiling), the cream steel bays with their ledges and the map table
 * are 3D Models' (packed/room/ops-room.glb, assets/room/README.md), placed at the map's middle at the map's level;
 * P5: the props (packed/room/ops-props.glb: roomProps.ts) at the grey boxes' spots (propSpots), the doorway alone still a
 * grey box. Without the files (a packed/ older than the game's) the room is grey boxes. The three projectors' light and
 * the bounce are P2, P3 and P6 (the build plan).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { textFlag } from '../../render/core/flags';
import type { Shot } from '../table/tableShots';
import type { ZargesLayout } from '../table/zargesLayout';
import { loaded } from '../table/deskModel';
import { roomOf, type RoomLayout } from './roomModules';
import { propsOf, type PropSpot } from './roomProps';

/** The room's models (3D Models' P4: the shell, the bays, the map table), packed, if this checkout has them. */
const ROOM_FILE: string | undefined = Object.values(import.meta.glob<string>('../../../packed/room/ops-room.glb', { query: '?url', import: 'default', eager: true }))[0];

/** The room's props (3D Models' P5: the screens, the boards, the chairs, the desk, the phones...), packed. */
const PROPS_FILE: string | undefined = Object.values(import.meta.glob<string>('../../../packed/room/ops-props.glb', { query: '?url', import: 'default', eager: true }))[0];

/** Whether the page asks for the operations room (`?room=ops`). */
export const isOpsRoom = (): boolean => textFlag('room') === 'ops';

/** The ops room's group's name in the scene (buildOpsRoom's: the models and the grey boxes left). */
export const OPS_ROOM = 'ops room (grey box)';

/** The map table: its top's height over the room's floor, its wooden frame's width round the map, its legs' side, m. */
const MAP_TABLE = { high: 0.9, rim: 0.12, leg: 0.1 } as const;
/** The grey-box map table's well bed (only without the room's models): its thickness and its top's drop under the map's
 * level, m. */
const BED = { thick: 0.05, drop: 0.15 } as const;
/** The room round the map, m: the east wall's gap from the map's east edge, the north wall's from its north edge (the
 * owner, 2026-12-18: the walls near the table, the desk still clear of them), the walls' height over the floor and
 * thickness, the steel bays' width and their posts' side. */
const ROOM = { east: 1.3, north: 1.5, high: 3.4, wall: 0.12, bay: 2.3, post: 0.09 } as const;
/** A pull-down screen: its width and height, its top's height over the floor and its gap in front of the wall, m. */
const SCREEN = { w: 2.3, h: 1.6, top: 3.05, off: 0.35 } as const;
/** The perspex plotting board on the north wall (the screen hung centred on it): its foot over the floor, m. */
const BOARD = { foot: 0.75 } as const;
/** The north wall's doorway's middle (west of the plotting board's middle: east of it the wall ends at the east wall)
 * and the wall phone's (east of it), from the board's middle, m. */
const FROM_BOARD = { doorway: -2.3, phone: 1.75 } as const;
/** The shelving's middle on the east wall, south of the map's middle, m. */
const SHELF_SOUTH = 0.2;
/** The orange chair at the table's east end: its middle's x from the map `m`, and its z from the map's middle (north of
 * the shelving), m. */
const ORANGE_CHAIR = { x: (m: MapPlace) => m.x + m.hx + 0.75, z: -0.6 } as const;

/** The places along the walls round the map `m`, m: the east wall's face (x), the north wall's (z), the plotting
 * board's middle (x, on the north wall: the screen's and DISPLAY T's; centred on the table's north side, the owner,
 * 2026-12-18), the shelving's (z, on the east wall). */
function wallPlaces(m: MapPlace): { eastX: number; northZ: number; boardX: number; shelfZ: number } {
  return { eastX: m.x + m.hx + ROOM.east, northZ: m.z - m.hz - ROOM.north, boardX: m.x, shelfZ: m.z + SHELF_SOUTH };
}

/** The grey boxes the room's models (buildOpsRoom) stand for, by name: the floor, the two walls, the bays, the map table. */
const MODELLED = /^(floor|north wall|east wall|bay post|bay beam|map table (frame|bed|leg))$/;

/** The grey boxes the room's props (P5, ops-props.glb) stand for, by name; the doorway stays one. */
const PROPPED = /^((middle) screen( roller)?|shelf|plotting board( frame)?|(orange|green) chair (seat|back)|desk( phone)?|papers)$/;

/** The grey-box tones: the room's mid grey, the screens' lighter grey, the perspex's dark, the doorway's black. */
const TONE = { grey: 0x7f7f7f, screen: 0xb4b4b4, perspex: 0x1a1d20, dark: 0x0c0d0e } as const;

/** The map's place in the room's frame: its middle (x, z), half width and depth, level and the floor's height, m. */
interface MapPlace { x: number; z: number; hx: number; hz: number; y: number; floor: number }

/** The map's place in the room's frame (x east, y up, z south), from the case's layout `L` on the table at `topY`: its
 * middle, its half width (x) and half depth (z), its level (y), and the room's floor (y). */
function mapPlace(L: ZargesLayout, topY: number): MapPlace {
  const y = topY + L.hingeY;
  return { x: 0, z: L.lidZ, hx: L.innerW / 2, hz: L.innerD / 2, y, floor: y - MAP_TABLE.high };
}

/** The room's layout for 3D Models' modules (roomModules.ts) round the map `m`: the floor's rectangle and the walls'
 * runs (the room on each run's left), the north and east ones (the walls the gallery sees) with their cream steel bays
 * (every bay from the north-east corner: the room's west end a whole number of bays west of the east wall, its south
 * end of bays south of the north wall); the west and south ones far off, behind the gallery. */
function layoutOf(m: MapPlace): RoomLayout {
  const east = m.x + m.hx + ROOM.east, north = m.z - m.hz - ROOM.north;
  const west = east - ROOM.bay * Math.ceil((east - (m.x - m.hx - 5)) / ROOM.bay);
  const south = north + ROOM.bay * Math.ceil((m.z + m.hz + 5 - north) / ROOM.bay);
  return { floor: m.floor, x0: west, x1: east, z0: north, z1: south, walls: [
    { a: { x: west, z: north }, b: { x: east, z: north }, bays: true },
    { a: { x: west, z: south }, b: { x: west, z: north }, bays: false },
    { a: { x: east, z: north }, b: { x: east, z: south }, bays: true },
    { a: { x: east, z: south }, b: { x: west, z: south }, bays: false },
  ] };
}

/** The props' places off the walls, m: the roller screen's axis, the plotting board's back (in
 * front of the steel posts), the shelving's back, a wall prop's back (on the wall's face), the desk's top. */
const PROP_OFF = { roller: 0.25, board: 0.14, shelving: 0.13, wall: 0.02, deskTop: 0.75 } as const;

/** The spots of the room's props round the map `m` (the same places as the grey boxes:
 * buildOpsBox), each prop's front (glTF +Z) turned into the room. */
export function propSpots(m: MapPlace): PropSpot[] {
  const f = m.floor, { eastX, northZ, boardX, shelfZ } = wallPlaces(m), east = Math.PI / 2;
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const out: PropSpot[] = [];
  // The pull-down screen (down: its fabric's foot SCREEN.h under the axis) on the north wall in front of the plotting
  // board, centred on it (its case over the board's top, its fabric clear of the perspex).
  for (const [name, axis, yaw] of [['middle', v(boardX, f + SCREEN.top + 0.05, northZ + PROP_OFF.roller), 0]] as const) {
    out.push({ prop: 'roller_screen', at: axis, yaw },
      { prop: 'roller_screen_fabric', at: axis.clone(), yaw, keep: `ops room ${name} screen fabric` },
      { prop: 'roller_screen_bar', at: axis.clone().setY(axis.y - SCREEN.h), yaw, keep: `ops room ${name} screen slat` });
  }
  // DISPLAY T on the north wall under the plotting board; the shelving on the east wall facing the screen across the
  // table, a bin south of it. (The still props' order: each one's cell of the lightmap's grid, roomProps.ts, is its
  // place in this list; a change in it needs the bounce baked again.)
  out.push({ prop: 'display_plate_t', at: v(boardX + 0.9, f + BOARD.foot - 0.2, northZ + PROP_OFF.wall), yaw: 0 },
    { prop: 'shelving', at: v(eastX - PROP_OFF.shelving, f, shelfZ), yaw: -east },
    { prop: 'bin', at: v(eastX - 0.3, f, shelfZ + 0.6), yaw: 0 });
  // The north wall: the perspex plotting board behind the screen (a mesh of its own: its own region of the
  // lightmap, so its frame's thin faces get texels enough), the wall phone between the board and the doorway.
  out.push({ prop: 'plotting_board', at: v(boardX, f + BOARD.foot, northZ + PROP_OFF.board), yaw: 0, keep: 'ops room plotting board' },
    { prop: 'wall_phone', at: v(boardX + FROM_BOARD.phone, f + 1.5, northZ + PROP_OFF.wall), yaw: 0 });
  // The chairs: the orange one at the table's east end facing it (north of the shelving: the room mirrored, the
  // owner, 2026-12-18), the green one at the south side; the desk at the table's north-east corner, the phone and
  // papers on it, a bin beside it.
  out.push({ prop: 'chair_orange', at: v(ORANGE_CHAIR.x(m), f, m.z + ORANGE_CHAIR.z), yaw: -east },
    { prop: 'chair_green', at: v(m.x + m.hx - 0.4, f, m.z + m.hz + 0.65), yaw: Math.PI * 0.85 });
  const deskX = m.x + m.hx - 0.35, deskZ = m.z - m.hz - MAP_TABLE.rim - 0.3, top = f + PROP_OFF.deskTop;
  out.push({ prop: 'desk', at: v(deskX, f, deskZ), yaw: 0 },
    { prop: 'desk_phone', at: v(deskX + 0.22, top, deskZ + 0.05), yaw: -0.35 },
    { prop: 'papers', at: v(deskX - 0.2, top, deskZ), yaw: 0.1 },
    { prop: 'bin', at: v(deskX + 0.65, f, deskZ - 0.1), yaw: 0 });
  return out;
}

/** The room round the map of layout `L` on the table at `topY`: 3D Models' shell, bays and map table laid out
 * (layoutOf, roomModules.ts), the rest in grey boxes; all grey boxes without the file. */
export async function buildOpsRoom(L: ZargesLayout, topY: number): Promise<THREE.Group> {
  if (!ROOM_FILE) return buildOpsBox(L, topY);
  try {
    const m = mapPlace(L, topY), [shell, props] = await Promise.all([loaded(ROOM_FILE), PROPS_FILE ? loaded(PROPS_FILE) : null]);
    const g = buildOpsBox(L, topY, props ? new RegExp(`${MODELLED.source}|${PROPPED.source}`) : MODELLED);
    const room = roomOf(shell, layoutOf(m), new THREE.Vector3(m.x, m.y, m.z));
    room.name = 'ops room (models)';
    g.add(room);
    if (props) g.add(propsOf(props, propSpots(m)));
    return g;
  } catch (e) {
    console.warn(`the ops room's models did not load, drawn as grey boxes: ${String(e)}`);
    return buildOpsBox(L, topY);
  }
}

/** The room in grey boxes round the map of layout `L` on the table at `topY`; with `modelled`, only the boxes the
 * room's models (buildOpsRoom) do not stand for (by name: MODELLED, PROPPED). */
function buildOpsBox(L: ZargesLayout, topY: number, modelled?: RegExp): THREE.Group {
  const m = mapPlace(L, topY), g = new THREE.Group(), f = m.floor;
  g.name = OPS_ROOM;
  const mats = new Map<number, THREE.MeshStandardNodeMaterial>();
  const mat = (c: number) => mats.get(c) ?? mats.set(c, new THREE.MeshStandardNodeMaterial({ color: c, roughness: 0.85, metalness: 0 })).get(c)!;
  /** A box `w` × `h` × `d` with its foot's middle at (x, y, z), turned `yaw` rad about the vertical. */
  const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, tone: number = TONE.grey, yaw = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(tone));
    b.name = name; b.position.set(x, y + h / 2, z); b.rotation.y = yaw; b.castShadow = b.receiveShadow = true;
    // (A part the room's models stand for is made but left out of the group.)
    if (!modelled?.test(name)) g.add(b);
    return b;
  };
  // (The gallery looks north-north-east from the south-west, so the walls seen are the north (the plotting board and
  // the screen, ahead and to the left) and the east (the shelving, the frame's right); the west and the south stay
  // open.)
  const { eastX, northZ, boardX, shelfZ } = wallPlaces(m);
  const westX = m.x - m.hx - 5, southZ = m.z + m.hz + 5;
  // The floor (the carpet) and the two walls.
  box('floor', eastX - westX + 4, 0.02, southZ - northZ + 4, (westX + eastX) / 2, f - 0.02, (northZ + southZ) / 2);
  box('east wall', ROOM.wall, ROOM.high, southZ - northZ, eastX + ROOM.wall / 2, f, (northZ + southZ) / 2);
  box('north wall', eastX - westX, ROOM.high, ROOM.wall, (westX + eastX) / 2, f, northZ - ROOM.wall / 2);
  // The cream steel bays: posts every bay along both walls from their corner, a beam along their tops.
  const inX = eastX - ROOM.post / 2 - 0.02, inZ = northZ + ROOM.post / 2 + 0.02;
  for (let z = northZ; z <= southZ; z += ROOM.bay) box('bay post', ROOM.post, ROOM.high, ROOM.post, inX, f, z);
  for (let x = eastX; x >= westX; x -= ROOM.bay) box('bay post', ROOM.post, ROOM.high, ROOM.post, x, f, inZ);
  box('bay beam', ROOM.post, ROOM.post * 1.5, southZ - northZ, inX, f + ROOM.high - 0.4, (northZ + southZ) / 2);
  box('bay beam', eastX - westX, ROOM.post * 1.5, ROOM.post, (westX + eastX) / 2, f + ROOM.high - 0.4, inZ);
  // The shelving on the east wall, the doorway west of the plotting board; the perspex plotting board on the north
  // wall, the screen hung in front of it.
  for (let k = 0; k < 4; k++) box('shelf', 0.7, 0.04, 0.4, eastX - 0.25, f + 0.4 + k * 0.45, shelfZ, TONE.grey, Math.PI / 2);
  box('doorway', 1.0, 2.1, 0.04, boardX + FROM_BOARD.doorway, f, northZ + 0.03, TONE.dark);
  box('plotting board frame', 2.5, 2.1, 0.08, boardX, f + BOARD.foot, northZ + 0.06);
  box('plotting board', 2.3, 1.9, 0.05, boardX, f + BOARD.foot + 0.1, northZ + 0.12, TONE.perspex);
  box('middle screen', SCREEN.w, SCREEN.h, 0.02, boardX, f + SCREEN.top - SCREEN.h, northZ + SCREEN.off, TONE.screen);
  box('middle screen roller', SCREEN.w + 0.15, 0.1, 0.1, boardX, f + SCREEN.top, northZ + SCREEN.off, TONE.grey);
  // The map table: the wooden frame round the map, its top at the map's level, its well's bed under it (set to the
  // relief's foot when the map is laid: roomModules.ts bedUnder, the models' bed), on four legs.
  const tw = 2 * (m.hx + MAP_TABLE.rim), td = 2 * (m.hz + MAP_TABLE.rim), frameH = BED.drop + 0.01;
  for (const [w, d, x, z] of [[tw, MAP_TABLE.rim, m.x, m.z - m.hz - MAP_TABLE.rim / 2], [tw, MAP_TABLE.rim, m.x, m.z + m.hz + MAP_TABLE.rim / 2],
    [MAP_TABLE.rim, td, m.x - m.hx - MAP_TABLE.rim / 2, m.z], [MAP_TABLE.rim, td, m.x + m.hx + MAP_TABLE.rim / 2, m.z]] as const) {
    box('map table frame', w, frameH, d, x, m.y - frameH + 0.01, z);
  }
  box('map table bed', tw, BED.thick, td, m.x, m.y - BED.drop - BED.thick, m.z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box('map table leg', MAP_TABLE.leg, MAP_TABLE.high - BED.drop - BED.thick, MAP_TABLE.leg, m.x + sx * (m.hx), f, m.z + sz * (m.hz));
  // The chairs: the orange one at the table's east end, the green one at the south side; seat and back.
  const chair = (name: string, x: number, z: number, yaw: number) => {
    box(`${name} seat`, 0.48, 0.46, 0.48, x, f, z, TONE.grey, yaw);
    const back = box(`${name} back`, 0.48, 0.5, 0.06, x, f + 0.46, z, TONE.grey, yaw);
    back.position.add(new THREE.Vector3(0, 0, -0.21).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
  };
  chair('orange chair', ORANGE_CHAIR.x(m), m.z + ORANGE_CHAIR.z, -Math.PI / 2);
  chair('green chair', m.x + m.hx - 0.4, m.z + m.hz + 0.65, Math.PI * 0.85);
  // The desk at the table's near right (its north-east corner), the phone and papers on it.
  const deskX = m.x + m.hx - 0.35, deskZ = m.z - m.hz - MAP_TABLE.rim - 0.3;
  box('desk', 0.9, MAP_TABLE.high, 0.6, deskX, f, deskZ);
  box('desk phone', 0.22, 0.09, 0.2, deskX + 0.15, m.y, deskZ + 0.05);
  box('papers', 0.3, 0.01, 0.22, deskX - 0.2, m.y, deskZ, TONE.screen);
  return g;
}

/** The gallery's view, from the raised gallery south-west of the table, looking north-north-east 25° down (the owner,
 * 2026-12-18: the camera orbited left round the table from R5's west-north-west heading, so the one screen, on the north
 * wall, sits in the frame's left third, the east wall closes the frame's right and the four missions on the map fit
 * below): its look down and the camera's turn from south toward east round the point it looks at (negative: toward
 * west), deg, its field of view (vertical: the same frame at 1366 × 768 and 1920 × 1080), deg, its distance from that
 * point, m, and that point's place from the map's middle (x east, z south, m; y over the map). */
const GALLERY = { pitch: 25, yaw: -35, fov: 52, dist: 5.2, at: { x: 1.0, y: 0.4, z: -0.2 } } as const;

/** The gallery's shot of the map of layout `L` on the table at `topY` (the same at every aspect: the fixed camera). */
export function galleryShot(L: ZargesLayout, topY: number): Shot {
  const m = mapPlace(L, topY), p = THREE.MathUtils.degToRad(GALLERY.pitch), yaw = THREE.MathUtils.degToRad(GALLERY.yaw);
  const look = new THREE.Vector3(m.x + GALLERY.at.x, m.y + GALLERY.at.y, m.z + GALLERY.at.z);
  const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p));
  return { pos: look.clone().addScaledVector(back, GALLERY.dist), look, fov: GALLERY.fov };
}
