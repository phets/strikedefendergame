/**
 * The tanks' guns heard at the front (a video game's audio; the lead's S1, "the front heard"), kept from becoming a wall
 * of noise with thirty tanks firing: at most CAP reports sounding at once; once half of them sound, a far one (quieter
 * than FAR) is let go, so the near and the loud win; each tank its own take of the recorded report and its own pitch,
 * chosen by its id (the same tank always sounds the same). Pure: the choice, never the sound.
 *
 * @module
 */

/** The most gun reports sounding at once; how long one is held as sounding, s (the recorded reports run about 2 s);
 * the level under which a report is let go once half the voices sound. */
const GUN = { cap: 6, holdS: 1.8, far: 0.15 } as const;

/** The voices sounding now: when each ends (the sound's clock, s). */
export class GunVoices {
  private ends: number[] = [];

  /** Whether a report heard at level `gain` (0 to 1) starting at `atS` is played; if so it is counted until it ends. */
  admit(atS: number, gain: number): boolean {
    this.ends = this.ends.filter(e => e > atS);
    if (this.ends.length >= GUN.cap || (this.ends.length >= GUN.cap / 2 && gain < GUN.far)) return false;
    this.ends.push(atS + GUN.holdS);
    return true;
  }
}

/** Tank `id`'s take (of `takes`) and its pitch: the same for the same tank, spread from 1.1 to 1.3 (a tank's gun is
 * smaller than the howitzer the report was recorded from: a little higher). */
export function gunVoiceOf(id: string, takes: number): { take: number; rate: number } {
  let h = 2166136261;
  for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619) >>> 0;
  return { take: h % Math.max(1, takes), rate: 1.1 + ((h >>> 8) % 5) * 0.05 };
}
