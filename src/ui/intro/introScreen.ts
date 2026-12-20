/**
 * The intro on the page (in the strike video game; the owner, 2026-12-20: the 80s FEZ GAMES ident, then Title 1,
 * POINT ALPHA 1985 slammed on; its last frame the loading screen): `#splash` in index.html and look/game.html, its
 * look in the page's own style block (painted at the first paint), its two animations built here at the page's start
 * (introBoot.ts, before the game's scripts are in). A click skips the animation playing (introTimeline.ts). Nothing
 * heavy is built while they play: the game waits for `whenIntroHeld`, the title's animations finished (naturally or
 * by a skip) and their last frame painted, an event, never a time. Held, the title's
 * speed-stripe bar shows the load's true share, never going back (`followLoad`); once the game is ready the title is
 * faded off the room drawn under it (`fadeIntro`).
 *
 * - The main screen's page: both animations, then the held title over the room's and the world's load.
 * - A battle's page (`?mission`, the try-out link), a check's (`?opening=off`, `?table`), a page loaded again after
 *   RESET PROGRESS: the held title from the start, its bar following that load (`followBattleLoad` on a battle's).
 * - `?splash` or no WebGPU: no intro (the page's own script takes it away).
 *
 * @module
 */
import { buildIdent, buildTitle, playerInto } from './introScenes';
import { driveIntro, HELD_AT_S, IDENT_S, shownShare } from './introTimeline';
import { grainOver } from './eightiesKit';

/** Where a page loaded again after RESET PROGRESS is told to open on the room at once, once (this tab's session; read
 * and forgotten by src/ui/table/tableOpening.ts). */
export const SKIP_OPENING_KEY = 'strikedefender.skipOpening';

/** How long the held title takes to fade off the room, ms. */
const FADE_MS = 900;

/** The intro running on this page (null: none, or gone). */
let run: { root: HTMLElement; all: Animation[]; shareOf: () => number; showShare: (share: number) => void; stage: SVGSVGElement } | null = null;

/** The title held: its last frame painted (driveIntro's one event, introTimeline.ts), once a page. */
let tellHeld: () => void = () => {};
const held = new Promise<void>(resolve => { tellHeld = resolve; });

/** Whether the page asks for the loading screen only (the held title from the start): a battle's page, a check's, a
 * page loaded again after a reset. */
export function startsHeld(query: URLSearchParams, isSkipAsked: boolean): boolean {
  return isSkipAsked || query.has('mission') || query.get('opening') === 'off' || query.has('table');
}

/** Whether a reset asked this tab's next page to open at once (looked at, not forgotten). */
function isSkipAsked(): boolean {
  try { return sessionStorage.getItem(SKIP_OPENING_KEY) === '1'; } catch { return false; }
}

/** Every animation of `all` put at time `t` on the scenes' clock, s (a place, never a gate). */
function seek(all: readonly Animation[], t: number): void {
  for (const a of all) a.currentTime = t * 1000;
}

/** The class of the intro while its pictures are first drawn, all but invisibly (its rule: WARM_RULE). */
const WARMING = 'intro-warming';

/** The moments drawn once before the intro plays (its clock's, s): the ident's slam and fez, its lens star, the title
 * whole. The browser builds the GPU programs for the logos' masks, gradients and glow the first time each is drawn
 * (a cold browser held the ident's slam 0.6 s); drawn here under a black screen, the first frame takes that, not
 * the animation. */
const WARM_AT_S = [1.3, 2.2, HELD_AT_S] as const;

/** The intro's layers all but invisible over the black screen while warming (an !important rule beats the
 * animations' own opacity). */
const WARM_RULE = `#splash.${WARMING} > * { opacity: 0.004 !important; }`;

/** Two frames drawn. */
const twoFrames = () => new Promise<void>(resolve => { requestAnimationFrame(() => { requestAnimationFrame(() => resolve()); }); });

/** The intro's animations warmed (WARM_AT_S, each drawn under the black, paused: none finishes), then played from 0. */
async function warmThenPlay(root: HTMLElement, all: readonly Animation[]): Promise<void> {
  const rule = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: WARM_RULE }));
  root.classList.add(WARMING);
  for (const a of all) a.pause();
  for (const t of WARM_AT_S) { seek(all, t); await twoFrames(); }
  seek(all, 0);
  root.classList.remove(WARMING);
  rule.remove();
  for (const a of all) a.play();
}

/** The intro started on the page's `#splash` (once; nothing where the page took it away). */
export function bootIntro(): void {
  const root = document.getElementById('splash');
  if (!root || run) return;
  const isHeld = startsHeld(new URLSearchParams(location.search), isSkipAsked());
  const ident: Animation[] = [], title: Animation[] = [];
  if (!isHeld) buildIdent(root, playerInto(ident));
  const scene = buildTitle(root, playerInto(title)), loops = [grainOver(root)], all = [...ident, ...title, ...loops];
  const share = shownShare();
  run = { root, all, shareOf: () => 0, showShare: scene.bar.show, stage: scene.stage };
  // (The drive starts once the animations play: their `finished` promises are the ones of the play, not the warm-up's.)
  const begun = isHeld ? Promise.resolve() : warmThenPlay(root, all);
  void begun.then(() => {
    const drive = driveIntro({ ident, title, loops }, twoFrames, to => { seek(to === 'title' ? [...title, ...loops] : loops, to === 'title' ? IDENT_S : HELD_AT_S); });
    root.addEventListener('pointerdown', () => { if (!root.dataset.fading) drive.skip(); });
    // (A page that starts on the held title: the title finished at once, down the same path.)
    if (isHeld) drive.skip();
    void drive.whenHeld().then(() => {
      // (The bar shown with the hold, as the load starts: never while the title moves.)
      scene.bar.g.style.opacity = '1';
      tellHeld();
      const tick = () => {
        if (!run || run.root !== root) return;
        run.showShare(share(run.shareOf()));
        requestAnimationFrame(tick);
      };
      tick();
    });
  });
}

/** Whether the intro is on the page (playing or held). */
export function isIntroShown(): boolean {
  return !!run?.root.isConnected;
}

/** Settles once the title is held (at once with no intro): the game's heavy load starts only then. */
export function whenIntroHeld(): Promise<void> {
  return run?.root.isConnected ? held : Promise.resolve();
}

/** The held title's bar following `shareOf` (0 to 1, the load's true share; shown never going back). */
export function followLoad(shareOf: () => number): void {
  if (run) run.shareOf = shareOf;
}

/** The held title faded off what is drawn under it (the bar shown full first; the fade starts 120 ms on, so what is
 * under it has drawn), then taken away. Marked fading at once (`data-fading`), the checks' sign that it is going. */
export function fadeIntro(): void {
  const root = run?.root ?? document.getElementById('splash');
  if (!root || root.dataset.fading) return;
  root.dataset.fading = '1';
  root.style.pointerEvents = 'none';
  if (run) { run.showShare(1); run.stage.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }], { duration: FADE_MS, easing: 'ease-in', fill: 'forwards' }); }
  const fade = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, delay: 120, easing: 'ease-in', fill: 'forwards' });
  void fade.finished.then(dropIntro, dropIntro);
}

/** The intro taken away at once (the game could not start, or its fade is done). */
export function dropIntro(): void {
  const root = run?.root ?? document.getElementById('splash');
  for (const a of run?.all ?? []) a.cancel();
  root?.remove();
  run = null;
}

/** Each stage of a battle page's load, its share of the way to the battle's first frame (tools/look/firstFrame.mjs,
 * 2026-11-26): the one-file build's payload read, then the look's stages (src/render/look/lookView.ts). */
const STAGE_AT: Readonly<Record<string, number>> = { payload: 0.08, ground: 0.12, trees: 0.35, far: 0.38, houses: 0.53, scene: 0.55, units: 0.56, aircraft: 0.56, view: 0.57, warm: 0.63, firstDraw: 0.64, firstFrame: 1 };

/** The stages a page has reached, by name: the one-file build's (`window.__loading`) and the look's. */
type Reached = Readonly<Record<string, unknown>>;

/** The share of a battle page's load done, 0 to 1, from the stages `reached`: the furthest one's. */
export function stageShare(reached: Reached): number {
  return Math.max(0, ...Object.keys(reached).map(k => STAGE_AT[k] ?? 0));
}

/** The stages this page has reached. */
function reachedHere(): Reached {
  const w = window as unknown as { __loading?: Reached; __look?: { stages?: Reached } };
  return { ...(w.__loading ?? {}), ...(w.__look?.stages ?? {}) };
}

/** A battle's page: the held title's bar following the battle's load (the title faded once its first frame is drawn,
 * src/game/battleLoop.ts). */
export function followBattleLoad(): void {
  followLoad(() => stageShare(reachedHere()));
}
