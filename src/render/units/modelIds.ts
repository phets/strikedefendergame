/**
 * Which packed model draws each unit (a video game: 3D MODELS' packed/aircraft/<id>.glb and packed/vehicles/<id>.glb),
 * with nothing of three.js: one table, a row a unit, read by the look's vehicles (lookUnits.ts) and aircraft
 * (lookAircraft.ts), the cards' portraits (src/render/cards/portraits.ts), the unit shelf (src/ui/shelf/shelfScene.ts)
 * and the sand table's stands (src/ui/table/tableScene.ts). A new vehicle or model is one row here. Importing
 * lookAircraft.ts itself from the HUD's side brought a first-frame freeze of about 330 ms into the look's single file
 * (2026-11-26: the look smoke, from #83 on), so this table stands apart from it.
 *
 * Not here yet: the look pages' own lists of the vehicles' files (src/render/look/lookView.ts `vehicleUrls`,
 * portraitPage.ts; Wave 3), and the packed files' globs (deskModel.ts, portraitPage.ts), which Vite needs literal.
 *
 * @module
 */

import type { AircraftPose } from '../view';

/** What a unit is: an aircraft the player flies, a battery's gun, a vehicle the look draws (the enemy's waves, our
 * ground units), or the enemy's nest (drawn by paraDrop.ts, not as a vehicle; its card shows its carrier). */
type ModelKind = 'aircraft' | 'gun' | 'vehicle' | 'nest';

/** Every unit drawn with a packed model: its type (src/balance.json's asset id, or the rules' vehicle type) and its
 * model's id. The order is the order the look loads the vehicles' files in. */
export const MODEL_ROWS: readonly { readonly type: string; readonly model: string; readonly kind: ModelKind }[] = [
  { type: 'hog', model: 'a10', kind: 'aircraft' },
  { type: 'viper', model: 'f16', kind: 'aircraft' },
  { type: 'pig', model: 'f111', kind: 'aircraft' },
  { type: 'weasel', model: 'f4g', kind: 'aircraft' },
  { type: 'buff', model: 'b52', kind: 'aircraft' },
  { type: 'cobra', model: 'ah1', kind: 'aircraft' },
  { type: 'c130', model: 'c130', kind: 'aircraft' },
  { type: 'light', model: 'm102', kind: 'gun' },
  { type: 'heavy', model: 'm110', kind: 'gun' },
  { type: 't72', model: 't72', kind: 'vehicle' },
  { type: 'zsu234', model: 'zsu23_4', kind: 'vehicle' },
  { type: 'sa9', model: 'sa9', kind: 'vehicle' },
  { type: 'pt76', model: 'pt76', kind: 'vehicle' },
  { type: 'btr60', model: 'btr60', kind: 'vehicle' },
  { type: 'bmp2', model: 'bmp2', kind: 'vehicle' },
  { type: 'btr80', model: 'btr80', kind: 'vehicle' },
  { type: 'm1', model: 'm1', kind: 'vehicle' },
  { type: 'm3', model: 'm3', kind: 'vehicle' },
  { type: 'uaz', model: 'uaz', kind: 'vehicle' },
  { type: 'nest', model: 'bmp2', kind: 'nest' },
];

/** The rows of `kinds`, as type → model id. */
const modelsOf = (...kinds: ModelKind[]): Readonly<Record<string, string>> =>
  Object.freeze(Object.fromEntries(MODEL_ROWS.filter(r => kinds.includes(r.kind)).map(r => [r.type, r.model])));

/** The model each aircraft type flies (a copy's id is its template's and a number), for poses without the roster's
 * `model`. */
export const MODEL_OF = modelsOf('aircraft');
/** The guns' models by battery (the M102 105 mm, the M110 203 mm). */
export const PIECE_OF = modelsOf('gun');
/** The model of each vehicle type the look draws; any other type is drawn as the tank (lookUnits.ts). */
export const VEHICLE_MODEL_OF = modelsOf('vehicle');
/** A stand's model on the shelf and the sand table by its unit's type: an aircraft's or a gun's (no vehicle stands). */
export const STAND_MODEL_OF = modelsOf('aircraft', 'gun');
/** A card's portrait's model by its unit's type: every row (a type missing here is its own model's id). */
export const CARD_MODEL_OF = modelsOf('aircraft', 'gun', 'vehicle', 'nest');
/** Types drawn by another layer, not as a vehicle (the nest: paraDrop.ts). */
export const NOT_VEHICLES: ReadonlySet<string> = new Set(MODEL_ROWS.filter(r => r.kind === 'nest').map(r => r.type));

/** The model id an aircraft pose is drawn by: its own `model`, else its asset's type's (MODEL_OF), else none. */
export function modelOf(a: AircraftPose): string | undefined {
  const given = (a as AircraftPose & { model?: string }).model;
  if (given) return given;
  const type = a.asset?.replace(/-\d+$/, '');
  return type ? MODEL_OF[type] : undefined;
}
