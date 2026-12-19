/**
 * The ops room alive (in the strike video game; the ops-room main screen, `?room=ops`; the owner, 2026-12-19: "denser,
 * alive, and AAA"; no people in it, only their traces; life from moving light and air and from working machines): the
 * room's air (roomAir.ts: the dust in the screen's beam, the mug's steam) and its machines
 * (roomMachines.ts: the clock, the phones' lamps, roomTv.ts: the recon TV, a faltering tube, the map's pulsing lamps), set up
 * over a built room and moved each frame. No sound. Pure picture: nothing here decides anything in the game.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { clearHaze, placeHaze, stirHaze, type HazePlace } from './roomHaze';
import { createBeamDust, createSteam, SCREEN_DUST, STEAM, TABLE_DUST, type Beam, type ClearFace } from './roomAir';
import { createBoardLamps, createClock, createPhoneLamps, createTubeFlicker, type Moving } from './roomMachines';
import { projectorOf, type ScreenPlace } from './roomScreens';
import { createReconTv } from './roomTv';

/** The room alive: `tick` each frame with the screen's time and its projectors' light (the screen's, the table's: 0 to
 * 1); `dispose` on leaving. */
export interface RoomAlive { tick(tS: number, screenOn: number, tableOn: number): void; dispose(): void }

/** What the room's life is set over: the scene, the room built, its own lights (the live mode's among them), its
 * screen's place (none: no dust), the map's face on its table (kept clear of the steam), and the table projector's lens. */
interface AliveParts { scene: THREE.Scene; room: THREE.Object3D; lights: readonly THREE.Light[]; screen?: ScreenPlace; map: ClearFace; tableLens: THREE.Vector3 }

/** The picture's share of the screen (the board's picture: roomLights.ts SPILL's frame, 4:3 of the screen's height). */
const PICTURE = { high: 0.84, aspect: 4 / 3 } as const;

/** The screen's picture as the beam's end (from its projector's lens, roomScreens.ts projectorOf). */
function beamOf(s: ScreenPlace): Beam {
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), s.front).normalize(), h = s.h * PICTURE.high;
  return { lens: projectorOf(s), mid: s.mid.clone(), halfW: right.multiplyScalar(Math.min(s.w, h * PICTURE.aspect) / 2), halfH: new THREE.Vector3(0, h / 2, 0) };
}

/** The faces kept clear of the air: the screen's fabric, the see-through map, the map table's map. */
function clearFaces(p: AliveParts): ClearFace[] {
  const out: ClearFace[] = [];
  if (p.screen) out.push({ mid: p.screen.mid.clone(), halfA: new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), p.screen.front).normalize().multiplyScalar(p.screen.w / 2), halfB: new THREE.Vector3(0, p.screen.h / 2, 0) });
  const board = p.room.getObjectByName('ops room york board map');
  if (board) out.push(flatFace(new THREE.Box3().setFromObject(board)));
  out.push(p.map);
  return out;
}

/** A thin box `b`'s face (its thinnest side its normal). */
function flatFace(b: THREE.Box3): ClearFace {
  const s = b.getSize(new THREE.Vector3()).multiplyScalar(0.5), mid = b.getCenter(new THREE.Vector3());
  const axes = [new THREE.Vector3(s.x, 0, 0), new THREE.Vector3(0, s.y, 0), new THREE.Vector3(0, 0, s.z)].sort((a, c) => a.lengthSq() - c.lengthSq());
  return { mid, halfA: axes[1]!, halfB: axes[2]! };
}

/** An origin among the props (`steam_origin`): an empty's place, or a kept mesh's box's middle, and its radius (its
 * `userData.radius`, m; none: not given). */
function originOf(room: THREE.Object3D, part: string): { at: THREE.Vector3; radiusM: number | null } | null {
  let found: THREE.Object3D | null = null;
  room.traverse(o => { if (!found && o.name.includes(part)) found = o; });
  if (!found) return null;
  const o = found as THREE.Object3D;
  o.updateWorldMatrix(true, false);
  const at = (o as THREE.Mesh).isMesh ? new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()) : o.getWorldPosition(new THREE.Vector3());
  const r = Number((o.userData as { radius?: unknown }).radius);
  return { at, radiusM: Number.isFinite(r) && r > 0 ? r * o.getWorldScale(new THREE.Vector3()).x : null };
}

/** Where the stale smoke lies (roomHaze.ts): the room's floor and ceiling (its box), the two beams, the troughs' covers. */
function hazePlace(p: AliveParts, tableBeam: Beam, faces: readonly ClearFace[]): HazePlace {
  const box = new THREE.Box3().setFromObject(p.room), troughs: THREE.Vector3[] = [];
  for (let k = 0; ; k++) {
    const cover = p.room.getObjectByName(`ops room trough diffuser ${k}`);
    if (!cover) break;
    troughs.push(new THREE.Box3().setFromObject(cover).getCenter(new THREE.Vector3()));
  }
  return { floorY: box.min.y, ceilingY: box.max.y, screenBeam: p.screen ? beamOf(p.screen) : null, tableBeam, troughs, faces };
}

/** The room's life over `p`: what it finds of it set up, the rest (props not in the file yet) left out. */
export function createRoomAlive(p: AliveParts): RoomAlive {
  const faces = clearFaces(p), meshes: THREE.InstancedMesh[] = [];
  const dust = p.screen ? createBeamDust(SCREEN_DUST, beamOf(p.screen), faces) : null;
  if (dust) meshes.push(dust.mesh);
  // (The table's beam's dust over the map itself: not kept off the map's face, only off the screen and the board.)
  const tableBeam: Beam = { lens: p.tableLens.clone(), mid: p.map.mid.clone(), halfW: p.map.halfA.clone(), halfH: p.map.halfB.clone() };
  const tableDust = createBeamDust(TABLE_DUST, tableBeam, faces.filter(f => f !== p.map));
  meshes.push(tableDust.mesh);
  const wisps: { set(tS: number): void }[] = [];
  const coffee = originOf(p.room, 'steam_origin');
  if (coffee) {
    const w = createSteam('ops room steam', STEAM, coffee.at, coffee.radiusM, faces);
    meshes.push(w.mesh); wisps.push(w);
  }
  p.room.updateMatrixWorld(true);
  const machines = [createClock(p.room), createPhoneLamps(p.room), createTubeFlicker(p.room, p.lights), createBoardLamps(p.room), createReconTv(p.room)].filter((m): m is Moving => m !== null);
  for (const m of meshes) p.scene.add(m);
  const air = hazePlace(p, tableBeam, faces);
  placeHaze(air);
  // (What of it the room has: the props come from 3D Models, one by one.)
  console.info(`ops room alive: ${[...meshes.map(m => m.name.replace('ops room ', '')), `${machines.length} machines`, `haze ${air.floorY.toFixed(2)} to ${air.ceilingY.toFixed(2)} m, ${air.troughs.length} troughs`].filter(Boolean).join(', ')}`);
  return {
    tick(tS, screenOn, tableOn) {
      dust?.set(tS, screenOn);
      tableDust.set(tS, tableOn);
      stirHaze(tS, screenOn, tableOn);
      for (const w of wisps) w.set(tS);
      for (const m of machines) m.set(tS);
    },
    dispose() {
      clearHaze();
      for (const m of meshes) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); }
      for (const m of machines) m.dispose();
    },
  };
}
