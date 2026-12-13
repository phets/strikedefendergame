/**
 * The opening on the screen (a video game's first screen; the owner's opening sequence and his loading, 2026-12-11):
 * each frame the timeline's state (openingTimeline.ts) shown on the room (the slides, the case, its latches and lid,
 * the projector's zoom) and the camera eased from the title's view to the chooser's; the loading of the battle
 * (`load`: the chapter's case, the mission's world, the warm-ups) started only once the opening stands still on its
 * title frame, the 1985 fill showing its true share (src/game/startup.ts `startProgress`, the progress hook);
 * once done, the case opened and the mission slide pushed on over the map, and the case handed to the chooser. The
 * opening's slides (FEZ GAMES, then the game's title over 1985) are on the screen on the wall behind the table, the
 * camera up at it (the owner, 2026-12-12: "Open on the wall"), the camera brought down to the case once the title is
 * full (p.wall, src/ui/board). The map's choice is a menu on that screen (`menu`, Escape in the case room). A click
 * during the first part skips to the title frame. It plays at every start; `?opening=off` (the checks' and the shot
 * tools'), or a page opened on the table (`?table`, `?splash=off`), opens on the open case at once.
 *
 * @module
 */
import { startProgress } from '../../game/startup';
import { OPENED, openingAt, switchAt, TITLE_AT, wallSlideOf, type OpeningState } from './openingTimeline';
import { mapsSlide, mapWordOf } from '../board/boardLayout';
import { caseShot, shotBetween, titleShot } from './tableShots';
import { TABLE } from './tableScene';
import { chapterNameOf, type TableParts } from './tableState';

/** The mission slide's push on, once the lid lies open: from, s after, and how long. */
const MISSIONS_IN = { afterS: 0.1, s: 0.8 } as const;

/** Whether `query` asks the opening off: the case open at once. */
export const isOpeningOff = (query: URLSearchParams): boolean => query.get('opening') === 'off' || query.has('table') || query.get('splash') === 'off';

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
  let wallKind: 'logo' | 'title' | null = null;
  /** The chapters as the wall's map menu lists them: open once the one before opens the next (the first always). */
  const linesNow = () => st.chapters.map((c, k) => ({ id: c.id, name: chapterNameOf(c), year: st.all[c.id]?.year ?? null, isOpen: k === 0 || !!st.all[st.chapters[k - 1]!.id]?.next?.isOpen, isHere: k === st.at }));
  /** The pictures' hold: the opening's time, the loading's share and whether it was done (null: none). */
  let held: { t: number; share: number; done: boolean } | null = null;
  const shots = () => {
    const L = st.room!.layout, aspect = p.camera.aspect;
    return { title: titleShot(L, TABLE.top, aspect), chooser: caseShot(L, TABLE.top, aspect) };
  };
  /** The opening's state at the screen's clock now, shown. */
  const step = () => {
    const room = st.room;
    if (!room || st.view !== 'opening') return;
    if (switching) { stepSwitch(switching); return; }
    const t = held?.t ?? st.nowS, share = held?.share ?? startProgress(), done = held ? (held.done ? 0 : null) : doneAt;
    const s: OpeningState = openingAt({ t, share, doneAt: done, skippedAt: held ? null : skippedAt });
    // (On the still title frame: the battle's load begun.)
    if (s.isTitle && !isLoading && !held) { isLoading = true; load(); }
    showWall(s, t);
    if (s.lid >= 1 && lidOpenAt === null) lidOpenAt = t;
    if (s.lid < 1) lidOpenAt = null;
    const missions = lidOpenAt === null ? 0 : Math.min(1, Math.max(0, (t - lidOpenAt - MISSIONS_IN.afterS) / MISSIONS_IN.s));
    room.stand(s, missions * missions * (3 - 2 * missions));
    const v = shots();
    p.rig.jumpTo(shotBetween(v.title, v.chooser, s.camera));
    const still = t >= TITLE_AT && s.year >= 1 && s.latches <= 0 && s.lid <= 0;
    p.hook.opening = { t, share, fill: s.fill, lid: s.lid, title: s.isTitle, still, done: s.done && missions >= 1 };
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
      if (kind === 'logo') { wall.year(null); wall.show('logo', { picture: pictures.logo }); } else { wall.show('title', { picture: pictures.title }); wall.year(pictures.year); }
      wallKind = kind;
    }
    wall.drive(wallKind === 'logo' ? { shown: s.wall, push: s.logo, turn: s.logoTurn } : { shown: s.wall, push: s.year, turn: s.yearTurn });
    wall.fill(s.fill, s.trace);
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
    p.rig.jumpTo(shots().chooser);
    p.hook.opening = { t: st.nowS - w.from, share: 1, fill: 1, lid: 1, title: false, still: s.isLoading, done: s.done };
    if (s.isLoading && !w.isLoading) { w.isLoading = true; void reload(w.id).finally(() => { w.doneAt = st.nowS; }); }
    if (s.isDown && p.wall?.kind === 'maps') p.wall.hide('maps');
    if (s.done) { switching = null; open(); }
  };
  /** Chapter `id` chosen on the wall's menu: the one in the case closes the menu; another open one is switched to. */
  const choose = (id: string) => {
    const lines = linesNow(), line = lines.find(l => l.id === id);
    if (!line || switching) return;
    if (line.isHere) { p.wall?.hide('maps'); return; }
    if (!line.isOpen) return;
    switching = { from: st.nowS, id, isLoading: false, doneAt: null };
    st.view = 'opening'; st.hovered = null; p.table.marks();
    p.wall?.redraw(mapsSlide(lines, id));
  };
  /** The map's menu on the wall's screen (Escape in the case room; the owner, 2026-12-12: "Map choice will be
   * controlled from a menu on the wall"), or taken away again when it is up. Not over another panel there (G). */
  const menu = () => {
    const wall = p.wall;
    if (!wall || st.view !== 'table' || st.busy || switching) return;
    if (wall.kind === 'maps') { wall.hide('maps'); return; }
    if (wall.kind !== null) return;
    wall.show('maps', mapsSlide(linesNow()), { press: (word: string) => choose(word.slice(mapWordOf('').length)), drag: () => {}, release: () => {} });
  };
  /** The case handed to the chooser. */
  const open = () => {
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
    menu,
    /** Whether the map's menu is up on the wall (the case room's keys and presses wait meanwhile). */
    isMenuUp: () => p.wall?.kind === 'maps',
    /** Switches the case to chapter `id`'s map as a choice on the wall's menu would (the checks' and the pictures'). */
    switchMap(id: string) {
      if (st.view !== 'table' || st.busy || switching) return;
      if (p.wall?.kind !== 'maps') menu();
      choose(id);
    },
    /** A click during the first part: it skips to the title frame (once). */
    skip() { if (st.view === 'opening' && skippedAt === null) skippedAt = st.nowS; },
    /** The case open at once (no opening: `?opening=off`, a page coming back from a battle). */
    opened() {
      wallDone();
      st.view = 'table';
      st.room?.stand(OPENED, 1);
      if (st.room) p.rig.jumpTo(shots().chooser);
    },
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
