/**
 * The olive screen (in the strike video game; the owner, 2026-12-11: "a flat military olive green screen with POINT
 * ALPHA 1985 written in military font, small, in the middle of the screen"; 2026-12-17: the only loading screen, the
 * old green LED meter gone everywhere): `#splash` in index.html and look/game.html, painted from the page's first paint
 * (the two pages' blocks are the same, tests/oliveScreen.test.ts). Here its behaviour, the same on every path: its thin
 * line, faded in once the load has taken BAR_AFTER_S, filled to the load's true share; its fade.
 *
 * - The sand table's page: the line follows the opening's load (src/game/startup.ts `openingShare`); the screen fades
 *   over the opening's first frame (src/ui/table/tableScreen.ts), which hands on to the loading sheet.
 * - A battle's page (`?mission`, the try-out link, a mission's AGAIN): the line follows the battle's load, the one-file
 *   build's payload and the look's stages (`stageShare`); the screen fades once the battle's first frame is drawn.
 *
 * @module
 */

/** How long the olive screen takes to fade, s; how long the loading takes before its line fades in, s (the owner,
 * 2026-12-11: "If it takes more than 5s add a small simple loading bar"). */
const OLIVE_FADE_S = 0.6, BAR_AFTER_S = 5;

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

/** The olive screen's line (`#splash i`), from BAR_AFTER_S after the page's start filled to `shareOf()`, each frame
 * until the screen goes; `onFrame` (optional) called each frame too. */
export function runOliveBar(shareOf: () => number, onFrame?: () => void): void {
  const olive = document.getElementById('splash'), bar = olive?.querySelector<HTMLElement>('i');
  if (!olive || !bar) return;
  const tick = () => {
    if (!olive.isConnected) return;
    if (performance.now() / 1000 > BAR_AFTER_S) bar.style.opacity = '1';
    bar.style.setProperty('--done', `${Math.min(1, Math.max(0, shareOf()))}`);
    onFrame?.();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** The olive screen faded off what is drawn under it, then taken away. */
export function fadeOlive(): void {
  const olive = document.getElementById('splash');
  if (!olive || olive.dataset.fading) return;
  olive.dataset.fading = '1';
  olive.style.transition = `opacity ${OLIVE_FADE_S}s linear`;
  requestAnimationFrame(() => { olive.style.opacity = '0'; });
  setTimeout(() => olive.remove(), OLIVE_FADE_S * 1000 + 50);
}

/** A battle's page: the line following the battle's load, the screen faded once its first frame is drawn. */
export function followBattleLoad(): void {
  let share = 0;
  runOliveBar(() => share, () => {
    const reached = reachedHere();
    // (Eased towards the furthest stage, so the line moves rather than jumps.)
    share += (Math.max(share, stageShare(reached)) - share) * 0.25;
    if ('firstFrame' in reached) fadeOlive();
  });
}
