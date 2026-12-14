/**
 * The sand table's controls (a video game; src/ui/table/tableScreen.ts): a unit type bought and its tree's nodes, the
 * world of the place picked prepared behind the table (one alive besides the table: the laptop's memory), and a
 * mission played on this page from the dive, back to the table after its result. On a page without the table's battles
 * (the plain chapter screen), a mission loads the page again.
 *
 * @module
 */
import { CHAPTERS, MISSIONS, OUTER, TREES } from '../missions';
import type { Balance } from '../rules/spec';
import type { Chapter } from '../rules/chapter';
import { buyOffer, chapterAt, type Progress } from '../rules/progress';
import { buyNode, refit } from '../rules/trees';
import type { Rung } from '../render/core/quality';
import { chapterModel, showScreen } from './outerModel';
import type { InPage, Onward, Play } from './outerLoop';
import { chapterOf, isSamePlace, placeOf, positionsOn } from './places';
import { layAhead } from './layAhead';
import { missionTable } from './missionTable';
import { loadArea } from './loadArea';
import { prepareGraph } from './roadGraphs';
import { loadProgress, saveProgress, type Store } from './save';
import { FADE_S, type BattleRun, type Handover, type PrepareWorld, type TableScreen, type World } from './stage';
import { createFrameSlicer, buildWorld } from './worldBuild';

/** A world with nothing in it: ready at once (where no preparation is given: the plain view builds its own). */
const noWorld: PrepareWorld = (_, place, signal) => buildWorld(place, {}, signal);

/** What the table's controls share as the player goes: the progress, the world of the place last picked (kept while
 * its place stays picked), the table's screen once drawn, and its rebuild behind the result screen while it runs
 * (TableScreen.prepare). */
interface ChapterState { progress: Progress; world: World | null; screen: TableScreen | null; preparing: Promise<void> | null }

/** What the table's controls work with: the save's store, the progress at the start, the page's table, the sand
 * table's page (absent: the plain chapter screen), the chapter shown, how a mission is laid and played at a progress
 * with its ways on (outerLoop's playOf), and how the page is loaded again for a mission (none: the chapter screen). */
interface ChapterPage {
  store: Store;
  progress: Progress;
  table: Balance;
  page?: InPage;
  chapter: Chapter;
  play(g: Progress, id: string, onward: Onward): Play | undefined;
  go(id?: string): void;
  /** RESET PROGRESS: the progress cleared, the chapter screen again. */
  reset(): void;
}

/** The table's controls on `cp`: their shared state, the controls the table is given, the chapter's model and every
 * chapter's (the map room shows them all), and a unit type bought (the chapter's model after it, or null). */
export function createTableControls(cp: ChapterPage) {
  const { store, table, page, chapter: c } = cp;
  const state: ChapterState = { progress: cp.progress, world: null, screen: null, preparing: null };
  const model = () => chapterModel(state.progress, OUTER, CHAPTERS, MISSIONS, chapterAt(state.progress, OUTER, CHAPTERS), TREES);
  /** Every chapter's model (the map room shows them all), by the chapter's id. */
  const models = () => Object.fromEntries(CHAPTERS.map((q, k) => [q.id, chapterModel(state.progress, OUTER, CHAPTERS, MISSIONS, k, TREES)]));
  const buy = (id: string, chapter: string = c.id) => {
    const k = Math.max(0, CHAPTERS.findIndex(q => q.id === chapter)), after = buyOffer(state.progress, OUTER.roster, id);
    if (after === state.progress) return null;
    state.progress = after;
    saveProgress(store, state.progress);
    return chapterModel(state.progress, OUTER, CHAPTERS, MISSIONS, k, TREES);
  };
  /** Buys unit `asset`'s next upgrade on path `on`, or refits it (`refit`): the chapter's model after it, or null. */
  const buyTree = (asset: string, on: 'a' | 'b' | 'refit', chapter: string = c.id) => {
    const t = TREES.find(q => q.asset === asset);
    if (!t) return null;
    const k = Math.max(0, CHAPTERS.findIndex(q => q.id === chapter)), after = on === 'refit' ? refit(state.progress, t) : buyNode(state.progress, t, on);
    if (after === state.progress) return null;
    state.progress = after;
    saveProgress(store, state.progress);
    return chapterModel(state.progress, OUTER, CHAPTERS, MISSIONS, k, TREES);
  };
  /** Mission `id`'s battle laid ahead of its start, off the page's thread (src/game/layAhead.ts), at the progress as it
   * is now: after the frame, so the pick's own frame does not carry the table's making. */
  const ahead = (id: string) => {
    const fresh = page?.fresh;
    if (fresh) setTimeout(() => { const t = fresh(); if (missionTable(t, state.progress, id)) layAhead(t, placeOf(id)); }, 0);
  };
  // The world of the place last picked, kept while its place stays picked; another place's pick lets it go first (one
  // world alive besides the table: the laptop's memory).
  const worldFor = (id: string): World => {
    const place = placeOf(id);
    if (state.world && isSamePlace(state.world.place, place)) return state.world;
    state.world?.dispose();
    const made = state.world = (page?.prepareWorld ?? noWorld)(page!.gpu, place, new AbortController().signal, positionsOn(place, table, state.progress)), from = performance.now();
    // The battle's road graph made behind the table with it (src/game/roadGraphs.ts), so the dive does not make it.
    const graphScope = new AbortController();
    void loadArea(place.area).then(a => prepareGraph(a.roads, createFrameSlicer(graphScope.signal))).catch(() => {});
    made.ready.catch(() => graphScope.abort());
    // Its place and how long it took, for the checks (tools/smokeOwner.mjs), once built.
    made.ready.then(() => { if (state.world === made) Object.assign(document.body.dataset, { world: `${place.area}/${place.patch}`, worldMs: String(Math.round(performance.now() - from)) }); }, () => {});
    return made;
  };
  /** Back on the table from mission `id`'s battle `run`, the result's screen `shown` taken away: the progress read
   * again, the table pulled out from the battle's last camera, and mission `next` started from it when one is given. */
  const back = (id: string, run: BattleRun, shown: HTMLElement | null, next?: string, isNext = false) => {
    const end = run.end();
    shown?.remove();
    state.progress = loadProgress(store, OUTER.roster.start);
    showScreen({ is: 'chapter' });
    // (After the rebuild behind the result, if it is still running: opened half built, the table has no flags yet.)
    ahead(next ?? id);
    const opening = { from: end.camera, models: models(), focus: (chapterOf(next ?? id) ?? c).id, ...(next ? { next } : {}), ...(isNext ? { isNext: true as const } : {}) }, wait = state.preparing;
    state.preparing = null;
    void (wait ?? Promise.resolve()).catch(() => {}).then(() => state.screen!.open(opening));
  };
  /** Mission `id` played on this page from the dive's hand-over `from`: the table freed once the battle has drawn. */
  const playHere = async (id: string, from: Handover) => {
    let run: BattleRun | null = null;
    const leave = (shown: HTMLElement | null, next?: string, isNext = false) => { if (run) back(id, run, shown, next, isNext); };
    run = await page!.run(() => cp.play(state.progress, id, {
      again: shown => leave(shown, id), next: (shown, n) => leave(shown, n, true), chapter: shown => leave(shown),
      // The table built again behind the result, in slices (src/ui/table/tableScreen.ts prepare): the way back only draws.
      shown: () => { state.progress = loadProgress(store, OUTER.roster.start); state.preparing = state.screen?.prepare?.({ models: models(), focus: (chapterOf(id) ?? c).id }) ?? null; },
    })!, from, worldFor(id));
    await run.begun;
    // (After the cross-fade: the battle draws the table's last frame until then, and the table frees it.)
    await new Promise(r => setTimeout(r, FADE_S * 1000 + 100));
    state.screen!.dispose();
  };
  const controls = page ? {
    pick: (id: string) => { worldFor(id); ahead(id); },
    isReady: (id: string) => worldFor(id).isReady(),
    world: (id: string) => (worldFor(id) as unknown as { view?: Promise<{ table?: unknown }> }).view?.then(v => v.table ?? null) ?? null,
    whenReady: (id: string) => worldFor(id).ready,
    progress: (id: string) => worldFor(id).progress(),
    play: (id: string, from: Handover) => void playHere(id, from).catch(e => console.error(e)),
    graphics: (r: Rung) => void state.world?.view?.then(v => v.graphics?.set(r)),
    buy, buyTree, reset: cp.reset, ...(page.sound ? { sound: page.sound } : {}),
  } : { pick: () => {}, isReady: () => true, whenReady: () => Promise.resolve(), progress: () => 1, play: (id: string) => cp.go(id), buy, buyTree, reset: cp.reset };
  return { state, controls, model, models, buy };
}
