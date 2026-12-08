/**
 * The game's title on the chooser (a video game's first screen, the owner's pick of 2026-12-08: "T4 layout and font
 * but larger, lighter, and softer, like T3", coming into focus): when its shadow is sharp, and how much of it shows.
 * Pure numbers, tested; the shadow itself is titleShadow.ts.
 *
 * - **The focus pull** (`titleSharpness`): the first time the chooser is seen, the title's shadow starts out of focus
 *   and comes into focus over `TITLE_PULL.s`, eased, after `TITLE_PULL.delayS`. With the pull off (`?titleFocus=off`,
 *   `titlePullOf`) it is sharp from the start.
 * - **Under the sand map** (`titleShown`): the title lies where a chapter's sand map rises; it fades as the map comes up
 *   and is gone before the map's top clears the table.
 *
 * @module
 */

/** The focus pull: how long the shadow takes to come into focus, and how long it waits before it starts, s. */
export const TITLE_PULL = { s: 1.8, delayS: 0.3 } as const;

/** Eases 0 to 1, slow at both ends (smoother step). */
const smoother = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * v * (v * (6 * v - 15) + 10); };

/** How sharp the title's shadow is at time `nowS` (0 out of focus, 1 in focus): its pull started at `fromS` (null: the
 * chooser not seen yet, still out of focus), or sharp throughout when the pull is off (`isPulled` false). */
export function titleSharpness(nowS: number, fromS: number | null, isPulled: boolean): number {
  if (!isPulled) return 1;
  if (fromS === null) return 0;
  return smoother((nowS - fromS - TITLE_PULL.delayS) / TITLE_PULL.s);
}

/** How much of the title's shadow shows (0 to 1) with the sand map risen `up` of the way (0 sunk, 1 up). */
export function titleShown(up: number): number {
  const u = Math.min(1, Math.max(0, up));
  return (1 - Math.min(1, u * 2)) ** 2;
}

/** Whether the page asks for the focus pull (`query`'s `titleFocus`: anything but `off`). */
export const titlePullOf = (query: URLSearchParams): boolean => query.get('titleFocus') !== 'off';

/** The title's look over time: `at(nowS, up)` gives its sharpness and how much shows, with the sand map risen `up`.
 * Its pull (when `isPulled`) starts the first time the chooser is bare (no map up at all), at `fromS()` (null: not
 * yet, or no pull). */
export function titlePull(isPulled: boolean): { at(nowS: number, up: number): { sharpness: number; shown: number }; fromS(): number | null } {
  let fromS: number | null = null;
  return {
    fromS: () => fromS,
    at(nowS, up) {
      if (isPulled && fromS === null && up <= 0) fromS = nowS;
      return { sharpness: titleSharpness(nowS, fromS, isPulled), shown: titleShown(up) };
    },
  };
}
