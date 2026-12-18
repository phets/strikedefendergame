/**
 * The operations room (in the strike video game; the owner's main screen of 2026-12-17: a 1985 operations room seen
 * from a gallery), P0: the room in grey boxes round today's map, behind `?room=ops` (nothing else changes without it).
 *
 * - **The map** stays where the chapter's sand table lies today (TABLE, the case's open lid: zargesLayout), in the
 *   game's own orientation (north is -z); the room is placed round it. The map table's top is the map's level, the
 *   room's floor a table's height under it; its well's bed just under the relief's lowest ground (roomModules.ts `bedUnder`).
 * - **The room** (the mock-up R5 as the gallery sees it: BORDER, the west, at the table's far end, ULSTER, the north,
 *   on the right, EAST QUARTER near): the floor; two walls (west, behind the far end: the left screen's; north, the
 *   frame's right: the plotting board's and the second screen's); the cream steel bays as posts and beams; the
 *   whiteboard and its DISPLAY plate under the left pull-down screen; the dark perspex plotting board in its frame, the
 *   second pull-down screen (`middle` in the code: the sheets, UNITS, the briefings) hung in front of it, centred on it,
 *   and its DISPLAY T plate under the board (the owner, 2026-12-18: the second screen on the right wall); both screens
 *   close to the north-west corner, framing it, and the walls near the table (the owner, 2026-12-18); a doorway in the
 *   north wall east of the board and shelving in shadow south of the left screen; the two chairs, the desk phone and papers. No gallery railing in
 *   the frame (the owner, 2026-12-18) and no Zarges case.
 * - **The gallery shot** (`galleryShot`): fixed, from the raised gallery on the east side, a little south, looking
 *   west-north-west into the corner about 25° down, the table and both screens whole in the frame. The missions are picked from it and START dives from it (the owner: gallery view only).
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
/** The room round the map, m: the west wall's gap from the map's west edge, the north wall's from its north edge (the
 * owner, 2026-12-18: the table nearer the room's north-west corner, the chair and the desk still clear of the walls),
 * the walls' height over the floor and thickness, the steel bays' width and their posts' side. */
const ROOM = { west: 1.3, north: 1.5, high: 3.4, wall: 0.12, bay: 2.3, post: 0.09 } as const;
/** A pull-down screen: its width and height, its top's height over the floor, its gap in front of the wall, and its
 * near edge's distance from the other wall's face (the owner, 2026-12-18: both screens close to the north-west corner,
 * framing it, the corner post and a gap between them), m. */
const SCREEN = { w: 2.3, h: 1.6, top: 3.05, off: 0.35, corner: 0.45 } as const;
/** The perspex plotting board on the north wall (the second screen hung centred on it): its foot over the floor, m. */
const BOARD = { foot: 0.75 } as const;
/** The north wall's doorway's middle and the wall phone's, east of the plotting board's middle, m. */
const NORTH_EAST_OF_BOARD = { doorway: 3.3, phone: 1.75 } as const;

/** The places along the walls round the map `m`, m: the west wall's face (x), the north wall's (z), the left screen's
 * middle (z, on the west wall: the whiteboard's and its plate's), the plotting board's (x, on the north wall: the second
 * screen's and DISPLAY T's), the shelving's (z, south of the whiteboard). */
function wallPlaces(m: MapPlace): { westX: number; northZ: number; leftZ: number; boardX: number; shelfZ: number } {
  const westX = m.x - m.hx - ROOM.west, northZ = m.z - m.hz - ROOM.north, fromCorner = SCREEN.corner + SCREEN.w / 2;
  const leftZ = northZ + fromCorner;
  return { westX, northZ, leftZ, boardX: westX + fromCorner, shelfZ: leftZ + 1.75 };
}

/** The grey boxes the room's models (buildOpsRoom) stand for, by name: the floor, the two walls, the bays, the map table. */
const MODELLED = /^(floor|north wall|west wall|bay post|bay beam|map table (frame|bed|leg))$/;

/** The grey boxes the room's props (P5, ops-props.glb) stand for, by name; the doorway stays one. */
const PROPPED = /^(whiteboard|display plate|(left|middle) screen( roller)?|shelf|plotting board( frame)?|(orange|green) chair (seat|back)|desk( phone)?|papers)$/;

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
 * runs (the room on each run's left), the west and north ones (the walls the gallery sees) with their cream steel bays,
 * on the grey boxes' posts (every bay from the north-west corner: the room's south end a whole number of bays south of
 * the north wall). */
function layoutOf(m: MapPlace): RoomLayout {
  const west = m.x - m.hx - ROOM.west, north = m.z - m.hz - ROOM.north, east = m.x + m.hx + 5;
  const south = north + ROOM.bay * Math.ceil((m.z + m.hz + 5 - north) / ROOM.bay);
  return { floor: m.floor, x0: west, x1: east, z0: north, z1: south, walls: [
    { a: { x: west, z: north }, b: { x: east, z: north }, bays: true },
    { a: { x: west, z: south }, b: { x: west, z: north }, bays: true },
    { a: { x: east, z: north }, b: { x: east, z: south }, bays: false },
    { a: { x: east, z: south }, b: { x: west, z: south }, bays: false },
  ] };
}

/** The props' places off the walls, m: the roller screens' axis, the whiteboard's and the plotting board's backs (in
 * front of the steel posts), the shelving's back, a wall prop's back (on the wall's face), the desk's top. */
const PROP_OFF = { roller: 0.25, board: 0.14, shelving: 0.13, wall: 0.02, deskTop: 0.75 } as const;

/** The spots of the room's props round the map `m` (the same places as the grey boxes:
 * buildOpsBox), each prop's front (glTF +Z) turned into the room. */
export function propSpots(m: MapPlace): PropSpot[] {
  const f = m.floor, { westX, northZ, leftZ, boardX, shelfZ } = wallPlaces(m), east = Math.PI / 2;
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const out: PropSpot[] = [];
  // The two pull-down screens (down: their fabric's foot SCREEN.h under the axis): the left one on the west wall, the
  // second on the north wall in front of the plotting board, centred on it (its case over the board's top, its fabric
  // clear of the perspex).
  for (const [name, axis, yaw] of [['left', v(westX + PROP_OFF.roller, f + SCREEN.top + 0.05, leftZ), east], ['middle', v(boardX, f + SCREEN.top + 0.05, northZ + PROP_OFF.roller), 0]] as const) {
    out.push({ prop: 'roller_screen', at: axis, yaw },
      { prop: 'roller_screen_fabric', at: axis.clone(), yaw, keep: `ops room ${name} screen fabric` },
      { prop: 'roller_screen_bar', at: axis.clone().setY(axis.y - SCREEN.h), yaw, keep: `ops room ${name} screen slat` });
  }
  // The west wall: the whiteboard and its DISPLAY E plate behind the left screen, the shelving south of it; DISPLAY T
  // on the north wall under the plotting board, the second screen's. (The still props' order: each one's cell of the
  // lightmap's grid, roomProps.ts, is its place in this list; a change in it needs the bounce baked again.)
  out.push({ prop: 'whiteboard', at: v(westX + PROP_OFF.board, f + 1.0, leftZ), yaw: east },
    { prop: 'whiteboard_face', at: v(westX + PROP_OFF.board, f + 1.0, leftZ), yaw: east, keep: 'ops room whiteboard face' },
    { prop: 'display_plate_e', at: v(westX + PROP_OFF.board, f + 0.9, leftZ - 0.6), yaw: east },
    { prop: 'display_plate_t', at: v(boardX + 0.9, f + BOARD.foot - 0.2, northZ + PROP_OFF.wall), yaw: 0 },
    { prop: 'shelving', at: v(westX + PROP_OFF.shelving, f, shelfZ), yaw: east },
    { prop: 'bin', at: v(westX + 0.3, f, shelfZ + 0.6), yaw: 0 });
  // The north wall: the perspex plotting board behind the second screen (a mesh of its own: its own region of the
  // lightmap, so its frame's thin faces get texels enough), the wall phone between the board and the doorway.
  out.push({ prop: 'plotting_board', at: v(boardX, f + BOARD.foot, northZ + PROP_OFF.board), yaw: 0, keep: 'ops room plotting board' },
    { prop: 'wall_phone', at: v(boardX + NORTH_EAST_OF_BOARD.phone, f + 1.5, northZ + PROP_OFF.wall), yaw: 0 });
  // The chairs: the orange one at the table's far (west) end, the green one at the near left; the desk at the table's
  // near right (its north-east corner), the phone and papers on it, a bin beside it.
  out.push({ prop: 'chair_orange', at: v(m.x - m.hx - 0.75, f, m.z - 0.35), yaw: east },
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
  // (The gallery looks west-north-west from the east, so the walls seen are the west (the two screens, behind the
  // table's far end) and the north (the plotting board, the frame's right); the east and the south stay open.)
  const { westX, northZ, leftZ, boardX, shelfZ } = wallPlaces(m);
  const eastX = m.x + m.hx + 5, southZ = m.z + m.hz + 5;
  // The floor (the carpet) and the two walls.
  box('floor', eastX - westX + 4, 0.02, southZ - northZ + 4, (westX + eastX) / 2, f - 0.02, (northZ + southZ) / 2);
  box('west wall', ROOM.wall, ROOM.high, southZ - northZ, westX - ROOM.wall / 2, f, (northZ + southZ) / 2);
  box('north wall', eastX - westX, ROOM.high, ROOM.wall, (westX + eastX) / 2, f, northZ - ROOM.wall / 2);
  // The cream steel bays: posts every bay along both walls, a beam along their tops.
  const inX = westX + ROOM.post / 2 + 0.02, inZ = northZ + ROOM.post / 2 + 0.02;
  for (let z = northZ; z <= southZ; z += ROOM.bay) box('bay post', ROOM.post, ROOM.high, ROOM.post, inX, f, z);
  for (let x = westX; x <= eastX; x += ROOM.bay) box('bay post', ROOM.post, ROOM.high, ROOM.post, x, f, inZ);
  box('bay beam', ROOM.post, ROOM.post * 1.5, southZ - northZ, inX, f + ROOM.high - 0.4, (northZ + southZ) / 2);
  box('bay beam', eastX - westX, ROOM.post * 1.5, ROOM.post, (westX + eastX) / 2, f + ROOM.high - 0.4, inZ);
  // The left screen (the gallery's left: south of the middle): the whiteboard on the west wall, its DISPLAY plate
  // under it, the pull-down screen hung before it.
  const face = Math.PI / 2;
  box('whiteboard', 2.6, 1.3, 0.04, westX + 0.06, f + 1.0, leftZ, TONE.screen, face);
  box('display plate', 0.45, 0.1, 0.03, westX + 0.08, f + 0.82, leftZ - 0.6, TONE.grey, face);
  box('left screen', SCREEN.w, SCREEN.h, 0.02, westX + SCREEN.off, f + SCREEN.top - SCREEN.h, leftZ, TONE.screen, face);
  box('left screen roller', SCREEN.w + 0.15, 0.1, 0.1, westX + SCREEN.off, f + SCREEN.top, leftZ, TONE.grey, face);
  // The shelving in shadow south of the left screen, the doorway east of the plotting board; the perspex plotting
  // board on the north wall, the frame's right, the second screen hung in front of it.
  for (let k = 0; k < 4; k++) box('shelf', 0.7, 0.04, 0.4, westX + 0.25, f + 0.4 + k * 0.45, shelfZ, TONE.grey, face);
  box('doorway', 1.0, 2.1, 0.04, boardX + NORTH_EAST_OF_BOARD.doorway, f, northZ + 0.03, TONE.dark);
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
  // The chairs: the orange one at the table's far (west) end, the green one at the near left (the south side); seat
  // and back.
  const chair = (name: string, x: number, z: number, yaw: number) => {
    box(`${name} seat`, 0.48, 0.46, 0.48, x, f, z, TONE.grey, yaw);
    const back = box(`${name} back`, 0.48, 0.5, 0.06, x, f + 0.46, z, TONE.grey, yaw);
    back.position.add(new THREE.Vector3(0, 0, -0.21).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
  };
  chair('orange chair', m.x - m.hx - 0.75, m.z - 0.35, Math.PI / 2);
  chair('green chair', m.x + m.hx - 0.4, m.z + m.hz + 0.65, Math.PI * 0.85);
  // The desk at the table's near right (its north-east corner), the phone and papers on it.
  const deskX = m.x + m.hx - 0.35, deskZ = m.z - m.hz - MAP_TABLE.rim - 0.3;
  box('desk', 0.9, MAP_TABLE.high, 0.6, deskX, f, deskZ);
  box('desk phone', 0.22, 0.09, 0.2, deskX + 0.15, m.y, deskZ + 0.05);
  box('papers', 0.3, 0.01, 0.22, deskX - 0.2, m.y, deskZ, TONE.screen);
  return g;
}

/** The gallery's view, from the raised gallery on the table's east side, a little south, looking west-north-west into
 * the north-west corner (the mock-up R5's heading), 25° down (the owner, 2026-12-18: the screens, the table and the
 * camera nearer the corner; less steep than R5's 35°, so the screens above the corner and the four missions on the map
 * below fit the frame with the camera brought in): its look down and the camera's turn from south toward east round
 * the point it looks at, deg, its field of view (vertical: the same frame at 1366 × 768 and 1920 × 1080), deg, its
 * distance from that point, m, and that point's place from the map's middle (x east, z south, m; y over the map). */
const GALLERY = { pitch: 25, yaw: 62, fov: 52, dist: 3.5, at: { x: 0.38, y: 0.75, z: -0.41 } } as const;

/** The gallery's shot of the map of layout `L` on the table at `topY` (the same at every aspect: the fixed camera). */
export function galleryShot(L: ZargesLayout, topY: number): Shot {
  const m = mapPlace(L, topY), p = THREE.MathUtils.degToRad(GALLERY.pitch), yaw = THREE.MathUtils.degToRad(GALLERY.yaw);
  const look = new THREE.Vector3(m.x + GALLERY.at.x, m.y + GALLERY.at.y, m.z + GALLERY.at.z);
  const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p));
  return { pos: look.clone().addScaledVector(back, GALLERY.dist), look, fov: GALLERY.fov };
}
