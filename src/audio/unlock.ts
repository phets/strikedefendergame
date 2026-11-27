/**
 * The map room's unlock (a video game's audio): a chapter's seat opening on the chapter screen (src/ui/table/room.ts
 * UNLOCK, announced as the page event `strike:unlock`). Each part sounds at its moment of the beat:
 * - the padlock's two clunks;
 * - the lamp's filament catching, a low hum that settles;
 * - the dust sheet pulled off, a cloth swish;
 * - the paint's brush sweeping;
 * - the board's latch clearing.
 * It plays on the panel bus, a room's quiet, under the music.
 *
 * @module
 */
import { latch } from './clicks';
import { filter, noise, noiseOf } from './sfx';

/** When each part sounds, s from the event (room.ts UNLOCK: lock 0.15-0.8, lamp 0.35-1.45, sheet 0.9-1.9, paint
 * 1.5-3.1, board 3.2). */
export const UNLOCK_SOUND_S = { lock: [0.15, 0.7], lamp: 0.35, sheet: 0.9, paint: 1.5, board: 3.2 } as const;

/** A burst of noise through a band, `gain` peaking `attackS` in and gone by `durS`, its band moving `fromHz` → `toHz`. */
function swish(ctx: BaseAudioContext, out: AudioNode, t: number, o: { fromHz: number; toHz: number; q: number; gain: number; attackS: number; durS: number; brown?: boolean }): void {
  const src = noise(ctx, o.brown ? noiseOf(ctx).brown : noiseOf(ctx).white), bp = filter(ctx, 'bandpass', o.fromHz, o.q), g = ctx.createGain();
  bp.frequency.setValueAtTime(o.fromHz, t); bp.frequency.exponentialRampToValueAtTime(o.toHz, t + o.durS);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.gain, t + o.attackS); g.gain.exponentialRampToValueAtTime(0.0001, t + o.durS);
  src.connect(bp).connect(g).connect(out);
  src.start(t); src.stop(t + o.durS + 0.05);
  src.onended = () => g.disconnect();
}

/** A padlock's clunk at `t`: a dull knock and the shackle's tick. */
function clunk(ctx: BaseAudioContext, out: AudioNode, t: number): void {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.09);
  g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g).connect(out); o.start(t); o.stop(t + 0.14);
  swish(ctx, out, t, { fromHz: 3200, toHz: 2400, q: 4, gain: 0.06, attackS: 0.002, durS: 0.04 });
}

/** The lamp catching at `t`: the filament's low hum, swelling and settling. */
function lamp(ctx: BaseAudioContext, out: AudioNode, t: number): void {
  const o = ctx.createOscillator(), lp = filter(ctx, 'lowpass', 400), g = ctx.createGain();
  o.type = 'sawtooth'; o.frequency.value = 100;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t + 0.15); g.gain.setTargetAtTime(0.008, t + 0.2, 0.25); g.gain.setTargetAtTime(0.0001, t + 1.1, 0.12);
  o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + 1.6);
  o.onended = () => g.disconnect();
  // The filament's tick as it catches.
  swish(ctx, out, t, { fromHz: 5000, toHz: 4000, q: 3, gain: 0.03, attackS: 0.002, durS: 0.03 });
}

/** Plays the unlock's beat into `out`, from now. */
export function unlockSound(ctx: BaseAudioContext, out: AudioNode): void {
  const t0 = ctx.currentTime + 0.02, s = UNLOCK_SOUND_S;
  for (const at of s.lock) clunk(ctx, out, t0 + at);
  lamp(ctx, out, t0 + s.lamp);
  // The dust sheet pulled off: a cloth swish rising and fading.
  swish(ctx, out, t0 + s.sheet, { fromHz: 600, toHz: 2500, q: 0.8, gain: 0.07, attackS: 0.25, durS: 0.9 });
  // The paint's sweep: two soft brush strokes.
  swish(ctx, out, t0 + s.paint, { fromHz: 1800, toHz: 1200, q: 1.2, gain: 0.03, attackS: 0.2, durS: 0.75, brown: true });
  swish(ctx, out, t0 + s.paint + 0.8, { fromHz: 1800, toHz: 1100, q: 1.2, gain: 0.025, attackS: 0.2, durS: 0.75, brown: true });
  latch(ctx, out, true, t0 + s.board);
}
