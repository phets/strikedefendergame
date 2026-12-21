/**
 * The contract between the game and the picture (the code review's C14): what the game hands the picture each frame
 * (the snapshot) and the poses it is made of. Types only, so the game, the sound and the UI read them without
 * depending on the renderer; src/render/view.ts re-exports them for the picture's own files.
 *
 * @module
 */
import type { HudModel } from '../game/hudModel';
import type { CooldownView } from '../rules/cooldown';
import type { FloodFile } from '../rules/dam';

/** A vehicle as the picture is handed it (the snapshot agreed with the engine track); `health`: its hit points left as
 * a share (1 unhurt, 0 knocked out); `body`: the radius of its body in the rules, m (it is drawn to it). */
export interface UnitPose {
  id: string;
  /** Its model (src/balance.json column.type; 3D MODELS' assets/vehicles/<type>/). */
  type: string;
  /** Where (m, the area's frame, z its ground), its heading (rad, clockwise from north). */
  x: number; y: number; z: number; heading: number;
  /** Its turret's turn from the hull's heading and its gun's elevation, rad: 0 while no mechanic aims them. */
  turret: number; gun: number;
  /** Its ground speed, m/s (the tracks' scroll). */
  speed: number;
  /** Its tactical number, painted on it: its column's digit then its place in the column (e.g. 315). */
  number: number;
  health: number; body: number;
  /** Whether it is under forest, so a call can't pick it (src/rules/cover.ts): drawn dimmed. */
  isCovered?: boolean;
  /** Whose it is: the player's (`ours`, marked by its deck's recognition panel: src/render/units/recognitionPanels.ts)
   * or the enemy's (`theirs`, the same when not given). */
  side?: 'ours' | 'theirs';
}

/** A burst as the picture is handed it: where, when (game time, s), and its area's true radius, m; `isRocket` a
 * strafe's rocket (src/rules/pattern.ts rocketsOf: drawn as a rocket's blast, not the gun's dirt). */
export interface BurstPose { x: number; y: number; z: number; t: number; radius: number; isRocket?: boolean }

/** An aircraft as the picture is handed it: where (m; z its true height above sea level), its heading (rad, clockwise
 * from north), the ground under it (m), its hit points left as a share. */
export interface AircraftPose { id: string; x: number; y: number; z: number; ground: number; heading: number; health: number;
  /** The asset it is (Flight.asset), when known: the aircraft's window finds its own by it. */
  asset?: string;
  /** Its 3D model's id (its roster row's `model`: a10, f16, f111, b52, f4g, ah1), when known; the picture draws its
   * model by it, the arrowhead while it has none. */
  model?: string;
  /** Its bank, rad (right wing down positive), as the rules fly it (src/rules/air.ts flightPose): the model rolls into
   * its break. */
  bank?: number;
  /** Dispensing flares, for show (no rule effect): near the anti-aircraft's reach on the way in, and through its break. */
  flares?: boolean;
  /** Its pitch, rad (nose up positive), as the picture flies it (src/game/drawnPass.ts: the gun pass's dive). */
  pitch?: number;
  /** On a gun pass, when its gun opens, game s (src/game/drawnPass.ts gunOpensAt, just before its first hit: the time
   * agreed with the sound expert, 2026-11-27, so the picture's muzzle fire and the gun's sound start together). */
  gunOpensAt?: number;
  /** A gun's line on the ground while its strike is due: from its first hit to its last (z the ground's height, m),
   * and when the first lands, game s (the picture's tracers run to it: src/render/units/gunFire.ts); and its rockets'
   * hits, if it fires any with the gun (src/rules/pattern.ts rocketsOf), from the line's start on. */
  gun?: { from: Xyz; to: Xyz; at: number; rockets?: readonly Xyz[] } }

/** A house the enemy holds (a nest): its outline's box (middle, half sizes, the cos and sin of its turn: markLayer's
 * boxOf), its ground and its roof's height (m above sea level), and where its carrier is now (the rules' frame), or
 * null when gone. */
export interface NestPose { id: string; box: readonly number[]; ground: number; roof: number; from: { x: number; y: number } | null }

/** A building's stage as the picture is handed it (Snapshot.staged): its index in the area's buildings, the stage, when
 * it was reached (game time, s) and the point of the blow that brought it there (m; null: worn down by fire). */
export interface StagePose { index: number; stage: 'damaged' | 'burning'; t: number; x: number | null; y: number | null }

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
 * its hold left (0 to 1; lost at 0) and the enemy vehicles inside it now. `isUnmarked` on a front mission's: there the
 * hold is only the loss counter, worn by the line pushed back onto our edge (src/rules/step.ts wearHolds), so the
 * place is drawn nowhere (no post, no ring and flag, no edge chip); the sound still hears its hold. */
export interface PositionPose { id: string; x: number; y: number; radius: number; hold: number; inside: number; isUnmarked?: boolean }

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
  /** The anti-aircraft vehicles running: their reach drawn as the projector's line (src/ui/reachLines.ts), the guns' fire by src/render/units/aaFire.ts. */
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
  /** Each of the fleet's units' charges and cooldown, in the fleet's order (src/rules/cooldown.ts cooldownOf): its phase,
   * charges left and when full, the charge gap's and the cooldown's share done, and the seconds until a charge is ready.
   * For the shelf and the panels; nothing draws it yet (the art director's design). */
  cooldowns?: readonly CooldownView[];
  /** The enemy's nests (src/render/units/nestKits.ts): the BMP-2's squads in their buildings. */
  nests?: readonly NestPose[];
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
  /** Each destructible bridge's damage so far, a share of its hit points (0 whole, 1 down; Battle.bridgeDamage), for
   * its stages. */
  bridgeHurt?: Readonly<Record<string, number>>;
  /** The battle's crossings made for the game (a bridge's `link`, src/rules/bridges.ts): each a line bank to bank, m,
   * and a point upstream (its bridge's middle), drawn as a pontoon bridge (src/render/units/pontoons.ts). The same
   * array every frame of a battle. */
  crossings?: readonly { line: readonly (readonly [number, number])[]; upstream?: readonly [number, number] }[];
  /** The mission's dam, when it has one (src/rules/dam.ts): drawn by src/render/flood/. */
  dam?: DamPose;
  /** Where vehicles have driven through the border fence (src/rules/fence.ts, Battle.fenceBreaks), in order: drawn by
   * src/render/props/fenceFall.ts. */
  fenceBreaks?: readonly FenceBreakPose[];
}

/** A crossing of the border fence as the picture is handed it: the point on the border's line (m), when (game time,
 * s), the heading the vehicle drove (rad, clockwise from north), and how wide a way it broke, m (the vehicle's). */
export interface FenceBreakPose { x: number; y: number; t: number; heading: number; width: number }

/** A mission's dam as the picture is handed it (Snapshot.dam, from src/rules/dam.ts): its id, the rules' crest (m), its
 * wear as a share of its hit points (Battle.damDamage over its `hp`: 0 whole, 1 breached), its breach once it gives
 * (Battle.breach: the game time and the point of the hit that did it, m; null before), and its flood's table (the same
 * object every frame: the picture's water follows the rules' own). */
export interface DamPose {
  id: string;
  from: readonly [number, number];
  to: readonly [number, number];
  damage: number;
  breach: { t: number; x: number; y: number } | null;
  flood: FloodFile;
}

/** A building brought down, as the picture draws it (Snapshot.fallen). */
export interface FallenPose { index: number; t: number; x: number | null; y: number | null }
