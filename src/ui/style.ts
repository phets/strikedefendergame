/**
 * The HUD's styles (a video game's interface): the whole look of the HUD and of the screens between missions is one
 * named style, one file of its own in src/ui/styles (`<name>.ts`, a {@link StyleDef}: its sheets, the tokens it sets
 * and, where its shapes differ, its own rules, all under `:root[data-style="<name>"]`; its marks; its plates). The first, "kit", is every token's first value, so another style sets only what
 * it changes. The style in use is the page's `?style=<name>`, else the one the player chose before in this browser
 * (by the address or F4; a style the game merely started in is not remembered), else {@link DEFAULT_STYLE}; it is the
 * root element's `data-style`, and F4 goes to the next one in play, at once.
 *
 * @module
 */
import { bindKeys, type KeyListener } from './keymap';
import type { MarkStyle } from './marks';

/** One style of the HUD, all of it in one file of src/ui/styles (`<name>.ts`, exporting it as `style`): a new style is
 * one new file there. */
export interface StyleDef {
  /** Its name: the address's `?style=`, the root element's `data-style`. */
  readonly id: string;
  /** Its sheet: the tokens it sets and its own rules, all under `:root[data-style="<id>"]`. */
  readonly sheet: string;
  /** Its sheet for the screens between missions, put in the page with those screens (src/ui/outer/outerScreens.ts). */
  readonly outerSheet?: string;
  /** Its marks' values (src/ui/marks.ts). */
  readonly marks: MarkStyle;
  /** Its plates, each the token `--<id>-plate-<name>` once loaded (src/ui/kit.ts): the picture's URL by its name. */
  readonly plates?: Readonly<Record<string, string>>;
  /** Declarations set with its plates, once they are loaded. */
  readonly withPlates?: string;
}

/** The first style, the one every token starts from. */
const FIRST = 'kit';

/** Every style, the first ("kit") first, the others by name. */
export const STYLE_DEFS: readonly StyleDef[] = Object.values(import.meta.glob<StyleDef>('./styles/*.ts', { import: 'style', eager: true }))
  .sort((a, b) => (a.id === FIRST) !== (b.id === FIRST) ? (a.id === FIRST ? -1 : 1) : a.id < b.id ? -1 : 1);

/** Each style's sheet, by its name, the first ("kit") first. */
export const STYLES: Readonly<Record<string, string>> = Object.fromEntries(STYLE_DEFS.map(d => [d.id, `${d.sheet}
`]));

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
export function installStyles(): void {
  if (document.getElementById('kit-style-kit')) return;
  for (const [name, sheet] of Object.entries(STYLES)) document.head.appendChild(Object.assign(document.createElement('style'), { id: `kit-style-${name}`, textContent: sheet }));
  let kept: string | null = null;
  try { kept = localStorage.getItem(KEPT); } catch { /* none kept */ }
  const style = styleFrom(location.search, kept);
  setStyle(style, new URLSearchParams(location.search).get('style') === style);
  bindKeys('style', styleKeys(() => setStyle(nextStyle(styleNow()))));
}
