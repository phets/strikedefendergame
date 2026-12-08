/**
 * The loudness targets of the game's sounds (a video game's audio), each sound alone before the buses and the limiter
 * (dBFS: its loudest 0.4 s, and its peak), checked by tests/audioLevels.test.ts through tools/audioRender.mjs --levels.
 * The passes sit within 3 dB of each other (the helicopter a little under), the big bomber and the low fast jet the loudest by design; impacts keep
 * 3 dB of headroom; the panels' sounds sit clearly under the world's.
 *
 * @module
 */

/** A sound's target: its loudest 0.4 s within `loud` (dBFS, low and high), its peak at most `peakMax`. */
interface Level { loud: readonly [number, number]; peakMax: number }

const pass: Level = { loud: [-18, -13], peakMax: -1 };
const loudPass: Level = { loud: [-16, -11], peakMax: 0 };
/** The helicopter: its blades' slap peaks high, so it sits a little lower. */
const rotorPass: Level = { loud: [-20, -15], peakMax: -1 };
const panel: Level = { loud: [-45, -29], peakMax: -12 };

/** Each sound's target, by its name in the render's --levels report. */
/** Every row keeps at least 1 dB between its measured level and its edges (the renders are seeded, each from the same
 * seed, so a level does not move from run to run; the margin is for a deliberate change elsewhere). */
export const LEVELS: Record<string, Level> = {
  'pass-c130': pass,
  // The paratroopers: the canopy's crack and the roof's thump under the passes; the flag the quietest of the world's.
  'para-snap': { loud: [-24, -16], peakMax: -3 }, 'para-land': { loud: [-26, -17], peakMax: -3 }, 'para-flag': { loud: [-30, -21], peakMax: -10 },
  'pass-a10': pass, 'pass-f16': pass, 'pass-f4g': pass, 'pass-ah1': rotorPass, 'pass-b52': loudPass, 'pass-f111': loudPass,
  'impact-small': { loud: [-20, -12], peakMax: 0 }, 'impact-mid': { loud: [-14, -5], peakMax: 0 }, 'impact-big': { loud: [-12, -4], peakMax: 0 },
  knockedOut: { loud: [-15, -4], peakMax: 0 }, shotDown: { loud: [-26, -16], peakMax: -3 }, battery: { loud: [-24, -13], peakMax: -3 },
  aaMissile: { loud: [-30, -20], peakMax: -3 }, tankGun: { loud: [-30, -20], peakMax: -3 }, tow: { loud: [-34, -24], peakMax: -3 },
  earned: panel, bought: panel, latch: panel,
  starMet: panel, starFailed: panel,
  // The heavy bomber's carpet: 20 blasts rolling over 1.6 s, the loudest moment of the game.
  // Its peaks (twenty blasts overlapping) are the one sound meant to reach the master's limiter, which holds them.
  carpet: { loud: [-10, -3], peakMax: 6 },
  // A missile's launch: ours, and the enemy's (its synthesis with the recording pitched down).
  'launch-ours': { loud: [-24, -12], peakMax: -1 }, 'aaMissile-rec': { loud: [-24, -12], peakMax: -1 },
  coin: panel, relay: panel, purchase: panel, stamp: panel, waveBeaten: panel, clockTick: panel, starPing: panel,
  positionHit: { loud: [-29, -21], peakMax: -6 }, ready: panel, denied: panel, pause: panel, wave: panel,
  // The battle lost: a stinger, a little over the panels' ticks.
  lost: { loud: [-32, -26], peakMax: -12 },
  // The alarm is felt: the loudest of the panels', still under the world.
  alarm: { loud: [-29, -23], peakMax: -6 },
  // The A-10's gun: as loud as a bomb, the rip the game is known by.
  whoosh: { loud: [-21, -13], peakMax: -1 },
  // The endless table's mechanism (recorded): the rise a deep car lift to its latch, the sink heavy bay doors lowering.
  'table-rise': { loud: [-27, -21], peakMax: -6 }, 'table-sink': { loud: [-29, -23], peakMax: -6 },
  'gun-a10': { loud: [-14, -6], peakMax: -1 },
  // The score at its worst: under the passes and the impacts.
  'music-top': { loud: [-27, -22], peakMax: -6 },
};
