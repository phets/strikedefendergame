/**
 * The paratroopers' sounds (a video game's audio): a team's canopy cracking open where the C-130 lets it go, its cloth
 * fluttering as it glides, its landing thump on the roof, and the held house's flag going up, quieter. All recorded
 * (src/audio/clips/CREDITS.md): the snap and the flutter from a static-line jump's canopies, the thump a knock pitched
 * down. Pure where it can be: where the canopies are is read from the picture's drops (src/game/paraView.ts).
 *
 * @module
 */
import { playClip } from './clips';
import type { DropPose } from '../render/units/paraDrop';
import type { Xyz } from '../render/view';

/** Where drop `d`'s canopy is at game time `t` (on its line from the release to the roof), or null when not in the air. */
export function canopyAt(d: DropPose, t: number): Xyz | null {
  if (t < d.t0 || t >= d.t1) return null;
  const u = (t - d.t0) / Math.max(0.1, d.t1 - d.t0);
  return { x: d.from.x + (d.to.x - d.from.x) * u, y: d.from.y + (d.to.y - d.from.y) * u, z: d.from.z + (d.to.z - d.from.z) * u };
}

/** A canopy cracking open at `t`: the cloth's snap, a little lower (a big canopy). */
export function canopySnap(ctx: BaseAudioContext, out: AudioNode, t: number): void {
  playClip(ctx, out, 'para-snap', { t, rate: 0.8, gain: 0.45 });
}

/** A team landing on a roof at `t`: a heavy knock (boots and kit), then its canopy's cloth collapsing softly. */
export function touchdown(ctx: BaseAudioContext, out: AudioNode, t: number): void {
  playClip(ctx, out, 'unlock-drop', { t, rate: 0.55, gain: 0.9 });
  playClip(ctx, out, 'para-snap', { t: t + 0.12, rate: 0.6, gain: 0.35 });
}

/** A held house's flag going up at `t`: the halyard's clip and the cloth's flap, quieter than the drop's sounds. */
export function flagUp(ctx: BaseAudioContext, out: AudioNode, t: number): void {
  playClip(ctx, out, 'unlock-shackle', { t, rate: 0.8, gain: 0.25 });
  playClip(ctx, out, 'para-snap', { t: t + 0.25, rate: 1.25, gain: 0.3 });
}
