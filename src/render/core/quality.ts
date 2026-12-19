/**
 * The picture's settings (in the strike video game): RUNGS from the full look (0) down to the lowest, each every
 * setting the picture has at once; one is held and put into the picture as it is (the owner, 2026-12-04: nothing changes
 * the graphics by itself, a fresh install starts at the full look). No frame times are read to step it, no resolution
 * moves by itself, and no key changes it here: the settings panel sets it (G), and the page's `?rung=N` for the
 * checks.
 *
 * @module
 */

/** A rung: the resolution scale (of the device's pixels if `hiDpi`, else of the page's: a laptop's display scaling of
 * 125 % drew 1.56 times the pixels); a sharpening of the upscaled picture; the small pieces (wall-foot kit, chimneys,
 * hedges); the trees as stand-ins only (with the canopy hull); shadows; ambient occlusion; TRAA (else FXAA if `fxaa`, else no antialiasing); the near grass; the share of the
 * trees' band budgets drawn as trees; the stand-ins' shadows; the fires' lights and the smoke's shadows; the window rooms; the ground drawn plain (baked from above); the aircraft shown off (larger on its pass, with the sun's glint). */
export interface Rung { scale: number; hiDpi: boolean; sharpen: boolean; pieces: boolean; standInsOnly: boolean; liteGround: boolean;
  /** The full ground only near the camera, its bake far (G5, src/render/ground/nearFar.ts); the plain ground wins. On in
   * presets 0 and 2: with the shadow maps drawn every frame, as in play, it saved 5 to 7 ms of a DPR 2 frame (the
   * presets' retuning, 2026-12-07; G5 had measured the paused game, whose maps were kept). */
  bakedFar: boolean; liteHouses: boolean; shadows: boolean; ao: boolean; traa: boolean; fxaa: boolean;
  /** The operations room's glow round its lamps and screens (its bloom), and its surfaces' soft reflections of the room
   * (src/ui/room/roomEnvironment.ts): the table's only, switched live. */
  bloom: boolean; reflections: boolean; grass: boolean; trees: number; standInShadows: boolean; fireLights: number; smokeShadows: boolean; rooms: boolean; showOff: boolean;
  /** The sun's shadows from one whole-patch map drawn once (staticSun.ts), the vehicles' as ovals; `name` a laptop
   * candidate's. */
  staticShadows: boolean; name?: string }

/** The rungs, best first: each every setting at once (the presets). Retuned 2026-12-07 from the measured profile (the
 * lead's notes, `graphics-settings/presets/report.md`; presetCost.ts sums it): on the RTX 5080 a DPR 2 frame waits on
 * the GPU, whose work follows the pixels and, after them, the full ground and the trees; a DPR 1 frame waits on the CPU,
 * whose one lever is the sun's shadow maps drawn again every frame. Each preset's screen in its comment. */
export const RUNGS: readonly Rung[] = [
  // 0, the owner's: a 4K screen at DPR 2 on the 5080. The full look with the full ground near the camera and its bake
  // beyond 500 m (BAKED FAR): the full ground everywhere paced the DAM wave at 16.5 to 17.2 ms, over the budget.
  { scale: 1, hiDpi: true, sharpen: false, pieces: true, standInsOnly: false, liteGround: false, bakedFar: true, liteHouses: false, shadows: true, ao: true, traa: true, fxaa: false, bloom: true, reflections: true, grass: true, trees: 1, standInShadows: true, fireLights: 2, smokeShadows: true, rooms: true, showOff: true, staticShadows: false },
  // 1, a DPR 2 screen one step down (or the full ground everywhere): the full look at the page's pixels (hiDpi off, a
  // quarter of the pixels). On a DPR 1 screen it is the full look.
  { scale: 1, hiDpi: false, sharpen: false, pieces: true, standInsOnly: false, liteGround: false, bakedFar: false, liteHouses: false, shadows: true, ao: true, traa: true, fxaa: false, bloom: true, reflections: true, grass: true, trees: 1, standInShadows: true, fireLights: 2, smokeShadows: true, rooms: true, showOff: true, staticShadows: false },
  // 2, 1920x1080 at DPR 1 on a mid GPU (the laptop's RTX 3070 Laptop): the shadows drawn once (the CPU's 3.5 ms a frame
  // of shadow maps gone, most of the look kept) and the ground baked far.
  { scale: 1, hiDpi: false, sharpen: false, pieces: true, standInsOnly: false, liteGround: false, bakedFar: true, liteHouses: false, shadows: false, ao: true, traa: true, fxaa: false, bloom: true, reflections: true, grass: true, trees: 1, standInShadows: true, fireLights: 2, smokeShadows: false, rooms: true, showOff: true, staticShadows: true },
  // 3, 1366x768 or 1080p on a weak GPU: 75 % of the pixels, the plain ground (before AO: it saves the most), no AO, one
  // fire light, no grass; the shadows still drawn once, TRAA kept.
  { scale: 0.75, hiDpi: false, sharpen: false, pieces: true, standInsOnly: false, liteGround: true, bakedFar: false, liteHouses: false, shadows: false, ao: false, traa: true, fxaa: false, bloom: false, reflections: true, grass: false, trees: 1, standInShadows: true, fireLights: 1, smokeShadows: false, rooms: true, showOff: true, staticShadows: true },
  // 4, integrated graphics: the old rung 3 (62 %, plain ground and houses, no shadows, no AA: the plain chain, the marks
  // at the screen's own pixels).
  { scale: 0.62, hiDpi: false, sharpen: false, pieces: true, standInsOnly: false, liteGround: true, bakedFar: false, liteHouses: true, shadows: false, ao: false, traa: false, fxaa: false, bloom: false, reflections: false, grass: false, trees: 0.4, standInShadows: false, fireLights: 0, smokeShadows: false, rooms: false, showOff: false, staticShadows: false },
  // 5, the lowest: the GTX 970 tier, the least the game supports (the owner, 2026-12-07: no integrated graphics). On the
  // laptop's RTX 3070 (its stand-in) the DAM wave at 1080p paced 16 ms against the 13 ms aimed at, held by the CPU's
  // main thread (three's per-object work, the marks), which no setting here moves further. The picture at 38 % and
  // sharpened, the trees as stand-ins with the canopy hull, no small pieces; units, markers and the HUD as on every rung.
  // FXAA over it (the lead, 2026-12-01: the woods' and roofs' edges stair-stepped hard in the owner's laptop shot, each
  // step a pixel of the 38 % picture; one full-screen pass, no cost the 5080's timestamps could see at this rung).
  { scale: 0.38, hiDpi: false, sharpen: true, pieces: false, standInsOnly: true, liteGround: true, bakedFar: false, liteHouses: true, shadows: false, ao: false, traa: false, fxaa: true, bloom: false, reflections: false, grass: false, trees: 0.5, standInShadows: false, fireLights: 0, smokeShadows: false, rooms: false, showOff: false, staticShadows: false },
  // The laptop's candidates (the lead, for the owner's test: "from rung 3: FXAA, the real middle-level trees, a
  // whole-patch shadow map drawn once ..., about 0.70 scale ... and a second variant at full resolution"): rung 4's
  // plain ground and houses, its trees, FXAA, the shadows drawn once (and every tree's, the stand-ins' too, since
  // they cost nothing after).
  { name: 'L70', scale: 0.7, hiDpi: false, sharpen: false, pieces: true, standInsOnly: false, liteGround: true, bakedFar: false, liteHouses: true, shadows: false, ao: false, traa: false, fxaa: true, bloom: false, reflections: false, grass: false, trees: 0.4, standInShadows: true, fireLights: 0, smokeShadows: false, rooms: false, showOff: false, staticShadows: true },
  { name: 'L100', scale: 1, hiDpi: false, sharpen: false, pieces: true, standInsOnly: false, liteGround: true, bakedFar: false, liteHouses: true, shadows: false, ao: false, traa: false, fxaa: true, bloom: false, reflections: false, grass: false, trees: 0.4, standInShadows: true, fireLights: 0, smokeShadows: false, rooms: false, showOff: false, staticShadows: true },
];
/** The picture's settings held: `apply` puts a rung (with its resolution scale, and its preset's index, -1 for settings
 * of the player's own) into the picture; it starts at `start` (a preset's index or the settings themselves) and stays
 * there until `set`. The frame times are averaged for the reports (`state().ms`) and change nothing. */
export function createQualityHolder(apply: (rung: Rung, scale: number, index: number) => void, start: number | Rung = 0) {
  const presetAt = (k: number) => RUNGS[Math.max(0, Math.min(RUNGS.length - 1, k))]!;
  let rung: Rung = typeof start === 'number' ? presetAt(start) : start, index = typeof start === 'number' ? RUNGS.indexOf(rung) : -1, ema = 16;
  const put = () => apply(rung, rung.scale, index);
  put();
  return {
    /** A frame drawn `dtMs` after the last: its time averaged for the reports. */
    frame(dtMs: number) { if (dtMs > 0 && dtMs < 10000) ema += (dtMs - ema) * 0.08; },
    /** A battle starting afresh: the average begun again. */
    restart() { ema = 16; },
    /** Preset `k`, or settings of the player's own, held and put into the picture. */
    set(k: number | Rung) { if (typeof k === 'number') { rung = presetAt(k); index = RUNGS.indexOf(rung); } else { rung = k; index = -1; } put(); },
    /** The settings held put into the picture again (after the loading's warm-up). */
    reapply: put,
    /** The preset held (-1 for the player's own settings), the settings, their resolution scale and the frames'
     * average time, ms. */
    state: () => ({ rung: index, settings: rung, scale: rung.scale, ms: ema }),
  };
}
