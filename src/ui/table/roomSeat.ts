/**
 * A seat on the endless table (a video game's chapter screen): its board on the table in front of it (the chapter's
 * number and name, a locked one's padlock and stars needed), its lamp, its padlock and its dust sheet.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { padlock } from './padlock';
import { box, face, TYPEFACE, INK, paint, type Painted, type Pen } from './tableArt';
import type { Relief } from './relief';
import { TABLE } from './tableScene';
import { seatLamp } from './roomLights';
import { CLOTH } from './roomMaterials';
import type { Seat } from './room';

/** The boards: their width and height, where each lies in front of its seat (its near edge's z), and how far it is
 * tipped up off the table toward the viewer (rad: low, so it hides nothing of the shelf behind it). All m. */
const BOARD = { w: 2.7, h: 0.58, z: 2.1, tip: 0.15 } as const;
/** Where a locked seat's padlock lies on the table (z, m: between the relief and the board). */
const LOCK_Z_M = 0.8;
/** How high at least the model's shape shows under a dust sheet, m (its relief's highest point raised to it). */
const SHEET_RISE = 0.11;

/** A seat as built: its seat, its x, its lamp, its board, its far relief, its sheet and padlock, and the unlock's start. */
export interface Built {
  seat: Seat; x: number;
  spot: THREE.SpotLight; lampRig: THREE.Group;
  board: Painted; glow: Painted; far: THREE.Group; relief: Relief | null; edge: { value: number } | null;
  sheet: THREE.Mesh | null; lock: THREE.Group | null; hit: THREE.Object3D; unlockAt: number;
}

/** A board's painting: the chapter's number and name; locked, the red padlock (to come: only the number and it). */
export function drawBoard(p: Pen, s: Seat): void {
  p.ground('#4c5136', 0.1, s.n + 2);
  p.g.strokeStyle = '#2a2c22'; p.g.lineWidth = 14; p.g.strokeRect(7, 7, p.w - 14, p.h - 14);
  const open = s.state === 'open', ink = open ? INK.light : 'rgba(235,230,208,.55)';
  p.text(`${s.n}`, 74, p.h / 2 + 6, 150, ink, TYPEFACE.num, 'center');
  if (s.state !== 'coming') p.text(s.name, 156, p.h / 2 + 4, 120, ink, TYPEFACE.name, 'left', { most: open ? p.w - 196 : p.w - 640 });
  if (!open) p.glyph('lock', p.w - (s.state === 'coming' ? 110 : 470), p.h / 2, 120, INK.red);
}
/** A locked board's lit figures: a star and the stars got of those needed, in the lamps' gold. */
export function drawNeed(p: Pen, s: Seat): void {
  p.g.clearRect(0, 0, p.w, p.h);
  if (s.state !== 'locked' || !s.need) return;
  p.star(p.w - 360, p.h / 2, 48, true, '#ffcf6a');
  p.text(`${s.stars ?? 0}/${s.need}`, p.w - 44, p.h / 2 + 6, 128, '#ffcf6a', TYPEFACE.num, 'right', { glow: 18 });
}

/** A dust sheet draped over `relief` (its frame's, the relief's middle at the origin, its foot at y = 0), or over a lump
 * where there is none (a chapter to come); its edges falling to the table, a few folds. */
export function dustSheet(relief: Relief | null, seed: number): THREE.Mesh {
  const w = (relief?.w ?? TABLE.relief) + 0.3, d = (relief?.d ?? 1.05) + 0.3, nx = 72, nz = 40, geometry = new THREE.PlaneGeometry(w, d, nx, nz);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position as THREE.BufferAttribute, cut = relief?.cut;
  /** The model's height under (x, z) of the sheet's frame (0 off the model). */
  const under = (x: number, z: number) => {
    if (!relief || !cut || Math.abs(x) > relief.w / 2 || Math.abs(z) > relief.d / 2) return 0;
    const ax = cut.x0 + ((x + relief.w / 2) / relief.w) * (cut.x1 - cut.x0), ay = cut.y1 - ((z + relief.d / 2) / relief.d) * (cut.y1 - cut.y0);
    return relief.at(ax, ay).y;
  };
  const lumps = Array.from({ length: 7 }, (_, k) => [Math.sin(seed * 7.1 + k * 2.3) * w * 0.36, Math.cos(seed * 3.7 + k * 1.9) * d * 0.3, 0.08 + (0.09 * ((k * 37 + seed * 11) % 5)) / 5, 0.18 + 0.12 * (k % 3)] as const);
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k);
    // Over the model: its highest point near (the cloth spans the valleys), a little above; off it, falling to the wood.
    let y = 0;
    if (relief) for (const [dx, dz] of [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]] as const) y = Math.max(y, under(x + dx, z + dz));
    // (Raised to read: a low coast's model, Lübeck Bay's, would leave the sheet flat; its land shows under the cloth.)
    if (relief) y *= Math.max(1, SHEET_RISE / Math.max(1e-3, relief.top));
    else for (const [lx, lz, h, r] of lumps) y += h * Math.exp(-((x - lx) ** 2 + (z - lz) ** 2) / (r * r));
    const inside = Math.min(1, Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)) / 0.2), drape = inside * inside * (3 - 2 * inside);
    // The cloth's own body: a slow billow, long ridges running back from the front, a few creases across; always above
    // the model (never through it).
    const billow = 0.06 * (0.5 + 0.5 * Math.sin(x * 2.3 + seed) * Math.sin(z * 3.1 + seed * 2));
    const fold = 0.035 * Math.abs(Math.sin(x * 11 + Math.sin(z * 5 + seed) * 2.5)) * (0.6 + 0.4 * Math.sin(z * 4 + x)) + 0.006 * Math.abs(Math.sin(z * 23 + x * 7));
    pos.setY(k, (y + 0.025 + billow + fold) * drape - 0.035 * (1 - drape));
  }
  geometry.computeVertexNormals();
  const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: CLOTH, roughness: 1 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Seat `seat` (the `k`-th, its middle at `xOf(k)`) built in `scene`: its lamp, its board lying tipped up in front of
 * it, its hit area, its padlock while not open. */
export function seatOf(seat: Seat, k: number, xOf: (k: number) => number, scene: THREE.Scene): Built {
  const x = xOf(k), open = seat.state === 'open', far = new THREE.Group(), lamp = seatLamp(open);
  far.position.set(x, 0, 0);
  lamp.rig.position.x = x;
  const board = new THREE.Group(), plate = box(BOARD.w, BOARD.h, 0.04, 0x4c5136, { rough: 0.7, metal: 0.25, r: 0.01 }), px = Math.round(((BOARD.w - 0.06) / (BOARD.h - 0.03)) * 300);
  const art = paint(px, 300, p => drawBoard(p, seat)), front = face(BOARD.w - 0.06, BOARD.h - 0.03, art.texture);
  const glow = paint(px, 300, p => drawNeed(p, seat)), shine = face(BOARD.w - 0.06, BOARD.h - 0.03, glow.texture, 1.3);
  front.position.z = 0.0205; shine.position.z = 0.022;
  board.add(plate, front, shine);
  // (Its foot on the table, tipped up from lying flat toward the viewer.)
  board.rotation.x = -Math.PI / 2 + BOARD.tip;
  board.position.set(x, TABLE.top + (BOARD.h / 2) * Math.sin(BOARD.tip) + 0.02, BOARD.z - (BOARD.h / 2) * Math.cos(BOARD.tip));
  const hit = new THREE.Object3D(); hit.position.set(x, TABLE.top + 0.25, -0.2);
  scene.add(far, lamp.rig, board, hit);
  let lock: THREE.Group | null = null;
  if (!open) { lock = padlock(); lock.rotation.x = -Math.PI / 2; lock.position.set(x, TABLE.top + 0.001, LOCK_Z_M); scene.add(lock); }
  return { seat, x, spot: lamp.spot, lampRig: lamp.rig, board: art, glow, far, relief: null, edge: null, sheet: null, lock, hit, unlockAt: -1 };
}
