/**
 * The operations room's composition variants (in the strike video game; the ops-room main screen, `?room=ops`, the
 * owner's note of 2026-12-18: "improve the composition": the camera down from the high corner to the commander at the
 * table, the map facing the camera, the two screens in the top third flanking the far corner, a working comms corner
 * between them, and a camera of its own for each state of the front end). Three rivals, each behind `&comp=a|b|c`:
 *
 * - **A**, the notes as written: the two screens on two walls meeting at the far corner (an obtuse corner, each wall
 *   turned 32° toward the table), the comms corner in it; standing at the table's near side, eye 1.6 m.
 * - **B**, seated: the commander's chair at the table's near rim, eye 1.25 m, the table filling the lower half; a wider
 *   far corner (each wall turned 22°), larger screens over it, the comms corner under them.
 * - **C**, the stage: one far wall facing the table, the two screens side by side on it, each turned 8° inward, the
 *   comms hub between them (rack, radio desk, corkboard, files); standing, eye 1.7 m, a step back.
 *
 * Each has three shots (`RoomState`): MISSION (the map straight on in the lower half, its names upright; the commander
 * leaning over the table, about 20° down, so the left screen's list stays whole in the frame and in reach of the
 * pointer at rest), UNITS (the right screen featured, the table's edge in the foreground, at eye level) and MENU (the
 * left screen featured, at eye level).
 *
 * The map is where the game lays it (north away from the camera: the camera stands on the map's south side, so the
 * slide's names read upright); the room is placed round it. New props are grey boxes (the 3D Models session models
 * the chosen ones); the 3D Models' screens, desk, chairs, phones, shelving and plotting board are placed where they
 * fit. The baked bounce (P6) belongs to the default room's layout: here the room is lit by the stand-in fill
 * (roomBounce.ts, roomLights.ts) instead.
 *
 * Pure geometry: the map's place in, the room's walls, props, grey boxes and shots out.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { textFlag } from '../../render/core/flags';
import type { Shot } from '../table/tableShots';
import type { RoomLayout } from './roomModules';
import type { PropSpot } from './roomProps';

/** A composition variant's name (`&comp=`). */
export type CompId = 'a' | 'b' | 'c';

/** The front end's states the camera frames: choosing a mission, units and upgrades, the menu and its options. */
export type RoomState = 'mission' | 'units' | 'menu';

/** The variant the page asks for (`?room=ops&comp=a`), or null (the default room). */
export function compOf(): CompId | null {
  const c = textFlag('comp');
  return textFlag('room') === 'ops' && (c === 'a' || c === 'b' || c === 'c') ? c : null;
}

/** The state the camera frames for the menu's sheet `sheet` now (escMenu.ts: null, or the list alone: the mission). */
export function stateOf(sheet: string | null): RoomState {
  if (sheet === 'units' || sheet === 'upgrades') return 'units';
  return sheet && sheet !== 'top' ? 'menu' : 'mission';
}

/** The map's place in the room's frame (x east, y up, z south), m: its middle, half width and depth, level, floor. */
export interface MapPlace { x: number; z: number; hx: number; hz: number; y: number; floor: number }

/** A grey box: its name, size (w along its x, h, d), its foot's middle, its turn about the vertical, its tone; or a
 * cable, a tube through `path` (world). */
export type GreyBox =
  | { name: string; w: number; h: number; d: number; at: THREE.Vector3; yaw: number; tone: number }
  | { name: string; path: THREE.Vector3[]; r: number; tone: number };

/** A variant laid out round a map: the shell's layout, the props' spots, the grey boxes, the three shots. */
export interface CompPlan { layout: RoomLayout; spots: PropSpot[]; boxes: GreyBox[]; shots: Record<RoomState, Shot> }

/** The grey boxes' tones: the room's grey, the rack's dark steel, its panels, the radio's olive, cork, paper, a photo's
 * dark, a token's red, a cable's black. */
const TONE = { grey: 0x7f7f7f, rack: 0x2a2d30, panel: 0x5a5e62, radio: 0x4b5038, cork: 0x9a7650, paper: 0xd8d2c0, photo: 0x3a3a3a, token: 0x8a2a20, cable: 0x111111 } as const;

/** The map table's wooden rim round the map, m (assets/room/README.md map_table). */
const RIM = 0.12;
/** The roller screen's fabric (the prop's, m) and how far its axis stands over its fabric's top. */
const FABRIC = { w: 2.3, h: 1.6, axisUp: 0.05 } as const;

/** A wall run's frame: its start, its way along (unit), its face's normal into the room (unit), its length. */
interface WallFrame { a: THREE.Vector3; u: THREE.Vector3; n: THREE.Vector3; len: number }

/** The frame of the wall run from `a` to `b` (the room on the side roomModules.ts puts it: (-dz, dx)). */
function wallFrame(a: THREE.Vector3, b: THREE.Vector3): WallFrame {
  const u = b.clone().sub(a).setY(0), len = u.length();
  u.divideScalar(len);
  return { a, u, n: new THREE.Vector3(-u.z, 0, u.x), len };
}

/** The point `s` m along wall `w`, `off` m out from its face, at height `y`. */
const onWall = (w: WallFrame, s: number, off: number, y: number) => w.a.clone().addScaledVector(w.u, s).addScaledVector(w.n, off).setY(y);

/** The turn (rad) that faces a prop's front (glTF +Z) along `n`. */
const yawOf = (n: THREE.Vector3) => Math.atan2(n.x, n.z);

/** A screen's spots: the roller, its fabric and slat, its axis at `axis`, turned `yaw`, scaled `scale`. */
function screenSpots(name: 'left' | 'middle', axis: THREE.Vector3, yaw: number, scale: number): PropSpot[] {
  return [
    { prop: 'roller_screen', at: axis, yaw, scale },
    { prop: 'roller_screen_fabric', at: axis.clone(), yaw, scale, keep: `ops room ${name} screen fabric` },
    { prop: 'roller_screen_bar', at: axis.clone().setY(axis.y - FABRIC.h * scale), yaw, scale, keep: `ops room ${name} screen slat` },
  ];
}

/** A screen's fabric's middle when down, from its axis, its turn and scale (what the shots look at). */
const screenMid = (axis: THREE.Vector3, scale: number) => axis.clone().setY(axis.y - FABRIC.axisUp * scale - (FABRIC.h * scale) / 2);

/** The comms corner's grey boxes along wall `w`, its middle `s` m along it: the equipment rack (`withRack`), the radio
 * desk with its set, handset and files, the corkboard with its notes and photos over the desk, the cables from the
 * rack (or the desk) up to the ceiling's tray (`ceilY`). */
function commsCorner(w: WallFrame, s: number, ceilY: number, withRack: boolean): GreyBox[] {
  const yaw = yawOf(w.n), f = w.a.y, out: GreyBox[] = [];
  const p = (along: number, off: number, y: number) => onWall(w, s + along, off, y);
  const box = (name: string, bw: number, h: number, d: number, q: THREE.Vector3, tone: number) => out.push({ name, w: bw, h, d, at: q, yaw, tone });
  if (withRack) {
    out.push(...rackAt(p(-0.85, 0.32, f), yaw));
    for (const a of [-0.95, -0.8]) out.push(cable(p(a, 0.4, f + 2.0), w.n, ceilY));
  } else out.push(cable(p(-0.3, 0.2, f + 0.95), w.n, ceilY));
  // The radio desk: its top, two side panels, the set, its dials, the handset, a stack of files.
  box('comms desk top', 1.2, 0.04, 0.6, p(0.15, 0.32, f + 0.72), TONE.grey);
  for (const a of [-0.4, 0.7]) box('comms desk side', 0.04, 0.72, 0.58, p(a, 0.32, f), TONE.grey);
  box('radio set', 0.55, 0.32, 0.38, p(0.0, 0.25, f + 0.76), TONE.radio);
  for (const a of [-0.15, 0.0, 0.15]) box('radio set dial', 0.08, 0.08, 0.03, p(a, 0.45, f + 0.92), TONE.panel);
  box('radio set face', 0.5, 0.1, 0.02, p(0.0, 0.45, f + 0.8), TONE.panel);
  box('radio handset', 0.22, 0.06, 0.07, p(0.38, 0.4, f + 0.76), TONE.rack);
  for (let k = 0; k < 4; k++) box('briefing file', 0.24, 0.035, 0.32, p(0.58, 0.32, f + 0.76 + k * 0.036), k % 2 ? TONE.paper : TONE.cork);
  // The corkboard over the desk, its notes and photos pinned.
  box('corkboard', 1.2, 0.85, 0.03, p(0.15, 0.03, f + 1.25), TONE.cork);
  const pins: [number, number, number, number, number][] = [[-0.25, 2.0, 0.18, 0.24, TONE.paper], [0.02, 2.02, 0.15, 0.2, TONE.photo], [0.3, 1.98, 0.21, 0.28, TONE.paper], [0.55, 2.0, 0.15, 0.2, TONE.photo], [-0.15, 1.62, 0.2, 0.15, TONE.paper], [0.42, 1.62, 0.25, 0.17, TONE.paper]];
  for (const [a, y, bw, h, tone] of pins) box(tone === TONE.photo ? 'corkboard photo' : 'corkboard note', bw, h, 0.01, p(a, 0.05, f + y - h), tone);
  return out;
}

/** The equipment rack's grey boxes, its floor middle at `at`, facing `yaw`: a dark steel cabinet and its units' fronts. */
function rackAt(at: THREE.Vector3, yaw: number): GreyBox[] {
  const front = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), out: GreyBox[] = [{ name: 'comms rack', w: 0.6, h: 2.0, d: 0.6, at, yaw, tone: TONE.rack }];
  for (let k = 0; k < 6; k++) out.push({ name: 'comms rack unit', w: 0.5, h: 0.22, d: 0.02, at: at.clone().addScaledVector(front, 0.31).setY(at.y + 0.3 + k * 0.27), yaw, tone: TONE.panel });
  return out;
}

/** A cable from `from` up to the ceiling (`ceilY`), sagging a little out along `n`. */
function cable(from: THREE.Vector3, n: THREE.Vector3, ceilY: number): GreyBox {
  const up = (y: number, out: number) => from.clone().addScaledVector(n, out).setY(y);
  return { name: 'comms cable', path: [from, up(from.y + 0.5, -0.12), up(ceilY - 1.4, -0.25), up(ceilY - 0.05, -0.3)], r: 0.012, tone: TONE.cable };
}

/** The commander's station's spots and boxes at `at` (the desk's floor middle), facing `yaw`: the desk, its phone and
 * papers, the mission tokens on it, the chair behind it. */
function station(at: THREE.Vector3, yaw: number, chairYaw: number): { spots: PropSpot[]; boxes: GreyBox[] } {
  const turn = (dx: number, dz: number) => new THREE.Vector3(dx, 0, dz).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const top = at.y + 0.75, q = (dx: number, dz: number, y: number) => at.clone().add(turn(dx, dz)).setY(y);
  const spots: PropSpot[] = [
    { prop: 'desk', at: at.clone(), yaw },
    { prop: 'desk_phone', at: q(0.25, 0.05, top), yaw: yaw - 0.35 },
    { prop: 'papers', at: q(-0.2, 0.02, top), yaw: yaw + 0.1 },
    { prop: 'chair_green', at: q(0.0, -0.65, at.y), yaw: chairYaw },
  ];
  const boxes: GreyBox[] = [];
  for (let k = 0; k < 4; k++) boxes.push({ name: 'mission token', w: 0.05, h: 0.02, d: 0.05, at: q(-0.05 + k * 0.07, 0.2, top), yaw, tone: TONE.token });
  return { spots, boxes };
}

/** A shot from `pos` looking at `look`, field `fov` (deg, vertical). */
const shot = (pos: THREE.Vector3, look: THREE.Vector3, fov: number): Shot => ({ pos, look, fov });

/** The room's rectangle (floor and ceiling tiles) round the walls' corners `pts`, a bay's margin. */
function rectOf(pts: THREE.Vector3[]): Pick<RoomLayout, 'x0' | 'x1' | 'z0' | 'z1'> {
  const xs = pts.map(p => p.x), zs = pts.map(p => p.z);
  return { x0: Math.min(...xs) - 1, x1: Math.max(...xs) + 1, z0: Math.min(...zs) - 1, z1: Math.max(...zs) + 1 };
}

/** A closed room round corners `pts` (clockwise in plan, north up: the room on each run's inner side), the runs listed
 * in `bays` with the cream steel bays. */
function closedRoom(floor: number, pts: THREE.Vector3[], bays: (k: number) => boolean): RoomLayout {
  return { floor, ...rectOf(pts), walls: pts.map((a, k) => ({ a: { x: a.x, z: a.z }, b: { x: pts[(k + 1) % pts.length]!.x, z: pts[(k + 1) % pts.length]!.z }, bays: bays(k) })) };
}

/** The ceiling's height over the floor (roomModules.ts MODULE.ceil). */
const CEIL = 5.6;

/** Variant A: the far corner's two walls, standing at eye 1.6 m. */
function planA(m: MapPlace): CompPlan {
  const f = m.floor, v = (x: number, z: number) => new THREE.Vector3(m.x + x, f, m.z + z), tilt = THREE.MathUtils.degToRad(32);
  const corner = v(0, -m.hz - 2.9), side = 5.4, south = m.hz + 4.5;
  const lw = corner.clone().add(new THREE.Vector3(-Math.cos(tilt), 0, Math.sin(tilt)).multiplyScalar(side));
  const rw = corner.clone().add(new THREE.Vector3(Math.cos(tilt), 0, Math.sin(tilt)).multiplyScalar(side));
  const pts = [v(lw.x - m.x, south), lw, corner, rw, v(rw.x - m.x, south)];
  const layout = closedRoom(f, pts, k => k === 1 || k === 2);
  const left = wallFrame(lw, corner), right = wallFrame(corner, rw), scale = 1.15, axisY = f + 3.0;
  const lAxis = onWall(left, left.len - 2.75, 0.28, axisY), rAxis = onWall(right, 2.75, 0.28, axisY);
  const spots = [...screenSpots('left', lAxis, yawOf(left.n), scale), ...screenSpots('middle', rAxis, yawOf(right.n), scale)];
  // The comms corner in the corner itself, facing the table; the commander's desk at the table's far right.
  const boxes = [...rackAt(corner.clone().add(new THREE.Vector3(0, 0, 0.75)), 0), cable(corner.clone().add(new THREE.Vector3(-0.1, 2.0, 0.75)), new THREE.Vector3(0, 0, 1), f + CEIL), ...commsCorner(left, left.len - 1.15, f + CEIL, false)];
  const st = station(v(1.9, -m.hz - 1.25), 0, Math.PI);
  spots.push(...st.spots, { prop: 'chair_orange', at: v(-0.5, -m.hz - RIM - 0.45), yaw: 0 },
    { prop: 'shelving', at: onWall(left, 1.3, 0.13, f), yaw: yawOf(left.n) },
    { prop: 'plotting_board', at: onWall(wallFrame(rw, v(rw.x - m.x, south)), 1.6, 0.14, f + 0.75), yaw: -Math.PI / 2 },
    { prop: 'wall_phone', at: onWall(right, 0.5, 0.02, f + 1.5), yaw: yawOf(right.n) },
    { prop: 'bin', at: v(2.7, -m.hz - 1.0), yaw: 0 });
  boxes.push(...st.boxes);
  const lMid = screenMid(lAxis, scale), rMid = screenMid(rAxis, scale), eye = f + 1.6;
  return {
    layout, spots, boxes,
    shots: {
      // (Leaning over the table's near side, 22° down: the map faces the camera in the lower half, the comms corner
      // over it, both screens whole at the top, the list on the left one in reach of the pointer.)
      mission: shot(v(0, m.hz + 1.1).setY(f + 2.2), v(0, -1.0).setY(f + 0.93), 68),
      units: shot(v(0.55, m.hz + 1.0).setY(eye), rMid.clone().add(new THREE.Vector3(-0.35, -0.35, 0)), 50),
      menu: shot(v(-0.55, m.hz + 1.0).setY(eye), lMid.clone().add(new THREE.Vector3(0.35, -0.35, 0)), 50),
    },
  };
}

/** Variant B: seated at the table's near rim, eye 1.25 m; a wide far corner, larger screens over it. */
function planB(m: MapPlace): CompPlan {
  const f = m.floor, v = (x: number, z: number) => new THREE.Vector3(m.x + x, f, m.z + z), tilt = THREE.MathUtils.degToRad(22);
  const corner = v(0, -m.hz - 3.3), side = 6.0, south = m.hz + 4.0;
  const lw = corner.clone().add(new THREE.Vector3(-Math.cos(tilt), 0, Math.sin(tilt)).multiplyScalar(side));
  const rw = corner.clone().add(new THREE.Vector3(Math.cos(tilt), 0, Math.sin(tilt)).multiplyScalar(side));
  const pts = [v(lw.x - m.x, south), lw, corner, rw, v(rw.x - m.x, south)];
  const layout = closedRoom(f, pts, k => k === 1 || k === 2);
  const left = wallFrame(lw, corner), right = wallFrame(corner, rw);
  // (The screens larger, on the two walls over the comms corner: seen above the table from the chair.)
  const scale = 1.3, axisY = f + 3.4;
  const lAxis = onWall(left, left.len - 2.7, 0.28, axisY), rAxis = onWall(right, 2.7, 0.28, axisY);
  const spots = [...screenSpots('left', lAxis, yawOf(left.n), scale), ...screenSpots('middle', rAxis, yawOf(right.n), scale)];
  const boxes = [...rackAt(corner.clone().add(new THREE.Vector3(0, 0, 0.7)), 0), cable(corner.clone().add(new THREE.Vector3(-0.1, 2.0, 0.7)), new THREE.Vector3(0, 0, 1), f + CEIL), ...commsCorner(right, 0.95, f + CEIL, false)];
  const st = station(v(-1.95, -m.hz - 1.05), 0, Math.PI);
  spots.push(...st.spots, { prop: 'chair_orange', at: v(1.2, -m.hz - RIM - 0.45), yaw: 0 },
    { prop: 'shelving', at: onWall(left, left.len - 1.0, 0.13, f), yaw: yawOf(left.n) },
    { prop: 'plotting_board', at: onWall(left, 1.4, 0.14, f + 0.75), yaw: yawOf(left.n) },
    { prop: 'wall_phone', at: onWall(right, 2.1, 0.02, f + 1.5), yaw: yawOf(right.n) },
    { prop: 'bin', at: v(-2.9, -m.hz - 0.8), yaw: 0 });
  boxes.push(...st.boxes);
  const lMid = screenMid(lAxis, scale), rMid = screenMid(rAxis, scale), eye = f + 1.25;
  return {
    layout, spots, boxes,
    shots: {
      // (Leaning in from the chair, close and wide: the map fills the lower half, its near corners past the frame,
      // the screens whole over it.)
      mission: shot(v(0, m.hz + 0.6).setY(f + 1.8), v(0, -1.0).setY(f + 1.0), 74),
      units: shot(v(0.35, m.hz + 0.5).setY(eye), rMid.clone().add(new THREE.Vector3(-0.4, -0.55, 0)), 54),
      menu: shot(v(-0.35, m.hz + 0.5).setY(eye), lMid.clone().add(new THREE.Vector3(0.4, -0.55, 0)), 54),
    },
  };
}

/** Variant C: one far wall facing the table, the screens side by side on it, the comms hub between them; standing a
 * step back, eye 1.7 m. */
function planC(m: MapPlace): CompPlan {
  const f = m.floor, v = (x: number, z: number) => new THREE.Vector3(m.x + x, f, m.z + z);
  const north = -m.hz - 3.0, west = -5.2, east = 5.2, south = m.hz + 4.5;
  const pts = [v(west, south), v(west, north), v(east, north), v(east, south)];
  const layout = closedRoom(f, pts, k => k <= 2);
  const far = wallFrame(v(west, north), v(east, north)), tilt = THREE.MathUtils.degToRad(8), scale = 1.15, axisY = f + 3.15;
  const lAxis = onWall(far, -west - 2.55, 0.3, axisY), rAxis = onWall(far, -west + 2.55, 0.3, axisY);
  const spots = [...screenSpots('left', lAxis, tilt, scale), ...screenSpots('middle', rAxis, -tilt, scale)];
  const boxes = commsCorner(far, -west, f + CEIL, true);
  const st = station(v(2.0, -m.hz - 1.2), 0, Math.PI);
  const wWall = wallFrame(v(west, south), v(west, north));
  spots.push(...st.spots, { prop: 'chair_orange', at: v(-0.6, -m.hz - RIM - 0.45), yaw: 0 },
    { prop: 'shelving', at: onWall(far, 0.9, 0.13, f), yaw: 0 },
    // (Toward the room's south end: nearer the screens, its perspex caught the left screen's bounce as a lamp.)
    { prop: 'plotting_board', at: onWall(wWall, 1.8, 0.14, f + 0.75), yaw: Math.PI / 2 },
    { prop: 'wall_phone', at: onWall(far, far.len - 0.7, 0.02, f + 1.5), yaw: 0 },
    { prop: 'bin', at: v(2.8, -m.hz - 0.9), yaw: 0 });
  boxes.push(...st.boxes);
  const lMid = screenMid(lAxis, scale), rMid = screenMid(rAxis, scale), eye = f + 1.7;
  return {
    layout, spots, boxes,
    shots: {
      // (Leaning over the table a step back, 21° down: the map, the hub and the screens in three tiers.)
      mission: shot(v(0, m.hz + 1.15).setY(f + 2.2), v(0, -1.0).setY(f + 0.95), 68),
      units: shot(v(0.7, m.hz + 1.2).setY(eye), rMid.clone().add(new THREE.Vector3(-0.3, -0.4, 0)), 50),
      menu: shot(v(-0.7, m.hz + 1.2).setY(eye), lMid.clone().add(new THREE.Vector3(0.3, -0.4, 0)), 50),
    },
  };
}

/** Variant `id` laid out round the map `m`. */
export function compPlan(id: CompId, m: MapPlace): CompPlan {
  return id === 'a' ? planA(m) : id === 'b' ? planB(m) : planC(m);
}
