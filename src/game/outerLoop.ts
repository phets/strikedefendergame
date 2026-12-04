/**
 * The outer loop on the page (a video game; OL7, bare): what the page plays, chosen by its address. `?mission=<id>`
 * plays that mission (its file laid over the table, the types the player has unlocked in the shop) and ends it on its
 * outcome with the result screen; `?mission=free` plays today's endless battle (the tests' and the screenshots'); no
 * mission shows the chapter screen (the sand table, src/ui/table). From the sand table every battle is played on the
 * same page (the one-page plan, src/game/stage.ts): each pick's world prepared behind the table, kept while its place
 * stays picked; the dive handed to the battle; the result's controls back to the table, which pulls out and dives again.
 * The plain chapter screen (where the table cannot be drawn) and a `?mission` page load the page again. The progress is saved after every result (src/game/save.ts). Each screen shown is
 * told to its followers (src/game/outerModel.ts `onScreen`: the sound's hook).
 *
 * @module
 */
import { CHAPTERS, MISSIONS, OUTER, TREES } from '../missions';
import { positionsOf, type Balance, type Battle } from '../rules/battle';
import type { PositionPose } from '../render/view';
import type { Chapter } from '../rules/chapter';
import type { Rung } from '../render/look/quality';
import { missionBalance, outcomeOf, type Mission } from '../rules/mission';
import { chapterAt, buyOffer, recordPlay, type Progress } from '../rules/progress';
import { buyNode, refit, withTrees } from '../rules/trees';
import { newTally, watch } from '../rules/tally';
import { isMet } from '../rules/stars';
import { starsEarned } from '../rules/chapter';
import { chapterScreen, resultScreen } from '../ui/outer/outerScreens';
import { chapterModel, resultModel, showScreen, type ChapterModel } from './outerModel';
import { tableScreen } from '../ui/table/tableScreen';
import { loadStopwatch } from '../ui/stopwatch';
import { HUD_LEAVE_MS } from '../ui/feedback';
import { pageGpu, type Gpu } from './gpu';
import { FADE_S, type BattleRun, type Handover, type Place, type PrepareWorld, type TableScreen, type World } from './stage';
import { frameSlicer, worldOf } from './worldBuild';
import { loadArea } from './loadArea';
import { prepareGraph } from './roadGraphs';
import { loadProgress, saveProgress, type Store } from './save';
import type { OpeningCamera } from './opening';
import { liveStars, type StarView } from './starView';

/** The page's play: its seed, for a mission what watches its end, and its opening camera when it sets one. */
export interface Play {
  seed: number; watch?: (s: Battle) => { afterStep(b: Balance): boolean; stars(): StarView[] }; camera?: OpeningCamera;
  /** Where it is played: its chapter's area and the patch drawn (the mission's own, else its chapter's). Absent for
   * the endless battle: Point Alpha's, Geisa's patch. */
  place?: { area: string; patch: string };
  /** The mission played (its radio's names and waves, src/game/radioEvents.ts); absent for the endless battle. */
  mission?: Mission;
  /** Where the battle runs on the sand table's page: the pause menu's way back to the chapter and the mission again. */
  leave?: { chapter(): void; again(): void };
}

/** A battle run on the sand table's page: its play made (laid over the table) once BALANCE is fresh, from the dive. */
export type RunBattle = (lay: () => Play, from: Handover, world: World) => Promise<BattleRun>;

/** What the sand table's page plays its battles with: the page's gpu, how a place's world is prepared (Rendering's,
 * src/render/look; a world with nothing to build until it is given), how a battle is run (src/game/app.ts). */
export interface InPage { gpu: Gpu; prepareWorld?: PrepareWorld; run: RunBattle }

/** A world with nothing in it: ready at once (where no preparation is given: the plain view builds its own). */
const noWorld: PrepareWorld = (_, place, signal) => worldOf(place, {}, signal);

/** Whether two places are the same terrain (their world shared). */
const isSamePlace = (a: Place, b: Place) => a.area === b.area && a.patch === b.patch;

/** The browser's storage, or a map for this page only where it is refused. */
function storeOf(): Store {
  try { localStorage.getItem('x'); return localStorage; } catch {
    const m = new Map<string, string>();
    return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
  }
}

/** Loads the page again playing mission `id` (none: the chapter screen), its other parameters kept. */
function go(id?: string): void {
  const u = new URL(location.href);
  if (id) u.searchParams.set('mission', id); else u.searchParams.delete('mission');
  location.href = u.href;
}

/** A screen's host over the whole page. */
const host = () => document.body.appendChild(document.createElement('div'));

/** The chapter screen of the chapter the player is at (the newest open one): the sand table (src/ui/table), its
 * purchases saved as they are made; the plain screen (src/ui/outer/outerScreens.ts) if the table cannot be drawn. */
function showChapter(store: Store, g: Progress, table: Balance, page?: InPage): void {
  const at = host();
  // The look's loading screen (look/game.html) waits for the world's first frame; the chapter screen loads no world,
  // so the table takes it away once it has drawn its own (the owner's "loading bar stuck at 0%", 2026-11-26).
  const c = CHAPTERS[chapterAt(g, OUTER, CHAPTERS)]!;
  let p = g;
  const model = () => chapterModel(p, OUTER, CHAPTERS, MISSIONS, chapterAt(p, OUTER, CHAPTERS), TREES);
  /** Every chapter's model (the map room shows them all), by the chapter's id. */
  const models = () => Object.fromEntries(CHAPTERS.map((q, k) => [q.id, chapterModel(p, OUTER, CHAPTERS, MISSIONS, k, TREES)]));
  const buy = (id: string, chapter: string = c.id) => {
    const k = Math.max(0, CHAPTERS.findIndex(q => q.id === chapter)), after = buyOffer(p, OUTER.roster, id);
    if (after === p) return null;
    p = after;
    saveProgress(store, p);
    return chapterModel(p, OUTER, CHAPTERS, MISSIONS, k, TREES);
  };
  /** Buys unit `asset`'s next upgrade on path `on`, or refits it (`refit`): the chapter's model after it, or null. */
  const buyTree = (asset: string, on: 'a' | 'b' | 'refit', chapter: string = c.id) => {
    const t = TREES.find(q => q.asset === asset);
    if (!t) return null;
    const k = Math.max(0, CHAPTERS.findIndex(q => q.id === chapter)), after = on === 'refit' ? refit(p, t) : buyNode(p, t, on);
    if (after === p) return null;
    p = after;
    saveProgress(store, p);
    return chapterModel(p, OUTER, CHAPTERS, MISSIONS, k, TREES);
  };
  // The world of the place last picked, kept while its place stays picked; another place's pick lets it go first (one
  // world alive besides the table: the laptop's memory).
  let world: World | null = null, screen: TableScreen | null = null;
  /** The table's rebuild behind the result screen, while it runs (TableScreen.prepare). */
  let preparing: Promise<void> | null = null;
  const worldFor = (id: string): World => {
    const place = placeOf(id);
    if (world && isSamePlace(world.place, place)) return world;
    world?.dispose();
    const made = world = (page?.prepareWorld ?? noWorld)(page!.gpu, place, new AbortController().signal, positionsOn(place, table, p)), from = performance.now();
    // The battle's road graph made behind the table with it (src/game/roadGraphs.ts), so the dive does not make it.
    const graphScope = new AbortController();
    void loadArea(place.area).then(a => prepareGraph(a.roads, frameSlicer(graphScope.signal))).catch(() => {});
    made.ready.catch(() => graphScope.abort());
    // Its place and how long it took, for the checks (tools/smokeOwner.mjs), once built.
    made.ready.then(() => { if (world === made) Object.assign(document.body.dataset, { world: `${place.area}/${place.patch}`, worldMs: String(Math.round(performance.now() - from)) }); }, () => {});
    return made;
  };
  /** Back on the table from mission `id`'s battle `run`, the result's screen `shown` taken away: the progress read
   * again, the table pulled out from the battle's last camera, and mission `next` started from it when one is given. */
  const back = (id: string, run: BattleRun, shown: HTMLElement | null, next?: string) => {
    const end = run.end();
    shown?.remove();
    p = loadProgress(store, OUTER.roster.start);
    showScreen({ is: 'chapter' });
    // (After the rebuild behind the result, if it is still running: opened half built, the table has no flags yet.)
    const opening = { from: end.camera, models: models(), focus: (chapterOf(next ?? id) ?? c).id, ...(next ? { next } : {}) }, wait = preparing;
    preparing = null;
    void (wait ?? Promise.resolve()).catch(() => {}).then(() => screen!.open(opening));
  };
  /** Mission `id` played on this page from the dive's hand-over `from`: the table freed once the battle has drawn. */
  const playHere = async (id: string, from: Handover) => {
    let run: BattleRun | null = null;
    const leave = (shown: HTMLElement | null, next?: string) => { if (run) back(id, run, shown, next); };
    run = await page!.run(() => playOf(store, p, id, table, {
      again: shown => leave(shown, id), next: (shown, n) => leave(shown, n), chapter: shown => leave(shown),
      // The table built again behind the result, in slices (src/ui/table/tableScreen.ts prepare): the way back only draws.
      shown: () => { p = loadProgress(store, OUTER.roster.start); preparing = screen?.prepare?.({ models: models(), focus: (chapterOf(id) ?? c).id }) ?? null; },
    })!, from, worldFor(id));
    await run.begun;
    // (After the cross-fade: the battle draws the table's last frame until then, and the table frees it.)
    await new Promise(r => setTimeout(r, FADE_S * 1000 + 100));
    screen!.dispose();
  };
  const controls = page ? {
    pick: (id: string) => void worldFor(id),
    isReady: (id: string) => worldFor(id).isReady(),
    world: (id: string) => (worldFor(id) as unknown as { view?: Promise<{ table?: unknown }> }).view?.then(v => v.table ?? null) ?? null,
    whenReady: (id: string) => worldFor(id).ready,
    progress: (id: string) => worldFor(id).progress(),
    play: (id: string, from: Handover) => void playHere(id, from).catch(e => console.error(e)),
    graphics: (r: Rung) => void world?.view?.then(v => v.graphics?.set(r)),
    buy, buyTree,
  } : { pick: () => {}, isReady: () => true, whenReady: () => Promise.resolve(), progress: () => 1, play: (id: string) => go(id), buy, buyTree };
  // The battle's stopwatch loaded first, behind the loading screen (kept for every battle: src/ui/stopwatch.ts), so the
  // first dive does not wait on it; loaded while the table idled, it held one of the table's frames about 170 ms.
  const watchFirst = page ? loadStopwatch(page.gpu.renderer).then(() => page.gpu, e => { console.error(e); return page.gpu; }) : pageGpu();
  watchFirst.then(gpu => tableScreen(at, CHAPTERS, MISSIONS, table, models(), c.id, controls, gpu)).then(t => {
    screen = t;
  }).catch(e => {
    console.error(e);
    document.getElementById('loading')?.remove();
    at.replaceChildren();
    const draw = (m: ChapterModel) => chapterScreen(at, m, go, id => { const m2 = buy(id); if (m2) draw(m2); });
    draw(model());
  });
  showScreen({ is: 'chapter' });
}

/** The chapter that holds mission `id`. */
const chapterOf = (id: string): Chapter | undefined => CHAPTERS.find(c => c.missions.includes(id));

/** Where mission `id` is played: its chapter's area and the patch drawn (a mission's own, `patch` in its file, where
 * its chapter's does not hold it: GAMEPLAY's BRIDGE). */
function placeOf(id: string): Place {
  const c = chapterOf(id)!, m = MISSIONS[id] as Mission & { patch?: string };
  return { area: c.area, patch: m.patch ?? c.patch };
}

/** Every position the missions on `place` hold (their posts built with its world, src/render/look/lookWorld.ts), each
 * once by its place, as the battle names them (the main one p0). */
function positionsOn(place: Place, table: Balance, g: Progress): PositionPose[] {
  const seen = new Set<string>(), out: PositionPose[] = [];
  for (const c of CHAPTERS) for (const id of c.missions) {
    if (!isSamePlace(placeOf(id), place)) continue;
    positionsOf(missionBalance(withTrees(table, TREES, g), MISSIONS[id]!, g.unlocked)).forEach((q, k) => {
      const key = `${q.x},${q.y}`;
      if (!seen.has(key)) { seen.add(key); out.push({ id: k ? q.id ?? `p${k}` : 'p0', x: q.x, y: q.y, radius: q.radius, hold: 1, inside: 0 }); }
    });
  }
  return out;
}

/** The result's and the pause menu's ways on from a battle: each given the result's screen when one is shown (null
 * from the pause menu). By default they load the page again (a `?mission` page). */
interface Onward {
  again(shown: HTMLElement | null): void; next(shown: HTMLElement | null, id: string): void; chapter(shown: HTMLElement | null): void;
  /** The result screen is up (the progress after it saved): the sand table's page builds the table again behind it. */
  shown?(): void;
}

/** The ways on of a `?mission` page: each loads the page again. */
const RELOAD: Onward = { again: () => location.reload(), next: (_, id) => go(id), chapter: () => go() };

/** Mission `id` laid over `table` (changed in place, so the game reads it) at progress `g`, as the page plays it, its
 * result's controls going on by `onward`; undefined when there is no such mission. */
function playOf(store: Store, g: Progress, id: string, table: Balance, onward: Onward = RELOAD): Play | undefined {
  const m0 = MISSIONS[id], c = chapterOf(id);
  if (!m0 || !c) return undefined;
  // (The checks' and pictures' ?swap=<type>: each wave's first T-72 that type (btr80, bmp2), as tools/missions.ts
  // --btr80 and --bmp2; until a mission sends them of its own. ?bmp2 the same as ?swap=bmp2.)
  const ask = new URLSearchParams(globalThis.location?.search ?? ''), swap = ask.get('swap') ?? (ask.has('bmp2') ? 'bmp2' : null);
  const m = swap
    ? { ...m0, waves: { ...m0.waves, list: m0.waves.list.map(w => { const k = w.mix.indexOf('t72'); return k < 0 ? w : { ...w, mix: w.mix.map((t, j) => (j === k ? swap : t)) }; }) } }
    : m0;
  // The unit trees the player has bought first, then the chapter's upgrades over them.
  Object.assign(table, missionBalance(withTrees(table, TREES, g), m, g.unlocked));
  showScreen({ is: 'mission', id: m.id });
  // The mission played, for the checks (tools/smokeOwner.mjs): from the table, the page's address does not name it.
  document.body.dataset.mission = m.id;
  return {
    seed: m.seed, mission: m, watch: s => watchMission(store, g, c, m, s, onward), place: placeOf(id), ...(m.look?.camera ? { camera: m.look.camera } : {}),
    ...(onward === RELOAD ? {} : { leave: { chapter: () => onward.chapter(null), again: () => onward.again(null) } }),
  };
}

/** The watch over mission `m`'s battle: its tally kept each step; at its outcome, the play recorded and saved and
 * the result screen shown, once; true from then on. Its stars as the HUD shows them, live (`stars`). */
function watchMission(store: Store, g: Progress, c: Chapter, m: Mission, s: Battle, onward: Onward) {
  const t = newTally(s);
  let isOver = false;
  /** The mission's waves beaten so far. */
  const beaten = () => s.beaten.filter(n => n < m.waves.list.length).length;
  return {
    stars(): StarView[] {
      const o = outcomeOf(s, m);
      return liveStars(m, t, beaten(), o ?? 'on');
    },
    afterStep(b: Balance): boolean {
      if (isOver) return true;
      watch(t, s, b);
      const o = outcomeOf(s, m);
      if (!o) return false;
      isOver = true;
      const won = o === 'won', stars = starsEarned(OUTER, won, m.stars.map(q => isMet(t, q)));
      const played = { won, stars, kills: s.earned.reduce((a, e) => a + e.amount, 0), unspent: s.money, time: s.time, beaten: beaten() };
      const after = recordPlay(g, OUTER, c, m.id, played, m.pay);
      saveProgress(store, after);
      const r = resultModel(OUTER, c, m, t, played, g, after);
      // The result once the HUD has left (src/ui/feedback.ts): it came over the plates still leaving, two layers at once.
      setTimeout(() => {
        showScreen({ is: 'result', id: m.id, won, stars: r.stars });
        const shown = host();
        resultScreen(shown, r, () => onward.again(shown), r.next ? () => onward.next(shown, r.next!) : undefined, () => onward.chapter(shown));
        onward.shown?.();
      }, HUD_LEAVE_MS);
      return true;
    },
  };
}

/** What the page plays, from its address: a mission laid over `table` (changed in place, so the game reads it), the
 * endless battle, or the chapter screen shown, its battles then played on this page by `page` where it is given
 * (undefined: nothing to play now). */
export function beginPlay(table: Balance, page?: InPage): Play | undefined {
  const id = new URLSearchParams(location.search).get('mission');
  if (id === 'free') return { seed: 1985 };
  const store = storeOf(), g = loadProgress(store, OUTER.roster.start);
  const play = id ? playOf(store, g, id, table) : undefined;
  if (!play) showChapter(store, g, table, page);
  return play;
}
