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
import type { Balance } from '../rules/spec';
import type { Battle } from '../rules/state';
import type { Chapter } from '../rules/chapter';
import { missionBalance, outcomeOf, type Mission } from '../rules/mission';
import { newProgress, recordPlay, type Progress } from '../rules/progress';
import { withTrees } from '../rules/trees';
import { newTally, watch } from '../rules/tally';
import { isMet } from '../rules/stars';
import { starsEarned } from '../rules/chapter';
import { chapterScreen } from '../ui/outer/outerScreens';
import { resultModel, showScreen, type ChapterModel } from './outerModel';
import { createTableScreen } from '../ui/table/tableScreen';
import { loadStopwatch } from '../ui/stopwatch';
import { HUD_LEAVE_MS } from '../ui/feedback';
import { pageGpu, type Gpu } from './gpu';
import { type BattleRun, type Handover, type PrepareWorld, type World } from './stage';
import { loadProgress, saveProgress, type Store } from './save';
import { skipOpeningOnce } from '../ui/table/tableOpening';
import type { OpeningCamera } from './opening';
import { liveStars, type StarView } from './starView';
import { pageFlags } from './pageFlags';
import { chapterOf, isTrial, placeOf } from './places';
import { createTableControls } from './tableControls';
import { showResultBoard } from '../ui/board/boardPanels';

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
type RunBattle = (lay: () => Play, from: Handover, world: World) => Promise<BattleRun>;

/** What the sand table's page plays its battles with: the page's gpu, its sound (the ESC menu's volume and mute on the
 * map), how a place's world is prepared (Rendering's, src/render/look; a world with nothing to build until it is
 * given), how a battle is run (src/game/app.ts). */
export interface InPage { gpu: Gpu; sound?: SoundControls; prepareWorld?: PrepareWorld; run: RunBattle }

/** The sound's volume and mute as the ESC menu sets them (src/audio/audio.ts keeps them in this browser). */
interface SoundControls { readonly volume: number; setVolume(v: number): void; readonly isMuted: boolean; setMuted(m: boolean): void }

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

/** RESET PROGRESS (the owner, 2026-12-13: "RESET PROGRESS... Requires confirmation"): the campaign's progress, its stars
 * and money cleared (a new game's progress saved; the settings are kept elsewhere and kept), then the chapter screen,
 * the case open at once (no opening). */
export function resetProgress(): void {
  saveProgress(storeOf(), newProgress(OUTER.roster.start));
  skipOpeningOnce();
  go();
}

/** A screen's host over the whole page. */
const host = () => document.body.appendChild(document.createElement('div'));

/** The chapter screen of the chapter the player is at (the newest open one): the sand table (src/ui/table), its
 * purchases saved as they are made; the plain screen (src/ui/outer/outerScreens.ts) if the table cannot be drawn. */
function showChapter(store: Store, g: Progress, table: Balance, page?: InPage): void {
  const at = host();
  // The look's loading screen (look/game.html) waits for the world's first frame; the chapter screen loads no world,
  // so the table takes it away once it has drawn its own (else the loading bar stays at 0 %).
  // (The case chooser holds Point Alpha's chapter, the first: the other chapters are not reachable in this build, the
  // owner's order of 2026-12-11. Its purchases and results are the first chapter's.)
  const c = CHAPTERS[0]!;
  // The table's controls (src/game/tableControls.ts): its purchases, the worlds behind it, its battles on this page.
  const t = createTableControls({ store, progress: g, table, ...(page ? { page } : {}), chapter: c, play: (q, id, onward) => playOf(store, q, id, table, onward), go, reset: resetProgress });
  // The battle's stopwatch loaded first, behind the loading screen (kept for every battle: src/ui/stopwatch.ts), so the
  // first dive does not wait on it; loaded while the table idles, it holds one of the table's frames about 170 ms.
  const watchFirst = page ? loadStopwatch(page.gpu.renderer).then(() => page.gpu, e => { console.error(e); return page.gpu; }) : pageGpu();
  watchFirst.then(gpu => createTableScreen(at, CHAPTERS, MISSIONS, table, t.models(), c.id, t.controls, gpu)).then(screen => {
    t.state.screen = screen;
  }).catch(e => {
    console.error(e);
    document.getElementById('loading')?.remove();
    // (The loading splash's picture too: no table to hand it on to, src/ui/table/splash.ts.)
    document.getElementById('splash')?.remove();
    at.replaceChildren();
    const draw = (m: ChapterModel) => chapterScreen(at, m, go, id => { const m2 = t.buy(id); if (m2) draw(m2); });
    draw(t.model());
  });
  showScreen({ is: 'chapter' });
}

/** The result's and the pause menu's ways on from a battle: each given the result's screen when one is shown (null
 * from the pause menu). By default they load the page again (a `?mission` page). */
export interface Onward {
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
  const swap = pageFlags().swap;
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
      // (A trial chapter's mission, off the sand table: played, never recorded or saved.)
      const after = isTrial(c) ? g : recordPlay(g, OUTER, c, m.id, played, m.pay);
      if (after !== g) saveProgress(store, after);
      const r = resultModel(OUTER, c, m, t, played, g, after);
      // The result once the HUD has left (src/ui/feedback.ts): it came over the plates still leaving, two layers at once.
      setTimeout(() => {
        showScreen({ is: 'result', id: m.id, won, stars: r.stars });
        const shown = host(), next = r.next ? () => onward.next(shown, r.next!) : undefined;
        // (The result a slide on the screen on the wall behind the table, the camera rising to it: src/ui/board.)
        if (!showResultBoard(r, () => onward.again(shown), next, () => onward.chapter(shown))) console.error('the result has no screen to be shown on');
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
  const id = pageFlags().mission;
  if (id === 'free') return { seed: 1985 };
  const store = storeOf(), g = loadProgress(store, OUTER.roster.start);
  const play = id ? playOf(store, g, id, table) : undefined;
  if (!play) showChapter(store, g, table, page);
  return play;
}
