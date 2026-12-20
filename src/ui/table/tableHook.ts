/**
 * The chapter screen's test hook (a video game's case chooser, tableScreen.ts): what the pictures and the
 * measures (tools/caseChooserShots.mjs, smokeOwner.mjs and the rest) read and do through
 * `window.__table`, and the two rehearsed trips to the battle and back without the battle (the memory check's and the
 * rebuild's). Read-only for the game: nothing in play depends on it.
 *
 * @module
 */
import type { BakeScene } from '../room/roomBakeScene';
import type { Handover } from '../../game/stage';
import type { CameraState } from '../../contract/snapshot';

/** The screen's hook for the pictures and the measures. */
interface TableHook {
  ready: boolean; builtMs?: number; rung: number; lamp: 'blink' | 'lit' | 'dark'; view: 'opening' | 'table';
  /** Hatches mission `id`'s area (its pick); starts it (as a second press on its hatched area); dives into it. */
  pick(id: string): void; start(id: string): void; dive(id: string): Promise<Handover | null>;
  frames(n: number): Promise<{ cpuMs: number; worstMs: number; gpuMs: number | null }>; at(s: number | null): void;
  /** The opening now: its clock (s), the battle's loading's share, the year's fill, the lid's opening, whether it
   * stands on its still title frame (the loading's time), whether it is over. */
  /** (`still`: nothing moves (the title frame, and its hold once the battle is loaded, the slide still on).) */
  /** (`ink`: the loading sheet's ticks drawn, 0 to 6, src/ui/table/loadingSheet.ts; none on a map's switch.) */
  /** (`lamps`: the ops room's projector lamps, 0 off to 1, openingTimeline.ts LAMPS; none on a map's switch.) */
  opening?: { t: number; share: number; fill: number; ink?: number; lid: number; title: boolean; still: boolean; done: boolean; lamps?: { left: number; table: number } };
  /** The pictures' hold of the opening at its time `t`, s, the loading `share` done or `isDone`; null lets it go. */
  holdOpening?(t: number | null, share?: number, isDone?: boolean): void;
  /** The case switched to chapter `id`'s map: shut, loaded, opened again (the same map: loaded again). */
  switchMap?(id: string, name?: string): void;
  /** Star `k` of mission `id` taken as not yet shown: the next table built fills it in live (the pictures'). */
  forgetStar?(id: string, k: number): void;
  /** The screen's time now, s (to hold the clock where it stands). */
  now?(): number;
  /** The units `ids` drawn taped shut (the rules lock none yet: the pictures'). */
  lock?(ids: readonly string[]): void;
  /** The ops room as the bounce's bake sees it (`?room=ops`: src/ui/room/roomBakeScene.ts; null: no ops room). */
  roomBake?(): BakeScene | null;
  /** The camera set at `pos` looking at `look` (the room's frame, m) with field of view `fov`, deg. */
  lookFrom?(pos: readonly [number, number, number], look: readonly [number, number, number], fov: number): void;
  /** The case's map: its relief's size on the table and its cut of the ground, m (null: none built). */
  relief?(): { w: number; d: number; cutW: number; cutD: number } | null;
  project(x: number, y: number): { x: number; y: number }; camera(): { dist: number; el: number; fov: number; aspect: number; ex: number };
  /** Whether a world is laid into the table, the place has none to lay, one is awaited, or the page lays none. */
  laid?: 'world' | 'none' | 'waiting' | 'off';
  /** How far the picked mission's world is toward the dive (0 to 1), and how far the sweep shows it (-1: no sweep). */
  toward?: number; swept?: number;
  /** How far the page's start has got, 0 to 1 (src/game/startup.ts startProgress: the loading screen's fill). */
  loading?: number;
  /** The pictures' hold of the world laid in's fade over the bake (0 the bake, 1 the world; null lets it go), and its
   * fade and the relief's raise now (tools/opsMapLoadShots.mjs). */
  worldFadeHeld?: number | null; worldFade?: number; raise?: number;
  /** The pictures' trial of the world's light match (tableUniforms.ts WORLD_MATCH), per channel (null: as built). */
  worldMatch?: readonly [number, number, number] | null;
  /** The world on the table (tools/diveShots.mjs): whether it is laid in. */
  model?(): { shown: boolean };
  /** Each frame's time from the last drawn one since the last call, ms (the list emptied). */
  paces?(): number[];
  /** A trip to the battle and back without the battle (tripsOf). */
  trip?(id: string): Promise<TripMeasure | null>;
  /** The rebuild behind the result measured on a trip (tripsOf). */
  prepareTrip?(id: string): Promise<PrepareMeasure | null>;
}

declare global {
  interface Window {
    /** The chapter screen's test hook, from its start. */
    __table?: TableHook;
    /** The checks' clocks (tools/smokeOwner.mjs): the world first laid into the table, and the table's first frame. */
    __tableLaidAt?: number;
    __tableShownAt?: number;
  }
}

/** A trip's measure: the ms the way back took to its first frame, and the renderer's counts after it. */
interface TripMeasure { backMs: number; geometries: number; textures: number }
/** The rebuild's measure: prepare()'s ms, the page's longest gap between two frames meanwhile, those over 25 ms, the
 * frames counted, and open()'s ms. */
interface PrepareMeasure { prepareMs: number; worstGap: number; over25: number; frames: number; openMs: number }

/** What a rehearsed trip needs of the screen. */
interface TripScreen {
  dive(id: string): Promise<Handover | null>;
  /** Mission `id` played: the table handed over to the battle and freed, as after a dive. */
  handOver(id: string): void;
  /** The screen opened again from the battle's camera `from`. */
  open(from: CameraState): Promise<void>;
  /** The screen built again behind the result. */
  prepare(): Promise<void>;
  /** The renderer's geometries and textures now. */
  memory(): { geometries: number; textures: number };
}

/** The hook's stand-in until the screen has built, set as `window.__table` (the checks wait for its `ready`). */
export function installTableHook(): TableHook {
  const hook: TableHook = { ready: false, rung: 0, lamp: 'dark', view: 'opening', pick: () => {}, start: () => {}, dive: async () => null, frames: async () => ({ cpuMs: 0, worstMs: 0, gpuMs: null }), at: () => {}, project: () => ({ x: 0, y: 0 }), camera: () => ({ dist: 0, el: 0, fov: 0, aspect: 1, ex: 1 }) };
  window.__table = hook;
  return hook;
}

/** The two rehearsed trips on screen `t`. */
export function tripsOf(t: TripScreen): Required<Pick<TableHook, 'trip' | 'prepareTrip'>> {
  return {
    // A trip to the battle and back without the battle (the memory check's): the dive, the screen freed, opened again
    // from the dive's end; the ms the way back took to its first frame, and the renderer's counts after it.
    trip: async (id: string) => {
      const h = await t.dive(id);
      if (!h) return null;
      t.handOver(id);
      const a = performance.now();
      await t.open(h.camera);
      return { backMs: Math.round(performance.now() - a), ...t.memory() };
    },
    // The rebuild behind the result measured (the one-page round trip's): the dive, the screen freed, prepare() run while
    // the page's frames are timed (none drawn by the table, as behind the result), then open(); its time and the longest
    // gap.
    prepareTrip: async (id: string) => {
      const h = await t.dive(id);
      if (!h) return null;
      t.handOver(id);
      const gaps: number[] = [];
      let last = performance.now(), on = true;
      const tick = (n: number) => { gaps.push(n - last); last = n; if (on) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      const a = performance.now();
      await t.prepare();
      const prepareMs = Math.round(performance.now() - a);
      on = false;
      const b = performance.now();
      await t.open(h.camera);
      return { prepareMs, worstGap: Math.round(Math.max(...gaps)), over25: gaps.filter(g => g > 25).length, frames: gaps.length, openMs: Math.round(performance.now() - b) };
    },
  };
}
