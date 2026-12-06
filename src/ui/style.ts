/**
 * The HUD's styles (a video game's interface): the whole look of the HUD and of the screens between missions is one
 * named style, sheets of its own in src/ui/styles (the tokens it sets and, where its shapes differ, its own rules, all
 * under `:root[data-style="<name>"]`). The first, "kit", is every token's first value, so another style sets only what
 * it changes. The style in use is the page's `?style=<name>`, else the one the player chose before in this browser
 * (by the address or F4; a style the game merely started in is not remembered), else {@link DEFAULT_STYLE}; it is the
 * root element's `data-style`, and F4 goes to the next one in play, at once.
 *
 * @module
 */
import type { KeyListener } from './keymap';

/** Every sheet in src/ui/styles, by its file's name. */
const SHEETS = import.meta.glob<string>('./styles/*.css', { query: '?inline', import: 'default', eager: true });

/** Each style's sheet, by its name: a style is the sheets named after it (`<name>.css` and any `<name>.<part>.css`, one
 * a part of the interface, so two people can work on one style), in the files' order. The first is "kit", the one every
 * token starts from. */
export const STYLES: Readonly<Record<string, string>> = (() => {
  const styles: Record<string, string> = { kit: '' };
  for (const path of Object.keys(SHEETS).sort()) { const name = path.replace(/^.*\//, '').split('.')[0]!; styles[name] = `${styles[name] ?? ''}${SHEETS[path]}\n`; }
  return styles;
})();

/** The style a new player gets: the 1985 command post (the owner's comparison of five styles, 2026-11-26). */
export const DEFAULT_STYLE = 'console';

/** Where the style the player chose is kept in this browser (not `strike.style`, which also held styles nobody
 * chose, so every browser that had opened the game would stay on the old default). look/game.html reads it too. */
const KEPT = 'strike.look';

/** The style to use: the address's `?style=` if it names one of `names`, else the one `kept` if it does, else the
 * default (the first, if the default is not among them). */
export function styleFrom(search: string, kept: string | null, names: readonly string[] = Object.keys(STYLES)): string {
  const asked = new URLSearchParams(search).get('style');
  return [asked, kept].find((n): n is string => !!n && names.includes(n)) ?? (names.includes(DEFAULT_STYLE) ? DEFAULT_STYLE : names[0]!);
}

/** The style after `now` in `names`, round to the first. */
export function nextStyle(now: string, names: readonly string[] = Object.keys(STYLES)): string {
  return names[(names.indexOf(now) + 1) % names.length]!;
}

/** The style in use. */
export const styleNow = (): string => document.documentElement.dataset.style ?? DEFAULT_STYLE;

/** Puts style `name` in use; `isChosen` (the player asked for it) remembers it in this browser. */
function setStyle(name: string, isChosen = true): void {
  document.documentElement.dataset.style = name;
  if (!isChosen) return;
  try { localStorage.setItem(KEPT, name); } catch { /* not kept in this browser */ }
}

/** The styles' key: F4 steps to the next style (`next`); never with Alt (Alt+F4 closes the window). */
export function styleKeys(next: () => void): KeyListener {
  return { down: e => { if (e.code === 'F4' && !e.altKey) { e.preventDefault(); next(); } } };
}

/** Puts the styles' sheets in the page and the style to use on the root (once), and listens for F4. */
export function useStyles(): void {
  if (document.getElementById('kit-style-kit')) return;
  for (const [name, sheet] of Object.entries(STYLES)) document.head.appendChild(Object.assign(document.createElement('style'), { id: `kit-style-${name}`, textContent: sheet }));
  let kept: string | null = null;
  try { kept = localStorage.getItem(KEPT); } catch { /* none kept */ }
  const style = styleFrom(location.search, kept);
  setStyle(style, new URLSearchParams(location.search).get('style') === style);
  const keys = styleKeys(() => setStyle(nextStyle(styleNow())));
  window.addEventListener('keydown', e => keys.down!(e));
}
