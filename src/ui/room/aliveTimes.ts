/**
 * The ops room's working rhythms (in the strike video game; the ops-room main screen, `?room=ops`; the owner,
 * 2026-12-19: the room "alive", with no people, only traces of staff: moving light and air, working machines): when
 * each machine moves, as pure functions of the time. Pure picture: nothing here decides anything in the game.
 *
 * - **The clock** keeps Zulu (UTC) time, its second hand stepping once a second with a short settle.
 * - **The fluorescent tube** of one trough falters now and then: rare (at most once a FLICKER.slotS slot), brief, two or
 *   three soft dips, never a strobe and never fully out.
 * - **A phone's line lamp** blinks as a call comes in, a few blinks, then stops; sometimes it goes steady a while
 *   (picked up on another extension), then out.
 * - **The see-through map's mission lamps** pulse slowly, each a little out of step with the next.
 * - **The recon TV** holds each of its pictures a few seconds, then rolls up into the next through a burst of static.
 *
 * Every schedule is seeded by its slot's index (the same room every page), with no allocation a call.
 *
 * @module
 */

/** A slot's hash in 0..1 (`k` the slot, `salt` the stream): a fixed scramble, no state. */
export function hash01(k: number, salt: number): number {
  const x = Math.sin(k * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** The clock's hands' turns from twelve, clockwise, rad. */
export interface ClockHands { hour: number; minute: number; second: number }

/** How long the second hand takes to settle on its next mark, s. */
const SECOND_STEP_S = 0.08;

/** The hands at Zulu time `utcMs` (ms since the epoch), written into `out`. */
export function clockAngles(utcMs: number, out: ClockHands): ClockHands {
  const dayS = (((utcMs / 1000) % 86400) + 86400) % 86400, whole = Math.floor(dayS), within = dayS - whole;
  // (The second hand steps: it rests on its mark and moves to the next only in the first SECOND_STEP_S of a second.)
  const step = Math.min(1, within / SECOND_STEP_S), shown = (whole % 60) - 1 + step * step * (3 - 2 * step);
  out.second = (shown / 60) * Math.PI * 2;
  out.minute = ((dayS % 3600) / 3600) * Math.PI * 2;
  out.hour = ((dayS % 43200) / 43200) * Math.PI * 2;
  return out;
}

/** The tube's faltering: the slot it may happen once in, its chance a slot, how long it lasts (least, most), how many
 * dips (least, most), and how far a dip takes the light down (least, most: never out). */
export const FLICKER = { slotS: 60, chance: 0.45, durS: [0.35, 0.8], dips: [2, 3], depth: [0.35, 0.6] } as const;

/** The tube's light at time `tS` (1: steady): within a faltering, smooth dips, each a half sine, gaps between them. */
export function flickerAt(tS: number): number {
  const slot = Math.floor(tS / FLICKER.slotS);
  if (hash01(slot, 1) > FLICKER.chance) return 1;
  const dur = FLICKER.durS[0] + hash01(slot, 2) * (FLICKER.durS[1] - FLICKER.durS[0]);
  const start = slot * FLICKER.slotS + hash01(slot, 3) * (FLICKER.slotS - dur), u = (tS - start) / dur;
  if (u < 0 || u >= 1) return 1;
  const dips = FLICKER.dips[0] + Math.floor(hash01(slot, 4) * (FLICKER.dips[1] - FLICKER.dips[0] + 1));
  // (Each dip a half sine over the first 60% of its share, a steady gap after it.)
  const k = Math.min(dips - 1, Math.floor(u * dips)), v = (u * dips - k) / 0.6;
  if (v >= 1) return 1;
  const depth = FLICKER.depth[0] + hash01(slot * 7 + k, 5) * (FLICKER.depth[1] - FLICKER.depth[0]);
  return 1 - depth * Math.sin(v * Math.PI);
}

/** The incoming calls: a slot each (a call's chance in it), the blinks (least, most), a blink's on and off (s), the
 * chance it is then picked up elsewhere and its line held steady (least, most, s). */
export const CALLS = { slotS: 70, chance: 0.6, blinks: [3, 6], onS: 0.45, offS: 0.55, held: 0.35, heldS: [8, 25] } as const;

/** The line lamp of phone `phone` of `phones` at time `tS`: 1 lit, 0 out (each call rings one phone, in turn by hash). */
export function phoneLampAt(tS: number, phone: number, phones: number): number {
  const slot = Math.floor(tS / CALLS.slotS);
  if (hash01(slot, 21) > CALLS.chance || Math.floor(hash01(slot, 22) * phones) !== phone) return 0;
  const blinks = CALLS.blinks[0] + Math.floor(hash01(slot, 23) * (CALLS.blinks[1] - CALLS.blinks[0] + 1)), per = CALLS.onS + CALLS.offS;
  const held = hash01(slot, 24) < CALLS.held ? CALLS.heldS[0] + hash01(slot, 25) * (CALLS.heldS[1] - CALLS.heldS[0]) : 0;
  const start = slot * CALLS.slotS + hash01(slot, 26) * (CALLS.slotS - blinks * per - held), u = tS - start;
  if (u < 0) return 0;
  if (u < blinks * per) return u % per < CALLS.onS ? 1 : 0;
  return u < blinks * per + held ? 1 : 0;
}

/** The mission lamps' slow pulse: its period, s, how far it dims the lamp (share), and each lamp's lag on the last's. */
export const LAMP_PULSE = { periodS: 3.6, dim: 0.4, lagS: 0.45 } as const;

/** Mission lamp `k`'s light at time `tS`, 1 - LAMP_PULSE.dim to 1: a slow ease in and out. */
export function lampPulseAt(tS: number, k: number): number {
  const phase = ((tS + k * LAMP_PULSE.lagS) / LAMP_PULSE.periodS) % 1;
  return 1 - LAMP_PULSE.dim * (0.5 - 0.5 * Math.cos(phase * Math.PI * 2));
}

/** The recon TV's cycle: how many pictures, how long each is held (s), and the roll to the next (s). */
export const TV = { pictures: 6, holdS: 5.5, rollS: 0.7 } as const;

/** The recon TV's state: the picture shown, the next, how far the roll has carried the picture up (0 to 1: the next
 * one wholly on), and the static over it (0 to 1). */
export interface TvState { shown: number; next: number; roll: number; noise: number }

/** The recon TV at time `tS`, written into `out`: each picture held, then a brief roll up into the next, static
 * swelling and dying over it. */
export function tvAt(tS: number, out: TvState): TvState {
  const per = TV.holdS + TV.rollS, k = Math.floor(Math.max(0, tS) / per), u = Math.max(0, tS) - k * per;
  out.shown = k % TV.pictures; out.next = (k + 1) % TV.pictures;
  const p = u <= TV.holdS ? 0 : (u - TV.holdS) / TV.rollS;
  out.roll = p * p * (3 - 2 * p);
  out.noise = Math.sin(p * Math.PI);
  return out;
}
