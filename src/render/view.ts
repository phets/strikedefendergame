/**
 * The picture's one entry point (agreed with the engine track, 2026-11-25): `createView(area, canvas, hints)` gives `draw`,
 * `resize` and `dispose`. The game hands `draw` a snapshot each frame and never reaches behind it, so the engine
 * track replaces what is drawn here piece by piece without touching the game's code. For now it draws the stand-in
 * (src/render/standin).
 *
 * @module
 */
import type { Rung } from './look/quality';
import type { ClothPose, DropPose, HeldPose, NestPose } from './units/paraDrop';
import type { MarkLayer } from './marks/markLayer';
import type { StagePose } from './destruction/houseStages';
import * as THREE from 'three/webgpu';
import type { Area } from '../area/area';
import { groundMesh } from './standin/ground';
import { roadsMesh } from './standin/roads';
import { unitsLayer, type BurstPose, type UnitPose } from './standin/units';
import { aircraftLayer, type AircraftPose } from './standin/aircraft';
import type { HudModel } from '../game/hudModel';

export type { AircraftPose, BurstPose, UnitPose };

/** The camera as the game's input leaves it: the point looked at (the rules' frame, m), the bearing it is seen from
 * (rad, clockwise from north), the tilt above the ground (rad) and the distance, m. The view owns the projection and
 * its limits. */
export interface CameraState { at: { x: number; y: number }; az: number; el: number; dist: number }

/** A point of the rules' frame with its height, m (z above sea level). */
export interface Xyz { x: number; y: number; z: number }
/** One of the player's guided missiles in the air (battle.missiles with `at`): where (z its height ABOVE THE GROUND,
 * as the rules hold it), its heading (rad, clockwise from north) and climb (rad, up positive), from its motion between
 * frames. */
export interface MissilePose { id: string; x: number; y: number; z: number; heading: number; climb: number }

/** A position the player holds (src/balance.json position, battle.hold): its id, its middle and radius, m, the share of
 * its hold left (0 to 1; lost at 0) and the enemy vehicles inside it now. */
export interface PositionPose { id: string; x: number; y: number; radius: number; hold: number; inside: number }

/** An anti-aircraft vehicle (battle.vehicles with a type's `aa`): its id, where it stands (z its ground), its kind, its
 * reach on the ground and its ceiling, m (src/rules/air.ts AaSpec), and the aircraft it fires at now (battle.gunsOn; none
 * while it searches). */
export interface AaPose { id: string; x: number; y: number; z: number; kind: 'gun' | 'missile'; reach: number; ceiling: number; firingAt?: string }

/** A prepared position where the player may place a vehicle (the Architect's Piece 3): its id, its slot's middle (m,
 * the area's frame), the way its parapet's front faces (rad, clockwise from north: its entrance is behind), and whether
 * it is empty (an empty one is marked by a recognition panel across its entrance: src/render/units/recognitionPanels.ts). */
export interface PreparedPose { id: string; x: number; y: number; heading: number; isEmpty: boolean }

/** A shot of one of our ground units (src/rules/ground.ts, kept 3 s): from its spot, at the vehicle fired at (z their
 * ground's height), when (game time, s), with which weapon ('tow' the Bradley's missile, 'gun' the tank's), and the unit
 * (its UnitPose id) when known, else found by where it stands. The rules' hit is at once; the picture flies the TOW
 * and keeps its trail for a few seconds more (src/render/units/unitFire.ts). */
export interface UnitShot { from: Xyz; to: Xyz; t: number; weapon: 'tow' | 'gun'; unit?: string }

/** What the game hands the picture each frame. Positions carry their height (z, m): the rules place them. */
export interface Snapshot {
  /** The game time, s, and the speed (for effects drawn by time). */
  clock: { time: number; speed: number; isPaused: boolean };
  camera: CameraState;
  /** Every vehicle, ours and theirs, where the rules have it. */
  units: readonly UnitPose[];
  /** The recent bursts (the picture shows each for a moment after its time). */
  bursts: readonly BurstPose[];
  /** Every hit that has landed (a lasting scorch mark each). */
  marks: readonly BurstPose[];
  /** The aircraft on their passes (one shot down with its health 0, falling). */
  aircraft: readonly AircraftPose[];
  /** The player's guided missiles in the air. */
  missiles: readonly MissilePose[];
  /** Each anti-aircraft gun firing this frame: from the vehicle to the aircraft it fires at (battle.gunsOn). */
  aaGuns: readonly { from: Xyz; to: Xyz }[];
  /** Each anti-aircraft missile fired (battle.shots): from where, at which aircraft (its id in `aircraft`), when, s. The
   * rules' hit is at once; the picture draws its trail by time. */
  aaMissiles: readonly { from: Xyz; flight: string; t: number }[];
  /** The anti-aircraft vehicles running (the look shows their reach by their fire: src/render/units/aaReach.ts). */
  aa?: readonly AaPose[];
  /** Our ground units' shots of the last few seconds. */
  unitShots?: readonly UnitShot[];
  /** The prepared positions, empty or filled. */
  prepared?: readonly PreparedPose[];
  /** The positions the player holds (a mission may have several; the look draws each in the world:
   * src/render/units/commandPost.ts). */
  positions?: readonly PositionPose[];
  /** What the player's panels show (src/game/hudModel.ts): the look view's aircraft window reads it. */
  hud?: HudModel;
  /** The paratroopers (src/render/units/paraDrop.ts): the teams under their canopies, the chutes of the teams lost, the
   * houses held, and the enemy's nests (the BMP-2's squads in their buildings). */
  para?: { drops: readonly DropPose[]; cloths: readonly ClothPose[]; held: readonly HeldPose[]; nests?: readonly NestPose[] };
  /** The smoke screens standing (src/rules/smoke.ts: a BTR-80's, fired the first time a hit lands near it): each its
   * centre (m), radius, m, and when it was fired and until when it stands (game time, s). */
  smokes?: readonly { x: number; y: number; radius: number; t: number; until: number }[];
  /** The buildings brought down (src/rules/buildings.ts, Battle.fallen): each its index in the area's buildings, when it
   * fell (game time, s) and where the blow that brought it down landed (m; null: no one blow, it crumbled). */
  fallen?: readonly FallenPose[];
  /** The buildings damaged or burning, not yet down (src/rules/buildings.ts stageOf): each its stage, when it was
   * reached and where the blow that did it landed (src/render/destruction/houseStages.ts). */
  staged?: readonly StagePose[];
  /** The battle's destructible bridges (the mission's `bridges`: id and span ends, m), the same array every frame, and
   * those the rules have dropped (Battle.bridgesDown: when and where), drawn by src/render/destruction/bridgeSpans.ts. */
  bridges?: readonly { id: string; from: readonly [number, number]; to: readonly [number, number] }[];
  bridgesDown?: Readonly<Record<string, { t: number; x: number; y: number }>>;
  /** Each destructible bridge's damage so far, a share of its hit points (Battle.bridgeDamage), for its stages. */
  bridgeHurt?: Readonly<Record<string, number>>;
  /** The battle's crossings made for the game (a bridge's `link`, src/rules/bridges.ts): each a line bank to bank, m,
   * and a point upstream (its bridge's middle), drawn as a pontoon bridge (src/render/units/pontoons.ts). The same
   * array every frame of a battle. */
  crossings?: readonly { line: readonly (readonly [number, number])[]; upstream?: readonly [number, number] }[];
}

/** A building brought down, as the picture draws it (Snapshot.fallen). */
export interface FallenPose { index: number; t: number; x: number | null; y: number | null }

/** What the player picks in the picture (the look view's aircraft window): an asset, by its index in the fleet. */
export interface PickHandlers { pickAsset(k: number): void }

/** The picture: draws a snapshot, follows the window's size, frees what it holds. */
export interface View {
  /** The backend three draws with: always 'webgpu' (the game requires it). */
  readonly backend: string;
  draw(s: Snapshot): void;
  /** The marks drawn in the world (src/render/marks), where the view has them: the page adds the frame's shapes between
   * `begin` and its next `draw`, which sends them with the camera it draws with. */
  readonly marks?: MarkLayer;
  /** Building `k`'s outline (x, y pairs, m) and height, m, where the view draws buildings (a paratroopers' target). */
  footprint?(k: number): { ring: Float32Array; height: number } | null;
  /** How far the marks' ground field (MarkLayer setField: the drop's warm and cold ground) is shown, 0 to 1. */
  showField?(on: number): void;
  /** Where the picture's own controls send the player's picks (only views that have such controls take them). */
  listen?(on: PickHandlers): void;
  /** Forgets the time of the last frame drawn, so a wait the game makes before its next frame (the HUD's first paint:
   * src/game/app.ts prepaint) is not counted as a slow frame; called as each battle starts, it also lets the quality
   * choice settle afresh (a battle after another on the same view is judged as the first was). */
  restartTiming?(): void;
  /** The picture's settings (src/render/look/graphicsSettings.ts, the G panel): put into the picture now, the ones held,
   * and the last frame's draw calls, triangles, GPU time (ms, null without timestamps) and average frame time, ms. */
  graphics?: { set(r: Rung): Promise<void>; get(): Rung; frameStats(): { draws: number; triangles: number; gpuMs: number | null; cpuMs: number } };
  resize(w: number, h: number): void;
  /** The ground under a screen point (CSS px), the rules' frame, or null. */
  groundAt(px: number, py: number): { x: number; y: number; z: number } | null;
  /** A point of the rules' frame on the screen (CSS px), and whether it is in front of the camera. */
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  /** The metres one screen pixel covers at a point of the rules' frame (marks drawn on the ground keep a screen size). */
  metresPerPx(p: { x: number; y: number; z: number }): number;
  /** Fades from `from` (the sand table's last frame, src/game/stage.ts Handover: what the screen showed, already
   * tone-mapped and encoded) into the battle over `seconds` s, from the next frame drawn (the one-page plan's seam). The
   * look's; the stand-in cuts. Once it is done (or on a battle's first frame with no fade), the look view fires
   * 'strike:landed' on the window, once a battle: the HUD comes in then, never over the dive. */
  crossFade?(from: THREE.RenderTarget, seconds?: number): void;
  /** What stands over the world in screen space (the stopwatch, the look's aircraft window): a scene and its camera,
   * drawn over the picture each frame it is drawn. */
  readonly overlay?: { scene: THREE.Scene; camera: THREE.PerspectiveCamera };
  /** What the page stands in the world, lit and hidden by it as the scene is (the next wave's board): a group in the
   * scene's frame (three's: the rules' (x, y, z) at (x, z, −y)), drawn each frame it is drawn. */
  readonly props?: THREE.Group;
  /** The pause's drain pushed back (the marks' `keep`, markNode.ts): what the page's props multiply their saturation and
   * brightness by to keep their colours while paused; none where the view has no marks. */
  readonly undrain?: { sat: { value: number }; gain: { value: number } };
  dispose(): void;
}

/** The camera placed where the state says, kept above the ground. */
function placeCamera(cam: THREE.PerspectiveCamera, v: CameraState, area: Area): void {
  const z = area.heightAt(v.at.x, v.at.y), h = Math.cos(v.el) * v.dist;
  const x = v.at.x - Math.sin(v.az) * h, y = v.at.y - Math.cos(v.az) * h, up = z + Math.sin(v.el) * v.dist;
  cam.position.set(x, Math.max(up, area.heightAt(x, y) + 20), -y);
  cam.lookAt(v.at.x, z, -v.at.y);
}

/** The picture over `area`, drawing into `canvas`. */
export async function createView(area: Area, canvas: HTMLCanvasElement, hints: { renderer?: THREE.WebGPURenderer; overlayParts?: readonly THREE.Object3D[] } = {}): Promise<View> {
  // (The page's renderer when it hands one, src/game/gpu.ts: kept when the view is freed.)
  const isOwn = !hints.renderer;
  const renderer = hints.renderer ?? new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: false });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight, false);
  renderer.toneMapping = THREE.NoToneMapping;
  if (isOwn) await renderer.init();
  // WebGPU only (the owner's choice of 2026-11-25): three would fall back to WebGL2; the game does not.
  if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) throw new Error('WebGPU is required');
  const backend = 'webgpu';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb9cfe0);
  scene.fog = new THREE.Fog(0xb9cfe0, 15000, 45000);
  scene.add(new THREE.HemisphereLight(0xdde8f0, 0x4a5a3a, 1.2));
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
  sun.position.set(-0.5, 0.8, 0.4);
  const ground = groundMesh(area);
  scene.add(sun, ground, roadsMesh(area));
  const units = unitsLayer(scene), planes = aircraftLayer(scene);
  const cam = new THREE.PerspectiveCamera(35, 1, 10, 80000);
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), v = new THREE.Vector3(), w = new THREE.Vector3();
  /** The metres one pixel covers at a point of the rules' frame. */
  const perPx = (x: number, y: number, z: number) => (2 * Math.tan((cam.fov * Math.PI) / 360) * cam.position.distanceTo(w.set(x, z, -y))) / Math.max(1, canvas.clientHeight);

  const overlay = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(70, innerWidth / Math.max(1, innerHeight), 0.05, 50) };
  for (const o of hints.overlayParts ?? []) overlay.scene.add(o);
  // What the page stands in the world (the next wave's sign), as the look's view has it.
  const props = new THREE.Group(); scene.add(props);
  const view: View = {
    backend, overlay, props,
    draw(s) {
      placeCamera(cam, s.camera, area);
      cam.updateMatrixWorld();
      units.update(s.units, s.bursts, s.marks, s.clock.time, perPx);
      planes.update(s.aircraft, perPx);
      renderer.render(scene, cam);
      // The overlay over it (the stopwatch): the picture kept, the depth cleared.
      if (overlay.scene.children.length) { renderer.autoClearColor = false; renderer.render(overlay.scene, overlay.camera); renderer.autoClearColor = true; }
    },
    resize(w, h) {
      renderer.setSize(w, h, false);
      cam.aspect = w / Math.max(1, h);
      cam.updateProjectionMatrix();
      overlay.camera.aspect = cam.aspect; overlay.camera.updateProjectionMatrix();
    },
    groundAt(px, py) {
      const r = canvas.getBoundingClientRect();
      ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, cam);
      const hit = ray.intersectObject(ground)[0];
      return hit ? { x: hit.point.x, y: -hit.point.z, z: hit.point.y } : null;
    },
    project(p) {
      const r = canvas.getBoundingClientRect();
      v.set(p.x, p.z, -p.y).project(cam);
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, isVisible: v.z < 1 && v.z > -1 };
    },
    metresPerPx: p => perPx(p.x, p.y, p.z),
    dispose() {
      units.dispose();
      planes.dispose();
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      if (isOwn) renderer.dispose();
    },
  };
  view.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
  return view;
}
