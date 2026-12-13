/**
 * QUIT GAME and the desktop build (in the strike video game; the owner, 2026-12-13: "quit will work in the desktop
 * version"). There is no desktop wrapper in the repo yet: an Electron test build round this same page comes later
 * (docs/STRIKE-GAME-PLAN.md). This is the one place the page and that wrapper meet. **The desktop wrapper overrides
 * these** (in its preload, before the page's scripts run):
 *
 * - `window.__strikeQuit = () => …` — what QUIT GAME calls: ask the main process to close the app. Its presence alone
 *   puts QUIT GAME on the ESC menu.
 * - or `window.__strikeDesktop = true` — the desktop flag, with no hook: QUIT GAME is shown and calls `window.close()`.
 *
 * With neither (the browser build today), QUIT GAME stays off the list: a page cannot close the browser's window.
 *
 * @module
 */

/** What the desktop wrapper sets on the page's window (above). */
interface DesktopWindow { __strikeQuit?: () => void; __strikeDesktop?: boolean }

/** QUIT GAME's action in the desktop build (the wrapper's hook, else `window.close()` where only its flag is set), or
 * null in the browser's (no QUIT GAME). */
export function desktopQuit(): (() => void) | null {
  const w = window as Window & DesktopWindow;
  if (typeof w.__strikeQuit === 'function') return () => w.__strikeQuit!();
  return w.__strikeDesktop === true ? () => window.close() : null;
}
