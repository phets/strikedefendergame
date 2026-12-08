/**
 * The endless table (a video game's chapter screen; the owner's "infinite table", 2026-12-08): no room round it, one
 * wooden top running past every edge of the picture, each chapter's sand table on it side by side in the order of
 * play, each under its own warm lamp, its pool falling off into the dark; a board in front of each.
 *
 * - **Open:** painted, its lamp lit.
 * - **Locked:** its relief under a dust sheet, its lamp turned low, a brass padlock on the table before it, and on its board a
 *   red padlock with the stars got of those needed, lit.
 * - **To come** (no area yet): a dust sheet over a lump, a padlock, only its number on the board.
 * - **Unlocking** (`unlock`), the moment: the padlock springs and is pushed aside, the lamp catches (a tungsten red
 *   first, a stutter), the sheet is pulled off, the paint sweeps across the plaster, the board's padlock goes.
 *
 * The chapter in play is the full table (tableScene.ts), set on its seat (`place`); the others are far tables, relief
 * and paint only (relief.ts), built after the first frame (`buildFar`). Pure picture: the screen (tableScreen.ts) owns
 * the camera, the presses and the time.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import type { Balance } from '../../rules/spec';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import { TABLE } from './tableScene';
import { waitNextFrame } from './relief';
import { steadyShadowPass } from '../../render/core/steadyShadowPass';
import { lampPower, ROOM_LAMP, lightRoom } from './roomLights';
import { drawBoard, drawNeed, seatOf, type Built } from './roomSeat';
import { createShadowLamp } from './shadowLamp';
import { farTable } from './farTable';
import { tableWood } from './roomMaterials';

/** The seats' spacing along the table, m. */
const SPACING_M = 4.6;
/** The table top's size, m: far past every edge of any view (the dark and the fog take it before its edges). */
const TOP_M = { w: 160, d: 90 } as const;
/** The dark round the lamps' pools: the background's colour, and the fog's start and end, m from the camera. */
const DARK = { color: 0x07080a, fogFrom: 9, fogTo: 30 } as const;

/** The lamps' own colour (the unlock's tungsten red warms to it). */
const LAMP_COLOR = new THREE.Color(ROOM_LAMP.color);

/** The unlock's beat, s from its start: the padlock springs and is pushed aside, the lamp catches, the sheet comes off, the paint
 * sweeps, the board clears. */
export const UNLOCK = { lock: [0.15, 0.8], lamp: [0.35, 1.45], sheet: [0.9, 1.9], paint: [1.5, 3.1], board: 3.2, end: 3.6 } as const;

/** A chapter's place on the table: its chapter (none: to come), its number, its name, its state, and toward a locked
 * one the stars got of those needed. */
export interface Seat { chapter?: Chapter; n: number; name: string; state: 'open' | 'locked' | 'coming'; stars?: number; need?: number }

/** The endless table, built: its scene, and what the screen moves and reads. */
export interface Room {
  scene: THREE.Scene;
  /** Seat `k`'s middle along the table (x), m. */
  x(k: number): number;
  /** Over each seat's table, for its hit area in the view down the row. */
  hits: readonly THREE.Object3D[];
  /** Builds the locked and coming seats' tables not built yet, or seat `k`'s alone (a relief's making is a long task:
   * a chapter's is made from its whole area, so each is made only once its chapter is turned to, the start and the
   * first chapter paying for none of the others', 2026-12-01). */
  buildFar(k?: number): Promise<void>;
  /** Every seat with nothing on it yet given a sheet over a lump (a chapter's own relief comes with buildFar). */
  lumps(): Promise<void>;
  /** Sets chapter table `g` (tableScene.ts) on seat `k`, as it stands in focus: every open chapter's table is there at
   * once, so focusing one only moves the camera. A locked seat's is hidden under its sheet's relief until `reveal`. */
  place(k: number, g: THREE.Group): void;
  /** Seat `k`'s table shown in place of its locked relief (the unlock's end: the same relief, in the same place). */
  reveal(k: number): void;
  /** Seat `k`'s table in focus from time `t`, s: the shadow lamp handed over to it, the shadows faded out on the table
   * left and in on this one (its light otherwise the same). */
  focus(k: number, t: number): void;
  /** Plays seat `k`'s unlocking from time `t`, s. */
  unlock(k: number, t: number): void;
  /** Moves what moves at time `t`, s (the lamps' sway, an unlock). */
  update(t: number): void;
}

/** The endless table for `seats` (the first the order of play's first; their chapters' missions in `missions`, laid
 * over the table `balance`), the full table's lamp casting shadows where `shadows`. */
export async function buildRoom(seats: readonly Seat[], missions: Readonly<Record<string, Mission>>, balance: Balance, shadows: boolean, ktx2: KTX2Loader): Promise<Room> {
  const scene = new THREE.Scene(), xOf = (k: number) => k * SPACING_M;
  // (Its shadow pass's material keeps its version: src/render/core/steadyShadowPass.ts.)
  steadyShadowPass(scene);
  scene.background = new THREE.Color(DARK.color);
  scene.fog = new THREE.Fog(DARK.color, DARK.fogFrom, DARK.fogTo);
  // The top, under every seat and on past every edge (its middle under the row's).
  const top = new THREE.Mesh(new THREE.PlaneGeometry(TOP_M.w, TOP_M.d), tableWood());
  top.rotation.x = -Math.PI / 2; top.position.set(xOf(seats.length - 1) / 2, TABLE.top, 0); top.receiveShadow = true;
  scene.add(top);
  const shadowSpot = lightRoom(scene, shadows);

  await waitNextFrame();
  const built: Built[] = [];
  // (A frame drawn between seats: built again behind the result, the table must not hold the page's frames.)
  for (const [k, seat] of seats.entries()) { built.push(seatOf(seat, k, xOf, scene)); await waitNextFrame(); }
  const shadow = createShadowLamp(shadowSpot, built);
  /** The far tables' building, one call after another (buildFar). */
  let farQueue: Promise<void> = Promise.resolve();
  /** Each seat's chapter table, where one is set (place). */
  const tables: (THREE.Group | null)[] = built.map(() => null);

  const room: Room = {
    scene, x: xOf, hits: built.map(seatBuilt => seatBuilt.hit),
    buildFar(k) {
      // (One call at a time: a later call finds the tables an earlier one built, and builds only those still missing.)
      farQueue = farQueue.then(async () => {
        for (const [j, seatBuilt] of built.entries()) {
          if ((k !== undefined && j !== k) || seatBuilt.seat.state === 'open') continue;
          // (Built: a chapter's relief made, or a seat to come's lump.)
          if (seatBuilt.seat.chapter ? seatBuilt.relief : seatBuilt.far.children.length) continue;
          await farTable(seatBuilt, missions, balance, ktx2);
        }
      });
      return farQueue;
    },
    lumps() {
      farQueue = farQueue.then(async () => { for (const seatBuilt of built) if (!seatBuilt.far.children.length) await farTable(seatBuilt, missions, balance, ktx2, true); });
      return farQueue;
    },
    place(k, g) {
      const seatBuilt = built[k];
      if (!seatBuilt) return;
      tables[k]?.removeFromParent();
      tables[k] = g;
      g.position.x = xOf(k);
      g.visible = seatBuilt.seat.state === 'open';
      seatBuilt.far.visible = !g.visible;
      scene.add(g);
    },
    reveal(k) {
      const seatBuilt = built[k], g = tables[k];
      if (!seatBuilt || !g) return;
      g.visible = true; seatBuilt.far.visible = false;
    },
    focus: (k, t) => shadow.focus(k, t),
    unlock(k, t) { const seatBuilt = built[k]; if (seatBuilt && seatBuilt.seat.state === 'locked') seatBuilt.unlockAt = t; },
    update(t) {
      for (const [k, seatBuilt] of built.entries()) {
        seatBuilt.lampRig.rotation.z = Math.sin(t * 1.1 + k * 1.7) * 0.012; seatBuilt.lampRig.rotation.x = Math.sin(t * 0.8 + 1 + k) * 0.008;
        if (seatBuilt.unlockAt >= 0) unlocking(k, seatBuilt, t - seatBuilt.unlockAt);
      }
      shadow.update(t);
    },
  };

  /** Seat `seatBuilt` (the `k`-th) `u` s into its unlocking. */
  function unlocking(k: number, seatBuilt: Built, u: number): void {
    const into = (span: readonly [number, number]) => Math.min(1, Math.max(0, (u - span[0]) / (span[1] - span[0])));
    // The padlock: its shackle springs, then it is pushed aside, turning, and lies there open.
    if (seatBuilt.lock) {
      const spring = into([UNLOCK.lock[0], UNLOCK.lock[0] + 0.12]), aside = into([UNLOCK.lock[0] + 0.2, UNLOCK.lock[1]]), e = 1 - (1 - aside) ** 3;
      (seatBuilt.lock.children[2] as THREE.Mesh).position.y = -0.105 + 0.03 * spring;
      seatBuilt.lock.position.x = seatBuilt.x + 0.45 * e; seatBuilt.lock.rotation.z = 0.9 * e;
    }
    // The lamp: up from low, a tungsten red first, full in about a second, a stutter as it catches.
    const warm = into(UNLOCK.lamp), stutter = u > UNLOCK.lamp[0] && u < UNLOCK.lamp[0] + 0.4 ? (Math.sin(u * 60) > 0.2 ? 1 : 0.3) : 1;
    const low = lampPower(false), power = low + (ROOM_LAMP.power - low) * warm * warm * stutter, spot = k === shadow.fullAt ? shadowSpot : seatBuilt.spot;
    spot.intensity = power;
    spot.color.setRGB(1, 0.6 + 0.4 * warm ** 1.8, 0.35 + 0.65 * warm ** 2.6).multiply(LAMP_COLOR);
    // The sheet pulled off toward the back, lifting, then gone.
    if (seatBuilt.sheet) {
      const off = into(UNLOCK.sheet), e = off * off;
      seatBuilt.sheet.position.set(0, 0.3 * Math.sin(Math.PI * off), -1.6 * e);
      seatBuilt.sheet.rotation.x = -0.5 * e;
      seatBuilt.sheet.visible = off < 1;
    }
    // The paint swept across the plaster.
    if (seatBuilt.edge) seatBuilt.edge.value = -0.4 + 1.7 * into(UNLOCK.paint);
    // The board: open now, its padlock and figures gone.
    if (u >= UNLOCK.board && seatBuilt.seat.state === 'locked') {
      seatBuilt.seat = { ...seatBuilt.seat, state: 'open' };
      seatBuilt.board.redraw(p => drawBoard(p, seatBuilt.seat)); seatBuilt.glow.redraw(p => drawNeed(p, seatBuilt.seat));
    }
    if (u >= UNLOCK.end) seatBuilt.unlockAt = -1;
  }

  return room;
}
