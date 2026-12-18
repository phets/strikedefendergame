/**
 * The operations room (in the strike video game; the owner's main screen of 2026-12-17: a 1985 operations room seen
 * from a gallery), P0: the room in grey boxes round today's map, behind `?room=ops` (nothing else changes without it).
 *
 * - **The map** stays where the chapter's sand table lies today (TABLE, the case's open lid: zargesLayout); the room is
 *   placed round it. Its table is turned a quarter clockwise in the room (src/ui/table/mapTurn.ts: room.ts turns the
 *   table built here, unturned, about the map's middle), so the room is laid round the turned footprint (`footOf`: the
 *   long side north-south). The map table's top is the map's level, the room's floor a table's height under it; its
 *   well's bed just under the relief's lowest ground (roomModules.ts `bedUnder`).
 * - **The room** (the owner's York round of 2026-12-18; the photo of the York operations room in the lead's notes,
 *   planning-room/york/): the floor; two walls, north (ahead and to the left) and east (the frame's right); the cream
 *   steel bays as posts and beams. On the north wall the see-through plotting map, backlit and glowing (1985 Germany:
 *   assets/room/tools/paint_york_map.py), centred on the table's north side, a cream keypad phone on its mullion, another
 *   on the wall west of it and a doorway beyond. On the east wall the one pull-down screen, large, in the bay facing the
 *   table (`middle` in the code: the ESC list at rest, its sheets, UNITS, the briefings), and in the bay south of it two
 *   low wooden cabinets with clipboards above them; the north-east bay plain. Fluorescent troughs hang from the
 *   ceiling. The desk with its phone and papers north of the table, clear of its north end, the orange chair at its
 *   south end, the green one at its west side. The west and
 *   south stay open, behind the gallery. No gallery railing and no Zarges case.
 * - **The gallery shot** (`galleryShot`): fixed, from the raised gallery west of the table, about level with its south
 *   end, looking north-east down on it: the north wall's map on the left, the east wall's screen on the right. The
 *   missions are picked from it and START dives from it (the owner: gallery view only).
 *
 * P4: the shell (the teal carpet, the walls, the dark ceiling), the cream steel bays with their ledges and the map table
 * are 3D Models' (packed/room/ops-room.glb, assets/room/README.md), placed at the map's middle at the map's level;
 * P5: the props (packed/room/ops-props.glb: roomProps.ts) at the grey boxes' spots (propSpots), the doorway alone still a
 * grey box. Without the files (a packed/ older than the game's) the room is grey boxes. The light (the troughs, the
 * map's glow, the screen's and the table's projectors, and their bounce) is baked: roomLightmap.ts, roomLights.ts.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { textFlag } from '../../render/core/flags';
import type { Shot } from '../table/tableShots';
import type { ZargesLayout } from '../table/zargesLayout';
import { loaded } from '../table/deskModel';
import { OPS_MAP_TURN } from '../table/mapTurn';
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
/** The room round the turned table, m: the east wall's gap from the map's east edge (room enough before the big screen),
 * the north wall's from its north edge (the desk between), the grey walls' height over the floor and thickness, the
 * ceiling's height (the models' walls: assets/room/README.md), the steel bays' width and their posts' side. */
const ROOM = { east: 1.4, north: 1.5, high: 3.4, wall: 0.12, ceiling: 5.6, bay: 2.3, post: 0.09 } as const;
/** The pull-down screen on the east wall: its width and height (the props' roller_screen_fabric: a bay's width, the
 * picture's 4:3 inside it), its top's height over the floor and its gap in front of the wall, m. */
const SCREEN = { w: 2.2, h: 1.9, top: 3.4, off: 0.35 } as const;
/** The see-through plotting map on the north wall (the props' york_board): its width and height, its foot over the
 * floor, its frame's depth (the mullion's phone on its face), m. */
const BOARD = { w: 4.1, h: 2.56, foot: 0.45, depth: 0.1 } as const;
/** The north wall west of the map: the wall phone's middle and the doorway's, from the map's west edge, m. */
const WEST_OF_BOARD = { phone: 0.35, doorway: 1.3 } as const;
/** The cabinets with their clipboards in the east wall's bay south of the screen's: how many, each one's width, the clipboards' foot over the
 * floor, m. */
const CABINETS = { count: 2, w: 0.9, clipboards: 1.1 } as const;
/** The desk's middle from the turned table's north rim, m: its half depth and 10 cm clear of the rim. */
const DESK_CLEAR = 0.4;
/** The fluorescent troughs hung from the ceiling (the props' rods: their covers 4.2 m up, over the gallery's view of the
 * screen and the map), each its middle from the map's middle (x east, z south, m) and its turn (0: its length
 * east-west): two over the table, one over the cabinets. */
const TROUGHS: readonly { x: number; z: number; yaw: number }[] = [{ x: 0, z: -0.8, yaw: 0 }, { x: 0, z: 0.8, yaw: 0 }, { x: 1.2, z: 2.8, yaw: 0 }];

/** The places along the walls round the turned table `t` (footOf), m: the east wall's face (x), the north wall's (z),
 * the screen's middle (z: the middle of the east wall's bay the table's middle faces), and the cabinets' run's (z: the
 * middle of the bay south of it). */
function wallPlaces(t: MapPlace): { eastX: number; northZ: number; screenZ: number; cabinetZ: number } {
  const eastX = t.x + t.hx + ROOM.east, northZ = t.z - t.hz - ROOM.north;
  const screenZ = northZ + ROOM.bay * (Math.floor((t.z - northZ) / ROOM.bay) + 0.5);
  return { eastX, northZ, screenZ, cabinetZ: screenZ + ROOM.bay };
}

/** The grey boxes the room's models (buildOpsRoom) stand for, by name: the floor, the two walls, the bays, the map table. */
const MODELLED = /^(floor|north wall|east wall|bay post|bay beam|map table (frame|bed|leg))$/;

/** The grey boxes the room's props (P5, ops-props.glb) stand for, by name; the doorway stays one. */
const PROPPED = /^(middle screen( roller)?|cabinet|york board( map)?|trough|(orange|green) chair (seat|back)|desk( phone)?|papers)$/;

/** The grey-box tones: the room's mid grey, the screens' lighter grey, the map's dark blue, the doorway's black, the
 * troughs' white. */
const TONE = { grey: 0x7f7f7f, screen: 0xb4b4b4, perspex: 0x18284a, dark: 0x0c0d0e, lamp: 0xeeeeee } as const;

/** The map's place in the room's frame: its middle (x, z), half width and depth, level and the floor's height, m. */
interface MapPlace { x: number; z: number; hx: number; hz: number; y: number; floor: number }

/** The map's place in the room's frame (x east, y up, z south), from the case's layout `L` on the table at `topY`: its
 * middle, its half width (x) and half depth (z) as the case's lid holds it (unturned), its level (y), and the room's
 * floor (y). */
function mapPlace(L: ZargesLayout, topY: number): MapPlace {
  const y = topY + L.hingeY;
  return { x: 0, z: L.lidZ, hx: L.innerW / 2, hz: L.innerD / 2, y, floor: y - MAP_TABLE.high };
}

/** The map `m`'s footprint in the room once its table is turned (OPS_MAP_TURN): a quarter turn swaps its half width and
 * depth about its middle. */
function footOf(m: MapPlace): MapPlace {
  return Math.abs(Math.sin(OPS_MAP_TURN)) > 0.5 ? { ...m, hx: m.hz, hz: m.hx } : m;
}

/** The room's layout for 3D Models' modules (roomModules.ts) round the turned table `t`: the floor's rectangle and the
 * walls' runs (the room on each run's left), the north and east ones (the walls the gallery sees) with their cream steel
 * bays (every bay from the north-east corner: the room's west end a whole number of bays west of the east wall, its
 * south end of bays south of the north wall); the west and south ones far off, behind the gallery. */
function layoutOf(t: MapPlace): RoomLayout {
  const east = t.x + t.hx + ROOM.east, north = t.z - t.hz - ROOM.north;
  const west = east - ROOM.bay * Math.ceil((east - (t.x - t.hx - 6)) / ROOM.bay);
  const south = north + ROOM.bay * Math.ceil((t.z + t.hz + 5 - north) / ROOM.bay);
  return { floor: t.floor, x0: west, x1: east, z0: north, z1: south, walls: [
    { a: { x: west, z: north }, b: { x: east, z: north }, bays: true },
    { a: { x: west, z: south }, b: { x: west, z: north }, bays: false },
    { a: { x: east, z: north }, b: { x: east, z: south }, bays: true },
    { a: { x: east, z: south }, b: { x: west, z: south }, bays: false },
  ] };
}

/** The props' places off the walls, m: the roller screen's axis, a wall prop's back (on the wall's face), the cabinets'
 * and the map's backs (in front of the steel posts), the desk's top. */
const PROP_OFF = { roller: 0.25, wall: 0.02, cabinet: 0.13, board: 0.14, deskTop: 0.75 } as const;

/** The spots of the room's props round the map `m` (unturned: the room is laid round its turned footprint; the same
 * places as the grey boxes: buildOpsBox), each prop's front (glTF +Z) turned into the room. */
export function propSpots(m: MapPlace): PropSpot[] {
  const t = footOf(m), f = t.floor, { eastX, northZ, screenZ, cabinetZ } = wallPlaces(t), east = Math.PI / 2;
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const out: PropSpot[] = [];
  // The pull-down screen (down: its fabric's foot SCREEN.h under the axis) on the east wall facing the table, in the
  // bay the table's middle faces.
  const axis = v(eastX - PROP_OFF.roller, f + SCREEN.top + 0.05, screenZ);
  out.push({ prop: 'roller_screen', at: axis, yaw: -east },
    { prop: 'roller_screen_fabric', at: axis.clone(), yaw: -east, keep: 'ops room middle screen fabric' },
    { prop: 'roller_screen_bar', at: axis.clone().setY(axis.y - SCREEN.h), yaw: -east, keep: 'ops room middle screen slat' });
  // The bay south of the screen's: the cabinets and their clipboards, facing west. The north wall: the see-through map (its
  // frame a mesh of its own: its own region of the lightmap; its perspex drawn lit from behind), a phone on its
  // mullion, the wall phone west of it. (The still props' order: each one's cell of the lightmap's grid, roomProps.ts,
  // is its place in this list; a change in it needs the bounce baked again.)
  for (let k = 0; k < CABINETS.count; k++) {
    const z = cabinetZ + (k - (CABINETS.count - 1) / 2) * CABINETS.w;
    out.push({ prop: 'cabinet', at: v(eastX - PROP_OFF.cabinet, f, z), yaw: -east },
      { prop: 'clipboards', at: v(eastX - PROP_OFF.wall, f + CABINETS.clipboards, z), yaw: -east });
  }
  const boardAt = v(t.x, f + BOARD.foot, northZ + PROP_OFF.board);
  out.push({ prop: 'york_board', at: boardAt, yaw: 0, keep: 'ops room york board' },
    { prop: 'york_board_map', at: boardAt.clone(), yaw: 0, keep: 'ops room york board map' },
    { prop: 'wall_phone', at: v(t.x, f + BOARD.foot + 1.25, northZ + PROP_OFF.board + BOARD.depth), yaw: 0 },
    { prop: 'wall_phone', at: v(t.x - BOARD.w / 2 - WEST_OF_BOARD.phone, f + 1.5, northZ + PROP_OFF.wall), yaw: 0 });
  // The troughs, hung from the ceiling (their diffusers lit: meshes of their own).
  TROUGHS.forEach((tr, k) => {
    const at = v(t.x + tr.x, f + ROOM.ceiling, t.z + tr.z);
    out.push({ prop: 'fluorescent_trough', at, yaw: tr.yaw }, { prop: 'fluorescent_trough_diffuser', at: at.clone(), yaw: tr.yaw, keep: `ops room trough diffuser ${k}` });
  });
  // The chairs: the orange one at the table's south end, the green one at its west side; the desk north of the table
  // by its north-east corner, the phone and papers on it, a bin beside it.
  out.push({ prop: 'chair_orange', at: v(t.x, f, t.z + t.hz + 0.75), yaw: Math.PI },
    { prop: 'chair_green', at: v(t.x - t.hx - 0.6, f, t.z - 0.6), yaw: east });
  const deskX = t.x + t.hx - 0.35, deskZ = t.z - t.hz - MAP_TABLE.rim - DESK_CLEAR, top = f + PROP_OFF.deskTop;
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
    const room = roomOf(shell, layoutOf(footOf(m)), new THREE.Vector3(m.x, m.y, m.z));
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
  const m = mapPlace(L, topY), t = footOf(m), g = new THREE.Group(), f = m.floor;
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
  // (The gallery looks north-east from the west, so the walls seen are the north (the map, ahead and to the left) and
  // the east (the screen and the cabinets, the frame's right); the west and the south stay open.)
  const { eastX, northZ, screenZ, cabinetZ } = wallPlaces(t);
  const westX = t.x - t.hx - 6, southZ = t.z + t.hz + 5;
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
  // The see-through map on the north wall, the doorway west of it; the screen and the cabinets on the east wall; the
  // troughs.
  box('york board', BOARD.w, BOARD.h, 0.08, t.x, f + BOARD.foot, northZ + 0.06);
  box('york board map', BOARD.w - 0.16, BOARD.h - 0.16, 0.02, t.x, f + BOARD.foot + 0.08, northZ + 0.11, TONE.perspex);
  box('doorway', 1.0, 2.1, 0.04, t.x - BOARD.w / 2 - WEST_OF_BOARD.doorway, f, northZ + 0.03, TONE.dark);
  box('middle screen', SCREEN.w, SCREEN.h, 0.02, eastX - SCREEN.off, f + SCREEN.top - SCREEN.h, screenZ, TONE.screen, Math.PI / 2);
  box('middle screen roller', SCREEN.w + 0.15, 0.1, 0.1, eastX - SCREEN.off, f + SCREEN.top, screenZ, TONE.grey, Math.PI / 2);
  box('cabinet', 0.5, 0.8, CABINETS.w * CABINETS.count, eastX - 0.25, f, cabinetZ);
  for (const tr of TROUGHS) box('trough', 1.5, 0.12, 0.3, t.x + tr.x, f + ROOM.ceiling - 1.42, t.z + tr.z, TONE.lamp, tr.yaw);
  // The map table: the wooden frame round the map, its top at the map's level, its well's bed under it (set to the
  // relief's foot when the map is laid: roomModules.ts bedUnder, the models' bed), on four legs; built unturned, as the
  // case's lid holds the map (room.ts turns it with the map).
  const tw = 2 * (m.hx + MAP_TABLE.rim), td = 2 * (m.hz + MAP_TABLE.rim), frameH = BED.drop + 0.01;
  for (const [w, d, x, z] of [[tw, MAP_TABLE.rim, m.x, m.z - m.hz - MAP_TABLE.rim / 2], [tw, MAP_TABLE.rim, m.x, m.z + m.hz + MAP_TABLE.rim / 2],
    [MAP_TABLE.rim, td, m.x - m.hx - MAP_TABLE.rim / 2, m.z], [MAP_TABLE.rim, td, m.x + m.hx + MAP_TABLE.rim / 2, m.z]] as const) {
    box('map table frame', w, frameH, d, x, m.y - frameH + 0.01, z);
  }
  box('map table bed', tw, BED.thick, td, m.x, m.y - BED.drop - BED.thick, m.z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box('map table leg', MAP_TABLE.leg, MAP_TABLE.high - BED.drop - BED.thick, MAP_TABLE.leg, m.x + sx * (m.hx), f, m.z + sz * (m.hz));
  // The chairs: the orange one at the table's south end, the green one at its west side; seat and back.
  const chair = (name: string, x: number, z: number, yaw: number) => {
    box(`${name} seat`, 0.48, 0.46, 0.48, x, f, z, TONE.grey, yaw);
    const back = box(`${name} back`, 0.48, 0.5, 0.06, x, f + 0.46, z, TONE.grey, yaw);
    back.position.add(new THREE.Vector3(0, 0, -0.21).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
  };
  chair('orange chair', t.x, t.z + t.hz + 0.75, Math.PI);
  chair('green chair', t.x - t.hx - 0.6, t.z - 0.6, Math.PI / 2);
  // The desk north of the table by its north-east corner, the phone and papers on it.
  const deskX = t.x + t.hx - 0.35, deskZ = t.z - t.hz - MAP_TABLE.rim - DESK_CLEAR;
  box('desk', 0.9, MAP_TABLE.high, 0.6, deskX, f, deskZ);
  box('desk phone', 0.22, 0.09, 0.2, deskX + 0.15, m.y, deskZ + 0.05);
  box('papers', 0.3, 0.01, 0.22, deskX - 0.2, m.y, deskZ, TONE.screen);
  return g;
}

/** The gallery's view, from the raised gallery west of the table, about level with its south end, looking north-east
 * down on it (the owner's York round, 2026-12-18: the north wall's map on the left, the east wall's screen on the
 * right): its look down and the camera's turn from south toward east round the point it looks at (negative: toward
 * west), deg, its field of view (vertical: the same frame at 1366 × 768 and 1920 × 1080), deg, its distance from that
 * point, m, and that point's place from the map's middle (x east, z south, m; y over the map). */
const GALLERY = { pitch: 30, yaw: -75, fov: 52, dist: 6.8, at: { x: 1.0, y: 0.5, z: -0.2 } } as const;

/** The gallery's shot of the map of layout `L` on the table at `topY` (the same at every aspect: the fixed camera). */
export function galleryShot(L: ZargesLayout, topY: number): Shot {
  const m = mapPlace(L, topY), p = THREE.MathUtils.degToRad(GALLERY.pitch), yaw = THREE.MathUtils.degToRad(GALLERY.yaw);
  const look = new THREE.Vector3(m.x + GALLERY.at.x, m.y + GALLERY.at.y, m.z + GALLERY.at.z);
  const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p));
  return { pos: look.clone().addScaledVector(back, GALLERY.dist), look, fov: GALLERY.fov };
}
