/**
 * The operations room's live light (in the strike video game; the ops-room main screen's live mode,
 * `?room=ops&live=1`; the owner, 2026-12-18: layouts iterated in a real-time-lit view, the bake only once he approves).
 * No lightmap and no baked data: whatever moves (a wall, the screen, a cabinet, a trough), the light follows at once.
 *
 * - **The troughs:** each one's opal cover (`ops room trough diffuser k`) a rectangular area light (three's
 *   RectAreaLight, its LTC tables set once for WebGPU), as large as the cover, just under it, facing down, at the
 *   layout's radiance (opsLayout.json `liveLight.trough`: the bake's strength, roomLights.ts GLOW; a neutral
 *   fluorescent white, so the cream paint in the corners stays cream, not olive: the owner, 2026-12-19).
 * - **The see-through map:** its perspex (`ops room york board map`) an area light on its face, facing the room off
 *   whichever wall it hangs on (opsLayout.json `board.wall`); and a hidden strip light at its foot, between its pane and
 *   the blue felt hanging behind it (`ops room board felt`), washing up the felt (`liveLight.wash`): brightest low,
 *   falling off upward, the felt's edges past the board left in the room's light (the board's backlit feel: the owner's
 *   clear pane of 2026-12-19).
 * - **The bounce:** a hemisphere fill (`sky`, `ground`) for what the bake's bounce gives; the projectors' bounce stays the
 *   stand-in's point lights (roomLights.ts), scaled by `bounce`.
 * - **Shadows:** area lights throw none: a share of each trough's light (`trough.shadowed`) is a spot straight down from
 *   its cover instead, its shadow map small (SHADOW_SPOT), so the table, the desk and the chairs stand on the floor. The
 *   table's projector keeps its own (room.ts).
 *
 * Not in the scene: the room's materials are given them (roomLights.ts `lightsNode`), their matrices set here once.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';
import { loadGraphics } from '../../render/core/graphicsSettings';
import type { OpsLayout } from './opsLayout';

/** The lit meshes measured for the area lights (opsRoom.ts propSpots' kept meshes). */
const FACE = { trough: (k: number) => `ops room trough diffuser ${k}`, board: 'ops room york board map', felt: 'ops room board felt' } as const;
/** The felt's wash: the strip's depth, m, and its place: under the board's foot, m, out from the felt toward the pane,
 * m, and its tilt up from shining straight at the felt, rad. */
const WASH = { depth: 0.04, under: 0.42, out: 0.36, tilt: 0.7 } as const;
/** How far in front of its face an area light stands, m (out of its own cover). */
const OUT = 0.01;

/** Whether the area lights' tables are set (once a page). */
let isLtcSet = false;

/** The live lights of the ops room `room` (built: its kept meshes in the room's frame) from layout `lay`. */
export function createLiveLights(room: THREE.Object3D, lay: OpsLayout): THREE.Light[] {
  if (!isLtcSet) { THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init()); isLtcSet = true; }
  room.updateMatrixWorld(true);
  const L = lay.liveLight, out: THREE.Light[] = [];
  lay.troughs.forEach((tr, k) => {
    const mesh = room.getObjectByName(FACE.trough(k)) as THREE.Mesh | undefined;
    if (!mesh?.isMesh) return;
    const yaw = THREE.MathUtils.degToRad(tr.yaw), along = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const f = faceOf(mesh, along, new THREE.Vector3(0, -1, 0)), share = THREE.MathUtils.clamp(L.trough.shadowed, 0, 1);
    out.push(areaLight(`ops room live trough ${k}`, f, along, new THREE.Vector3(0, -1, 0), L.trough.rgb, L.trough.nits * (1 - share)));
    if (share > 0) out.push(shadowSpot(`ops room live trough ${k} shadow`, f, L.trough.rgb, L.trough.nits * share * f.w * f.h));
  });
  const board = room.getObjectByName(FACE.board) as THREE.Mesh | undefined;
  if (board?.isMesh) {
    // (Its width along its wall, shining into the room: the north wall's south, the east wall's west.)
    const isNorth = lay.board.wall === 'north', along = isNorth ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const front = isNorth ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(-1, 0, 0);
    out.push(areaLight('ops room live board', faceOf(board, along, front), along, front, L.board.rgb, L.board.nits));
    // (The wash: as wide as the board's pane, under its foot, shining back at the felt and up it.)
    const felt = room.getObjectByName(FACE.felt) as THREE.Mesh | undefined;
    if (felt?.isMesh) {
      const pane = faceOf(board, along, front), cloth = faceOf(felt, along, front), up = new THREE.Vector3(0, 1, 0);
      const mid = cloth.mid.clone().addScaledVector(front, WASH.out).setY(pane.mid.y - pane.h / 2 - WASH.under);
      mid.addScaledVector(along, pane.mid.dot(along) - mid.dot(along));
      const shine = front.clone().negate().multiplyScalar(Math.cos(WASH.tilt)).addScaledVector(up, Math.sin(WASH.tilt));
      out.push(areaLight('ops room live felt wash', { mid, w: pane.w, h: WASH.depth }, along, shine, L.wash.rgb, L.wash.nits));
    }
  }
  const lamp = deskLamp(room);
  if (lamp) out.push(lamp);
  const fill = new THREE.HemisphereLight(new THREE.Color().setRGB(...L.sky.rgb), new THREE.Color().setRGB(...L.ground.rgb), L.sky.power);
  fill.name = 'ops room live fill';
  out.push(fill);
  for (const l of out) l.updateMatrixWorld();
  return out;
}

/** The side desk's banker's lamp (opsRoom.ts, placed whole: `ops room desk lamp`, its bulb the node `lamp_bulb`): its
 * warm light (the bulb's colour), candela toward the desk; its cone's half angle, rad, and soft share; and how much
 * brighter than the file gives it the bulb is drawn, so it blooms (tableChain.ts OPS_BLOOM: the AAA audit's gap 3, a
 * practical in the frame). No shadow: the shade's own pool is what it gives. */
const DESK_LAMP = { group: 'ops room desk lamp', bulb: 'lamp_bulb', rgb: [1, 0.72, 0.4], candela: 0.18, angle: 0.75, penumbra: 0.8, glow: 6 } as const;

/** The desk lamp's warm spot, straight down from its bulb, its bulb made bright (null: no lamp in `room`). */
function deskLamp(room: THREE.Object3D): THREE.SpotLight | null {
  const bulb = room.getObjectByName(DESK_LAMP.group)?.getObjectByName(DESK_LAMP.bulb);
  if (!bulb) return null;
  bulb.traverse(o => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.isMeshStandardMaterial) m.emissiveIntensity = DESK_LAMP.glow;
  });
  const at = new THREE.Box3().setFromObject(bulb).getCenter(new THREE.Vector3());
  const l = new THREE.SpotLight(new THREE.Color().setRGB(...DESK_LAMP.rgb), DESK_LAMP.candela, 0, DESK_LAMP.angle, DESK_LAMP.penumbra, 2);
  l.position.copy(at); l.target.position.copy(at).setY(at.y - 1); l.name = 'ops room live desk lamp'; l.castShadow = false;
  l.target.updateMatrixWorld();
  return l;
}

/** A face's middle and size: its width along `along`, its height across it, its middle on its front (along `front`). */
interface Face { mid: THREE.Vector3; w: number; h: number }

/** The face of `mesh` (geometry in the room's frame) that looks along `front`: its extent along `along` and across both. */
function faceOf(mesh: THREE.Mesh, along: THREE.Vector3, front: THREE.Vector3): Face {
  const pos = mesh.geometry.getAttribute('position'), across = new THREE.Vector3().crossVectors(front, along).normalize(), p = new THREE.Vector3();
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], axes = [along, across, front];
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    axes.forEach((a, k) => { const d = p.dot(a); lo[k] = Math.min(lo[k]!, d); hi[k] = Math.max(hi[k]!, d); });
  }
  const mid = new THREE.Vector3();
  axes.forEach((a, k) => mid.addScaledVector(a, k === 2 ? hi[k]! + OUT : (lo[k]! + hi[k]!) / 2));
  return { mid, w: hi[0]! - lo[0]!, h: hi[1]! - lo[1]! };
}

/** The troughs' shadowed spots: their cone's half angle, rad, and the share of it that fades (a pool under each trough
 * falling off before the room's corners and upper walls: the AAA audit's ref2, 2026-12-19), their shadow map's side,
 * texels, its depth bias and its normal bias, m (a texel is some 5 cm on the floor: the normal's offset keeps rounded
 * edges off their own shadow's steps). */
const SHADOW_SPOT = { angle: 0.9, penumbra: 0.75, map: 512, bias: -0.0005, normalBias: 0.04 } as const;
/** The same where the player's settings draw full shadows (graphicsSettings.ts SHADOWS: the strong machines): maps
 * twice as fine (a texel some 2.5 cm on the floor), a smaller normal offset so the contact keeps, and a soft PCF
 * radius, texels (the AAA audit's gap 2c). */
const SHADOW_SPOT_FINE = { ...SHADOW_SPOT, map: 1024, normalBias: 0.02, radius: 3 } as const;

/** A shadowed spot `name` under face `f` (a trough's cover), straight down, colour `rgb`, `candela` toward the floor: the
 * share of a trough's light that throws the table's, the desk's and the chairs' shadows. */
function shadowSpot(name: string, f: Face, rgb: readonly [number, number, number], candela: number): THREE.SpotLight {
  const s = loadGraphics().rung.shadows ? SHADOW_SPOT_FINE : SHADOW_SPOT;
  const l = new THREE.SpotLight(new THREE.Color().setRGB(...rgb), candela, 0, s.angle, s.penumbra, 2);
  l.position.copy(f.mid); l.target.position.copy(f.mid).setY(f.mid.y - 1); l.name = name;
  l.castShadow = true; l.shadow.mapSize.set(s.map, s.map); l.shadow.bias = s.bias; l.shadow.normalBias = s.normalBias;
  if ('radius' in s) l.shadow.radius = s.radius;
  l.shadow.camera.near = 0.1; l.shadow.camera.far = 12;
  l.target.updateMatrixWorld();
  return l;
}

/** An area light `name` over face `f`, its width along `along`, shining along `front`, colour `rgb` at `nits`. */
function areaLight(name: string, f: Face, along: THREE.Vector3, front: THREE.Vector3, rgb: readonly [number, number, number], nits: number): THREE.RectAreaLight {
  const l = new THREE.RectAreaLight(new THREE.Color().setRGB(...rgb), nits, Math.max(0.01, f.w), Math.max(0.01, f.h));
  // (A light's -Z is the way it shines: its z the face's back, its x along the face.)
  const z = front.clone().negate(), y = new THREE.Vector3().crossVectors(z, along);
  l.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, y, z));
  l.position.copy(f.mid); l.name = name;
  return l;
}
