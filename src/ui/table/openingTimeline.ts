/**
 * The opening's timeline (a video game's first screen; the owner's opening sequence, 2026-12-11): pure numbers, what
 * every part of the opening shows at a time of its clock, s, from its first frame (the olive screen fading off it).
 *
 * The owner's loading (2026-12-11): "Avoid the 13s freezes. The world must be built when the scene is static and only
 * the 1985 is being filled in. During this part, freezes up to 3s are acceptable." So:
 *
 * 1. **Moving, nothing loading:** the FEZ GAMES slide pushed in from the right onto the projector's stage, clumsily
 *    (past its place, nudged back), held, pulled back out right; the olive Zarges dropped from above into the light (a
 *    fall, a thud, a small rock, settled); the year's slide pushed in, 1985 outlined in full.
 * 2. **The title frame, static** (from TITLE_AT): the battle's world and the warm-ups are built now; the digits fill one
 *    after another, each from its top down, as far as that loading has truly gone (it may step: a pen pausing).
 * 3. **Moving, nothing loading:** once full and ready, the slide off (~0.5 s), the three latches open (~0.6 s), the lid
 *    swings open flat (~1.0 s), the camera easing into the chooser (~3 s in all).
 *
 * A click during the first part skips it: the title frame at once (and the loading starts then).
 *
 * @module
 */

/** The beats, s of the opening's clock: the logo slide's push in (from, to), its nudge straight, its pull out (from,
 * to); the case's drop (from), fall and rock; the year slide's push in (from, to); the hold once the year is full;
 * then the slide off, the latches, the lid and the camera's ease, each s long, and where the camera's ease starts
 * after the slide went off. */
export const BEATS = {
  logoIn: [0.4, 1.5], logoNudge: [1.65, 1.95], logoOut: [3.3, 4.0],
  drop: 4.2, fallS: 0.42, rockS: 0.75,
  yearIn: [5.5, 6.5],
  fullHoldS: 0.5, slideOffS: 0.5, latchesS: 0.6, lidS: 1.0, cameraFromS: 0.75, cameraS: 2.25,
} as const;

/** The title frame: the case settled, the year's slide on, static from here until the loading is done. */
export const TITLE_AT = BEATS.yearIn[1];

/** How long the pen takes to trace 1985's outline through the stencil once its slide lies on, s (the digits one after
 * another): life on the still frame while the loading's first share is still to come. */
export const TRACE_S = 1.6;

/** The opening's state at a time: the logo slide's and the year slide's push (0 off to the right, 1 on its place),
 * each one's small turn while it moves (rad); the case's height over its rest (m, Infinity: not dropped yet) and its
 * rock (rad); how far 1985's outline is traced and its fill (0 to 1 each); the latches' and the lid's opening (0 to 1); the camera's way from the title's
 * view to the chooser's (0 to 1, eased); whether it stands on the title frame (the loading's time) and whether it is
 * over. */
export interface OpeningState {
  logo: number; logoTurn: number; year: number; yearTurn: number;
  caseUp: number; caseRock: number; trace: number; fill: number;
  latches: number; lid: number; camera: number; isTitle: boolean; done: boolean;
}

/** What the timeline reads: the opening's clock (s), the loading's true share done (0 to 1), when it was done on that
 * clock (null: not yet), when a click skipped the first part (null: none). */
export interface OpeningInput { t: number; share: number; doneAt: number | null; skippedAt: number | null }

const clamp01 = (u: number) => Math.min(1, Math.max(0, u));
const smooth = (u: number) => { const v = clamp01(u); return v * v * (3 - 2 * v); };
const share = (t: number, from: number, to: number) => clamp01((t - from) / (to - from));

/** A slide's push at time `t` of its push `inAt` (from, to), its nudge (null: none) and its pull out (null: none):
 * pushed in a little past its place (a hand's clumsy shove), drawn back, then nudged straight; 0 off, 1 on. */
function pushOf(t: number, inAt: readonly [number, number], nudge: readonly [number, number] | null, out: readonly [number, number] | null): number {
  if (t <= inAt[0]) return 0;
  const u = share(t, inAt[0], inAt[1]);
  let p = u < 0.78 ? smooth(u / 0.78) * 1.04 : 1.04 - 0.05 * smooth((u - 0.78) / 0.22);
  if (nudge && t > nudge[0]) p += 0.01 * smooth(share(t, nudge[0], nudge[1]));
  if (out && t > out[0]) p *= 1 - smooth(share(t, out[0], out[1]));
  return p;
}

/** A slide's small turn while it moves (`moving` 0 still to 1): at rest square to the light's frame. */
const turnOf = (moving: number, sign: number) => sign * 0.035 * clamp01(moving);

/** How much a slide moves at `t` over its moves (each from, to): 1 at a move's start, 0 at its end. */
const movingOf = (t: number, ...moves: (readonly [number, number])[]) => {
  for (const [a, b] of moves) if (t > a && t < b) return 1 - share(t, a, b);
  return 0;
};

/** The case's height over its rest (m) and its rock (rad) at time `t`: let go from half a metre up, falling, a thud,
 * a small rock dying out. */
function dropOf(t: number): { up: number; rock: number } {
  const dt = t - BEATS.drop;
  if (dt < 0) return { up: Infinity, rock: 0 };
  if (dt < BEATS.fallS) { const u = dt / BEATS.fallS; return { up: 0.55 * (1 - u * u), rock: 0.012 * u }; }
  const r = dt - BEATS.fallS;
  if (r > BEATS.rockS) return { up: 0, rock: 0 };
  const fade = 1 - r / BEATS.rockS;
  return { up: Math.max(0, 0.012 * Math.sin((r / 0.16) * Math.PI) * fade * fade), rock: 0.014 * Math.cos((r / BEATS.rockS) * 5 * Math.PI) * fade * fade };
}

/** The last part's length (the slide off to the camera at the chooser), s. */
export const CLOSING_S = Math.max(BEATS.slideOffS + BEATS.latchesS + BEATS.lidS, BEATS.cameraFromS + BEATS.cameraS);

/** The opening's state for `i` (see the module's notes). */
export function openingAt(i: OpeningInput): OpeningState {
  // (Skipped: the first part jumps to the title frame.)
  const t = i.skippedAt !== null && i.t >= i.skippedAt ? Math.max(i.t, TITLE_AT) : i.t;
  const titleAt = i.skippedAt !== null ? Math.min(i.skippedAt, TITLE_AT) : TITLE_AT;
  const isTitle = i.t >= titleAt;
  const logo = pushOf(t, BEATS.logoIn, BEATS.logoNudge, BEATS.logoOut), drop = dropOf(t);
  let year = pushOf(t, BEATS.yearIn, null, null), yearMoving = movingOf(t, BEATS.yearIn);
  // (The outline traced from the title frame on; the fill never ahead of the tracing, nor of the loading.)
  const trace = isTitle ? clamp01((i.t - titleAt) / TRACE_S) : 0;
  const fill = Math.min(trace, isTitle ? (i.doneAt !== null ? 1 : clamp01(i.share)) : 0);
  const from = i.doneAt === null ? null : Math.max(titleAt + TRACE_S, i.doneAt) + BEATS.fullHoldS;
  let latches = 0, lid = 0, camera = 0, done = false;
  if (from !== null && i.t >= from) {
    const a = i.t - from, off = share(a, 0, BEATS.slideOffS), lidFrom = BEATS.slideOffS + BEATS.latchesS;
    year = 1 - smooth(off); yearMoving = off < 1 ? off : 0;
    latches = share(a, BEATS.slideOffS, lidFrom);
    lid = smooth(share(a, lidFrom, lidFrom + BEATS.lidS));
    camera = smooth(share(a, BEATS.cameraFromS, BEATS.cameraFromS + BEATS.cameraS));
    done = a >= CLOSING_S;
  }
  return {
    logo, logoTurn: turnOf(movingOf(t, BEATS.logoIn, BEATS.logoOut), -1), year, yearTurn: turnOf(yearMoving, 1),
    caseUp: drop.up, caseRock: drop.rock, trace, fill, latches, lid, camera, isTitle: isTitle && from === null, done,
  };
}

/** The opening's end state: everything as the chooser has it. */
export const OPENED: OpeningState = { ...openingAt({ t: 100, share: 1, doneAt: 0, skippedAt: null }), isTitle: false };

/** The year's fill order of a point of digit `k` (of 4) at `y` down its height (0 top, 1 foot): the fill shown covers
 * it when the fill is past this. */
export const fillOrderOf = (k: number, y: number): number => (k + clamp01(y)) / 4;

/** A map's switch (the owner, 2026-12-11: "to switch maps the case will close, load, and reopen with the new map";
 * 2026-12-12: "the transition between maps [can] close the case and change its name by changing the acetate slide"):
 * the mission slide pulled off, the lid shut as the camera and the light go back to the title's, the old name's slide
 * pushed on as it shuts; shut, that slide pulled off and the new name's pushed on (its picture written between:
 * `swap`); the new map loaded under it (a still frame), its slide pulled off, the lid opened with the camera back over
 * it, the mission slide pushed on. Each beat's length, s. */
export const SWITCH = { slideS: 0.45, lidS: 1.0, nameS: 0.5, holdS: 0.25, swapS: 0.15 } as const;

/** A switch's beats' starts, s from its start (the load's part from `from`, the load done and held). */
const SW = (() => {
  const lidAt = SWITCH.slideS, shutAt = lidAt + SWITCH.lidS, oldIn = shutAt - SWITCH.nameS, oldOff = shutAt + SWITCH.holdS;
  const swapAt = oldOff + SWITCH.nameS, newIn = swapAt + SWITCH.swapS, loadAt = newIn + SWITCH.nameS;
  return { lidAt, shutAt, oldIn, oldOff, swapAt, newIn, loadAt };
})();

/** A switch's state at `t`, s from its start, the load done at `doneAt` on that clock (null: not yet): the mission
 * slide's push, the lid's opening (1 open), the camera's and light's way from the title's to the chooser's (0 to 1),
 * the name slide's push and turn, whether it is the new name's (`isNew`; `swap`: its picture is to be written now),
 * whether the load may run (the new name on, still), whether it is over. */
export function switchAt(t: number, doneAt: number | null): { missions: number; lid: number; camera: number; name: number; nameTurn: number; isNew: boolean; swap: boolean; isShut: boolean; done: boolean } {
  const moving = (a: number) => turnOf(a > 0 && a < 1 ? 1 - a : 0, 1);
  if (doneAt === null || t < Math.max(SW.loadAt, doneAt) + SWITCH.holdS) {
    const close = smooth(share(t, SW.lidAt, SW.shutAt));
    const oldIn = share(t, SW.oldIn, SW.shutAt), oldOff = share(t, SW.oldOff, SW.swapAt), newIn = share(t, SW.newIn, SW.loadAt);
    const isNew = t >= SW.swapAt, name = isNew ? smooth(newIn) : smooth(oldIn) * (1 - smooth(oldOff));
    return {
      missions: 1 - smooth(t / SWITCH.slideS), lid: 1 - close, camera: 1 - close, name, nameTurn: moving(isNew ? newIn : t < SW.oldOff ? oldIn : 1 - oldOff),
      isNew, swap: isNew && t < SW.newIn, isShut: t >= SW.loadAt, done: false,
    };
  }
  const from = Math.max(SW.loadAt, doneAt) + SWITCH.holdS, a = t - from, off = share(a, 0, SWITCH.nameS), open = smooth(share(a, SWITCH.nameS, SWITCH.nameS + SWITCH.lidS));
  return {
    missions: smooth((a - SWITCH.nameS - SWITCH.lidS) / SWITCH.slideS), lid: open, camera: open, name: 1 - smooth(off), nameTurn: moving(off),
    isNew: true, swap: false, isShut: false, done: a >= SWITCH.nameS + SWITCH.lidS + SWITCH.slideS - 1e-9,
  };
}
/** When a switch's load may begin, s from its start (the new name's slide on). */
export const SWITCH_LOAD_AT = SW.loadAt;
