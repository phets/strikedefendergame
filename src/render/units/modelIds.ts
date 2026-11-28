/**
 * Which model draws an aircraft (3D MODELS' packed/aircraft/<id>.glb), with nothing of three.js: the cards and the
 * spots' boards (src/render/cards/portraits.ts) read it as well as the look's aircraft (lookAircraft.ts). Importing
 * lookAircraft.ts itself from the HUD's side brought a first-frame freeze of about 330 ms into the look's single file
 * (2026-11-26: the look smoke, from #83 on), so this table stands apart from it.
 *
 * @module
 */

import type { AircraftPose } from '../view';

/** The model each aircraft type flies (src/balance.json assets' ids; a copy's id is its template's and a number), for
 * poses without the roster's `model`. */
export const MODEL_OF: Readonly<Record<string, string>> = { hog: 'a10', viper: 'f16', pig: 'f111', weasel: 'f4g', buff: 'b52', cobra: 'ah1', c130: 'c130' };

/** The model id an aircraft pose is drawn by: its own `model`, else its asset's type's (MODEL_OF), else none. */
export function modelOf(a: AircraftPose): string | undefined {
  const given = (a as AircraftPose & { model?: string }).model;
  if (given) return given;
  const type = a.asset?.replace(/-\d+$/, '');
  return type ? MODEL_OF[type] : undefined;
}
