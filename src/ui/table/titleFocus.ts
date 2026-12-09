/**
 * The game's title on the chooser (a video game's first screen, the owner's pick of 2026-12-08: "T4 layout and font
 * but larger, lighter, and softer, like T3", and his motion of 2026-12-09): where the cut-out casting it hangs, as one
 * object moving. Pure numbers, tested; the shadow itself is titleShadow.ts.
 *
 * The cut-out travels on the line from the lamp through its rest place: its place `f` is its distance from the lamp, a
 * share of its rest distance (1 at rest, 0 at the lamp, below 0 behind it). Its shadow is 1/f times its rest size and
 * as soft as it is far from rest; it shows nothing once the cut-out is behind the light.
 *
 * - **Arrival** (`TITLE_ARRIVE`): each time the chooser is bare (the page's first, and back from a table), the cut-out
 *   starts at the lamp (`CUT_OUT.fromF`: the shadow some 25 times its rest size, more than 10 screens, all penumbra)
 *   and comes down to rest, eased: the shadow shrinks and sharpens together. `?titleFocus=off` (`titlePullOf`): at rest
 *   at once.
 * - **Leaving** (a dossier pressed: the trip toward a table, `away` 0 to 1): over the trip's first half
 *   (`TITLE_LEAVE`) it goes back up past the lamp (`CUT_OUT.pastF`), from wherever it was, the shadow growing and softening until the cut-out passes behind the light.
 *   Going back (the map sinking) it stays behind the light; the arrival plays once the chooser is bare.
 *
 * @module
 */

/** The arrival: how long the cut-out takes from the lamp to its rest, and how long it waits before it starts, s. */
export const TITLE_ARRIVE = { s: 2.2, delayS: 0.2 } as const;

/** The leaving: the share of the trip it takes (gone before the rising map, lit by its own lights, covers it). */
export const TITLE_LEAVE = { share: 0.5 } as const;

/** The cut-out's places (shares of its rest distance from the lamp): where the arrival starts (at the lamp: the shadow
 * 1/fromF its rest size) and where the leaving ends (past the lamp, behind the light). */
export const CUT_OUT = { fromF: 0.04, pastF: -0.1 } as const;

/** Eases 0 to 1, slow at both ends (smoother step). */
const smoother = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * v * (v * (6 * v - 15) + 10); };

/** The cut-out's place at time `nowS` on an arrival started at `fromS` (`isOn` false: at rest at once): eased in the
 * shadow's size's logarithm, so it shrinks evenly to the eye, 25 to 5 times as long as 5 to 1. */
export function arrivalAt(nowS: number, fromS: number, isOn: boolean): number {
  if (!isOn) return 1;
  return CUT_OUT.fromF ** (1 - smoother((nowS - fromS - TITLE_ARRIVE.delayS) / TITLE_ARRIVE.s));
}

/** The cut-out's place on a leaving `away` of the way through (0 to 1), started from place `fromF`: straight up past
 * the lamp, behind the light at the end. */
export const leavingAt = (away: number, fromF: number): number => fromF - (fromF - CUT_OUT.pastF) * Math.min(1, Math.max(0, away));

/** How the shadow looks with the cut-out at place `f`: how sharp (0 the widest blur, 1 in focus) and how dark (a share
 * of its rest darkness: half as dark again while it is giant, so its letters read through the penumbra; 0 behind the
 * light). */
export function titleLook(f: number): { sharpness: number; dark: number } {
  if (f <= 0) return { sharpness: 0, dark: 0 };
  return { sharpness: Math.min(1, Math.max(0, (f - CUT_OUT.fromF) / (1 - CUT_OUT.fromF))), dark: 1.5 - 0.5 * Math.min(1, f / 0.5) };
}

/** Whether the page asks for the arrival (`query`'s `titleFocus`: anything but `off`). */
export const titlePullOf = (query: URLSearchParams): boolean => query.get('titleFocus') !== 'off';

/** The cut-out over time: `at(nowS, away)` gives its place with the room `away` of the way toward a table (0 the bare
 * chooser, 1 over a table); `fromS()` the last arrival's start (null: none yet). */
export function titleMotion(isOn: boolean): { at(nowS: number, away: number): number; fromS(): number | null } {
  let fromS: number | null = null, isAway = true, leftF = 1, peak = 0;
  return {
    fromS: () => fromS,
    at(nowS, away) {
      if (away <= 0) {
        if (isAway) { fromS = nowS; isAway = false; }
        return arrivalAt(nowS, fromS ?? nowS, isOn);
      }
      // (Leaving from wherever the arrival had it; on the way back, the most it had gone: behind the light.)
      if (!isAway) { leftF = fromS === null ? 1 : arrivalAt(nowS, fromS, isOn); isAway = true; peak = 0; }
      peak = Math.max(peak, away);
      return leavingAt(peak / TITLE_LEAVE.share, leftF);
    },
  };
}
