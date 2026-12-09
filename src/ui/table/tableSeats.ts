/**
 * The chooser's seats (a video game's chapter screen, tableScreen.ts): which chapter each dossier holds, open or locked,
 * and the chapters to come sealed (pure: `seatsOf`, `takeOnSeats`); and the chapters' sand tables, each built when its
 * chapter is first chosen (or behind the first frame), sunk in the endless table's middle until it rises
 * (`createSeats`), and a dossier's unlocking.
 *
 * @module
 */
import type { ChapterModel } from '../../game/outerModel';
import type { Chapter } from '../../rules/chapter';
import { emitStrike } from '../../contract/events';
import { ktx2Loader } from '../../render/core/ktx2';
import { boundInSlices, uploadInSlices } from '../../render/core/warmUp';
import { createBuildSweep, type BuildSweep } from './buildSweep';
import { UNLOCK, type Seat } from './room';
import { freeScene, fixShadowKeys } from './sceneMemory';
import { buildTable, type TableScene } from './tableScene';
import { modelAt, nextOf, type TableParts } from './tableState';
import { chooserShot } from './tableShots';
import { HIT_M } from './hitLayer';

/** How many dossiers lie on the chooser (the owner: six, in one row): the chapters made, then the chapters to come. */
const CHOOSER_SEATS = 6;

/** The chooser's seats: every chapter in the order of play (open, or locked with the stars got toward it), then the
 * chapters to come, CHOOSER_SEATS in all (more where more chapters are made). */
export function seatsOf(chapters: readonly Chapter[], models: Readonly<Record<string, ChapterModel>>): Seat[] {
  const made = chapters.map((c, k): Seat => {
    const before = k ? models[chapters[k - 1]!.id]?.next : null, isOpen = k === 0 || !!before?.isOpen;
    return { chapter: c, n: k + 1, name: models[c.id]?.name ?? c.name ?? c.id.toUpperCase(), state: isOpen ? 'open' : 'locked', ...(before ? { stars: before.stars, need: before.need } : {}) };
  });
  return [...made, ...Array.from({ length: Math.max(0, CHOOSER_SEATS - chapters.length) }, (_, j): Seat => ({ n: chapters.length + j + 1, name: '', state: 'coming' }))];
}

/** The seats after a result taken on (`models`, every chapter's): a chapter the result opened (open now, locked in
 * `before`) is unlocked on the chooser, not found open, so its seat stays locked until its unlocking plays. Its seat:
 * `opened` (-1: none). */
export function takeOnSeats(chapters: readonly Chapter[], before: readonly Seat[], models: Readonly<Record<string, ChapterModel>>): { seats: Seat[]; opened: number } {
  const fresh = seatsOf(chapters, models), opened = fresh.findIndex((q, k) => q.state === 'open' && before[k]?.state === 'locked');
  return { seats: fresh.map((q, k) => (k === opened ? { ...q, state: 'locked' } : q)), opened };
}

/** The chapters' sand tables over the screen's parts `p`: each built only when needed, set sunk in the endless table's
 * middle, each one's paint (buildSweep.ts), the hit areas, and a dossier's unlocking. */
export function createSeats(p: TableParts) {
  const { st } = p;
  /** Every chapter's table by seat, and each one's paint. */
  let tables: (TableScene | null)[] = [], paints: (BuildSweep | null)[] = [];
  /** Seat `k`'s chapter table built and set, sunk, laid out as it stands up, painted for the world's build to sweep
   * across; once a seat, the first call's promise kept. Each is made from its chapter's whole area, so only when its
   * chapter is needed: the start and the first chapter pay for none of the others'. */
  const seatBuilt = new Map<number, Promise<void>>();
  const ensure = (k: number): Promise<void> => {
    let q = seatBuilt.get(k);
    if (!q) seatBuilt.set(k, q = build(k).catch((e: unknown) => { console.error(e); }));
    return q;
  };
  const build = async (k: number) => {
    const c = st.seats[k]?.chapter, m = c ? st.all[c.id] : undefined;
    if (!c || !m || !st.room) return;
    const t = await buildTable(c, st.missions, st.balance, m, st.room.lights);
    // (The table handed back meanwhile, a rebuild: the table left unplaced, freed.)
    if (!st.room) { freeScene(t.group); return; }
    paints[k] = await createBuildSweep(t.relief, c.area, ktx2Loader(p.rd.renderer)).catch((e: unknown) => { console.error(e); return null; });
    tables[k] = t;
    t.show(m, k === st.at ? st.picked : nextOf(st, k), st.nowS);
    st.room.place(k, t.group, t.relief.d, t.hole);
    await boundInSlices([t.group]);
    // (Its textures sent now, a slice a frame, behind the chooser: sent in its rise's first frame, they held it 20 ms.)
    if (st.room) await uploadInSlices(p.rd.renderer, st.room.scene);
    if (k === st.at) { st.scene = t; st.sweep = paints[k] ?? null; }
    fixShadowKeys(st.room.scene);
    rebuildHits();
  };
  /** The dossiers' hit areas: an open chapter's a tile's sound, a locked one's or one to come's the refusal's. */
  const dossierHits: HTMLButtonElement[] = [];
  const chooserHits = () => {
    dossierHits.length = 0;
    st.room?.dossiers.forEach((d, k) => dossierHits.push(p.hitLayer.add(d.hit, HIT_M.dossier, { chapter: `${k}`, sound: 'tile' }, true)));
    soundHits();
  };
  const soundHits = () => dossierHits.forEach((el, k) => { el.dataset.sound = st.seats[k]?.state === 'open' ? 'tile' : 'refused'; });
  /** The full table's hit areas laid again (the chooser's kept), its tree dropped. */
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
    // (The chapter card's tab: back to the chooser.)
    add(scene.cardTab, HIT_M.tab, { back: 'chooser', sound: 'tile' });
    for (const h of scene.tree?.hits ?? []) add(h.at, HIT_M.lens, { ...h.data, sound: 'tile' });
    scene.treeUp(null, null);
    show(modelAt(st));
  };
  /** Chapter model `next` taken (a purchase, a result): every chapter's table and the dossiers shown with it, the tree's
   * sounds. */
  const show = (next: ChapterModel) => {
    st.all = { ...st.all, [next.id]: next };
    tables.forEach((t, k) => { if (t && st.chapters[k]) t.show(st.all[st.chapters[k].id]!, k === st.at ? st.picked : nextOf(st, k), st.nowS); });
    st.room?.show(st.seats, st.all);
    p.tree.sounds();
  };
  /** Plays seat `k`'s unlocking on its dossier (the chooser in view): its seal, grey, string and label (the sound's cue
   * on the page: `strike:unlock`); its seat open at the end, `then` after it. */
  const unlock = (k: number, then?: () => void) => {
    if (!st.room) return;
    st.room.unlock(k, st.nowS);
    // (Told with its beat, s from now, for Sound's cues: room.ts UNLOCK.)
    emitStrike('strike:unlock', { chapter: st.seats[k]?.chapter?.id ?? null, beat: UNLOCK });
    p.rig.moveTo(chooserShot(p.camera.aspect), UNLOCK.end, undefined, () => {
      st.seats = st.seats.map((q, j) => (j === k ? { ...q, state: 'open' } : q));
      soundHits();
      // (Its table made now, behind the moment, so a press on it rises at once.)
      void ensure(k);
      then?.();
    });
  };
  return {
    /** Seat `k`'s table (null: not built, or a chapter to come). */
    tableAt: (k: number) => tables[k] ?? null,
    /** Seat `k`'s paint (null: none). */
    paintAt: (k: number) => paints[k] ?? null,
    ensure,
    /** Every open chapter's table built, one after another (behind the chooser's first frames). */
    ensureOpen: () => Promise.all(st.seats.map((q, k) => (q.state === 'open' ? ensure(k) : Promise.resolve()))),
    /** The tables' lists sized to the seats, the dossiers' hit areas laid, the chapter in focus's table built. */
    async buildAll() {
      tables = st.seats.map(() => null); paints = st.seats.map(() => null);
      seatBuilt.clear();
      chooserHits();
      await ensure(st.at);
      st.scene = tables[st.at] ?? null; st.sweep = paints[st.at] ?? null;
    },
    /** The progress after a result taken on: every chapter's model, the chapter in focus, the seats (takeOnSeats).
     * Returns the seat of the chapter the result opened (-1: none). (Twice over, prepare's then open's, the same.) */
    takeOn(o: { models: Readonly<Record<string, ChapterModel>>; focus: string }): number {
      const r = takeOnSeats(st.chapters, st.seats, o.models);
      st.all = o.models;
      st.at = Math.max(0, st.chapters.findIndex(c => c.id === o.focus));
      st.seats = r.seats;
      soundHits();
      return r.opened;
    },
    /** The chapter a result opens (seat `opened`, -1 none) made ready behind the result: its table made now, so a press
     * on its dossier after the unlocking rises at once. */
    readyToOpen: async (opened: number) => { if (opened >= 0) await ensure(opened); },
    unlock,
    rebuildHits, show,
    /** Every chapter's table moved (its tanks, its turning models). */
    update() { for (const t of tables) t?.update(st.nowS); },
    /** The tables let go (the screen's dispose: the endless table freed with them). */
    drop() { tables = []; paints = []; dossierHits.length = 0; },
  };
}
