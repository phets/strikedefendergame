/**
 * The video game's pictograms (src/ui/glyphs/*.svg, the kit's: a 24-unit grid, drawn in the colour of the text), loaded
 * in one place by their file names. A new pictogram is one new file in `glyphs/`; nothing else lists them.
 *
 * Asking for a name with no file throws, at the asking module's load for the panels that take theirs at the top: a
 * pictogram taken away stops the page (and the smoke check) instead of leaving a control blank, as the named imports
 * did before.
 *
 * @module
 */

/** Every pictogram's file as written (its whole `<svg>`), by its file name without `.svg`. */
const FILES: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(import.meta.glob<string>('./glyphs/*.svg', { query: '?raw', import: 'default', eager: true }))
  .map(([path, text]) => [path.replace(/^.*\/|\.svg$/g, ''), text]));

/** The pictogram `name`'s file as written, its whole `<svg>` (to put in the page as it is). Throws if there is none. */
export function glyphFile(name: string): string {
  const text = FILES[name];
  if (text === undefined) throw new Error(`No pictogram src/ui/glyphs/${name}.svg`);
  return text;
}

/** The pictogram `name`'s drawing alone, its `<svg>` wrapper taken off (for a page that wraps it in its own). Throws if
 * there is none. */
export const glyphBody = (name: string): string => glyphFile(name).replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '');
