/**
 * The chapter screen's camera views (a video game's map room of sand tables, tableScreen.ts): over the whole table, a
 * mission's flag, the battle's camera on the table, the room and a seat in it; and the ease the camera moves with.
 * Pure: each takes what it looks at as its arguments.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { CameraState } from '../../contract/snapshot';
import { EXAGGERATION } from './relief';
import type { Room } from './room';
import { TABLE, type TableScene } from './tableScene';
import { SHELF } from './tableShelf';
import { CHAPTER_CARD } from './chapterCard';
import { FAN } from './flagFan';

/** A view of the camera: where it stands, what it looks at, its field of view (deg). */
export interface Shot { pos: THREE.Vector3; look: THREE.Vector3; fov: number }

/** The battle's field of view (src/render/view.ts), deg. */
export const BATTLE_FOV = 35;
/** How long the camera takes to and from the room, s. */
export const ROOM_S = 2.0;

/** The room camera's near plane, m: `share` of its height over the model's highest ground (TABLE.top + `model`),
 * between `least` (the dive's end, at the model's ground) and `most`. */
export const NEAR_PLANE = { model: 0.12, share: 0.25, least: 0.008, most: 0.2 } as const;

/** Eases 0 to 1 (smoother step). */
export const ease = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * v * (v * (6 * v - 15) + 10); };

/** The table's relief as tableCamera reads it. */
export const reliefFrame = (scene: TableScene) => ({ mesh: scene.relief.mesh, w: scene.relief.w, d: scene.relief.d, scale: scene.relief.scale, low: scene.relief.low, exaggeration: EXAGGERATION, cut: scene.relief.cut });

/** The battle's camera `c` (the area's frame) as a camera on the table, the heights raised `exaggeration` times. */
export function onTable(scene: TableScene, c: CameraState, exaggeration: number): Shot {
  const r = scene.relief, h = Math.cos(c.el) * c.dist, at = r.at(c.at.x, c.at.y, 0, exaggeration);
  const from = r.at(c.at.x - Math.sin(c.az) * h, c.at.y - Math.cos(c.az) * h, 0, exaggeration);
  from.y = at.y + Math.sin(c.el) * c.dist * r.scale;
  return { pos: scene.world(from), look: scene.world(at), fov: BATTLE_FOV };
}

/** The overview's tries (the owner, 2026-12-08: closer and looking down more, the shelf along the frame's foot, the map
 * filling the rest): its look down below the horizontal, deg (null: the old view), its field of view, deg, and the
 * margin kept inside the frame's edges, a share of each half. The mock-up's test hook: ?tablePitch=30|45|60. */
export const OVERVIEW = { fov: 40, margin: 0.03 } as const;
let overviewPitchDeg: number | null = null;
/** Sets the overview's look down, deg (null: the old view); the mock-up's test hook (tableScreen.ts, ?tablePitch). */
export function setOverviewPitch(deg: number | null): void { overviewPitchDeg = deg; }

/** What the overview frames of a table: the relief's depth and its highest ground along its back edge over its foot,
 * m, and its signs' tops (the table's own frame). */
export interface OverviewFrame { d: number; top: number; signs: THREE.Vector3[] }
/** A table's frame before one is built (the deepest table's, about). */
const FRAME_GUESS: OverviewFrame = { d: 1.9, top: 0.08, signs: [] };

/** Table `scene`'s frame for the overview: its relief's size and its standing signs' tops. */
export function frameOf(scene: TableScene): OverviewFrame {
  scene.group.updateMatrixWorld(true);
  const at = new THREE.Vector3().setFromMatrixPosition(scene.group.matrixWorld), signs: THREE.Vector3[] = [];
  // (Each sign as it stands, shut and not sunk, whatever it shows now: its plate's top, to either side of its post.)
  for (const f of scene.flags.values()) {
    const foot = f.group.getWorldPosition(new THREE.Vector3()).sub(at);
    signs.push(foot.clone().add(new THREE.Vector3(-FAN.cloth, f.height, 0)), foot.clone().add(new THREE.Vector3(FAN.cloth, f.height, 0)));
  }
  return { d: scene.relief.d, top: backTop(scene.relief.mesh, scene.relief.d), signs };
}

/** The highest ground along a relief's back edge (its far `BACK` share), over its foot, m: what rises over the far
 * edge on the screen (a ridge further in stays under it). Kept a relief. */
const BACK = 0.15, backTops = new WeakMap<THREE.Mesh, number>();
function backTop(mesh: THREE.Mesh, d: number): number {
  const kept = backTops.get(mesh);
  if (kept !== undefined) return kept;
  const pos = mesh.geometry.getAttribute('position'), edge = -d / 2 + BACK * d;
  let top = 0;
  for (let i = 0; i < pos.count; i++) if (pos.getZ(i) < edge) top = Math.max(top, pos.getY(i));
  backTops.set(mesh, top);
  return top;
}

/** The view over the whole table at `x` along the room (the shelf along the frame's bottom, the plates at its sides),
 * framing a relief of `size` at the pitch set (setOverviewPitch). */
export function overview(aspect: number, x: number, size: OverviewFrame = FRAME_GUESS): Shot {
  if (overviewPitchDeg !== null) return fitOverview(aspect, x, size, overviewPitchDeg);
  // (A narrower screen stands back, so the plates stay in.)
  const back = Math.max(1, 1.78 / aspect);
  return { pos: new THREE.Vector3(x - 0.08, 0.95 + 1.45 * back, 0.4 + 2.5 * back), look: new THREE.Vector3(x - 0.08, TABLE.top, -0.02), fov: 40 };
}

/** What the overview keeps in its frame, m (the table's own frame, tableScene.ts): the shelf's felt's front corners,
 * the chapter card's top, the units' tops, the relief's plinth with its highest ground, and the signs' tops. */
function framePoints(size: OverviewFrame): THREE.Vector3[] {
  const feltX0 = SHELF.cardX - CHAPTER_CARD.wM / 2 - 0.1, feltX1 = SHELF.x1 + 0.1, front = SHELF.z + 0.26, y = TABLE.top + 0.024;
  const near = TABLE.reliefZ + size.d / 2 + 0.04, far = TABLE.reliefZ - size.d / 2 - 0.04, hx = TABLE.relief / 2 + 0.04, ground = TABLE.top + 0.03 + size.top;
  const v = (a: number, b: number, c: number) => new THREE.Vector3(a, b, c);
  return [
    v(feltX0, y, front), v(feltX1, y, front),
    v(SHELF.cardX - CHAPTER_CARD.wM / 2, TABLE.top + 0.18, SHELF.z - 0.06), v(SHELF.cardX + CHAPTER_CARD.wM / 2, TABLE.top + 0.18, SHELF.z - 0.06),
    v(SHELF.x0, y + 0.18, SHELF.z - 0.1), v(SHELF.x1, y + 0.18, SHELF.z - 0.1),
    v(-hx, TABLE.top + 0.03, near), v(hx, TABLE.top + 0.03, near), v(-hx, TABLE.top + 0.03, far), v(hx, TABLE.top + 0.03, far),
    v(-hx, ground, far), v(hx, ground, far), ...size.signs,
  ];
}

/** The overview at `pitchDeg` below the horizontal: the camera as near as every frame point allows at `aspect`, the
 * shelf's front on the frame's foot, the rest centred across (a fixed look: each edge of the frame is a plane linear
 * in the camera's place, so the nearest place is found in closed form). */
function fitOverview(aspect: number, x: number, size: OverviewFrame, pitchDeg: number): Shot {
  const p = THREE.MathUtils.degToRad(pitchDeg), f = new THREE.Vector3(0, -Math.sin(p), -Math.cos(p)), u = new THREE.Vector3(0, Math.cos(p), -Math.sin(p));
  const ty = Math.tan(THREE.MathUtils.degToRad(OVERVIEW.fov / 2)) * (1 - OVERVIEW.margin), tx = ty * aspect;
  const pts = framePoints(size).map(q => ({ x: q.x, y: q.dot(u), z: q.dot(f) }));
  // (The camera at s along x, w along u and t back along the view: a point's x - s within tx (z + t), its y - w within
  // ty (z + t). The least t for which some s and w fit, then s and w.)
  let t = -Infinity;
  for (const a of pts) for (const b of pts) t = Math.max(t, ((a.x - b.x) / tx - a.z - b.z) / 2, ((a.y - b.y) / ty - a.z - b.z) / 2);
  let sLo = -Infinity, sHi = Infinity, wHi = Infinity;
  for (const q of pts) { sLo = Math.max(sLo, q.x - tx * (q.z + t)); sHi = Math.min(sHi, q.x + tx * (q.z + t)); wHi = Math.min(wHi, q.y + ty * (q.z + t)); }
  const pos = new THREE.Vector3((sLo + sHi) / 2 + x, 0, 0).addScaledVector(u, wHi).addScaledVector(f, -t);
  const dist = (pos.y - TABLE.top) / Math.sin(p);
  return { pos, look: pos.clone().addScaledVector(f, dist), fov: OVERVIEW.fov };
}

/** The view of mission `id`: its sign and every road its enemies come in on, framed from the front and above, close
 * enough that the shelf leaves the frame (the owner, 2026-12-07: the camera frames the mission's area). */
export function focusOf(scene: TableScene, id: string, aspect = 16 / 9): Shot {
  const f = scene.flags.get(id), sign = new THREE.Vector3();
  if (!f) return overview(aspect, 0);
  f.group.getWorldPosition(sign);
  const area = new THREE.Box3().expandByPoint(sign);
  for (const road of f.roads) area.expandByPoint(scene.world(road.getPoint(0))).expandByPoint(scene.world(road.getPoint(1)));
  const look = area.getCenter(new THREE.Vector3()), size = area.getSize(new THREE.Vector3());
  // (The sign stands up from the sand, open in focus: the look raised toward its panel; the distance from the area's
  // spread, wider screens a little nearer.)
  look.y = TABLE.top + 0.34;
  const spread = Math.max(0.55, size.x / Math.min(1.6, aspect / 1.1), size.z * 1.4), dist = 0.7 + spread * 1.15;
  return { pos: look.clone().add(new THREE.Vector3(-0.08, 0.62, 0.78).normalize().multiplyScalar(dist)), look, fov: 40 };
}

/** The room's view: down the row of tables from its near end, the first table near, the rest going into the room, the
 * boards over them (a narrower screen stands back). */
export function roomShot(room: Pick<Room, 'x'>, n: number, aspect: number): Shot {
  const mid = room.x(n - 1) / 2, back = Math.max(1, 1.78 / aspect);
  // (From beside the first table, looking down the row: the near tables fill the frame's foot, the rest and the end
  // wall's map close it; no empty floor.)
  return { pos: new THREE.Vector3(room.x(0) - 4.6 * back, 3.4, 3.9 * back), look: new THREE.Vector3(mid + 2.2, 1.15, -1.1), fov: 46 };
}

/** The look at seat `k`'s table from the room (a locked one under its sheet, its board over it); `near` closer, for the
 * end of the unlock's push-in. */
export function seatShot(room: Pick<Room, 'x'>, k: number, near = false): Shot {
  const x = room.x(k);
  return near ? { pos: new THREE.Vector3(x - 0.7, 2.75, 3.7), look: new THREE.Vector3(x, 1.45, -1.2), fov: 44 } : { pos: new THREE.Vector3(x - 0.9, 2.6, 3.9), look: new THREE.Vector3(x, 1.25, -0.9), fov: 44 };
}
