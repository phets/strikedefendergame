/**
 * The opening on the screen (a video game's first screen; the owner's opening sequence and his loading, 2026-12-11):
 * each frame the timeline's state (openingTimeline.ts) shown on the room (the slides, the case, its latches and lid,
 * the projector's zoom) and the camera eased from the title's view to the chooser's; the loading of the battle
 * (`load`: the chapter's case, the mission's world, the warm-ups) started only once the opening stands still on its
 * title frame, the 1985 fill showing its true share (src/game/startup.ts `startProgress`, the progress hook);
 * once done, the case opened and the mission slide pushed on over the map, and the case handed to the chooser. A click
 * during the first part skips to the title frame. It plays at every start; `?opening=off` (the checks' and the shot
 * tools'), or a page opened on the table (`?table`, `?splash=off`), opens on the open case at once.
 *
 * @module
 */
import { startProgress } from '../../game/startup';
import { OPENED, openingAt, switchAt, TITLE_AT, type OpeningState } from './openingTimeline';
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
  /** A map's switch under way: its start on the screen's clock, the chapter it goes to, its load begun and when it
   * was done (null: none). */
  let switching: { from: number; id: string; name: string; isLoading: boolean; isSwapped: boolean; doneAt: number | null } | null = null;
  /** The chapter in the case's name (its slide's, in a map's switch). */
  const nameNow = () => chapterNameOf(st.chapters[st.at]!);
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
    // (On the still title frame: the battle's load begun, and the chapter's name slide painted for a switch to come.)
    if (s.isTitle && !isLoading && !held) { isLoading = true; room.nameSlide(nameNow()); load(); }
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
  /** A map's switch now: the mission slide off, the lid shut, the new map loaded while it stands shut, the lid open
   * again on it, its slide on (openingTimeline.ts switchAt). */
  const stepSwitch = (w: NonNullable<typeof switching>) => {
    const s = switchAt(st.nowS - w.from, w.doneAt === null ? null : w.doneAt - w.from), room = st.room!;
    // (Shut, the new name's slide painted while no slide is on: a still moment.)
    if (s.swap && !w.isSwapped) { w.isSwapped = true; room.nameSlide(w.name); }
    room.stand({ ...OPENED, lid: s.lid, latches: 1, camera: s.camera }, s.missions * s.missions * (3 - 2 * s.missions));
    room.showName(s.name, s.nameTurn);
    const v = shots();
    p.rig.jumpTo(shotBetween(v.title, v.chooser, s.camera));
    p.hook.opening = { t: st.nowS - w.from, share: 1, fill: 1, lid: s.lid, title: s.isShut, still: s.isShut || s.swap, done: s.done };
    if (s.isShut && !w.isLoading) { w.isLoading = true; void reload(w.id).finally(() => { w.doneAt = st.nowS; }); }
    if (s.done) { switching = null; open(); }
  };
  /** The case handed to the chooser. */
  const open = () => {
    st.view = 'table'; p.hook.view = 'table';
    p.rig.jumpTo(shots().chooser);
    p.input.reportPick();
    p.table.marks();
  };
  return {
    step,
    /** The battle's loading done (the game ready): the year shown full, then the case opens. */
    ready() { doneAt ??= st.nowS; },
    /** Switches the case to chapter `id`'s map (the owner, 2026-12-11: "to switch maps the case will close, load, and
     * reopen with the new map"); the same map again closes, loads it again and reopens. The shut case reads the
     * chapter's name, then the next's (2026-12-12); `name`: the checks' staged name for the next (a test's). */
    switchMap(id: string, name?: string) {
      if (st.view !== 'table' || st.busy || switching) return;
      const next = st.chapters.find(c => c.id === id);
      if (!next) return;
      // (The chapter's own name slide painted already (the opening's title frame); else now, before anything moves.)
      st.room?.nameSlide(nameNow());
      switching = { from: st.nowS, id, name: name ?? chapterNameOf(next), isLoading: false, isSwapped: false, doneAt: null };
      st.view = 'opening'; st.hovered = null; p.table.marks();
    },
    /** A click during the first part: it skips to the title frame (once). */
    skip() { if (st.view === 'opening' && skippedAt === null) skippedAt = st.nowS; },
    /** The case open at once (no opening: `?opening=off`, a page coming back from a battle). */
    opened() {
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
