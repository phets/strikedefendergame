/**
 * The chapter screen's camera views (a video game's endless table, tableScreen.ts): over the whole table, a mission's
 * sign, the battle's camera on the table, the chooser; and the ease the camera moves with.
 * Pure: each takes what it looks at as its arguments.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { CameraState } from '../../contract/snapshot';
import { EXAGGERATION } from './relief';
import { TABLE, type TableScene } from './tableScene';
import { matWidth, SHELF, shelfRow } from './tableShelf';
import { CARD_TAB, CHAPTER_CARD } from './chapterCard';
import { FAN } from './flagFan';

/** A view of the camera: where it stands, what it looks at, its field of view (deg). */
export interface Shot { pos: THREE.Vector3; look: THREE.Vector3; fov: number }

/** The battle's field of view (src/render/view.ts), deg. */
export const BATTLE_FOV = 35;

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

/** The overview (the owner, 2026-12-08, of the tries at 30, 45 and 60 deg: 60, closer and looking down more, the shelf
 * along the frame's foot, the map filling the rest): its look down below the horizontal, deg, its field of view, deg,
 * the margin kept inside the frame's edges, a share of each half, and the dolly: the camera moved back along its own
 * view, its distance to the table that many times the nearest fit's (the owner, 2026-12-09: the map and the units
 * "dollied back a little bit (rather than zoomed out)", a margin of table around them). */
export const OVERVIEW = { pitch: 60, fov: 40, margin: 0.03, dolly: 1.12 } as const;

/** What the overview frames of a table: the relief's depth and its highest ground along its back edge over its foot,
 * m, and its signs' tops (the table's own frame). */
interface OverviewFrame { d: number; top: number; signs: THREE.Vector3[] }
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

/** The view over the whole table at `x` along the room, framing a relief of `size` at the overview's look down
 * (OVERVIEW.pitch): the shelf along the frame's foot, the map filling the rest. */
export function overview(aspect: number, x: number, size: OverviewFrame = FRAME_GUESS): Shot {
  return fitOverview(aspect, x, size, OVERVIEW.pitch);
}

/** What the overview keeps in its frame, m (the table's own frame, tableScene.ts): the shelf's felt's front corners,
 * the chapter card's top and its index tab, the units' tops, the relief's plinth with its highest ground, and the signs' tops. */
function framePoints(size: OverviewFrame): THREE.Vector3[] {
  const row = shelfRow(matWidth(TABLE.relief), 9), feltX0 = -matWidth(TABLE.relief) / 2, feltX1 = -feltX0, front = SHELF.z + 0.26, y = TABLE.top + 0.024;
  const near = TABLE.reliefZ + size.d / 2 + 0.04, far = TABLE.reliefZ - size.d / 2 - 0.04, hx = TABLE.relief / 2 + 0.04, ground = TABLE.top + 0.03 + size.top;
  const v = (a: number, b: number, c: number) => new THREE.Vector3(a, b, c);
  return [
    v(feltX0, y, front), v(feltX1, y, front),
    v(row.cardX - CHAPTER_CARD.wM / 2, TABLE.top + 0.18, SHELF.z - 0.06), v(row.cardX + CHAPTER_CARD.wM / 2, TABLE.top + 0.18, SHELF.z - 0.06),
    // (The card's index tab standing up over its top edge.)
    v(row.cardX + CARD_TAB.xM, TABLE.top + 0.18 + CARD_TAB.hM * 0.5, SHELF.z - 0.06 - CARD_TAB.hM * 0.87),
    v(row.standX[0]!, y + 0.18, SHELF.z - 0.1), v(row.standX[8]!, y + 0.18, SHELF.z - 0.1),
    v(-hx, TABLE.top + 0.03, near), v(hx, TABLE.top + 0.03, near), v(-hx, TABLE.top + 0.03, far), v(hx, TABLE.top + 0.03, far),
    v(-hx, ground, far), v(hx, ground, far), ...size.signs,
  ];
}

/** The overview at `pitchDeg` below the horizontal: the camera as near as every frame point allows at `aspect`, the
 * shelf's front on the frame's foot, the rest centred across, then dollied back OVERVIEW.dolly times as far (a fixed look: each edge of the frame is a plane linear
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
  const near = new THREE.Vector3((sLo + sHi) / 2 + x, 0, 0).addScaledVector(u, wHi).addScaledVector(f, -t);
  const dist = (near.y - TABLE.top) / Math.sin(p), look = near.clone().addScaledVector(f, dist);
  // (Then dollied back along the view: the same look, OVERVIEW.dolly times as far.)
  return { pos: look.clone().addScaledVector(f, -dist * OVERVIEW.dolly), look, fov: OVERVIEW.fov };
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

/** How far the chooser's view is moved on toward the far side of the table, m: the row of dossiers a little lower in
 * the frame, the game's title's shadow in the wood above it (the owner, 2026-12-08). */
export const CHOOSER_DROP_M = 0.25;

/** The chooser's view: the overview's look, moved along to the table's middle (the overview leans toward the chapter
 * card) and on by CHOOSER_DROP_M, the row of dossiers across its lower half. */
export function chooserShot(aspect: number): Shot {
  const s = overview(aspect, -overview(aspect, 0).look.x);
  s.pos.z -= CHOOSER_DROP_M; s.look.z -= CHOOSER_DROP_M;
  return s;
}
