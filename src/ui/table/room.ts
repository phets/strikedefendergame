/**
 * The map room (a video game's chapter screen; the owner's wish of 2026-11-27, the lead's notes on the mock-up): one
 * sand table a chapter, side by side along the bunker's back wall in the order of play, each under its own lamp hung on
 * a cord, a stencilled board on the wall above it.
 *
 * - **Open:** painted, its lamp lit, a faint haze in the lamp's cone.
 * - **Locked:** its relief under a dust sheet, its lamp off, a brass padlock on the table's edge, and on its board a red
 *   padlock with the stars got of those needed, lit.
 * - **To come** (no area yet): a dust sheet over a lump, a padlock, only its number on the board.
 * - **Unlocking** (`unlock`), the moment: the padlock springs and drops, the lamp catches (a tungsten red first, a
 *   stutter), the sheet is pulled off, the paint sweeps across the plaster, the board's padlock goes.
 *
 * The chapter in play is the full table (tableScene.ts), set on its seat's frame (`place`); the others are far tables,
 * relief and paint only (relief.ts), built after the room's first frame (`buildFar`). Round them the bunker:
 * a ceiling with beams, cable trays, a status board and a clock, a radio desk, filing cabinets, the situation map on
 * the end wall, a red lamp by the door (roomKit.ts). Pure picture: the screen (tableScreen.ts) owns the camera, the
 * presses and the time.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import type { Balance } from '../../rules/spec';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import type { StatusLine } from './roomKit';
import { TABLE } from './tableScene';
import { waitNextFrame } from './relief';
import { steadyShadowPass } from '../../render/core/steadyShadowPass';
import { buildShell, guardStripe, SPACING_M } from './roomShell';
import { ROOM_LAMP, lightRoom } from './roomLights';
import { cagesAndExtinguisher, doorAndCrates, furnishBackWall, hangMap } from './roomFurniture';
import { drawBoard, drawNeed, seatOf, type Built } from './roomSeat';
import { createShadowLamp } from './shadowLamp';
import { farTable } from './farTable';
import { woodGrain } from './roomMaterials';

/** The unlock's beat, s from its start: the padlock springs and drops, the lamp catches, the sheet comes off, the paint
 * sweeps, the board clears. */
export const UNLOCK = { lock: [0.15, 0.8], lamp: [0.35, 1.45], sheet: [0.9, 1.9], paint: [1.5, 3.1], board: 3.2, end: 3.6 } as const;

/** A chapter's place in the room: its chapter (none: to come), its number, its name, its state, and toward a locked
 * one the stars got of those needed. */
export interface Seat { chapter?: Chapter; n: number; name: string; state: 'open' | 'locked' | 'coming'; stars?: number; need?: number }

/** The map room, built: its scene, and what the screen moves and reads. */
export interface Room {
  scene: THREE.Scene;
  /** The lamps' haze, its own layer: drawn after the room's occlusion and added over it (in front of what it lights,
   * as haze is; its cones in the occlusion's normals darkened or paled the wall behind them). */
  haze: THREE.Scene;
  /** Seat `k`'s middle along the room (x), m. */
  x(k: number): number;
  /** Over each seat's table, for its hit area in the room's view. */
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
  /** Writes the status board again. */
  status(lines: readonly StatusLine[]): void;
  /** Moves what moves at time `t`, s (the lamps' sway, the clock, an unlock). */
  update(t: number): void;
}

/** The map room for `seats` (the first the order of play's first; their chapters' missions in `missions`, laid over
 * the table `balance`), the full table's lamp casting shadows where `shadows`. */
export async function buildRoom(seats: readonly Seat[], missions: Readonly<Record<string, Mission>>, balance: Balance, shadows: boolean, ktx2: KTX2Loader): Promise<Room> {
  const haze = new THREE.Scene(), scene = new THREE.Scene(), n = seats.length, xOf = (k: number) => k * SPACING_M, end = xOf(n - 1) + 3.1, start = -3.2, span = end - start;
  // (Its shadow pass's material keeps its version: src/render/core/steadyShadowPass.ts.)
  steadyShadowPass(scene);
  scene.background = new THREE.Color(0x07080a);
  scene.fog = new THREE.Fog(0x07080a, 18, 42);
  await buildShell(scene, ktx2, start, end, span);
  cagesAndExtinguisher(scene, start, end);
  guardStripe(scene, start, span);

  const shadowSpot = lightRoom(scene, shadows, end);

  await waitNextFrame();
  hangMap(scene, seats, end);

  await waitNextFrame();
  doorAndCrates(scene, seats, end);

  await waitNextFrame();
  const { clock, board } = furnishBackWall(scene, start, span, n, xOf);

  await waitNextFrame();
  // The seats.
  const grain = woodGrain(), built: Built[] = [];
  // (A frame drawn between seats, as between the room's other parts: built again behind the result, the room must not
  // hold the page's frames.)
  for (const [k, seat] of seats.entries()) { built.push(seatOf(seat, k, xOf, grain, scene, haze)); await waitNextFrame(); }
  const shadow = createShadowLamp(shadowSpot, built);
  /** The far tables' building, one call after another (buildFar). */
  let farQueue: Promise<void> = Promise.resolve();
  /** Each seat's chapter table, where one is set (place). */
  const tables: (THREE.Group | null)[] = built.map(() => null);

  const room: Room = {
    scene, haze, x: xOf, hits: built.map(seatBuilt => seatBuilt.hit),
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
    status: lines => board.show(lines),
    update(t) {
      clock.set(new Date());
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
    // The padlock: its shackle springs, then it drops to the floor and lies there.
    if (seatBuilt.lock) {
      const spring = into([UNLOCK.lock[0], UNLOCK.lock[0] + 0.12]), drop = into([UNLOCK.lock[0] + 0.2, UNLOCK.lock[1]]);
      (seatBuilt.lock.children[2] as THREE.Mesh).position.y = -0.105 + 0.03 * spring;
      // (To the floor: its body's foot 0.3 m under its top, drawn half as large again.)
      seatBuilt.lock.position.y = TABLE.top - 0.01 - (TABLE.top - 0.31) * drop * drop;
      seatBuilt.lock.rotation.z = 1.2 * drop; seatBuilt.lock.rotation.x = 0.4 * drop;
    }
    // The lamp: a tungsten red first, full in about a second, a stutter as it catches.
    const warm = into(UNLOCK.lamp), stutter = u > UNLOCK.lamp[0] && u < UNLOCK.lamp[0] + 0.4 ? (Math.sin(u * 60) > 0.2 ? 1 : 0.3) : 1, w = warm * stutter;
    const power = ROOM_LAMP.power * warm * warm * stutter;
    if (k === shadow.fullAt) shadowSpot.intensity = power; else seatBuilt.spot.intensity = power;
    seatBuilt.bulb.color.setRGB(0.05 + 3.95 * w, 0.045 + 3.555 * warm ** 1.8 * stutter, 0.04 + 2.96 * warm ** 2.6 * stutter);
    seatBuilt.haze.value = warm * warm * stutter;
    seatBuilt.cone.visible = seatBuilt.haze.value > 0.01;
    // The sheet pulled off toward the wall, lifting, then gone.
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
