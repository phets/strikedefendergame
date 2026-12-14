/**
 * LIGHTING on the ESC menu's OPTIONS (in the strike video game; the owner, 2026-12-14: "I would like to see the battle
 * view with the terrain lit just by the projector's light", then "Yes, build switch"): the battle lit by the day's sun
 * and sky (SUN, the default), or by the map room's overhead projector alone (PROJECTOR: its beam over the whole map,
 * the room dark beyond it; src/render/look/projectorLamp.ts). Kept in this browser with the other settings;
 * `?light=projector` (or `?light=sun`) holds it for a page's try-outs without changing what is kept. No rule changes.
 *
 * @module
 */

/** Where the setting is kept. */
const KEY = 'strikedefender.lighting.v1';

/** The page's own choice from its address (null: none). */
function fromAddress(): boolean | null {
  const light = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('light');
  return light === 'projector' ? true : light === 'sun' ? false : null;
}

/** The setting as read (null: not read yet this page). */
let isOn: boolean | null = null;

/** Whether the battle is lit by the projector alone (off unless the player or the page's address turned it on). */
export function isProjectorLit(): boolean {
  if (isOn === null) {
    let kept = false;
    try { kept = localStorage.getItem(KEY) === 'projector'; } catch { /* not kept in this browser */ }
    isOn = fromAddress() ?? kept;
  }
  return isOn;
}

/** The battle lit by the projector alone or by the sun, kept in this browser. */
export function setProjectorLit(on: boolean): void {
  isOn = on;
  try { localStorage.setItem(KEY, on ? 'projector' : 'sun'); } catch { /* not kept in this browser */ }
}
