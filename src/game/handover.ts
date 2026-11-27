/**
 * The hand-over between the chapter screen's sand table and the battle (a video game; agreed with Rendering): when a
 * mission starts, the table's camera dives into the painted model and ends at the battle's opening camera; the table
 * then leaves this record in the tab's session storage and loads the mission's page. The battle may start from it
 * (its camera, the table's last frame as the loading screen's backdrop); the chapter screen, opened again after the
 * result, starts zoomed in on that mission and pulls out of the model.
 *
 * @module
 */
import type { CameraState } from '../render/view';

/** The record: its version, the mission, its chapter and area, the battle's opening camera (m and rad, the area's
 * frame: src/render/view.ts CameraState), the table's last frame (a JPEG data URL, may be empty) and when it was made
 * (ms since 1970). */
export interface Handover { v: 1; mission: string; chapter: string; area: string; camera: CameraState; frame: string; time: number }

/** The session storage key. */
export const HANDOVER_KEY = 'strike.handover';
/** How long a record is good for, ms: one older belongs to some earlier visit. */
const FRESH_MS = 6 * 60 * 60 * 1000;

/** The tab's session storage, or none where it is refused. */
function store(): Storage | null {
  try { return sessionStorage; } catch { return null; }
}

/** Leaves `h` for the next page (its frame left out if the storage has no room for it). */
export function leaveHandover(h: Handover): void {
  const s = store();
  if (!s) return;
  try { s.setItem(HANDOVER_KEY, JSON.stringify(h)); } catch { try { s.setItem(HANDOVER_KEY, JSON.stringify({ ...h, frame: '' })); } catch { /* none kept */ } }
}

/** The record left by the last page, if there is a fresh one. */
export function handoverLeft(): Handover | null {
  try {
    const h = JSON.parse(store()?.getItem(HANDOVER_KEY) ?? 'null') as Handover | null;
    return h && h.v === 1 && Date.now() - h.time < FRESH_MS ? h : null;
  } catch { return null; }
}

/** Forgets the record. */
export function clearHandover(): void {
  try { store()?.removeItem(HANDOVER_KEY); } catch { /* nothing to forget */ }
}
