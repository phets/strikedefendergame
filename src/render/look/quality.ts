/**
 * Quality that fits the machine (the owner on his laptop's integrated graphics: "its unplayable, maybe 3 fps top"; the
 * lead: "a measured ladder of presets ... chosen automatically from the first seconds' frame times and adjusted while
 * playing"): RUNGS from the full look (0) down to the lowest (RUNGS.length − 1), which still shows the town, the woods,
 * the roads, the units and their markers.
 *
 * - Chosen by the frame times: from the first playable frame the controller steps down a rung while the frames are
 *   slower than TARGET.slow (after a settling time), and tries the rung above while they are faster than TARGET.fast
 *   for TARGET.upAfter s; a rung it left for being too slow is not tried again for TARGET.forget s, nor ever if it was
 *   more than twice too slow (then it is left at once, without lowering the resolution first) (so it settles on
 *   the best rung that holds, not the lowest: the owner's laptop held 26 ms on rung 3 and was left on 4 or 5);
 *   inside a rung, the resolution follows the frame time between the rung's scale and SCALE_FLOOR of it (dynamic
 *   resolution), so it moves in small steps before it moves a rung.
 * - G cycles the rungs by hand (and stops the automatic choice until the page is opened again).
 * - F probes one feature at a time (the lead: "a second key that toggles each of them singly at a fixed scale ... each
 *   shown in the read-out by a letter"): each press turns the next of PROBES the other way from the rung's own (off if
 *   the rung has it, on if not), the rung and its scale held; the read-out shows it as −S or +S. After the last, none.
 * - A read-out in the top left corner: the frame time (ms), the rung, the resolution scale, numbers only.
 *
 * @module
 */

/** A rung: the resolution scale (of the device's pixels if `hiDpi`, else of the page's: a laptop's display scaling of
 * 125 % drew 1.56 times the pixels); a sharpening of the upscaled picture; the small pieces (wall-foot kit, chimneys,
 * hedges); the trees as stand-ins only (with the canopy hull); shadows; ambient occlusion; TRAA (else FXAA if `fxaa`, else no antialiasing); the near grass; the share of the
 * trees' band budgets drawn as trees; the stand-ins' shadows; the fires' lights and the smoke's shadows; the window rooms; the ground drawn plain (baked from above); the aircraft shown off (larger on its pass, with the sun's glint). */
export interface Rung { scale: number; hiDpi: boolean; sharpen: boolean; pieces: boolean; standInsOnly: boolean; liteGround: boolean; liteHouses: boolean; shadows: boolean; ao: boolean; traa: boolean; fxaa: boolean; grass: boolean; trees: number; standInShadows: boolean; fireLights: number; smokeShadows: boolean; rooms: boolean; showOff: boolean;
  /** The sun's shadows from one whole-patch map drawn once (staticSun.ts), the vehicles' as ovals; `name` the read-out's
   * for a rung off the automatic ladder. */
  staticShadows: boolean; name?: string }

/** The ladder, best first. */
export const RUNGS: readonly Rung[] = [
  { scale: 1, hiDpi: true, sharpen: false, pieces: true, standInsOnly: false, liteGround: false, liteHouses: false, shadows: true, ao: true, traa: true, fxaa: false, grass: true, trees: 1, standInShadows: true, fireLights: 4, smokeShadows: true, rooms: true, showOff: true, staticShadows: false },
  { scale: 0.85, hiDpi: true, sharpen: false, pieces: true, standInsOnly: false, liteGround: false, liteHouses: false, shadows: true, ao: true, traa: true, fxaa: false, grass: true, trees: 0.8, standInShadows: false, fireLights: 2, smokeShadows: true, rooms: true, showOff: true, staticShadows: false },
  { scale: 0.75, hiDpi: false, sharpen: false, pieces: true, standInsOnly: false, liteGround: false, liteHouses: false, shadows: true, ao: false, traa: true, fxaa: false, grass: false, trees: 0.6, standInShadows: false, fireLights: 1, smokeShadows: false, rooms: true, showOff: true, staticShadows: false },
  { scale: 0.62, hiDpi: false, sharpen: false, pieces: true, standInsOnly: false, liteGround: true, liteHouses: true, shadows: false, ao: false, traa: false, fxaa: false, grass: false, trees: 0.4, standInShadows: false, fireLights: 0, smokeShadows: false, rooms: false, showOff: false, staticShadows: false },
  { scale: 0.5, hiDpi: false, sharpen: true, pieces: true, standInsOnly: false, liteGround: true, liteHouses: true, shadows: false, ao: false, traa: false, fxaa: false, grass: false, trees: 0.12, standInShadows: false, fireLights: 0, smokeShadows: false, rooms: false, showOff: false, staticShadows: false },
  // The lowest (the owner's class of machine, a U-series laptop's integrated graphics): the picture at 38 % and
  // sharpened, the trees as stand-ins with the canopy hull, no small pieces; units, markers and the HUD as on every rung.
  { scale: 0.38, hiDpi: false, sharpen: true, pieces: false, standInsOnly: true, liteGround: true, liteHouses: true, shadows: false, ao: false, traa: false, fxaa: false, grass: false, trees: 0.5, standInShadows: false, fireLights: 0, smokeShadows: false, rooms: false, showOff: false, staticShadows: false },
  // The laptop's candidates (the lead, for the owner's test: "from rung 3: FXAA, the real middle-level trees, a
  // whole-patch shadow map drawn once ..., about 0.70 scale ... and a second variant at full resolution"): rung 3's
  // plain ground and houses, its trees, FXAA, the shadows drawn once (and every tree's, the stand-ins' too, since
  // they cost nothing after). Reached with G only (after rung 5); the automatic choice keeps to 0–5.
  { name: 'L70', scale: 0.7, hiDpi: false, sharpen: false, pieces: true, standInsOnly: false, liteGround: true, liteHouses: true, shadows: false, ao: false, traa: false, fxaa: true, grass: false, trees: 0.4, standInShadows: true, fireLights: 0, smokeShadows: false, rooms: false, showOff: false, staticShadows: true },
  { name: 'L100', scale: 1, hiDpi: false, sharpen: false, pieces: true, standInsOnly: false, liteGround: true, liteHouses: true, shadows: false, ao: false, traa: false, fxaa: true, grass: false, trees: 0.4, standInShadows: true, fireLights: 0, smokeShadows: false, rooms: false, showOff: false, staticShadows: true },
];
/** The rungs the automatic choice moves between (0 to AUTO_RUNGS − 1); the rest are G's only. */
const AUTO_RUNGS = 6;

/** The rungs a machine starting at `start` is likely to use (its shaders built while loading, lookView.ts): an
 * integrated chip's start (4) and the rungs round it, the laptop's L70 and L100 with them; a fast card's start only (its
 * frames hold rung 0). */
export function likelyRungs(start: number): number[] {
  return start === 0 ? [0] : [...new Set([start, ...[3, 4, 5].filter(k => k < AUTO_RUNGS), ...RUNGS.flatMap((r, k) => (r.name ? [k] : []))])];
}

/** The features F probes, by their read-out letter: whether a rung has it, and the rung with it turned the other way. */
const PROBES: readonly { letter: string; has: (r: Rung) => boolean; flip: (r: Rung) => Rung }[] = [
  { letter: 'S', has: r => r.shadows || r.staticShadows, flip: r => (r.staticShadows ? { ...r, staticShadows: false } : { ...r, shadows: !r.shadows }) },
  { letter: 'T', has: r => r.traa, flip: r => ({ ...r, traa: !r.traa }) },
  { letter: 'X', has: r => r.fxaa, flip: r => ({ ...r, fxaa: !r.fxaa }) },
  { letter: 'O', has: r => r.ao, flip: r => ({ ...r, ao: !r.ao }) },
  { letter: 'G', has: r => !r.liteGround, flip: r => ({ ...r, liteGround: !r.liteGround }) },
  { letter: 'H', has: r => !r.liteHouses, flip: r => ({ ...r, liteHouses: !r.liteHouses }) },
  { letter: 'R', has: r => r.rooms, flip: r => ({ ...r, rooms: !r.rooms }) },
  { letter: 'N', has: r => r.grass, flip: r => ({ ...r, grass: !r.grass }) },
];

/** The frame times, ms: slower than `slow` steps down, faster than `fast` (for `upAfter` s) steps up; the dynamic
 * resolution aims at `aim`. */
const TARGET = { slow: 40, fast: 24, aim: 30, upAfter: 4, settle: 2.5, forget: 60 } as const;
/** Whether the read-out (frame time, rung, scale) shows at the top left: `?readout` on the page. */
const READOUT = new URLSearchParams(globalThis.location?.search ?? '').has('readout');
/** How far the dynamic resolution may go below a rung's scale, as a share of it. */
const SCALE_FLOOR = 0.8;

/** The quality controller: `apply` puts a rung (with its resolution scale, and its index) into the picture; it starts
 * at `start`, choosing by itself if `isAuto`, with the feature of PROBES lettered `probeLetter` turned (a measure). */
export function qualityLadder(apply: (rung: Rung, scale: number, index: number) => void, start = 0, isAuto = true, probeLetter = '') {
  let rung = start, auto = isAuto, scale = RUNGS[rung]!.scale, ema = 16, sinceChange = 0, fastFor = 0, lastScale = scale;
  let probe = PROBES.findIndex(p => p.letter === probeLetter.toUpperCase());
  /** When each rung was last left for being too slow (s of play). */
  const tooSlowAt = RUNGS.map(() => -Infinity);
  let played = 0;
  const readout = document.body.appendChild(document.createElement('div'));
  readout.style.cssText = 'position: fixed; left: 8px; top: 6px; font: 11px monospace; color: rgba(230,235,240,0.75); text-shadow: 0 0 2px #000; pointer-events: none; z-index: 5;';
  // (Shown only for the measures, `?readout`, or while a feature is probed (F): never in play, where the HUD's wave strip
  // has that corner: the lead, 2026-11-26.)
  const isShown = () => READOUT || probe >= 0;
  const set = (k: number) => {
    rung = Math.max(0, Math.min(RUNGS.length - 1, k));
    scale = lastScale = RUNGS[rung]!.scale;
    sinceChange = fastFor = 0;
    const p = PROBES[probe];
    apply(p ? p.flip(RUNGS[rung]!) : RUNGS[rung]!, scale, rung);
  };
  /** The probe's read-out: −S for shadows turned off, +S on. */
  const probed = () => { const p = PROBES[probe]; return p ? `  ${p.has(RUNGS[rung]!) ? '−' : '+'}${p.letter}` : ''; };
  addEventListener('keydown', e => {
    if (e.repeat) return;
    if (e.code === 'KeyG') { auto = false; probe = -1; set((rung + 1) % RUNGS.length); }
    if (e.code === 'KeyF') { auto = false; probe = probe + 1 < PROBES.length ? probe + 1 : -1; set(rung); }
  });
  set(rung);
  return {
    /** A frame drawn `dtMs` after the last: the read-out kept up, the rung and resolution moved if the choice is
     * automatic. */
    frame(dtMs: number) {
      if (!(dtMs > 0) || dtMs > 10000) return;
      ema += (dtMs - ema) * 0.08;
      sinceChange += dtMs / 1000;
      played += dtMs / 1000;
      readout.style.display = isShown() ? '' : 'none';
      readout.textContent = `${ema.toFixed(1)}  ${RUNGS[rung]!.name ?? rung}${auto ? '' : '·'}  ${scale.toFixed(2)}${probed()}`;
      if (!auto || sinceChange < TARGET.settle) return;
      if (ema > TARGET.slow) {
        // Too slow: the resolution down first, then a rung (at once if far too slow).
        const floor = RUNGS[rung]!.scale * SCALE_FLOOR, farTooSlow = ema > TARGET.slow * 2;
        if (scale > floor + 0.01 && !farTooSlow) { scale = Math.max(floor, scale * 0.9); }
        else if (rung < AUTO_RUNGS - 1) { tooSlowAt[rung] = farTooSlow ? Infinity : played; set(rung + 1); return; }
      } else if (ema < TARGET.fast) {
        fastFor += dtMs / 1000;
        if (scale < RUNGS[rung]!.scale - 0.01) scale = Math.min(RUNGS[rung]!.scale, scale * 1.05);
        else if (fastFor > TARGET.upAfter && rung > 0 && played - tooSlowAt[rung - 1]! > TARGET.forget) { set(rung - 1); return; }
      } else {
        fastFor = 0;
        // Between: the resolution eased toward the aim.
        const want = scale * Math.sqrt(TARGET.aim / ema);
        scale = Math.max(RUNGS[rung]!.scale * SCALE_FLOOR, Math.min(RUNGS[rung]!.scale, want));
      }
      if (Math.abs(scale - lastScale) > 0.04) { lastScale = scale; sinceChange = TARGET.settle - 1; apply(RUNGS[rung]!, scale, rung); }
    },
    /** The rung now (with its probe, at its scale) put into the picture again (after the loading's warm-up of others). */
    reapply() { const p = PROBES[probe]; apply(p ? p.flip(RUNGS[rung]!) : RUNGS[rung]!, scale, rung); },
    /** The rung now and its resolution scale. */
    state: () => ({ rung, scale, auto, ms: ema }),
  };
}

/** The adapter a renderer drew with, as the browser describes it. */
type AdapterInfo = { vendor?: string; architecture?: string; description?: string; isFallbackAdapter?: boolean };

/** `renderer`'s adapter (null before its device is made). */
export function adapterOf(renderer: unknown): AdapterInfo | null {
  return (renderer as { backend?: { device?: { adapterInfo?: AdapterInfo } } }).backend?.device?.adapterInfo ?? null;
}

/** The rung a page starts on: ?rung=N if given, else an integrated chip (Intel's) or the browser's fallback at 4 (rather
 * than spend its first seconds at the full look), else 0. */
export function startRungOf(renderer: unknown): number {
  const asked = new URLSearchParams(globalThis.location?.search ?? '').get('rung');
  if (asked !== null) return Number(asked) || 0;
  const info = adapterOf(renderer);
  return info?.isFallbackAdapter || /intel/i.test(info?.vendor ?? '') ? 4 : 0;
}

/** Whether a page starting on `rung` is a laptop's (rung 3 and below on the ladder, or a named laptop rung): its
 * textures loaded a level smaller (ktx2.ts), the budget of 600 MB of the GPU's memory (tools/worldBehind.mjs). */
export function isLaptopRung(rung: number): boolean {
  return rung >= 3;
}
