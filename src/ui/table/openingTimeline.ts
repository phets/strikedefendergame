/**
 * The opening's timeline (a video game's first screen; the owner's opening sequence, 2026-12-11): pure numbers, what
 * every part of the opening shows at a time of its clock, s, from its first frame (the olive screen fading off it).
 *
 * The owner's loading (2026-12-11): "Avoid the 13s freezes. The world must be built when the scene is static and only
 * the 1985 is being filled in. During this part, freezes up to 3s are acceptable." So:
 *
 * 1. **Moving, nothing loading:** the FEZ GAMES slide pushed in from the right onto the projector's stage, clumsily
 *    by a hand (laid on one side first, the other let fall, a little off its place, a pause, one nudge onto it: the
 *    owner, 2026-12-14),
 *    held, pulled back out right; the olive Zarges dropped from above into the light (a
 *    fall, a thud, a small rock, settled); the year's slide pushed in, 1985 outlined in full.
 * 2. **The title frame, static** (from TITLE_AT): the battle's world and the warm-ups are built now; the digits fill one
 *    after another, each from its top down, as far as that loading has truly gone (it may step: a pen pausing).
 * 3. **Moving, nothing loading:** once full and ready, the slide off (~0.5 s), the camera down from the wall to the case
 *    (~0.8 s), the three latches open (~0.6 s), the lid swings open flat (~1.0 s), the camera easing into the chooser.
 *
 * The owner, 2026-12-12: "Open on the wall". The logo's and the title's slides are thrown onto the screen on the wall
 * behind the table, the camera up at it (`wall` 1); the case drops onto the table under it, out of view; once the title
 * is full the camera comes down to the case (`wall` to 0) and the case opens.
 *
 * A click during the first part skips it: the title frame at once (and the loading starts then).
 *
 * @module
 */
import { HAND_TAIL_S, handPushAt, NO_HAND_ERROR, type HandError } from '../board/handPush';

/** The beats, s of the opening's clock: the logo slide's push in (from, to), its pull out (from, to); the case's drop (from), fall and rock; the year slide's push in (from, to); the hold once the year is full;
 * then the slide off, the latches, the lid and the camera's ease, each s long, and where the camera's ease starts
 * after the slide went off. */
export const BEATS = {
  logoIn: [0.4, 1.5], logoOut: [3.3, 4.0],
  drop: 4.2, fallS: 0.42, rockS: 0.75,
  yearIn: [5.5, 6.5],
  fullHoldS: 0.5, slideOffS: 0.5, wallS: 0.8, latchesS: 0.6, lidS: 1.0, cameraFromS: 0.9, cameraS: 2.4,
} as const;

/** The title frame: the case settled, the year's slide on, static from here until the loading is done. */
export const TITLE_AT = BEATS.yearIn[1];

/** How long the title's typed line takes at least to be typed out once its slide lies on, s (the loading's share is
 * held to it: `trace`): life on the still frame while the loading's first share is still to come. */
export const TRACE_S = 1.6;

/** The opening's state at a time: the logo slide's and the year slide's push (0 off to the right, 1 on its place),
 * each one's turn (rad), how far down it lies (a share of the slide's width: the hand's error) and how far its
 * trailing side is lifted (0 to 1); the case's height over its rest (m, Infinity: not dropped yet) and its
 * rock (rad); how far 1985's outline is traced and its fill (0 to 1 each); the latches' and the lid's opening (0 to 1); the camera's way from the title's
 * view to the chooser's (0 to 1, eased); whether it stands on the title frame (the loading's time) and whether it is
 * over. */
export interface OpeningState {
  logo: number; logoTurn: number; logoDown: number; logoLift: number; year: number; yearTurn: number; yearDown: number; yearLift: number;
  /** How far the camera is up at the wall's screen (1, the opening's slides there; 0 down at the case), before its
   * ease. */
  wall: number;
  caseUp: number; caseRock: number; trace: number; fill: number;
  latches: number; lid: number; camera: number; isTitle: boolean; done: boolean;
}

/** What the timeline reads: the opening's clock (s), the loading's true share done (0 to 1), when it was done on that
 * clock (null: not yet), when a click skipped the first part (null: none); the hand's errors pushing the logo's and the
 * year's slides on (src/ui/board/handPush.ts; none: square on their places). */
export interface OpeningInput { t: number; share: number; doneAt: number | null; skippedAt: number | null; hands?: { logo: HandError; year: HandError } }

const clamp01 = (u: number) => Math.min(1, Math.max(0, u));
const smooth = (u: number) => { const v = clamp01(u); return v * v * (3 - 2 * v); };
const share = (t: number, from: number, to: number) => clamp01((t - from) / (to - from));
/** How far off the glass a slide lies before its push (a share of its width: the board's, whiteboard.ts), and its
 * turn there (rad). */
const PUSH = { travel: 1.15, turn: 0.035 } as const;

/** A slide's push at time `t` of its push `inAt` (from, to), by a hand with error `e` (handPush.ts: pushed to a firm
 * stop a little off its place, its trailing side lifted and let fall, a pause, one correction onto it, all done by
 * `inAt`'s end), turned `sign` as it comes: its push (0 off, 1 on), its turn (rad), how far down it lies and its lift. */
function pushOf(t: number, inAt: readonly [number, number], e: HandError, sign: number): { push: number; turn: number; down: number; lift: number } {
  if (t <= inAt[0]) return { push: 0, turn: sign * PUSH.turn, down: 0, lift: 0 };
  const h = handPushAt(t - inAt[0], PUSH.travel, sign * PUSH.turn, inAt[1] - inAt[0] - HAND_TAIL_S, e);
  return { push: 1 - h.x / PUSH.travel, turn: h.turn, down: h.y, lift: h.lift };
}

/** A slide's small turn while it is pulled out (`moving` 0 still to 1): at rest square to the light's frame. */
const turnOf = (moving: number, sign: number) => sign * PUSH.turn * clamp01(moving);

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
export const CLOSING_S = Math.max(BEATS.slideOffS + BEATS.wallS + BEATS.latchesS + BEATS.lidS, BEATS.cameraFromS + BEATS.cameraS);

/** The opening's state for `i` (see the module's notes). */
export function openingAt(i: OpeningInput): OpeningState {
  // (Skipped: the first part jumps to the title frame.)
  const t = i.skippedAt !== null && i.t >= i.skippedAt ? Math.max(i.t, TITLE_AT) : i.t;
  const titleAt = i.skippedAt !== null ? Math.min(i.skippedAt, TITLE_AT) : TITLE_AT;
  const isTitle = i.t >= titleAt;
  const hands = i.hands ?? { logo: NO_HAND_ERROR, year: NO_HAND_ERROR }, logoIn = pushOf(t, BEATS.logoIn, hands.logo, -1), yearIn = pushOf(t, BEATS.yearIn, hands.year, 1), drop = dropOf(t);
  const logoOut = movingOf(t, BEATS.logoOut), logo = t > BEATS.logoOut[0] ? logoIn.push * (1 - smooth(share(t, BEATS.logoOut[0], BEATS.logoOut[1]))) : logoIn.push;
  let year = yearIn.push, yearTurn = yearIn.turn;
  // (The outline traced from the title frame on; the fill never ahead of the tracing, nor of the loading.)
  const trace = isTitle ? clamp01((i.t - titleAt) / TRACE_S) : 0;
  const fill = Math.min(trace, isTitle ? (i.doneAt !== null ? 1 : clamp01(i.share)) : 0);
  const from = i.doneAt === null ? null : Math.max(titleAt + TRACE_S, i.doneAt) + BEATS.fullHoldS;
  let latches = 0, lid = 0, camera = 0, done = false, wall = 1;
  if (from !== null && i.t >= from) {
    const a = i.t - from, off = share(a, 0, BEATS.slideOffS), downAt = BEATS.slideOffS + BEATS.wallS, lidFrom = downAt + BEATS.latchesS;
    year = 1 - smooth(off); yearTurn = turnOf(off < 1 ? off : 0, 1);
    wall = 1 - share(a, BEATS.slideOffS, downAt);
    latches = share(a, downAt, lidFrom);
    lid = smooth(share(a, lidFrom, lidFrom + BEATS.lidS));
    camera = smooth(share(a, BEATS.cameraFromS, BEATS.cameraFromS + BEATS.cameraS));
    done = a >= CLOSING_S;
  }
  return {
    logo, logoTurn: logoOut > 0 ? turnOf(logoOut, -1) : logoIn.turn, logoDown: logoIn.down, logoLift: logoIn.lift, year, yearTurn, yearDown: from !== null && i.t >= from ? 0 : yearIn.down, yearLift: from !== null && i.t >= from ? 0 : yearIn.lift, wall,
    caseUp: drop.up, caseRock: drop.rock, trace, fill, latches, lid, camera, isTitle: isTitle && from === null, done,
  };
}

/** The slide on the wall's screen at time `t` of the opening's clock, state `s`: the logo's until it is pulled out,
 * the title's from then (or from a skip to the title frame). From the time alone, either way: the opening's later beats
 * are drawn once behind the olive screen before its clock starts at 0. */
export const wallSlideOf = (t: number, s: OpeningState): 'logo' | 'title' => (t >= BEATS.logoOut[1] || s.isTitle || s.year > 0 ? 'title' : 'logo');

/** The opening's end state: everything as the chooser has it. */
export const OPENED: OpeningState = { ...openingAt({ t: 100, share: 1, doneAt: 0, skippedAt: null }), isTitle: false };

/** The fill order of character `k` of the title's typed line of `n` (the owner, 2026-12-13: "Yes, typed out"): shown
 * once the fill is past it; none at the loading's start, the last at its whole. */
export const typedOrderOf = (k: number, n: number): number => (k + 1) / Math.max(1, n);

/** A map's switch from the wall's menu (the owner, 2026-12-12: "Map choice will be controlled from a menu on the wall";
 * it replaces the case closing to switch): the menu up on the wall's screen, a chapter chosen; the mission slide
 * pulled off the case's map (out of view, the camera up at the wall); the new map loaded into the open case; once
 * loaded, the camera down from the wall (the menu taken away) and the new map's mission slide pushed on. Each beat, s. */
export const SWITCH = { slideS: 0.45, holdS: 0.25, wallS: 0.8, missionsS: 0.8 } as const;

/** A switch's state at `t`, s from the choice, the load done at `doneAt` on that clock (null: not yet): the mission
 * slide's push, whether the load may run (the old slide off), whether the camera is to come down from the wall now,
 * whether it is over. */
export function switchAt(t: number, doneAt: number | null): { missions: number; isLoading: boolean; isDown: boolean; done: boolean } {
  const loadAt = SWITCH.slideS;
  if (doneAt === null || t < Math.max(loadAt, doneAt) + SWITCH.holdS) return { missions: 1 - smooth(t / SWITCH.slideS), isLoading: t >= loadAt, isDown: false, done: false };
  const a = t - (Math.max(loadAt, doneAt) + SWITCH.holdS), on = share(a, SWITCH.wallS, SWITCH.wallS + SWITCH.missionsS);
  return { missions: smooth(on), isLoading: false, isDown: true, done: a >= SWITCH.wallS + SWITCH.missionsS - 1e-9 };
}
