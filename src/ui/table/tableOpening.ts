/**
 * The opening on the screen (a video game's first screen; the owner's opening sequence and his loading, 2026-12-11):
 * each frame the timeline's state (openingTimeline.ts) shown on the room (the slides, the case, its latches and lid,
 * the projector's zoom) and the camera eased from the title's view to the chooser's; the loading of the battle
 * (`load`: the chapter's case, the mission's world, the warm-ups) started only once the opening stands still on its
 * title frame, its true share shown by the loading sheet's ticks once the title has lain its first beat
 * (loadingSheet.ts; src/game/startup.ts `startProgress`, the progress hook);
 * once done, the case opened and the mission slide pushed on over the map, and the case handed to the chooser. The
 * opening's slides (FEZ GAMES, then the game's title over 1985) are on the screen on the wall behind the table, the
 * camera up at it (the owner, 2026-12-12: "Open on the wall"), the camera brought down to the case once the title is
 * full (p.wall, src/ui/board). The map's choice is a sheet on that screen (`chapters`: CHAPTERS on the ESC menu's list
 * in the case room, src/ui/board/escMenu.ts). A click
 * during the first part skips to the title frame. It plays at every start; `?opening=off` (the checks' and the shot
 * tools'), or a page opened on the table (`?table`, `?splash=off`), opens on the open case at once.
 *
 * In the operations room (`?room=ops`) there is no case: the room starts black, the left screen's projector clicks on
 * and carries the same slides (the screen stays down through them), then the table's clicks on over the map
 * (openingTimeline.ts LAMPS; `lamps`, read by the frames for the room's light), each switch's click heard
 * (`strike:lamp`).
 *
 * @module
 */
import { startProgress } from '../../game/startup';
import { OPENED, openingAt, switchAt, TITLE_AT, wallSlideOf, type OpeningState } from './openingTimeline';
import { BAND_ENDS, newSheetMotion } from './loadingSheet';
import { mapsSlide } from '../board/boardLayout';
import { newHandError } from '../board/handPush';
import { caseShot, shotBetween, titleShot } from './tableShots';
import { opsShot, isOpsRoom } from '../room/opsRoom';
import { compOf } from '../room/roomComps';
import { TABLE } from './tableScene';
import { chapterNameOf, type TableParts } from './tableState';
import { emitStrike } from '../../contract/events';

/** The mission slide's push on, once the lid lies open: from, s after, and how long. */
const MISSIONS_IN = { afterS: 0.1, s: 0.8 } as const;

/** Where a page loaded again after RESET PROGRESS is told to open on the case at once, once (this tab's session). */
const SKIP_KEY = 'strikedefender.skipOpening';

/** The next page this tab loads opens on the case at once (RESET PROGRESS lands on the chapter screen). */
export function skipOpeningOnce(): void { try { sessionStorage.setItem(SKIP_KEY, '1'); } catch { /* the opening plays */ } }

/** Whether `query` asks the opening off (the case open at once), or a reset just asked it once (forgotten as read). */
export function isOpeningOff(query: URLSearchParams): boolean {
  let isSkipped = false;
  try { isSkipped = sessionStorage.getItem(SKIP_KEY) === '1'; sessionStorage.removeItem(SKIP_KEY); } catch { /* none kept */ }
  return isSkipped || query.get('opening') === 'off' || query.has('table') || query.get('splash') === 'off';
}

/** The opening over the screen's parts `p`; `load` starts the battle's loading (once, on the title frame), `reload`
 * a map's (chapter `id`'s, with the case shut: `switchMap`). */
export function createOpening(p: TableParts, load: () => void, reload: (id: string) => Promise<unknown>) {
  const { st } = p;
  /** When a click skipped the first part, and when the loading was done (the opening's clock, s; null: not yet). */
  let skippedAt: number | null = null, doneAt: number | null = null, lidOpenAt: number | null = null, isLoading = false;
  /** A map's switch under way (from the wall's menu): its start on the screen's clock, the chapter it goes to, its load
   * begun and when it was done (null: none). */
  let switching: { from: number; id: string; isLoading: boolean; doneAt: number | null } | null = null;
  /** The opening's slide on the wall's screen now (null: none put there yet, or the opening over). */
  let wallKind: 'logo' | 'title' | 'sheet' | null = null;
  /** The hand's errors pushing the opening's slides on (src/ui/board/handPush.ts): fresh each page. */
  const hands = { logo: newHandError(), year: newHandError(), sheet: newHandError() };
  /** When each of the loading sheet's bands was first passed on the opening's clock (Infinity: not yet), and the
   * sheet's ticks and pen, written each frame (no allocation). */
  const crossedAt = BAND_ENDS.map(() => Infinity), ticks = newSheetMotion();
  /** The wall's motion from the opening's clock (whiteboard.ts drive), written each frame. */
  const drive = { shown: 0, push: 0, turn: 0, down: 0, lift: 0 };
  /** The chapters as the wall's map menu lists them: open once the one before opens the next (the first always). */
  const linesNow = () => st.chapters.map((c, k) => ({ id: c.id, name: chapterNameOf(c), year: st.all[c.id]?.year ?? null, isOpen: k === 0 || !!st.all[st.chapters[k - 1]!.id]?.next?.isOpen, isHere: k === st.at }));
  /** The pictures' hold: the opening's time, the loading's share and whether it was done (null: none). */
  let held: { t: number; share: number; done: boolean } | null = null;
  /** The ops room's lamps now (0 off to 1), and whether each was heard switched on (its click once). */
  const lamps = { left: 1, table: 1 }, heard = { left: false, table: false };
  /** The lamps at state `s` (live, not the pictures' hold): each switch's click as it is thrown. */
  const setLamps = (s: OpeningState) => {
    lamps.left = s.lamps.left; lamps.table = s.lamps.table;
    if (held) return;
    for (const k of ['left', 'table'] as const) if (!heard[k] && lamps[k] > 0) { heard[k] = true; emitStrike('strike:lamp', { lamp: k }); }
  };
  const shots = () => {
    const L = st.room!.layout, aspect = p.camera.aspect;
    // (The operations room: the gallery's one fixed view, the opening's and the chooser's alike.)
    if (isOpsRoom()) { const g = opsShot(L, TABLE.top); return { title: g, chooser: g }; }
    return { title: titleShot(L, TABLE.top, aspect), chooser: caseShot(L, TABLE.top, aspect) };
  };
  /** The opening's state at the screen's clock now, shown. */
  const step = () => {
    const room = st.room;
    if (!room || st.view !== 'opening') return;
    if (switching) { stepSwitch(switching); return; }
    const t = held?.t ?? st.nowS, share = held?.share ?? startProgress(), done = held ? (held.done ? 0 : null) : doneAt;
    // (Each band's first passing on the clock: the sheet ticks it from then, one cell after another.)
    if (!held) for (let k = 0; k < BAND_ENDS.length; k++) if (crossedAt[k] === Infinity && (share >= BAND_ENDS[k]! - 1e-9 || doneAt !== null)) crossedAt[k] = t;
    const s: OpeningState = openingAt({ t, share, doneAt: done, skippedAt: held ? null : skippedAt, hands, ticks, ...(held ? {} : { crossedAt }) });
    // (On the still title frame: the battle's load begun.)
    if (s.isTitle && !isLoading && !held) { isLoading = true; load(); }
    if (isOpsRoom()) setLamps(s);
    showWall(s, t);
    if (s.lid >= 1 && lidOpenAt === null) lidOpenAt = t;
    if (s.lid < 1) lidOpenAt = null;
    const missions = lidOpenAt === null ? 0 : Math.min(1, Math.max(0, (t - lidOpenAt - MISSIONS_IN.afterS) / MISSIONS_IN.s));
    room.stand(s, missions * missions * (3 - 2 * missions));
    const v = shots();
    p.rig.jumpTo(shotBetween(v.title, v.chooser, s.camera));
    // (Still: the camera up at the wall, a slide lying on it (the title, or the loading sheet: its pen moves, the room
    // does not).)
    const still = t >= TITLE_AT && (s.year >= 1 || s.sheet >= 1) && s.latches <= 0 && s.lid <= 0;
    p.hook.opening = { t, share, fill: s.fill, ink: s.ticks.ink, lid: s.lid, title: s.isTitle, still, done: s.done && missions >= 1, lamps: { left: lamps.left, table: lamps.table } };
    if (s.done && missions >= 1 && !held) open();
  };
  /** The opening's slides on the wall's screen at state `s` (time `t`): the logo's, then the title's over 1985 (traced
   * and filled as the loading goes), the camera up at the screen until the title is full, then brought down. */
  const showWall = (s: OpeningState, t: number) => {
    const wall = p.wall, pictures = st.room?.wall;
    if (!wall || !pictures) return;
    // (The slide is the one the time calls for, not a step taken once: the opening's later beats drawn behind the olive
    // screen first (tableScreen.ts, its held clock at 4.7 s on) put the title up, and the clock then starts again at 0
    // for the logo. A one-way step kept the title there, pushed off until its own push in: FEZ GAMES never shown.)
    const kind = wallSlideOf(t, s);
    if (kind !== wallKind) {
      // (The ticks' ink layer sent with the title, before the load starts: nothing of it shows until a tick is drawn.)
      if (kind === 'logo') { wall.year(null); wall.show('logo', { picture: pictures.logo }); } else if (kind === 'title') { wall.show('title', { picture: pictures.title }); wall.year(pictures.ticks); } else wall.show('sheet', { picture: pictures.sheet });
      wallKind = kind;
    }
    // (One record, written each frame: the board reads it as it ticks.)
    const isLogo = wallKind === 'logo', isTitle = wallKind === 'title';
    // (The ops room's left screen stays down through the opening, its lamp switched on: openingTimeline.ts LAMPS.)
    const isOps = isOpsRoom();
    drive.shown = isOps ? 1 : s.wall;
    wall.power(isOps ? s.lamps.left : 1);
    drive.push = isLogo ? s.logo : isTitle ? s.year : s.sheet; drive.turn = isLogo ? s.logoTurn : isTitle ? s.yearTurn : s.sheetTurn;
    drive.down = isLogo ? s.logoDown : isTitle ? s.yearDown : s.sheetDown; drive.lift = isLogo ? s.logoLift : isTitle ? s.yearLift : s.sheetLift;
    wall.drive(drive);
    wall.fill(wallKind === 'sheet' ? s.fill : 0, 1);
  };
  /** The opening's slides taken off the wall's screen, its motion its own again. */
  const wallDone = () => {
    if (wallKind === null) return;
    wallKind = null;
    p.wall?.hide(); p.wall?.drive(null); p.wall?.year(null);
  };
  /** A map's switch now (from the wall's menu): the mission slide off the map, the new map loaded into the open case
   * (the camera up at the wall), then the camera down and the new map's mission slide on (openingTimeline.ts switchAt). */
  const stepSwitch = (w: NonNullable<typeof switching>) => {
    const s = switchAt(st.nowS - w.from, w.doneAt === null ? null : w.doneAt - w.from), room = st.room!;
    room.stand(OPENED, s.missions * s.missions * (3 - 2 * s.missions));
    // (The composition variants' camera stays where the menu put it, and eases back once the table is the view again.)
    if (!compOf()) p.rig.jumpTo(shots().chooser);
    p.hook.opening = { t: st.nowS - w.from, share: 1, fill: 1, lid: 1, title: false, still: s.isLoading, done: s.done };
    if (s.isLoading && !w.isLoading) { w.isLoading = true; void reload(w.id).finally(() => { w.doneAt = st.nowS; }); }
    // (The menu's sheets are on the middle screen in the operations room.)
    const menu = p.sheet ?? p.wall;
    if (s.isDown && menu?.kind === 'pause') menu.hide('pause');
    if (s.done) { switching = null; open(); }
  };
  /** Chapter `id` chosen on CHAPTERS (the ESC menu's sheet on the wall's screen): the one in the case closes the menu;
   * another open one is switched to, the sheet showing it underlined while its map loads. */
  const choose = (id: string) => {
    const lines = linesNow(), line = lines.find(l => l.id === id);
    if (!line || switching) return;
    const menu = p.sheet ?? p.wall;
    if (line.isHere) { menu?.hide('pause'); return; }
    if (!line.isOpen) return;
    switching = { from: st.nowS, id, isLoading: false, doneAt: null };
    st.view = 'opening'; st.hovered = null; p.table.marks();
    if (menu?.kind === 'pause') menu.redraw(mapsSlide(lines, id));
  };
  /** The case handed to the chooser. */
  const open = () => {
    lamps.left = 1; lamps.table = 1;
    wallDone();
    st.view = 'table'; p.hook.view = 'table';
    p.rig.jumpTo(shots().chooser);
    p.input.reportPick();
    p.table.marks();
  };
  return {
    step,
    /** The battle's loading done (the game ready): the year shown full, then the case opens. */
    ready() { doneAt ??= st.nowS; },
    /** CHAPTERS on the ESC menu (the owner, 2026-12-12: "Map choice will be controlled from a menu on the wall"): its
     * sheet now, and a chapter's word chosen on it. */
    chapters: { slide: () => mapsSlide(linesNow()), choose },
    /** Whether a map's switch is under way (the menu's choices wait meanwhile). */
    isSwitching: () => switching !== null,
    /** Switches the case to chapter `id`'s map as a choice on CHAPTERS would (the checks' and the pictures'). */
    switchMap(id: string) {
      if (st.view !== 'table' || st.busy || switching) return;
      choose(id);
    },
    /** A click during the first part: it skips to the title frame (once). */
    skip() { if (st.view === 'opening' && skippedAt === null) skippedAt = st.nowS; },
    /** The case open at once (no opening: `?opening=off`, a page coming back from a battle). */
    opened() {
      lamps.left = 1; lamps.table = 1; p.wall?.power(1);
      wallDone();
      st.view = 'table';
      st.room?.stand(OPENED, 1);
      if (st.room) p.rig.jumpTo(shots().chooser);
    },
    /** The ops room's projector lamps now, 0 off to 1 (both on outside the opening). */
    lamps: lamps as Readonly<typeof lamps>,
    /** The chooser's view of the open case now. */
    chooserShot: () => shots().chooser,
    /** The pictures' hold: the opening at its time `t`, s, with the loading `share` done or `isDone` (null: let go). */
    hold(t: number | null, share = 0, isDone = false) {
      held = t === null ? null : { t, share, done: isDone };
      lidOpenAt = null;
      if (t !== null) st.view = 'opening';
    },
  };
}
