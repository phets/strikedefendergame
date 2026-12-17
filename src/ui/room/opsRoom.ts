/**
 * The operations room (in the strike video game; the owner's main screen of 2026-12-17: a 1985 operations room seen
 * from a gallery), P0: the room in grey boxes round today's map, behind `?room=ops` (nothing else changes without it).
 *
 * - **The map** stays where the chapter's sand table lies today (TABLE, the case's open lid: zargesLayout), in the
 *   game's own orientation (north is -z); the room is placed round it. The map table's top is the map's level, the
 *   room's floor a table's height under it; its well's bed just under the relief's lowest ground (roomModules.ts `bedUnder`).
 * - **The room** (the mock-up R5 as the gallery sees it: BORDER, the west, at the table's far end, ULSTER, the north,
 *   on the right, EAST QUARTER near): the floor; two walls (west, behind the far end: the two screens'; north, the
 *   frame's right: the plotting board's); the cream steel bays as posts and beams; the whiteboard and its DISPLAY plate
 *   under the left pull-down screen; the middle pull-down screen; the dark perspex plotting board in its frame; a
 *   doorway between the screens and shelving in shadow; the two chairs, the desk phone and papers; the gallery's
 *   railing at the near left. No Zarges case.
 * - **The gallery shot** (`galleryShot`): fixed, from the raised gallery on the east side, a little south, looking
 *   west-north-west about 35° down, the table and both screens whole in the frame. The missions are picked from it and START dives from it (the owner: gallery view only).
 *
 * P4: the shell (the teal carpet, the walls, the dark ceiling), the cream steel bays with their ledges and the map table
 * are 3D Models' (packed/room/ops-room.glb, assets/room/README.md), placed at the map's middle at the map's level;
 * everything else is still a grey box. Without the file (a packed/ older than the game's) the room is all grey boxes.
 * The other props, the three projectors' light and the bounce are P2 to P6 (the build plan).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { textFlag } from '../../render/core/flags';
import type { Shot } from '../table/tableShots';
import type { ZargesLayout } from '../table/zargesLayout';
import { loaded } from '../table/deskModel';
import { roomOf, type RoomLayout } from './roomModules';

/** The room's models (3D Models' P4: the shell, the bays, the map table), packed, if this checkout has them. */
const ROOM_FILE: string | undefined = Object.values(import.meta.glob<string>('../../../packed/room/ops-room.glb', { query: '?url', import: 'default', eager: true }))[0];

/** Whether the page asks for the operations room (`?room=ops`). */
export const isOpsRoom = (): boolean => textFlag('room') === 'ops';

/** The map table: its top's height over the room's floor, its wooden frame's width round the map, its legs' side, m. */
const MAP_TABLE = { high: 0.9, rim: 0.12, leg: 0.1 } as const;
/** The grey-box map table's well bed (only without the room's models): its thickness and its top's drop under the map's
 * level, m. */
const BED = { thick: 0.05, drop: 0.15 } as const;
/** The room round the map, m: the west wall's gap from the map's west edge, the north wall's from its north edge, the
 * walls' height over the floor and thickness, the steel bays' width and their posts' side. */
const ROOM = { west: 2.4, north: 3.0, high: 3.4, wall: 0.12, bay: 2.3, post: 0.09 } as const;
/** A pull-down screen: its width and height, its top's height over the floor, its gap in front of the wall, and the
 * left one's middle south of the map's middle, the middle one's north of it (z), m. */
const SCREEN = { w: 2.3, h: 1.6, top: 3.05, off: 0.35, south: 1.4, north: 2.6 } as const;

/** The grey boxes the room's models (buildOpsRoom) stand for, by name: the floor, the two walls, the bays, the map table. */
const MODELLED = /^(floor|north wall|west wall|bay post|bay beam|map table (frame|bed|leg))$/;

/** The grey-box tones: the room's mid grey, the screens' lighter grey, the perspex's dark, the doorway's black. */
const TONE = { grey: 0x7f7f7f, screen: 0xb4b4b4, perspex: 0x1a1d20, dark: 0x0c0d0e } as const;

/** The map's place in the room's frame (x east, y up, z south), from the case's layout `L` on the table at `topY`: its
 * middle, its half width (x) and half depth (z), its level (y), and the room's floor (y). */
function mapPlace(L: ZargesLayout, topY: number): { x: number; z: number; hx: number; hz: number; y: number; floor: number } {
  const y = topY + L.hingeY;
  return { x: 0, z: L.lidZ, hx: L.innerW / 2, hz: L.innerD / 2, y, floor: y - MAP_TABLE.high };
}

/** The room's layout for 3D Models' modules (roomModules.ts) round the map `m`: the floor's rectangle and the walls'
 * runs (the room on each run's left), the west and north ones (the walls the gallery sees) with their cream steel bays,
 * on the grey boxes' posts (every bay from the north-west corner: the room's south end a whole number of bays south of
 * the north wall). */
function layoutOf(m: ReturnType<typeof mapPlace>): RoomLayout {
  const west = m.x - m.hx - ROOM.west, north = m.z - m.hz - ROOM.north, east = m.x + m.hx + 5;
  const south = north + ROOM.bay * Math.ceil((m.z + m.hz + 5 - north) / ROOM.bay);
  return { floor: m.floor, x0: west, x1: east, z0: north, z1: south, walls: [
    { a: { x: west, z: north }, b: { x: east, z: north }, bays: true },
    { a: { x: west, z: south }, b: { x: west, z: north }, bays: true },
    { a: { x: east, z: north }, b: { x: east, z: south }, bays: false },
    { a: { x: east, z: south }, b: { x: west, z: south }, bays: false },
  ] };
}

/** The room round the map of layout `L` on the table at `topY`: 3D Models' shell, bays and map table laid out
 * (layoutOf, roomModules.ts), the rest in grey boxes; all grey boxes without the file. */
export async function buildOpsRoom(L: ZargesLayout, topY: number): Promise<THREE.Group> {
  if (!ROOM_FILE) return buildOpsBox(L, topY);
  try {
    const m = mapPlace(L, topY), g = buildOpsBox(L, topY, true);
    const room = roomOf(await loaded(ROOM_FILE), layoutOf(m), new THREE.Vector3(m.x, m.y, m.z));
    room.name = 'ops room (models)';
    g.add(room);
    return g;
  } catch (e) {
    console.warn(`the ops room's models did not load, drawn as grey boxes: ${String(e)}`);
    return buildOpsBox(L, topY);
  }
}

/** The room in grey boxes round the map of layout `L` on the table at `topY`; with `isModelled`, only the boxes the
 * room's models (buildOpsRoom) do not yet stand for: no floor, walls, bays or map table. */
function buildOpsBox(L: ZargesLayout, topY: number, isModelled = false): THREE.Group {
  const m = mapPlace(L, topY), g = new THREE.Group(), f = m.floor;
  g.name = 'ops room (grey box)';
  const mats = new Map<number, THREE.MeshStandardNodeMaterial>();
  const mat = (c: number) => mats.get(c) ?? mats.set(c, new THREE.MeshStandardNodeMaterial({ color: c, roughness: 0.85, metalness: 0 })).get(c)!;
  /** A box `w` × `h` × `d` with its foot's middle at (x, y, z), turned `yaw` rad about the vertical. */
  const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, tone: number = TONE.grey, yaw = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(tone));
    b.name = name; b.position.set(x, y + h / 2, z); b.rotation.y = yaw; b.castShadow = b.receiveShadow = true;
    // (A part the room's models stand for is made but left out of the group.)
    if (!(isModelled && MODELLED.test(name))) g.add(b);
    return b;
  };
  // (The gallery looks west-north-west from the east, so the walls seen are the west (the two screens, behind the
  // table's far end) and the north (the plotting board, the frame's right); the east and the south stay open.)
  const westX = m.x - m.hx - ROOM.west, northZ = m.z - m.hz - ROOM.north;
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
  // under it, the pull-down screen hung before it; the middle screen north of the middle.
  const leftZ = m.z + SCREEN.south, midZ = m.z - SCREEN.north, face = Math.PI / 2;
  box('whiteboard', 2.6, 1.3, 0.04, westX + 0.06, f + 1.0, leftZ, TONE.screen, face);
  box('display plate', 0.45, 0.1, 0.03, westX + 0.08, f + 0.82, leftZ - 0.6, TONE.grey, face);
  for (const [name, z] of [['left', leftZ], ['middle', midZ]] as const) {
    box(`${name} screen`, SCREEN.w, SCREEN.h, 0.02, westX + SCREEN.off, f + SCREEN.top - SCREEN.h, z, TONE.screen, face);
    box(`${name} screen roller`, SCREEN.w + 0.15, 0.1, 0.1, westX + SCREEN.off, f + SCREEN.top, z, TONE.grey, face);
  }
  // The shelving in shadow between the two screens, the doorway beyond the middle one in the north wall's corner; the
  // perspex plotting board on the north wall, the frame's right.
  for (let k = 0; k < 4; k++) box('shelf', 0.7, 0.04, 0.4, westX + 0.25, f + 0.4 + k * 0.45, (leftZ + midZ) / 2, TONE.grey, face);
  box('doorway', 1.0, 2.1, 0.04, westX + 1.8, f, northZ + 0.03, TONE.dark);
  const boardX = m.x - 0.2;
  box('plotting board frame', 2.5, 2.1, 0.08, boardX, f + 0.75, northZ + 0.06);
  box('plotting board', 2.3, 1.9, 0.05, boardX, f + 0.85, northZ + 0.12, TONE.perspex);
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
  // The gallery's railing under the camera, in the frame's foot at its left (the camera's left, a little ahead of it),
  // the gallery's deck (unseen) under the camera.
  const shot = galleryShot(L, topY), fwd = shot.look.clone().sub(shot.pos).setY(0).normalize();
  const left = new THREE.Vector3(fwd.z, 0, -fwd.x), deckY = shot.pos.y - 3.2;
  const railA = shot.pos.clone().setY(0).addScaledVector(left, 0.2).addScaledVector(fwd, 0.8), railB = shot.pos.clone().setY(0).addScaledVector(left, 1.6).addScaledVector(fwd, 2.8);
  const railLen = railA.distanceTo(railB), railYaw = Math.atan2(-(railB.z - railA.z), railB.x - railA.x), mid = railA.clone().add(railB).multiplyScalar(0.5);
  box('gallery rail', railLen, 0.05, 0.05, mid.x, deckY + 1.0, mid.z, TONE.grey, railYaw);
  box('gallery rail', railLen, 0.04, 0.04, mid.x, deckY + 0.5, mid.z, TONE.grey, railYaw);
  for (let k = 0; k <= 4; k++) { const q = railA.clone().lerp(railB, k / 4); box('gallery post', 0.05, 1.05, 0.05, q.x, deckY, q.z); }
  return g;
}

/** The gallery's view, about 35° down from the raised gallery on the table's east side, a little south, looking
 * west-north-west (the mock-up R5): its look down and the camera's turn from south toward east round the point it looks
 * at, deg, its field of view (vertical: the same frame at 1366 × 768 and 1920 × 1080), deg, its distance from that
 * point, m, and that point's place from the map's middle (x east, z south, m; y over the map). */
const GALLERY = { pitch: 35, yaw: 62, fov: 52, dist: 5.3, at: { x: -0.8, y: 0.55, z: -0.5 } } as const;

/** The gallery's shot of the map of layout `L` on the table at `topY` (the same at every aspect: the fixed camera). */
export function galleryShot(L: ZargesLayout, topY: number): Shot {
  const m = mapPlace(L, topY), p = THREE.MathUtils.degToRad(GALLERY.pitch), yaw = THREE.MathUtils.degToRad(GALLERY.yaw);
  const look = new THREE.Vector3(m.x + GALLERY.at.x, m.y + GALLERY.at.y, m.z + GALLERY.at.z);
  const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p));
  return { pos: look.clone().addScaledVector(back, GALLERY.dist), look, fov: GALLERY.fov };
}
