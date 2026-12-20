/**
 * The operations room (in the strike video game; the owner's main screen of 2026-12-17: a 1985 operations room seen
 * from a gallery), P0: the room in grey boxes round today's map. Since the owner's word of 2026-12-20 ("the main screen
 * room can go into main and become the game's main screen") it is the game's main screen with no flag; `?room=table`
 * brings back the old sand table in its Zarges case (mainRoom.ts).
 *
 * - **The map** stays where the chapter's sand table lies today (TABLE, the case's open lid: zargesLayout); the room is
 *   placed round it. Its table is turned a quarter clockwise in the room (src/ui/table/mapTurn.ts: room.ts turns the
 *   table built here, unturned, about the map's middle), so the room is laid round the turned footprint (`footOf`: the
 *   long side north-south). The map table's top is the map's level, the room's floor a table's height under it; its
 *   well's bed just under the relief's lowest ground (roomModules.ts `bedUnder`).
 * - **The room** (the owner's York round of 2026-12-18; the photo of the York operations room in the lead's notes,
 *   planning-room/york/): the floor; two walls, north (ahead and to the left) and east (the frame's right); the cream
 *   steel bays as posts and beams. On the north wall the see-through plotting map, backlit and glowing (1985 Germany:
 *   assets/room/tools/paint_york_map.py), centred on the table's north side, a cream keypad phone on its right-hand stile (one pane, no mullion: the owner, 2026-12-18), another
 *   on the wall west of it and a doorway beyond. On the east wall the one pull-down screen, large, in the bay facing the
 *   table (`middle` in the code: the ESC list at rest, its sheets, UNITS, the briefings), and in the bay south of it two
 *   low wooden cabinets with clipboards above them; the north-east bay plain. Fluorescent troughs hang from the
 *   ceiling. The York map table (cream steel, its relief standing on its flat top) with the phone and the papers on its
 *   phone panel past the map's near end; the desk, a small side table, north of the table, clear of its north end, the orange chair at its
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
 * map's glow, the screen's and the table's projectors, and their bounce) is baked: roomLightmap.ts, roomLights.ts; in
 * the live mode (`&live=1`) real-time, roomLiveLights.ts.
 *
 * **Every place is data** (the owner, 2026-12-18): the walls, the screen, the map, the phones, the doorway, the
 * cabinets, the troughs, the desk, the chairs and the gallery's camera come from opsLayout.json (opsLayout.ts), the one
 * place a layout is changed (docs/roles/rendering.md, "The ops room live").
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { textFlag } from '../../render/core/flags';
import type { Shot } from '../table/tableShots';
import type { ZargesLayout } from '../table/zargesLayout';
import { loaded } from '../table/deskModel';
import { OPS_MAP_TURN } from '../table/mapTurn';
import { roomOf, TABLE_TOP, type RoomLayout } from './roomModules';
import { propsOf, type PropSpot } from './roomProps';
import { opsLayout, type OpsLayout, type OpsWall } from './opsLayout';
import { roomAsked } from './mainRoom';

/** The room's models (3D Models' P4: the shell, the bays, the map table), packed, if this checkout has them. */
const ROOM_FILE: string | undefined = Object.values(import.meta.glob<string>('../../../packed/room/ops-room.glb', { query: '?url', import: 'default', eager: true }))[0];

/** The room's props (3D Models' P5: the screens, the boards, the chairs, the desk, the phones...), packed. */
const PROPS_FILE: string | undefined = Object.values(import.meta.glob<string>('../../../packed/room/ops-props.glb', { query: '?url', import: 'default', eager: true }))[0];

/** Whether the main screen is the operations room (the default; not with `?room=table`). */
export const isOpsRoom = (): boolean => roomAsked(textFlag('room')) === 'ops';

/** The ops room's group's name in the scene (buildOpsRoom's: the models and the grey boxes left). */
export const OPS_ROOM = 'ops room (grey box)';

/** The map table: its top's height over the room's floor, its wooden frame's width round the map, its legs' side, m. */
const MAP_TABLE = { high: 0.9, rim: 0.12, leg: 0.1 } as const;
/** The grey-box map table's well bed (only without the room's models): its thickness and its top's drop under the map's
 * level, m. */
const BED = { thick: 0.05, drop: 0.15 } as const;
/** The grey boxes' walls' thickness and the steel posts' side, m (the models' walls: assets/room/README.md). */
const GREY = { wall: 0.12, post: 0.09 } as const;
/** The grey-box screen's gap in front of the east wall, m. */
const SCREEN_OFF = 0.35;
/** The troughs' grey boxes' drop under the ceiling, m. */
const TROUGH_DROP = 1.42;

/** The places along the walls in the room's frame round the turned table `t` (footOf), from layout `lay` (every
 * place in it is from the map's middle), m: the east wall's face (x), the north wall's (z), the room's west and south
 * ends (whole bays from the north-east corner), and a north-wall and an east-wall place's world x and z. */
function wallPlaces(t: MapPlace, lay: OpsLayout) {
  const w = lay.walls, eastX = t.x + w.east, northZ = t.z + w.north;
  /** A place on wall `wall`, `along` it and `off` its face into the room (x, z). */
  const at = (wall: OpsWall, along: number, off: number) => (wall === 'north' ? { x: t.x + along, z: northZ + off } : { x: eastX - off, z: t.z + along });
  return { eastX, northZ, westX: eastX - w.bay * w.westBays, southZ: northZ + w.bay * w.southBays, onNorth: (along: number) => t.x + along, onEast: (along: number) => t.z + along, at };
}

/** The turn about the vertical, rad, that faces a thing (its front glTF +Z, its +X along the wall) into the room off
 * each wall: the north wall's south, the east wall's west (its +X then to the south: `along` grows the same way). */
const WALL_YAW: Record<OpsWall, number> = { north: 0, east: -Math.PI / 2 };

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

/** The room's layout for 3D Models' modules (roomModules.ts) round the turned table `t`, from layout `lay`: the
 * floor's rectangle and the walls' runs (the room on each run's left), the north and east ones (the walls the gallery
 * sees) with their cream steel bays (every bay from the north-east corner: the room's west and south ends whole bays
 * from it); the west and south ones far off, behind the gallery. */
function layoutOf(t: MapPlace, lay: OpsLayout): RoomLayout {
  const { eastX: east, northZ: north, westX: west, southZ: south } = wallPlaces(t, lay);
  return { floor: t.floor, x0: west, x1: east, z0: north, z1: south, walls: [
    { a: { x: west, z: north }, b: { x: east, z: north }, bays: true },
    { a: { x: west, z: south }, b: { x: west, z: north }, bays: false },
    { a: { x: east, z: north }, b: { x: east, z: south }, bays: true },
    { a: { x: east, z: south }, b: { x: west, z: south }, bays: false },
  ] };
}

/** The see-through map's right-hand stile's width, m (the props' york_board: the phone hangs on it, as at York). */
const BOARD_STILE = 0.16;

/** The map table's phone panel (assets/room/tools/gen_ops_room.py, the York table's top past the map's near end): its
 * middle south of the map's south edge (turned), m, and its face over the table's top, m. */
const PHONE_PANEL = { south: 0.325, raise: 0.002 } as const;

/** The props' places off the walls, m: the roller screen's axis, a wall prop's back (on the wall's face), the cabinets'
 * back (in front of the steel posts), the map's back (in front of the bays' wooden ledge too, 0.23 m out: on either
 * wall the board stands before all the steelwork), the roller's axis over the screen's top. */
const PROP_OFF = { roller: 0.25, wall: 0.02, cabinet: 0.13, board: 0.25, axis: 0.05 } as const;

/** Degrees to radians. */
const rad = THREE.MathUtils.degToRad;

/** The spots of the room's props round the map `m` (unturned: the room is laid round its turned footprint; the same
 * places as the grey boxes: buildOpsBox), from layout `lay` (opsLayout.json), each prop's front (glTF +Z) turned into
 * the room. */
export function propSpots(m: MapPlace, lay: OpsLayout = opsLayout()): PropSpot[] {
  const t = footOf(m), f = t.floor, { eastX, northZ, onNorth, onEast, at: onWall } = wallPlaces(t, lay), east = Math.PI / 2;
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const out: PropSpot[] = [];
  // The pull-down screen (down: its fabric's foot its drop under the axis) on its wall (opsLayout.json screen.wall).
  const S = lay.screen, sp = onWall(S.wall, S.along, PROP_OFF.roller), sYaw = WALL_YAW[S.wall];
  const axis = v(sp.x, f + S.top + PROP_OFF.axis, sp.z);
  out.push({ prop: 'roller_screen', at: axis, yaw: sYaw },
    { prop: 'roller_screen_fabric', at: axis.clone(), yaw: sYaw, keep: 'ops room middle screen fabric' },
    { prop: 'roller_screen_bar', at: axis.clone().setY(axis.y - S.h), yaw: sYaw, keep: 'ops room middle screen slat' });
  // The cabinets and their clipboards on the east wall, facing west. The see-through map on its wall (board.wall; its
  // frame a mesh of its own: its own region of the lightmap; its perspex drawn lit from behind), a phone on its
  // right-hand stile (its +X: along the wall either way); the north wall's phone. (The still props' order: each one's cell of the lightmap's grid, roomProps.ts, is its place in this
  // list; a change in it needs the bounce baked again.)
  for (const c of lay.cabinets) {
    const z = onEast(c.along);
    out.push({ prop: 'cabinet', at: v(eastX - PROP_OFF.cabinet, f, z), yaw: -east },
      { prop: 'clipboards', at: v(eastX - PROP_OFF.wall, f + c.clipboards, z), yaw: -east });
  }
  // (The board stands `out` further off its wall than the steelwork asks (the owner, 2026-12-19: "keep the board where
  // it is and move the wall 2 feet back"), on its own feet; on the wall behind it hangs the blue felt its clear pane
  // shows (a kept mesh of its own: its own material).)
  const b = lay.board, bp = onWall(b.wall, b.along, PROP_OFF.board + b.out), bYaw = WALL_YAW[b.wall], boardAt = v(bp.x, f + b.foot, bp.z);
  const stile = onWall(b.wall, b.along + b.w / 2 - BOARD_STILE / 2, PROP_OFF.board + b.out + b.depth), felt = onWall(b.wall, b.along + b.felt.along, b.felt.off);
  out.push({ prop: 'york_board', at: boardAt, yaw: bYaw, keep: 'ops room york board' },
    { prop: 'york_board_map', at: boardAt.clone(), yaw: bYaw, keep: 'ops room york board map' },
    { prop: 'wall_phone', at: v(stile.x, f + b.foot + lay.boardPhone.up, stile.z), yaw: bYaw, live: 'ops room board phone' },
    { prop: 'wall_phone', at: v(onNorth(lay.wallPhone.along), f + lay.wallPhone.y, northZ + PROP_OFF.wall), yaw: 0, live: 'ops room wall phone' },
    { prop: 'board_felt', at: v(felt.x, f + b.felt.top, felt.z), yaw: bYaw, keep: 'ops room board felt' });
  // The troughs, hung from the ceiling (their diffusers lit: meshes of their own).
  lay.troughs.forEach((tr, k) => {
    const at = v(t.x + tr.x, f + lay.walls.ceiling, t.z + tr.z), yaw = rad(tr.yaw);
    out.push({ prop: 'fluorescent_trough', at, yaw }, { prop: 'fluorescent_trough_diffuser', at: at.clone(), yaw, keep: `ops room trough diffuser ${k}` });
  });
  // The chairs; the desk (the small side table), a bin beside it; the phone and the papers on the map table's phone
  // panel at its near (south) end, past the map (the owner's York table, 2026-12-18; their dx, dz from the panel's
  // middle), kept meshes the table's top carries with it (roomModules.ts bedUnder, TABLE_TOP).
  const { orange, green } = lay.chairs;
  out.push({ prop: 'chair_orange', at: v(t.x + orange.x, f, t.z + orange.z), yaw: rad(orange.yaw) },
    { prop: 'chair_green', at: v(t.x + green.x, f, t.z + green.z), yaw: rad(green.yaw) });
  const d = lay.desk, deskAt = v(t.x + d.x, f, t.z + d.z), deskYaw = rad(d.yaw);
  const onDesk = (o: { dx: number; dz: number }, y: number) => v(o.dx, 0, o.dz).applyAxisAngle(UP, deskYaw).add(deskAt).setY(y);
  const panel = v(t.x, m.y - TABLE_TOP.drop + PHONE_PANEL.raise, t.z + t.hz + PHONE_PANEL.south);
  out.push({ prop: 'desk', at: deskAt, yaw: deskYaw },
    { prop: 'desk_phone', at: panel.clone().add(v(lay.deskPhone.dx, 0, lay.deskPhone.dz)), yaw: rad(lay.deskPhone.yaw), live: `${TABLE_TOP.carried}phone` },
    { prop: 'papers', at: panel.clone().add(v(lay.papers.dx, 0, lay.papers.dz)), yaw: rad(lay.papers.yaw), keep: `${TABLE_TOP.carried}papers` },
    { prop: 'bin', at: onDesk(lay.bin, f), yaw: deskYaw + rad(lay.bin.yaw) });
  out.push(...dressingSpots(t, lay, panel, onDesk, deskYaw));
  return out;
}

/** The dressing's places off the walls, m: a flat thing's back (clear of the steel posts), a filing cabinet's (clear of
 * the bays' wooden ledge, 0.23 m out); the desk's top. */
const DRESS_OFF = { wall: 0.12, cabinet: 0.25, deskTop: 0.75 } as const;
/** A Schuko socket's back off its wall, m: on the bays' apron panel's face (assets/room/tools/gen_ops_room.py: the apron
 * 2-3 cm before the wall, from the skirting up to the ledge rail). */
const SOCKET_OFF = 0.03;

/** The dressing's spots (the owner's "denser, alive" round, 2026-12-19; opsLayout.json dressing) round the turned table
 * `t`: the wall things, the cable trays and the duct, the reconnaissance monitor, the filing cabinets, the desk's binders and its
 * phone, the second chair, and on the table's phone panel `panel`, by its phone, the mugs (one steaming), the ashtray and the
 * pencil cup (carried with its top: roomModules.ts TABLE_TOP; the owner, 2026-12-19: "move the ashtray and cup to the
 * map table, close to the telephone"). The clock, the monitor, the ashtray and the steaming mug are placed
 * whole (`live`): the builder animates their named child nodes. */
function dressingSpots(t: MapPlace, lay: OpsLayout, panel: THREE.Vector3, onDesk: (o: { dx: number; dz: number }, y: number) => THREE.Vector3, deskYaw: number): PropSpot[] {
  const D = lay.dressing, f = t.floor, { eastX, northZ, westX, southZ, at: onWall } = wallPlaces(t, lay), bay = lay.walls.bay;
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const wallSpot = (prop: string, o: { wall: OpsWall; along: number }, y: number, extra: Partial<PropSpot> = {}): PropSpot => {
    const q = onWall(o.wall, o.along, DRESS_OFF.wall);
    return { prop, at: v(q.x, f + y, q.z), yaw: WALL_YAW[o.wall], ...extra };
  };
  const onPanel = (o: { dx: number; dz: number }) => panel.clone().add(v(o.dx, 0, o.dz));
  const T = TABLE_TOP.carried, tv = D.tv, ch = D.chair2;
  return [
    wallSpot('wall_clock', D.clock, D.clock.y, { live: 'ops room wall clock' }), wallSpot('tote_board', D.tote, D.tote.foot),
    wallSpot('sign_smoking', D.sign, D.sign.y), wallSpot('duty_roster', D.roster, D.roster.y), wallSpot('corkboard', D.cork, D.cork.y),
    { prop: 'cable_tray', at: v(westX, f + D.trays.y, northZ), yaw: 0, stretch: (eastX - westX) / bay },
    { prop: 'cable_tray', at: v(eastX, f + D.trays.y, northZ), yaw: WALL_YAW.east, stretch: (southZ - northZ) / bay },
    { prop: 'duct', at: v(westX, f + D.duct.y, t.z + D.duct.z), yaw: 0, stretch: (eastX - westX) / bay },
    { prop: 'recon_tv', at: v(t.x + tv.x, f, t.z + tv.z), yaw: rad(tv.yaw), live: 'ops room recon tv' },
    ...D.filing.map((x, k) => ({ prop: k % 2 ? 'filing_cabinet_b' : 'filing_cabinet', at: v(t.x + x, f, northZ + DRESS_OFF.cabinet), yaw: 0 })),
    { prop: 'binders', at: onDesk(D.binders, f + DRESS_OFF.deskTop), yaw: deskYaw + rad(D.binders.yaw) },
    { prop: 'desk_phone_side', at: onDesk(D.sidePhone, f + DRESS_OFF.deskTop), yaw: deskYaw + rad(D.sidePhone.yaw), live: 'ops room side desk phone' },
    // (The desk lamp: placed whole, its bulb `lamp_bulb` a node of its own for the rendering's light and bloom.)
    { prop: 'desk_lamp', at: onDesk(D.lamp, f + DRESS_OFF.deskTop), yaw: deskYaw + rad(D.lamp.yaw), live: 'ops room desk lamp' },
    { prop: 'chair_green', at: v(t.x + ch.x, f, t.z + ch.z), yaw: rad(ch.yaw) },
    ...D.mugs.map((o, k) => ({ prop: 'mug', at: onPanel(o), yaw: -0.4 + k, keep: `${T}mug ${k}` })),
    { prop: 'mug_steaming', at: onPanel(D.steamingMug), yaw: 0.6, live: `${T}mug steaming` },
    { prop: 'ashtray', at: onPanel(D.ashtray), yaw: 1.9, live: `${T}ashtray` },
    { prop: 'pencil_cup', at: onPanel(D.pencilCup), yaw: 0, keep: `${T}pencil cup` },
    { prop: 'panel_clutter', at: onPanel(D.clutter), yaw: 0, keep: `${T}clutter` },
    // (The Schuko sockets, their backs on the wall's face: the owner, 2026-12-19.)
    ...D.sockets.map(o => { const q = onWall(o.wall, o.along, SOCKET_OFF); return { prop: o.kind, at: v(q.x, f + o.y, q.z), yaw: WALL_YAW[o.wall] }; }),
  ];
}

/** The vertical. */
const UP = new THREE.Vector3(0, 1, 0);

/** The room round the map of layout `L` on the table at `topY`: 3D Models' shell, bays and map table laid out
 * (layoutOf, roomModules.ts), the rest in grey boxes; all grey boxes without the file. Its places from the room's
 * layout `lay` (opsLayout.json). */
export async function buildOpsRoom(L: ZargesLayout, topY: number, lay: OpsLayout = opsLayout()): Promise<THREE.Group> {
  if (!ROOM_FILE) return buildOpsBox(L, topY, lay);
  try {
    const m = mapPlace(L, topY), [shell, props] = await Promise.all([loaded(ROOM_FILE), PROPS_FILE ? loaded(PROPS_FILE) : null]);
    const g = buildOpsBox(L, topY, lay, props ? new RegExp(`${MODELLED.source}|${PROPPED.source}`) : MODELLED);
    const room = roomOf(shell, layoutOf(footOf(m), lay), new THREE.Vector3(m.x, m.y, m.z));
    room.name = 'ops room (models)';
    g.add(room);
    if (props) g.add(propsOf(props, propSpots(m, lay)));
    return g;
  } catch (e) {
    console.warn(`the ops room's models did not load, drawn as grey boxes: ${String(e)}`);
    return buildOpsBox(L, topY, lay);
  }
}

/** The room in grey boxes round the map of layout `L` on the table at `topY`, at the room's layout `lay`; with
 * `modelled`, only the boxes the room's models (buildOpsRoom) do not stand for (by name: MODELLED, PROPPED). */
function buildOpsBox(L: ZargesLayout, topY: number, lay: OpsLayout, modelled?: RegExp): THREE.Group {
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
  const { eastX, northZ, westX, southZ, onNorth, onEast, at: onWall } = wallPlaces(t, lay), W = lay.walls;
  // The floor (the carpet) and the two walls.
  box('floor', eastX - westX + 4, 0.02, southZ - northZ + 4, (westX + eastX) / 2, f - 0.02, (northZ + southZ) / 2);
  box('east wall', GREY.wall, W.high, southZ - northZ, eastX + GREY.wall / 2, f, (northZ + southZ) / 2);
  box('north wall', eastX - westX, W.high, GREY.wall, (westX + eastX) / 2, f, northZ - GREY.wall / 2);
  // The cream steel bays: posts every bay along both walls from their corner, a beam along their tops.
  const inX = eastX - GREY.post / 2 - 0.02, inZ = northZ + GREY.post / 2 + 0.02;
  for (let z = northZ; z <= southZ; z += W.bay) box('bay post', GREY.post, W.high, GREY.post, inX, f, z);
  for (let x = eastX; x >= westX; x -= W.bay) box('bay post', GREY.post, W.high, GREY.post, x, f, inZ);
  box('bay beam', GREY.post, GREY.post * 1.5, southZ - northZ, inX, f + W.high - 0.4, (northZ + southZ) / 2);
  box('bay beam', eastX - westX, GREY.post * 1.5, GREY.post, (westX + eastX) / 2, f + W.high - 0.4, inZ);
  // The see-through map and the screen, each on its wall (opsLayout.json board.wall, screen.wall); the doorway in the
  // north wall; the cabinets on the east wall; the troughs.
  const B = lay.board, S = lay.screen, bYaw = WALL_YAW[B.wall], sYaw = WALL_YAW[S.wall];
  const frameAt = onWall(B.wall, B.along, 0.06 + B.out), perspexAt = onWall(B.wall, B.along, 0.11 + B.out), screenAt = onWall(S.wall, S.along, SCREEN_OFF);
  box('york board', B.w, B.h, 0.08, frameAt.x, f + B.foot, frameAt.z, TONE.grey, bYaw);
  box('york board map', B.w - 0.16, B.h - 0.16, 0.02, perspexAt.x, f + B.foot + 0.08, perspexAt.z, TONE.perspex, bYaw);
  box('doorway', lay.doorway.w, lay.doorway.h, 0.04, onNorth(lay.doorway.along), f, northZ + 0.03, TONE.dark);
  box('middle screen', S.w, S.h, 0.02, screenAt.x, f + S.top - S.h, screenAt.z, TONE.screen, sYaw);
  box('middle screen roller', S.w + 0.15, 0.1, 0.1, screenAt.x, f + S.top, screenAt.z, TONE.grey, sYaw);
  for (const c of lay.cabinets) box('cabinet', 0.5, 0.8, 0.9, eastX - 0.25, f, onEast(c.along));
  for (const tr of lay.troughs) box('trough', 1.5, 0.12, 0.3, t.x + tr.x, f + W.ceiling - TROUGH_DROP, t.z + tr.z, TONE.lamp, rad(tr.yaw));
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
  // The chairs; seat and back.
  const chair = (name: string, c: { x: number; z: number; yaw: number }) => {
    const yaw = rad(c.yaw), x = t.x + c.x, z = t.z + c.z;
    box(`${name} seat`, 0.48, 0.46, 0.48, x, f, z, TONE.grey, yaw);
    const back = box(`${name} back`, 0.48, 0.5, 0.06, x, f + 0.46, z, TONE.grey, yaw);
    back.position.add(new THREE.Vector3(0, 0, -0.21).applyAxisAngle(UP, yaw));
  };
  chair('orange chair', lay.chairs.orange);
  chair('green chair', lay.chairs.green);
  // The desk, the phone and papers on it.
  const deskX = t.x + lay.desk.x, deskZ = t.z + lay.desk.z;
  box('desk', 0.9, MAP_TABLE.high, 0.6, deskX, f, deskZ, TONE.grey, rad(lay.desk.yaw));
  box('desk phone', 0.22, 0.09, 0.2, deskX + lay.deskPhone.dx, m.y, deskZ + lay.deskPhone.dz);
  box('papers', 0.3, 0.01, 0.22, deskX + lay.papers.dx, m.y, deskZ + lay.papers.dz, TONE.screen);
  return g;
}

/** The gallery's shot of the map of layout `L` on the table at `topY` (the same at every aspect: the fixed camera),
 * from the room's layout `lay`'s camera (the owner's York round, 2026-12-18: from the raised gallery west of the table,
 * about level with its south end, looking north-east down on it, the north wall's map on the left, the east wall's
 * screen on the right). */
export function galleryShot(L: ZargesLayout, topY: number, lay: OpsLayout = opsLayout()): Shot {
  const c = lay.camera, m = mapPlace(L, topY), p = rad(c.pitch), yaw = rad(c.yaw);
  const look = new THREE.Vector3(m.x + c.at.x, m.y + c.at.y, m.z + c.at.z);
  const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p));
  return { pos: look.clone().addScaledVector(back, c.dist), look, fov: c.fov };
}
