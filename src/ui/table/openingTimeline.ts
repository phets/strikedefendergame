/**
 * The opening's timeline (a video game's first screen; the owner's opening sequence, 2026-12-11): pure numbers, what
 * every part of the opening shows at a time of its clock, s, from its first frame (the olive screen fading off it).
 *
 * The owner's loading (2026-12-11): "Avoid the 13s freezes. The world must be built when the scene is static and only
 * the 1985 is being filled in. During this part, freezes up to 3s are acceptable." And his pick of 2026-12-15 ("H,
 * ticked down sheet"; the typing of the title's line as the load's measure was disliked). So:
 *
 * 1. **Moving, nothing loading:** the FEZ GAMES slide pushed in from the right onto the projector's stage, clumsily
 *    by a hand (laid on one side first, the other let fall, a little off its place, a pause, one nudge onto it: the
 *    owner, 2026-12-14),
 *    held, pulled back out right; the olive Zarges dropped from above into the light (a
 *    fall, a thud, a small rock, settled); the title's slide pushed in, whole.
 * 2. **The title frame, static** (from TITLE_AT): the battle's world and the warm-ups are built now. Held TRACE_S at
 *    least; a load done by then goes straight on to 3. Else the title is pulled off and the loading sheet pushed on by
 *    the same hand (loadingSheet.ts): its cells ticked one by one as the load passes their bands (no pen's shadow
 *    drawn: the owner, 2026-12-18); the last tick only once everything is loaded.
 * 3. **Moving, nothing loading:** once full and ready, the slide off (~0.5 s), the camera down from the wall to the case
 *    (~0.8 s), the three latches open (~0.6 s), the lid swings open flat (~1.0 s), the camera easing into the chooser.
 *
 * The owner, 2026-12-12: "Open on the wall". The logo's and the title's slides are thrown onto the screen on the wall
 * behind the table, the camera up at it (`wall` 1); the case drops onto the table under it, out of view; once the title
 * is full the camera comes down to the case (`wall` to 0) and the case opens.
 *
 * A click during the first part skips it: the title frame at once (and the loading starts then).
 *
 * **The operations room** (`?room=ops`, P7 of its build plan; the owner's choice of 2026-12-17, no case drop): the room
 * starts black; the left screen's projector clicks on first (LAMPS.leftAt) and the same slides come on it in turn
 * (FEZ GAMES, the title, the loading sheet, its ticks as above); once the sheet is pulled off, the table's projector
 * clicks on (LAMPS.tableAfterS) and the map lies in its pool. `lamps` says how far each lamp is on; the case's beats
 * are simply not shown there.
 *
 * @module
 */
import { HAND_TAIL_S, handPushAt, NO_HAND_ERROR, type HandError } from '../board/handPush';
import { BAND_ENDS, newSheetMotion, orderOfInk, SHEET_BEATS, sheetMotionAt, type SheetMotion } from './loadingSheet';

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

/** How long the title lies on at least, s, once its slide is on (the title's first beat): a load done by then opens the
 * case after it, with no loading sheet (no flash of it on a fast load). */
export const TRACE_S = 1.6;

/** The opening's state at a time: the logo slide's and the year slide's push (0 off to the right, 1 on its place),
 * each one's turn (rad), how far down it lies (a share of the slide's width: the hand's error) and how far its
 * trailing side is lifted (0 to 1); the same for the loading sheet (`sheet`...); the case's height over its rest (m,
 * Infinity: not dropped yet) and its rock (rad); the loading sheet's ticks and pen (loadingSheet.ts SheetMotion) and
 * the ink layer's order shown (`fill`, 0 to 1); the latches' and the lid's opening (0 to 1); the camera's way from the
 * title's view to the chooser's (0 to 1, eased); whether it stands still on the wall (the loading's time) and whether
 * it is over. (`year` is the title's slide: it carried 1985 once.) */
export interface OpeningState {
  logo: number; logoTurn: number; logoDown: number; logoLift: number; year: number; yearTurn: number; yearDown: number; yearLift: number;
  sheet: number; sheetTurn: number; sheetDown: number; sheetLift: number;
  /** How far the camera is up at the wall's screen (1, the opening's slides there; 0 down at the case), before its
   * ease. */
  wall: number;
  caseUp: number; caseRock: number; ticks: SheetMotion; fill: number;
  latches: number; lid: number; camera: number; isTitle: boolean; done: boolean;
  /** Whether the loading sheet is the wall's slide (the title pulled off for it). */
  isSheet: boolean;
  /** The operations room's projector lamps, how far each is on (0 off to 1; lampAt): the left screen's and the
   * table's. */
  lamps: { left: number; table: number };
}

/** The operations room's lamps: the left screen's switched on, s of the opening's clock (before FEZ GAMES comes); the
 * table's, s after the loaded sheet starts to come off (it is off by then). */
export const LAMPS = { leftAt: 0.15, tableAfterS: 0.75 } as const;

/** A projector's lamp `dt` s after its switch is thrown, 0 off to 1 on: nothing before; a first flash, a dip as the
 * filament catches, then up to full in about a quarter of a second. */
export function lampAt(dt: number): number {
  if (dt < 0) return 0;
  if (dt < 0.04) return 0.55;
  if (dt < 0.08) return 0.25;
  return dt >= 0.3 ? 1 : 0.6 + 0.4 * smooth((dt - 0.08) / 0.22);
}

/** What the timeline reads: the opening's clock (s), the loading's true share done (0 to 1), when it was done on that
 * clock (null: not yet), when a click skipped the first part (null: none); the hand's errors pushing the logo's, the
 * year's and the sheet's slides on (src/ui/board/handPush.ts; none: square on their places); when each of the sheet's
 * bands (loadingSheet.ts BAND_ENDS) was first passed on that clock (none: each passed long ago if `share` is past it);
 * and the record the sheet's motion is written into (none: a fresh one). */
export interface OpeningInput {
  t: number; share: number; doneAt: number | null; skippedAt: number | null; hands?: { logo: HandError; year: HandError; sheet?: HandError };
  crossedAt?: ArrayLike<number>; ticks?: SheetMotion;
}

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

/** Whether the loading sheet comes on: the load not done by the title's first beat's end (`swapAt`). */
export const hasSheet = (doneAt: number | null, swapAt: number): boolean => doneAt === null || doneAt > swapAt + 1e-9;

/** Each band passed long ago where `share` is past it, else not yet (the pictures' held frames). */
const crossedOf = (share: number): number[] => BAND_ENDS.map(e => (share >= e - 1e-9 ? -Infinity : Infinity));

/** The opening's state for `i` (see the module's notes). */
export function openingAt(i: OpeningInput): OpeningState {
  // (Skipped: the first part jumps to the title frame.)
  const t = i.skippedAt !== null && i.t >= i.skippedAt ? Math.max(i.t, TITLE_AT) : i.t;
  const titleAt = i.skippedAt !== null ? Math.min(i.skippedAt, TITLE_AT) : TITLE_AT, swapAt = titleAt + TRACE_S;
  const isTitle = i.t >= titleAt;
  const hands = i.hands ?? { logo: NO_HAND_ERROR, year: NO_HAND_ERROR }, logoIn = pushOf(t, BEATS.logoIn, hands.logo, -1), yearIn = pushOf(t, BEATS.yearIn, hands.year, 1), drop = dropOf(t);
  const logoOut = movingOf(t, BEATS.logoOut), logo = t > BEATS.logoOut[0] ? logoIn.push * (1 - smooth(share(t, BEATS.logoOut[0], BEATS.logoOut[1]))) : logoIn.push;
  let year = yearIn.push, yearTurn = yearIn.turn;
  // (The loading sheet: the title pulled off once its first beat is over, the sheet pushed on, ticked as the load goes.)
  const withSheet = hasSheet(i.doneAt, swapAt), ticks = i.ticks ?? newSheetMotion(), B = SHEET_BEATS;
  const sheetIn: readonly [number, number] = [swapAt + B.offS + B.bareS, swapAt + B.offS + B.bareS + B.inS];
  let sheet: { push: number; turn: number; down: number; lift: number } = { push: 0, turn: PUSH.turn, down: 0, lift: 0 };
  if (withSheet && isTitle && i.t >= swapAt) {
    const off = share(i.t, swapAt, swapAt + B.offS);
    year = 1 - smooth(off); yearTurn = turnOf(off < 1 ? off : 0, 1);
    sheet = pushOf(i.t, sheetIn, hands.sheet ?? NO_HAND_ERROR, 1);
    sheetMotionAt(ticks, i.t, sheetIn[1], i.crossedAt ?? crossedOf(i.doneAt !== null ? 1 : i.share));
  } else { ticks.on = 0; ticks.ink = 0; ticks.lastS = Infinity; }
  const loadedAt = i.doneAt === null ? null : withSheet ? (Number.isFinite(ticks.lastS) ? Math.max(ticks.lastS, i.doneAt) + B.holdS : null) : Math.max(swapAt, i.doneAt) + BEATS.fullHoldS;
  const from = loadedAt;
  let latches = 0, lid = 0, camera = 0, done = false, wall = 1, table = 0;
  if (from !== null && i.t >= from) {
    const a = i.t - from, off = share(a, 0, BEATS.slideOffS), downAt = BEATS.slideOffS + BEATS.wallS, lidFrom = downAt + BEATS.latchesS;
    if (withSheet) sheet = { push: 1 - smooth(off), turn: turnOf(off < 1 ? off : 0, 1), down: 0, lift: 0 };
    else { year = 1 - smooth(off); yearTurn = turnOf(off < 1 ? off : 0, 1); }
    wall = 1 - share(a, BEATS.slideOffS, downAt);
    latches = share(a, downAt, lidFrom);
    lid = smooth(share(a, lidFrom, lidFrom + BEATS.lidS));
    camera = smooth(share(a, BEATS.cameraFromS, BEATS.cameraFromS + BEATS.cameraS));
    done = a >= CLOSING_S;
    table = lampAt(a - LAMPS.tableAfterS);
  }
  const isOff = from !== null && i.t >= from, flat = isOff || (withSheet && i.t >= swapAt);
  return {
    logo, logoTurn: logoOut > 0 ? turnOf(logoOut, -1) : logoIn.turn, logoDown: logoIn.down, logoLift: logoIn.lift, year, yearTurn, yearDown: flat ? 0 : yearIn.down, yearLift: flat ? 0 : yearIn.lift,
    sheet: sheet.push, sheetTurn: sheet.turn, sheetDown: sheet.down, sheetLift: sheet.lift, wall,
    caseUp: drop.up, caseRock: drop.rock, ticks, fill: orderOfInk(ticks.ink), latches, lid, camera, isTitle: isTitle && from === null, done, isSheet: withSheet && isTitle && i.t >= swapAt + B.offS,
    lamps: { left: lampAt(t - LAMPS.leftAt), table },
  };
}

/** The slide on the wall's screen at time `t` of the opening's clock, state `s`: the logo's until it is pulled out,
 * the title's from then (or from a skip to the title frame), the loading sheet's once the title is off and the sheet
 * coming. From the time alone, either way: the opening's later beats are drawn once behind the olive screen before its
 * clock starts at 0. */
export const wallSlideOf = (t: number, s: OpeningState): 'logo' | 'title' | 'sheet' => (s.isSheet ? 'sheet' : t >= BEATS.logoOut[1] || s.isTitle || s.year > 0 ? 'title' : 'logo');

/** The opening's end state: everything as the chooser has it. */
export const OPENED: OpeningState = { ...openingAt({ t: 100, share: 1, doneAt: 0, skippedAt: null }), isTitle: false };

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
