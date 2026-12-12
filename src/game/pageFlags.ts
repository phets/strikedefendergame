/**
 * The page's switches (a video game): what the game's address asks for, read in one place, once a page. They are for
 * tries, checks and pictures; a player's page has none of them.
 *
 * | Flag | Read by | What it does |
 * |---|---|---|
 * | `?cash=N` (or `window.__startCash`, tools/previewCash.mjs) | app.ts | the battle's start money, for a try-out |
 * | `?ring=1` | app.ts | the position's old disc and ring brought back over the look (to compare) |
 * | `?nowatch` | app.ts | the stopwatch left out of the picture (the measures) |
 * | `?testSpeed=N` | app.ts | the checks' fast play at N instead of ×4 |
 * | `?gputime` | app.ts | GPU timestamps (in development only) |
 * | `?mission=<id>` | outerLoop.ts | the mission played (`free`: the endless battle; `front-1` to `front-4`, `front-hold`, `front-river` and `front-flank`: the front missions' try-outs, `geisa-hold`, `geisa-nw`, `geisa-south` and `geisa-town`: the Geisa campaign's four missions on the big table, trial chapters', never saved; `profile-1`: the profiling scene, a stress scene for tools/profileMission.mjs, never play) |
 * | `?swap=<type>`, `?bmp2` | outerLoop.ts | each wave's first T-72 swapped for that type |
 * | `?panels=whiteboard` | battleHud.ts, outerLoop.ts | the owner's draft: the result, pause and graphics panels as a whiteboard with a projected slide (src/ui/board) |
 *
 * @module
 */

/** The page's switches (the table above). */
interface PageFlags {
  /** The start money asked for (0: none; NaN for a value that is not a number, which starts none either). */
  readonly cash: number;
  /** Whether `?ring=1` asks for the position's old disc and ring. */
  readonly ring: boolean;
  /** Whether the stopwatch is left out of the picture. */
  readonly noWatch: boolean;
  /** The checks' fast play's speed (0: the player's). */
  readonly testSpeed: number;
  /** Whether GPU timestamps are asked for. */
  readonly gpuTime: boolean;
  /** The mission the address names, or null. */
  readonly mission: string | null;
  /** The vehicle type each wave's first T-72 is swapped for, or null. */
  readonly swap: string | null;
  /** The panels asked for: 'whiteboard' (the draft, src/ui/board), or null (the old panels). */
  readonly panels: 'whiteboard' | null;
}

/** The switches the address `search` asks for (`startCash`: a preview copy's window.__startCash). */
export function flagsOf(search: string, startCash?: number): PageFlags {
  const ask = new URLSearchParams(search);
  return {
    cash: Number(ask.get('cash') ?? startCash ?? 0),
    ring: ask.get('ring') === '1',
    noWatch: ask.has('nowatch'),
    testSpeed: Number(ask.get('testSpeed')) || 0,
    gpuTime: ask.has('gputime'),
    mission: ask.get('mission'),
    swap: ask.get('swap') ?? (ask.has('bmp2') ? 'bmp2' : null),
    panels: ask.get('panels') === 'whiteboard' ? 'whiteboard' : null,
  };
}

/** This page's switches, read on the first call (the address does not change while the page lives). */
let read: PageFlags | null = null;

/** This page's switches (the table above). */
export function pageFlags(): PageFlags {
  read ??= flagsOf(globalThis.location?.search ?? '', (globalThis as { __startCash?: number }).__startCash);
  return read;
}
