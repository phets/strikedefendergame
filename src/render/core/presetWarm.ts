/**
 * Which settings' shaders the battle builds ahead (in the strike video game; the preset press fix, 2026-12-07): the
 * first press of a preset in the graphics panel froze the picture 2 to 9 s on the 5080 (0 to 2: 9.4 s), three building
 * the new settings' shaders on the main thread (every lit material when the shadows change between live and drawn once,
 * the full ground's large graph when BAKED FAR goes off). So the likely settings are built behind the sand table, a
 * slice a frame, before the battle starts (lookView.ts warmMore), and a press of settings not yet built builds them a
 * slice a frame too (lookView.ts setWarmed), the picture drawn meanwhile with the settings it had.
 *
 * @module
 */
import { postVariants } from './graphicsSettings';
import type { Rung } from './quality';

/** The fields that change no shader (shaderKey). */
const SIZE_ONLY: ReadonlySet<string> = new Set(['name', 'scale', 'hiDpi', 'trees', 'shadows']);

/** What of a rung changes the shaders it draws with: all of it but its name, its picture's size (the scale and HI-DPI:
 * a pipeline does not depend on the picture's size), its trees' share (how many, not how they are drawn) and its sun's
 * shadows (shown or not by their strength: daylight.ts setSunShadows; SHADOWS ONCE, which swaps the scene's suns, does
 * change them). */
export function shaderKey(r: Rung): string {
  return Object.keys(r).filter(k => !SIZE_ONLY.has(k)).sort().map(k => `${k}=${String((r as unknown as Record<string, unknown>)[k])}`).join(' ');
}

/** The settings a player at `start` is likely to put in, in the order they are built: `start` itself, then the presets
 * by their distance from `start`'s (`startIndex`, -1 for settings of the player's own: the presets from the full look
 * down), then the post chains one press of the panel away (graphicsSettings.ts postVariants); none whose shaders
 * another before it already builds. */
export function likelyRungs(start: Rung, startIndex: number, presets: readonly Rung[]): Rung[] {
  const from = startIndex < 0 ? 0 : startIndex;
  const byDistance = presets.map((r, k) => ({ r, k })).sort((p, q) => Math.abs(p.k - from) - Math.abs(q.k - from) || p.k - q.k).map(x => x.r);
  const seen = new Set<string>(), out: Rung[] = [];
  for (const r of [start, ...byDistance, ...postVariants(start)]) {
    const key = shaderKey(r);
    if (!seen.has(key)) { seen.add(key); out.push(r); }
  }
  return out;
}
