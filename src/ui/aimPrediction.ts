/**
 * AIM PREDICTION on the ESC menu's OPTIONS (in the strike video game; the owner, 2026-12-13: "where the player can turn
 * off the position prediction when aiming"): whether the enemy columns' predicted places are drawn while a call is
 * aimed (their time strips and bullseyes where they will be: src/ui/columnMarks.ts). Off, they are not drawn; no rule
 * changes. Kept in this browser with the other settings (the volume, mute, the graphics).
 *
 * @module
 */

/** Where the setting is kept. */
const KEY = 'strikedefender.aimPrediction.v1';

/** The setting as read (null: not read yet this page). */
let isOn: boolean | null = null;

/** Whether the predicted places are drawn while aiming (on unless the player turned them off). */
export function isAimPredicted(): boolean {
  if (isOn === null) { try { isOn = localStorage.getItem(KEY) !== 'off'; } catch { isOn = true; } }
  return isOn;
}

/** Turns the predicted places on or off, kept in this browser. */
export function setAimPredicted(on: boolean): void {
  isOn = on;
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* not kept in this browser */ }
}
