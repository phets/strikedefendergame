/**
 * What a graphics preset costs the frame, estimated from the measured profile (in the strike video game; the presets'
 * retuning of 2026-12-07, the lead's notes `graphics-settings/presets/report.md`): the GPU's per-pixel work and the CPU's
 * work a frame, each a sum of what each setting was measured to cost on the RTX 5080 in the DAM wave (harz-2 after 30
 * calls on the lead column, the sun's shadow maps drawn every frame as in play). The frame is the larger of the two.
 * An estimate for ordering the presets and checking the table (tests/render/presetTable.test.ts), not a promise: the
 * presets' own measured frame times are in the report.
 *
 * @module
 */
import type { Rung } from './quality';

/** The GPU's work a frame with every pixel of 3840x2160 drawn (1920x1080 at DPR 2), ms, by part: what turning each off
 * saved (the full look paced 16.6 ms there). */
export const GPU_MS_4K = {
  /** Everything no setting turns off: the world's shading, the post chain, the marks. */
  base: 2.55,
  /** The patch's full ground everywhere (PLAIN GROUND saved 7.0); with BAKED FAR only near the camera (it saved 6.85). */
  fullGround: 7.0, nearGround: 0.15,
  /** Any trees or stand-ins over the canopy hull (TREES 0 saved 4.5; TREES 0.5 and FLAT TREES under 0.4). */
  trees: 4.5,
  /** TRAA (0.15 to 0.8), FXAA in its place, sharpen. */
  traa: 0.45, fxaa: 0.1, sharpen: 0.1,
  /** AO, each fire light, the near grass, the small pieces. */
  ao: 0.3, fireLight: 0.35, grass: 0.3, pieces: 0.2,
  /** The sun's shadows drawn live (SHADOWS ONCE costs as little as none), the stand-ins' and the smoke's shadows. */
  liveShadows: 0.3, standInShadows: 0.05, smokeShadows: 0.1,
  /** The full houses over the plain ones. */
  houses: 0.15,
} as const;

/** The CPU's work a frame, ms (1920x1080 with hiDpi off, where the 5080 waits on the CPU): the rest, and the sun's four
 * shadow cascades drawn again every frame (SHADOWS and SHADOWS ONCE both saved 3.4 to 3.9 at DPR 1). */
export const CPU_MS = { base: 3.0, liveShadows: 3.5 } as const;

/** The share of 3840x2160's pixels a rung draws at 1920x1080 CSS on a screen of `dpr`. */
export const pixelShareOf = (r: Rung, dpr: number): number => (((r.hiDpi ? dpr : Math.min(1, dpr)) * r.scale) / 2) ** 2;

/** The GPU's work at every pixel of 3840x2160, ms: the sum of what `r`'s settings cost. */
export function gpuMs4kOf(r: Rung): number {
  const g = GPU_MS_4K;
  const ground = r.liteGround ? 0 : r.bakedFar ? g.nearGround : g.fullGround;
  const trees = r.trees > 0 ? g.trees : 0;
  const aa = r.traa ? g.traa : r.fxaa ? g.fxaa : 0;
  const anyShadows = r.shadows || r.staticShadows;
  return g.base + ground + trees + aa + (r.sharpen ? g.sharpen : 0) + (r.ao ? g.ao : 0) + r.fireLights * g.fireLight
    + (r.grass ? g.grass : 0) + (r.pieces ? g.pieces : 0) + (r.shadows ? g.liveShadows : 0)
    + (anyShadows && r.standInShadows ? g.standInShadows : 0) + (r.shadows && r.smokeShadows ? g.smokeShadows : 0) + (r.liteHouses ? 0 : g.houses);
}

/** The CPU's work a frame, ms. */
export const cpuMsOf = (r: Rung): number => CPU_MS.base + (r.shadows ? CPU_MS.liveShadows : 0);

/** The frame `r` is estimated to take at 1920x1080 CSS on a screen of `dpr`, ms: the larger of the GPU's work (by its
 * pixels) and the CPU's. */
export const frameMsOf = (r: Rung, dpr: number): number => Math.max(cpuMsOf(r), gpuMs4kOf(r) * pixelShareOf(r, dpr));
