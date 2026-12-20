/**
 * The chapter in the case (a video game's case chooser, tableScreen.ts): its open case's map, mission slide and foam
 * tray built (tableScene.ts) behind the opening's first frames and laid into the Zarges, its hit areas (each mission's
 * writing, each unit's DYMO label), and the progress after a result taken on.
 *
 * @module
 */
import type { ChapterModel } from '../../game/outerModel';
import { ktx2Loader } from '../../render/core/ktx2';
import { boundInSlices, uploadInSlices } from '../../render/core/warmUp';
import { createBuildSweep } from './buildSweep';
import { fixShadowKeys } from './sceneMemory';
import { buildTable } from './tableScene';
import { modelAt, type TableParts } from './tableState';
import { HIT_M } from './hitLayer';
import { startsOnSecondPress } from './tableBrief';

/** The chapter's table over the screen's parts `p`. */
export function createChapterTable(p: TableParts) {
  const { st } = p;
  /** The table's build once begun (one a room). */
  let built: Promise<void> | null = null;
  const build = async () => {
    const c = st.chapters[st.at], m = c ? st.all[c.id] : undefined, room = st.room;
    if (!c || !m || !room) return;
    const t = await buildTable(c, st.missions, st.balance, m);
    // (At the world's true heights from the first frame where a world will be laid in: raised first, the hills sank
    // as the world was asked for (tableCamera), the owner's "the elevation changes", 2026-12-19.)
    if (p.world.laysWorld()) t.flatten(1);
    await t.paintSlide(room.projector, room.frames.chooser);
    // (The room freed meanwhile, a dive: the table left unplaced.)
    if (st.room !== room) return;
    st.sweep = await createBuildSweep(t.relief, c.area, ktx2Loader(p.rd.renderer)).catch((e: unknown) => { console.error(e); return null; });
    room.place(t);
    st.scene = t;
    t.show(modelAt(st), st.nowS);
    await boundInSlices([t.lidPart, t.basePart]);
    // (Its textures sent and its shaders made now, behind the opening: never in the lid's first frames.)
    if (p.rd.pipeline) await p.frames.holdDuring(() => p.rd.warmRoom(room)); else await uploadInSlices(p.rd.renderer, room.scene);
    fixShadowKeys(room.scene);
    rebuildHits();
  };
  /** The table's hit areas laid again: each mission's (on its writing: `data-mission`; a mission with no briefing's,
   * hatched, carries `data-start` too: a second press there starts it, tableBrief.ts startsOnSecondPress), each unit's
   * label (`data-offer`). */
  const rebuildHits = () => {
    const scene = st.scene, add = p.hitLayer.add;
    p.hitLayer.clear();
    if (!scene) return;
    for (const [id, s] of scene.sites) add(s.hit, HIT_M.mission, { mission: id, sound: 'tile' });
    // (The ops room has no tray: its units are bought from the UNITS sheet, tableUnits.ts.)
    if (!st.room?.ops) for (const [id, t] of scene.shelf) add(t.hit, HIT_M.offer, { offer: id, sound: 'buy' });
    marks();
  };
  /** The hit areas' data set for the hatched mission, when it has no briefing (tableBrief.ts startsOnSecondPress): its
   * area's hit carries the start, and the checks' hook (`data-smoke="start"`) once the case is open. A briefed mission's
   * start is its briefing's START on the wall (whiteboard.ts carries the hook there). */
  const marks = () => {
    const isOpen = st.view === 'table', smoke = isOpen && st.hatched && startsOnSecondPress(st.hatched) ? st.hatched : null;
    for (const h of p.hitLayer.hits) {
      const id = h.el.dataset.mission;
      if (!id) continue;
      if (id === st.hatched && startsOnSecondPress(id)) h.el.dataset.start = id; else delete h.el.dataset.start;
      if (id === smoke) h.el.dataset.smoke = 'start'; else delete h.el.dataset.smoke;
    }
  };
  return {
    /** The table built and laid into the case (once a room). */
    ensure: () => (built ??= build().catch((e: unknown) => { console.error(e); })),
    rebuildHits, marks,
    /** Chapter model `next` taken (a purchase, a result): the case shown with it. */
    show(next: ChapterModel) {
      st.all = { ...st.all, [next.id]: next };
      st.scene?.show(modelAt(st), st.nowS);
    },
    /** The progress after a result taken on: every chapter's model. (The case holds its chapter: the others are not
     * reachable in this build.) */
    takeOn(o: { models: Readonly<Record<string, ChapterModel>> }) { st.all = o.models; },
    /** The table moved (a bought model's drop, a won star's fill). */
    update() { if (st.scene && st.room) st.scene.update(st.nowS, st.room.projector); },
    /** The table let go (the screen's dispose, a map's switch: built again for the chapter in the case). */
    drop() { built = null; },
  };
}
