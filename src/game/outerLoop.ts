/**
 * The outer loop on the page (a video game; OL7, bare): what the page plays, chosen by its address. `?mission=<id>`
 * plays that mission (its file laid over the table, the types the player has unlocked in the shop) and ends it on its
 * outcome with the result screen; `?mission=free` plays today's endless battle (the tests' and the screenshots'); no
 * mission shows the chapter screen (the sand table, src/ui/table). Each screen's control loads the page again with the mission it names, so every
 * mission starts from a fresh page. The progress is saved after every result (src/game/save.ts). Each screen shown is
 * told to its followers (src/game/outerModel.ts `onScreen`: the sound's hook).
 *
 * @module
 */
import { CHAPTERS, MISSIONS, OUTER } from '../missions';
import type { Balance, Battle } from '../rules/battle';
import type { Chapter } from '../rules/chapter';
import { missionBalance, outcomeOf, type Mission } from '../rules/mission';
import { chapterAt, buyOffer, recordPlay, type Progress } from '../rules/progress';
import { newTally, watch } from '../rules/tally';
import { isMet } from '../rules/stars';
import { starsEarned } from '../rules/chapter';
import { chapterScreen, resultScreen } from '../ui/outer/outerScreens';
import { chapterModel, resultModel, showScreen, type ChapterModel } from './outerModel';
import { tableScreen } from '../ui/table/tableScreen';
import { pageGpu } from './gpu';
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
}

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
function showChapter(store: Store, g: Progress, table: Balance): void {
  const at = host();
  // The look's loading screen (look/game.html) waits for the world's first frame; the chapter screen loads no world,
  // so the table takes it away once it has drawn its own (the owner's "loading bar stuck at 0%", 2026-11-26).
  const c = CHAPTERS[chapterAt(g, OUTER, CHAPTERS)]!;
  let p = g;
  const model = () => chapterModel(p, OUTER, CHAPTERS, MISSIONS, chapterAt(p, OUTER, CHAPTERS));
  /** Every chapter's model (the map room shows them all), by the chapter's id. */
  const models = () => Object.fromEntries(CHAPTERS.map((q, k) => [q.id, chapterModel(p, OUTER, CHAPTERS, MISSIONS, k)]));
  const buy = (id: string, chapter: string = c.id) => {
    const k = Math.max(0, CHAPTERS.findIndex(q => q.id === chapter)), after = buyOffer(p, CHAPTERS[k]!, id);
    if (after === p) return null;
    p = after;
    saveProgress(store, p);
    return chapterModel(p, OUTER, CHAPTERS, MISSIONS, k);
  };
  // (Until the battle starts on this page, src/game/stage.ts's plan step D: every world counts as ready, and the start
  // still loads the mission's page. `?slowworld=<s>` makes each pick's world take s seconds, for the start lamp's
  // pictures.)
  const slow = Number(new URLSearchParams(location.search).get('slowworld') ?? 0) * 1000, readyAt = new Map<string, number>();
  const controls = {
    pick: (id: string) => { if (!readyAt.has(id)) readyAt.set(id, performance.now() + slow); },
    isReady: (id: string) => performance.now() >= (readyAt.get(id) ?? 0),
    whenReady: (id: string) => new Promise<void>(r => setTimeout(r, Math.max(0, (readyAt.get(id) ?? 0) - performance.now()))),
    play: (id: string) => go(id), buy,
  };
  pageGpu().then(gpu => tableScreen(at, CHAPTERS, MISSIONS, table, models(), c.id, controls, gpu)).catch(e => {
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

/** The watch over mission `m`'s battle: its tally kept each step; at its outcome, the play recorded and saved and
 * the result screen shown, once; true from then on. Its stars as the HUD shows them, live (`stars`). */
function watchMission(store: Store, g: Progress, c: Chapter, m: Mission, s: Battle) {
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
      showScreen({ is: 'result', id: m.id, won, stars: r.stars });
      resultScreen(host(), r, () => go(m.id), r.next ? () => go(r.next!) : undefined, () => go());
      return true;
    },
  };
}

/** What the page plays, from its address: a mission laid over `table` (changed in place, so the game reads it), the
 * endless battle, or the chapter screen shown (undefined: nothing to play). */
export function beginPlay(table: Balance): Play | undefined {
  const id = new URLSearchParams(location.search).get('mission');
  if (id === 'free') return { seed: 1985 };
  const store = storeOf(), g = loadProgress(store, CHAPTERS[0]?.start ?? []);
  const m = id ? MISSIONS[id] : undefined, c = id ? chapterOf(id) : undefined;
  if (!m || !c) { showChapter(store, g, table); return undefined; }
  Object.assign(table, missionBalance(table, m, g.unlocked, c.offers));
  showScreen({ is: 'mission', id: m.id });
  // (A mission's own patch, `patch` in its file, where its chapter's does not hold it: GAMEPLAY's BRIDGE.)
  const place = { area: c.area, patch: (m as { patch?: string }).patch ?? c.patch };
  return { seed: m.seed, mission: m, watch: s => watchMission(store, g, c, m, s), place, ...(m.look?.camera ? { camera: m.look.camera } : {}) };
}
