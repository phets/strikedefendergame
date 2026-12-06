/**
 * What the game hands the picture each frame (the snapshot) and the poses it is made of: types only. Split from
 * src/render/view.ts (the code review's R15), which re-exports them.
 *
 * @module
 */
import type { ClothPose, DropPose, HeldPose, NestPose } from './units/paraDrop';
import type { StagePose } from './destruction/houseStages';
import type { BurstPose, UnitPose } from './standin/units';
import type { AircraftPose } from './standin/aircraft';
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
  /** The battle's crossings made for the game (a bridge's `link`, src/rules/bridges.ts): each a line bank to bank, m,
   * and a point upstream (its bridge's middle), drawn as a pontoon bridge (src/render/units/pontoons.ts). The same
   * array every frame of a battle. */
  crossings?: readonly { line: readonly (readonly [number, number])[]; upstream?: readonly [number, number] }[];
}

/** A building brought down, as the picture draws it (Snapshot.fallen). */
export interface FallenPose { index: number; t: number; x: number | null; y: number | null }
