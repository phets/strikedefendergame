/**
 * The map room's seats (a video game's chapter screen, tableScreen.ts): which chapter stands at each table, open or
 * locked, and the chapters to come under their dust sheets (pure: `seatsOf`, `takeOnSeats`); and the seats' tables, each
 * built when its chapter is turned to, and their unlocking (`createSeats`).
 *
 * @module
 */
import type { ChapterModel } from '../../game/outerModel';
import type { Chapter } from '../../rules/chapter';
import { emitStrike } from '../../contract/events';
import { ktx2Loader } from '../../render/core/ktx2';
import { boundInSlices } from '../../render/core/warmUp';
import { createBuildSweep, type BuildSweep } from './buildSweep';
import { UNLOCK, type Room, type Seat } from './room';
import { freeScene, fixShadowKeys } from './sceneMemory';
import { buildTable, type TableScene } from './tableScene';
import { ROOM_S, roomShot, seatShot } from './tableShots';
import { modelAt, nextOf, type TableParts } from './tableState';
import { HIT_M } from './hitLayer';

/** Chapters to come shown in the room past the last one made (dust sheets). */
const TO_COME = 2;

/** The room's seats: every chapter in the order of play (open, or locked with the stars got toward it), then the
 * chapters to come. */
export function seatsOf(chapters: readonly Chapter[], models: Readonly<Record<string, ChapterModel>>): Seat[] {
  const made = chapters.map((c, k): Seat => {
    const before = k ? models[chapters[k - 1]!.id]?.next : null, isOpen = k === 0 || !!before?.isOpen;
    return { chapter: c, n: k + 1, name: models[c.id]?.name ?? c.name ?? c.id.toUpperCase(), state: isOpen ? 'open' : 'locked', ...(before ? { stars: before.stars, need: before.need } : {}) };
  });
  return [...made, ...Array.from({ length: TO_COME }, (_, j): Seat => ({ n: chapters.length + j + 1, name: '', state: 'coming' }))];
}

/** The seats after a result taken on (`models`, every chapter's): a chapter the result opened (open now, locked in
 * `before`) is unlocked in the room, not found open, so its seat stays locked until its unlocking plays. Its seat:
 * `opened` (-1: none). */
export function takeOnSeats(chapters: readonly Chapter[], before: readonly Seat[], models: Readonly<Record<string, ChapterModel>>): { seats: Seat[]; opened: number } {
  const fresh = seatsOf(chapters, models), opened = fresh.findIndex((q, k) => q.state === 'open' && before[k]?.state === 'locked');
  return { seats: fresh.map((q, k) => (k === opened ? { ...q, state: 'locked' } : q)), opened };
}

/** How long an unlocked chapter's table takes to rise in round its model, s. */
const RISE_S = 0.9;

/** The room's seats over the screen's parts `p`: every chapter's table by seat (a chapter to come has none), each
 * built only when its chapter is turned to, each one's paint (buildSweep.ts), their hit areas, and their unlocking. */
export function createSeats(p: TableParts) {
  const { st } = p;
  /** Every chapter's table by seat, each one's paint; when a seat's table began to rise in (its unlocking: -1 none). */
  let tables: (TableScene | null)[] = [], paints: (BuildSweep | null)[] = [], risingAt: number[] = [];
  /** Seat `k`'s chapter table built and set on its seat, laid out as it stands in focus (the owner: no abrupt switches
   * as a table is focused), painted for the world's build to sweep across, and its locked relief (room.ts buildFar);
   * once a seat, the first call's promise kept. Each is made from its chapter's whole area, so only when its chapter is
   * turned to (the focused one before the room's first frame; the others as the player goes to them or out to the
   * room): the start and the first chapter pay for none of the others' (the Harz's area made the page's start 9 s
   * longer, 2026-12-01). */
  const seatBuilt = new Map<number, Promise<void>>();
  const ensure = (k: number): Promise<void> => {
    let p = seatBuilt.get(k);
    if (!p) seatBuilt.set(k, p = build(k).catch((e: unknown) => { console.error(e); }));
    return p;
  };
  const build = async (k: number) => {
    const c = st.seats[k]?.chapter, m = c ? st.all[c.id] : undefined;
    if (c && m && st.room) {
      const t = await buildTable(c, st.missions, st.balance, m);
      // (The room handed back meanwhile, a rebuild: the table left unplaced, freed.)
      if (!st.room) { freeScene(t.group); return; }
      paints[k] = await createBuildSweep(t.relief, c.area, ktx2Loader(p.rd.renderer)).catch((e: unknown) => { console.error(e); return null; });
      tables[k] = t; risingAt[k] = -1;
      t.show(m, k === st.at ? st.picked : nextOf(st, k), st.nowS);
      st.room.place(k, t.group);
      await boundInSlices([t.group]);
      if (k === st.at) { st.scene = t; st.sweep = paints[k] ?? null; }
      fixShadowKeys(st.room.scene);
      rebuildHits();
    }
    await st.room?.buildFar(k);
  };
  /** The status board's lines: each chapter's number, name and stars (none locked), the chapters to come. */
  const statusLines = () => st.seats.map(q => {
    const m = q.chapter ? st.all[q.chapter.id] : undefined;
    return { n: q.n, name: q.name, stars: q.state === 'open' && m ? m.stars : null, slots: q.state === 'open' && m ? m.slots : null };
  });
  /** The full table's hit areas laid again (the room's kept), its tree dropped. */
  const rebuildHits = () => {
    const scene = st.scene, add = p.hitLayer.add;
    p.hitLayer.dropTable();
    if (!scene) return;
    for (const [id, f] of scene.flags) {
      add(f.hit, HIT_M.flag, { mission: id, sound: 'tile' });
      // (The sign's panel's: its start strip, the only way a mission starts, and its goal rows, their words on hover.)
      add(f.startHit, HIT_M.start, { smoke: 'start', start: id, sound: 'tile' });
      f.goalHits.forEach((h, k) => add(h, HIT_M.goal, { goal: `${k}`, mission: id }));
    }
    for (const [id] of scene.shelf) add(scene.shelf.get(id)!.hit, HIT_M.offer, { offer: id, sound: 'buy' });
    for (const h of scene.tree?.hits ?? []) add(h.at, HIT_M.lens, { ...h.data, sound: 'tile' });
    scene.treeUp(null, null);
    show(modelAt(st));
  };
  /** Chapter model `next` taken (a purchase, a result): every chapter's table shown with it (the funds on each one's
   * plate are the company's), the status board, the tree's sounds. */
  const show = (next: ChapterModel) => {
    st.all = { ...st.all, [next.id]: next };
    tables.forEach((t, k) => { if (t && st.chapters[k]) t.show(st.all[st.chapters[k].id]!, k === st.at ? st.picked : nextOf(st, k), st.nowS); });
    st.room?.status(statusLines());
    p.tree.sounds();
  };
  /** Plays seat `k`'s unlocking: the camera out to the room, then pushed in on it while the lamp catches, the sheet comes
   * off, the paint sweeps and the board clears (the sound's cue on the page: `strike:unlock`); `then` after it. */
  const unlock = (k: number, then?: () => void) => {
    // (Its relief and its table made first, where its chapter was never turned to.)
    if (!seatBuilt.has(k) || !tables[k]) { void ensure(k).then(() => { if (tables[k]) unlock(k, then); else then?.(); }); return; }
    if (!st.room) return;
    const r = st.room;
    st.view = 'room'; st.focused = null;
    p.rig.moveTo(roomShot(r, st.seats.length, p.camera.aspect), ROOM_S, undefined, () => unlocking(r, k, then));
  };
  /** Seat `k`'s unlocking in room `r` once the camera is out in the room. */
  const unlocking = (r: Room, k: number, then?: () => void) => {
    r.unlock(k, st.nowS);
    // (Told with its beat, s from now, for Sound's cues: the padlock springs and lands, the lamp catches, the sheet is
    // pulled off, the paint sweeps, the board clears: room.ts UNLOCK.)
    emitStrike('strike:unlock', { chapter: st.seats[k]?.chapter?.id ?? null, beat: UNLOCK });
    // (Its chapter's table in place of the plaster relief once the paint has swept it (the same relief, in the same
    // place), what stands round the model rising in.)
    let isRevealed = false;
    p.rig.moveTo(seatShot(r, k, true), UNLOCK.end, u => {
      if (isRevealed || u * UNLOCK.end < UNLOCK.board) return;
      isRevealed = true;
      r.reveal(k); tables[k]?.dressed(0); risingAt[k] = st.nowS;
    }, () => {
      st.seats = st.seats.map((q, j) => (j === k ? { ...q, state: 'open' } : q));
      st.room?.status(statusLines());
      st.view = 'seat';
      then?.();
    });
  };
  return {
    /** Seat `k`'s table (null: not built, or a chapter to come). */
    tableAt: (k: number) => tables[k] ?? null,
    /** Seat `k`'s paint (null: none). */
    paintAt: (k: number) => paints[k] ?? null,
    ensure,
    /** Every seat's table built (going out to the room shows them all), one after another, the focused first. */
    ensureAll: () => Promise.all(st.seats.map((_, k) => ensure(k))),
    /** The tables' lists sized to the seats, the focused seat's built, the others given a lump until theirs are. */
    async buildAll() {
      tables = st.seats.map(() => null); paints = st.seats.map(() => null); risingAt = st.seats.map(() => -1);
      seatBuilt.clear();
      await ensure(st.at);
      st.scene = tables[st.at] ?? null; st.sweep = paints[st.at] ?? null;
      st.room?.focus(st.at, st.nowS);
      await st.room?.lumps();
    },
    statusLines,
    /** The progress after a result taken on: every chapter's model, the chapter in focus, the seats (takeOnSeats).
     * Returns the seat of the chapter the result opened (-1: none). (Twice over, prepare's then open's, the same.) */
    takeOn(o: { models: Readonly<Record<string, ChapterModel>>; focus: string }): number {
      const r = takeOnSeats(st.chapters, st.seats, o.models);
      st.all = o.models;
      st.at = Math.max(0, st.chapters.findIndex(c => c.id === o.focus));
      st.seats = r.seats;
      return r.opened;
    },
    /** The chapter a result opens (seat `opened`, -1 none) made ready behind the result: its table and its relief made
     * now, its shaders with the room's, so its unlocking plays at once (made only when its unlock was asked, a cold seat
     * held the unlock 2.4 s for Lübeck and 3.3 s for the Harz, frames to 600 ms, 2026-12-01). */
    readyToOpen: async (opened: number) => { if (opened >= 0) await ensure(opened); },
    unlock,
    rebuildHits, show,
    /** Every chapter's table moved as the one in focus is (its tanks, its turning models), a rising one risen. */
    update() {
      for (const [k, t] of tables.entries()) {
        if (!t) continue;
        if (risingAt[k]! >= 0) { const u = (st.nowS - risingAt[k]!) / RISE_S; t.dressed(u); if (u >= 1) risingAt[k] = -1; }
        t.update(st.nowS);
      }
    },
    /** The tables let go (the screen's dispose: the room freed with them). */
    drop() { tables = []; paints = []; risingAt = []; },
  };
}
