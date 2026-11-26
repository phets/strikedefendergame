/**
 * Quality that fits the machine (the owner on his laptop's integrated graphics: "its unplayable, maybe 3 fps top"; the
 * lead: "a measured ladder of presets ... chosen automatically from the first seconds' frame times and adjusted while
 * playing"): RUNGS from the full look (0) down to the lowest (RUNGS.length − 1), which still shows the town, the woods,
 * the roads, the units and their markers.
 *
 * - Chosen by the frame times: from the first playable frame the controller steps down a rung while the frames are
 *   slower than TARGET.slow (after a settling time), and back up while they are faster than TARGET.fast for long;
 *   inside a rung, the resolution follows the frame time between the rung's scale and SCALE_FLOOR of it (dynamic
 *   resolution), so it moves in small steps before it moves a rung.
 * - G cycles the rungs by hand (and stops the automatic choice until the page is opened again).
 * - A read-out in the top left corner: the frame time (ms), the rung, the resolution scale, numbers only.
 *
 * @module
 */

/** A rung: the resolution scale (of the device's pixels if `hiDpi`, else of the page's: a laptop's display scaling of
 * 125 % drew 1.56 times the pixels); a sharpening of the upscaled picture; the small pieces (wall-foot kit, chimneys,
 * hedges); the trees as stand-ins only (with the canopy hull); shadows; ambient occlusion; TRAA (else no antialiasing); the near grass; the share of the
 * trees' band budgets drawn as trees; the stand-ins' shadows; the fires' lights and the smoke's shadows; the window rooms; the ground drawn plain (baked from above); the aircraft shown off (larger on its pass, with the sun's glint). */
export interface Rung { scale: number; hiDpi: boolean; sharpen: boolean; pieces: boolean; standInsOnly: boolean; liteGround: boolean; shadows: boolean; ao: boolean; traa: boolean; grass: boolean; trees: number; standInShadows: boolean; fireLights: number; smokeShadows: boolean; rooms: boolean; showOff: boolean }

/** The ladder, best first. */
export const RUNGS: readonly Rung[] = [
  { scale: 1, hiDpi: true, sharpen: false, pieces: true, standInsOnly: false, liteGround: false, shadows: true, ao: true, traa: true, grass: true, trees: 1, standInShadows: true, fireLights: 4, smokeShadows: true, rooms: true, showOff: true },
  { scale: 0.85, hiDpi: true, sharpen: false, pieces: true, standInsOnly: false, liteGround: false, shadows: true, ao: true, traa: true, grass: true, trees: 0.8, standInShadows: false, fireLights: 2, smokeShadows: true, rooms: true, showOff: true },
  { scale: 0.75, hiDpi: false, sharpen: false, pieces: true, standInsOnly: false, liteGround: false, shadows: true, ao: false, traa: true, grass: false, trees: 0.6, standInShadows: false, fireLights: 1, smokeShadows: false, rooms: true, showOff: true },
  { scale: 0.62, hiDpi: false, sharpen: false, pieces: true, standInsOnly: false, liteGround: true, shadows: false, ao: false, traa: false, grass: false, trees: 0.4, standInShadows: false, fireLights: 0, smokeShadows: false, rooms: false, showOff: false },
  { scale: 0.5, hiDpi: false, sharpen: true, pieces: true, standInsOnly: false, liteGround: true, shadows: false, ao: false, traa: false, grass: false, trees: 0.12, standInShadows: false, fireLights: 0, smokeShadows: false, rooms: false, showOff: false },
  // The lowest (the owner's class of machine, a U-series laptop's integrated graphics): the picture at 38 % and
  // sharpened, the trees as stand-ins with the canopy hull, no small pieces; units, markers and the HUD as on every rung.
  { scale: 0.38, hiDpi: false, sharpen: true, pieces: false, standInsOnly: true, liteGround: true, shadows: false, ao: false, traa: false, grass: false, trees: 0.5, standInShadows: false, fireLights: 0, smokeShadows: false, rooms: false, showOff: false },
];

/** The frame times, ms: slower than `slow` steps down, faster than `fast` (for `upAfter` s) steps up; the dynamic
 * resolution aims at `aim`. */
const TARGET = { slow: 40, fast: 20, aim: 30, upAfter: 8, settle: 2.5 } as const;
/** How far the dynamic resolution may go below a rung's scale, as a share of it. */
const SCALE_FLOOR = 0.8;

/** The quality controller: `apply` puts a rung (with its resolution scale) into the picture; it starts at `start`,
 * choosing by itself if `isAuto`. */
export function qualityLadder(apply: (rung: Rung, scale: number) => void, start = 0, isAuto = true) {
  let rung = start, auto = isAuto, scale = RUNGS[rung]!.scale, ema = 16, sinceChange = 0, fastFor = 0, lastScale = scale;
  const readout = document.body.appendChild(document.createElement('div'));
  readout.style.cssText = 'position: fixed; left: 8px; top: 6px; font: 11px monospace; color: rgba(230,235,240,0.75); text-shadow: 0 0 2px #000; pointer-events: none; z-index: 5;';
  const set = (k: number) => {
    rung = Math.max(0, Math.min(RUNGS.length - 1, k));
    scale = lastScale = RUNGS[rung]!.scale;
    sinceChange = fastFor = 0;
    apply(RUNGS[rung]!, scale);
  };
  addEventListener('keydown', e => { if (e.code === 'KeyG' && !e.repeat) { auto = false; set((rung + 1) % RUNGS.length); } });
  set(rung);
  return {
    /** A frame drawn `dtMs` after the last: the read-out kept up, the rung and resolution moved if the choice is
     * automatic. */
    frame(dtMs: number) {
      if (!(dtMs > 0) || dtMs > 10000) return;
      ema += (dtMs - ema) * 0.08;
      sinceChange += dtMs / 1000;
      readout.textContent = `${ema.toFixed(1)}  ${rung}${auto ? '' : '·'}  ${scale.toFixed(2)}`;
      if (!auto || sinceChange < TARGET.settle) return;
      if (ema > TARGET.slow) {
        // Too slow: the resolution down first, then a rung.
        const floor = RUNGS[rung]!.scale * SCALE_FLOOR;
        if (scale > floor + 0.01) { scale = Math.max(floor, scale * 0.9); }
        else if (rung < RUNGS.length - 1) { set(rung + 1); return; }
      } else if (ema < TARGET.fast) {
        fastFor += dtMs / 1000;
        if (scale < RUNGS[rung]!.scale - 0.01) scale = Math.min(RUNGS[rung]!.scale, scale * 1.05);
        else if (fastFor > TARGET.upAfter && rung > 0) { set(rung - 1); return; }
      } else {
        fastFor = 0;
        // Between: the resolution eased toward the aim.
        const want = scale * Math.sqrt(TARGET.aim / ema);
        scale = Math.max(RUNGS[rung]!.scale * SCALE_FLOOR, Math.min(RUNGS[rung]!.scale, want));
      }
      if (Math.abs(scale - lastScale) > 0.04) { lastScale = scale; sinceChange = TARGET.settle - 1; apply(RUNGS[rung]!, scale); }
    },
    /** The rung now and its resolution scale. */
    state: () => ({ rung, scale, auto, ms: ema }),
  };
}
