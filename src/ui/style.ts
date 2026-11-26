/**
 * The HUD's styles (a video game's interface): the whole look of the HUD and of the screens between missions is one
 * named style, a sheet of its own in src/ui/styles (the tokens it sets and, where its shapes differ, its own rules, all
 * under `:root[data-style="<name>"]`). The first, "kit", is every token's first value, so another style sets only what
 * it changes. The style in use is the page's `?style=<name>` (then remembered in this browser), else the one
 * remembered, else the first; it is the root element's `data-style`, and F4 goes to the next one in play, at once.
 *
 * @module
 */
import glass from './styles/glass.css?inline';
import kit from './styles/kit.css?inline';

/** Each style's sheet, by its name: the first is the one every token starts from. ("console" has the marks over the
 * scene so far, src/ui/marks.ts; its HUD sheet is to come, and until then its HUD is the kit's.) */
export const STYLES: Readonly<Record<string, string>> = { kit, glass, console: '' };

/** Where the style chosen is kept in this browser. */
const KEPT = 'strike.style';

/** The style to use: the address's `?style=` if it names one of `names`, else the one `kept` if it does, else the
 * first. */
export function styleFrom(search: string, kept: string | null, names: readonly string[] = Object.keys(STYLES)): string {
  const asked = new URLSearchParams(search).get('style');
  return [asked, kept].find((n): n is string => !!n && names.includes(n)) ?? names[0]!;
}

/** The style after `now` in `names`, round to the first. */
export function nextStyle(now: string, names: readonly string[] = Object.keys(STYLES)): string {
  return names[(names.indexOf(now) + 1) % names.length]!;
}

/** The style in use. */
export const styleNow = (): string => document.documentElement.dataset.style ?? Object.keys(STYLES)[0]!;

/** Puts style `name` in use and remembers it in this browser. */
export function setStyle(name: string): void {
  document.documentElement.dataset.style = name;
  try { localStorage.setItem(KEPT, name); } catch { /* not kept in this browser */ }
}

/** Puts the styles' sheets in the page and the style to use on the root (once), and listens for F4. */
export function useStyles(): void {
  if (document.getElementById('kit-style-kit')) return;
  for (const [name, sheet] of Object.entries(STYLES)) document.head.appendChild(Object.assign(document.createElement('style'), { id: `kit-style-${name}`, textContent: sheet }));
  let kept: string | null = null;
  try { kept = localStorage.getItem(KEPT); } catch { /* none kept */ }
  setStyle(styleFrom(location.search, kept));
  window.addEventListener('keydown', e => { if (e.code === 'F4' && !e.altKey) { e.preventDefault(); setStyle(nextStyle(styleNow())); } });
}
