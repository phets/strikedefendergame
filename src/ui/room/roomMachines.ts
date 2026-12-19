/**
 * The ops room's working machines and lamps (in the strike video game; the ops-room main screen, `?room=ops`; the
 * owner, 2026-12-19: the room alive with working machines, no people), driven by aliveTimes.ts's rhythms:
 *
 * - **The wall clock's hands** (the props' `clock_hand_hour`, `_minute`, `_second`, in the clock's live node tree)
 *   turned about the clock's middle (its origin), its face's normal (its +Z), to Zulu time; each hand's turn at rest
 *   read from where it lies (a hand modelled about its middle) or from its far tip (one modelled about its pivot).
 * - **A phone's line lamp** (`phone_lamp`, each phone's): lit red as a call comes in.
 * - **One trough's tube** (FLICKER_TROUGH): its live lights and its cover dimmed through a faltering.
 * - **The see-through map's mission lamps** (assets/room/york-map-lights.json): dimmed and brightened slowly on its
 *   lit face, only on the lamps' warm colours (the map's white lines past them untouched).
 *
 * A part the room lacks (the props not yet in the file) is left out without a word. Nothing allocated a frame.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, length, materialColor, mix, saturate, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import lampsFile from '../../../assets/room/york-map-lights.json';
import { clockAngles, flickerAt, lampPulseAt, phoneLampAt, type ClockHands } from './aliveTimes';

/** A part that moves with the time. */
export interface Moving { set(tS: number): void; dispose(): void }

/** The meshes in `room` whose name holds `part` (a prop's node: kept meshes carry it in their names). */
function meshesNamed(room: THREE.Object3D, part: string): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  room.traverse(o => { if ((o as THREE.Mesh).isMesh && o.name.includes(part)) out.push(o as THREE.Mesh); });
  return out;
}

/** The clock's hands, by their nodes' names. */
const HANDS = ['clock_hand_hour', 'clock_hand_minute', 'clock_hand_second'] as const;

/** A hand set up to turn in its clock's frame (the live prop's node tree, roomProps.ts: the clock's origin its middle,
 * its face looking along its +Z): its mesh, its distance from the middle on the face, its depth, its turn at rest. */
interface Hand { mesh: THREE.Mesh; r: number; z: number; rest: number }

/** The hand `mesh` as it rests in its clock's frame: its middle's place on the face (a hand modelled about its own
 * middle) or, a hand modelled about its pivot, its far tip's way. */
function handOf(mesh: THREE.Mesh): Hand {
  const p = mesh.position, r = Math.hypot(p.x, p.y);
  if (r > 1e-4) return { mesh, r, z: p.z, rest: Math.atan2(p.x, p.y) };
  const pos = mesh.geometry.getAttribute('position'), v = new THREE.Vector3();
  let best = -1, rest = 0;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyQuaternion(mesh.quaternion);
    if (v.x * v.x + v.y * v.y > best) { best = v.x * v.x + v.y * v.y; rest = Math.atan2(v.x, v.y); }
  }
  return { mesh, r: 0, z: p.z, rest };
}

/** The hand `h` turned to `turn` (from twelve, clockwise as seen from the front: about the clock's -Z). */
function turnHand(h: Hand, turn: number, q: THREE.Quaternion, z: THREE.Vector3): void {
  h.mesh.position.set(h.r * Math.sin(turn), h.r * Math.cos(turn), h.z);
  h.mesh.quaternion.setFromAxisAngle(z, -(turn - h.rest)).multiply(q);
}

/** The clock's hands in `room` (the wall clock's live node tree) turned to Zulu time; null without all three. */
export function createClock(room: THREE.Object3D): Moving | null {
  const meshes = HANDS.map(n => meshesNamed(room, n)[0]);
  if (meshes.some(m => !m)) return null;
  const hands = (meshes as THREE.Mesh[]).map(handOf), rests = hands.map(h => h.mesh.quaternion.clone());
  const z = new THREE.Vector3(0, 0, 1), angles: ClockHands = { hour: 0, minute: 0, second: 0 };
  return {
    set() {
      clockAngles(Date.now(), angles);
      turnHand(hands[0]!, angles.hour, rests[0]!, z);
      turnHand(hands[1]!, angles.minute, rests[1]!, z);
      turnHand(hands[2]!, angles.second, rests[2]!, z);
    },
    dispose() {},
  };
}

/** `mesh`'s material made its own node material (a clone: the props' atlas is shared), set on it. */
function asOwnNode(mesh: THREE.Mesh): THREE.MeshStandardNodeMaterial {
  // (A clone keeps the lights and the room's mark roomLights.ts gave the room's material.)
  const was = mesh.material as THREE.Material, m = (was as THREE.MeshStandardNodeMaterial).isNodeMaterial ? was.clone() as THREE.MeshStandardNodeMaterial : new THREE.MeshStandardNodeMaterial();
  if (!(was as THREE.MeshStandardNodeMaterial).isNodeMaterial) THREE.MeshStandardMaterial.prototype.copy.call(m, was as THREE.MeshStandardMaterial);
  mesh.material = m;
  return m;
}

/** A lit line lamp's red, and how bright it glows. */
const LINE_LAMP = { rgb: [1, 0.1, 0.04], glow: 3 } as const;

/** The phones' line lamps in `room` (`phone_lamp`), each lit as a call rings it; null without any. */
export function createPhoneLamps(room: THREE.Object3D): Moving | null {
  const lamps = meshesNamed(room, 'phone_lamp');
  if (!lamps.length) return null;
  const parts = lamps.map(mesh => {
    const on = uniform(0), m = asOwnNode(mesh);
    m.emissiveNode = vec3(...LINE_LAMP.rgb).mul(on).mul(LINE_LAMP.glow);
    return { on, m };
  });
  return {
    set(tS) { parts.forEach((p, k) => { p.on.value = phoneLampAt(tS, k, parts.length); }); },
    dispose() { for (const p of parts) p.m.dispose(); },
  };
}

/** The trough whose tube falters (opsLayout.json `troughs`, by its place in the list: the one over the screen's end of
 * the table). */
const FLICKER_TROUGH = 0;

/** The faltering trough's lights among `lights` (the live mode's: roomLiveLights.ts) and its cover in `room`, dimmed
 * together; null without either. */
export function createTubeFlicker(room: THREE.Object3D, lights: readonly THREE.Light[]): Moving | null {
  const name = `ops room live trough ${FLICKER_TROUGH}`, own = lights.filter(l => l.name === name || l.name === `${name} shadow`);
  const base = own.map(l => l.intensity), cover = room.getObjectByName(`ops room trough diffuser ${FLICKER_TROUGH}`) as THREE.Mesh | undefined;
  if (!own.length && !cover?.isMesh) return null;
  // (Its cover's lit material made its own, so the other troughs' covers stay steady.)
  const was = cover?.material as THREE.MeshBasicNodeMaterial | undefined, m = was ? was.clone() : null, white = m ? m.color.clone() : null;
  if (cover && m) cover.material = m;
  let last = 1;
  return {
    set(tS) {
      const k = flickerAt(tS);
      if (k === last) return;
      last = k;
      own.forEach((l, i) => { l.intensity = base[i]! * k; });
      if (m && white) m.color.copy(white).multiplyScalar(k);
    },
    dispose() { m?.dispose(); },
  };
}

/** The see-through map's texture's size, texels (assets/room/york-map.png): the lamps' radii are in its texels. */
const MAP_PX = [4096, 2016] as const;
/** A mission lamp's glow on the map: its full radius and where its fading out ends, texels. */
const LAMP_PX = { core: 14, halo: 46 } as const;

/** The see-through map's mission lamps in `room` (its lit face, `ops room york board map`), pulsing slowly; null without
 * the face. */
export function createBoardLamps(room: THREE.Object3D): Moving | null {
  const face = room.getObjectByName('ops room york board map') as THREE.Mesh | undefined;
  if (!face?.isMesh) return null;
  const was = face.material as THREE.MeshBasicNodeMaterial, m = was.clone();
  const lamps = (lampsFile as { lights: { u: number; v: number }[] }).lights, pulses = lamps.map(() => uniform(1));
  // (Each lamp's dimming where it lies, on its warm colours only: the map's white and blue lines are cool.)
  let gain: THREE.Node<'float'> = float(1);
  lamps.forEach((l, k) => {
    const d = length(uv().sub(vec2(l.u, l.v)).mul(vec2(...MAP_PX))), near = smoothstep(LAMP_PX.halo, LAMP_PX.core, d);
    gain = gain.mul(mix(float(1), pulses[k]!, near));
  });
  const warm = saturate(materialColor.r.sub(materialColor.b).mul(4));
  m.colorNode = ((was.colorNode as THREE.Node<'vec3'> | null) ?? materialColor).mul(mix(float(1), gain, warm));
  face.material = m;
  return {
    set(tS) { pulses.forEach((p, k) => { p.value = lampPulseAt(tS, k); }); },
    dispose() { m.dispose(); },
  };
}
