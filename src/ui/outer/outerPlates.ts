/**
 * The pictures and the face of the screens between missions (a video game), put in the page so that a style can
 * change them: the screens' own plates (src/ui/plates) as the variables of a sheet of their own (`.loop.kit { --loop-map:
 * url(...) }`), which a style's sheet overrides like any token (src/ui/styles), and the numerals' face on its own
 * ("Loop Digits": the kit's display mono, src/ui/fonts), for a style that writes names in another face. Each file is
 * loaded as the page can: a data URL as it is; a file the page's own fetch answers (the look's one-file build keeps
 * its files inside the page, tools/lookGame.mjs) fetched once and handed on as a blob's URL.
 *
 * @module
 */
import digits from '../fonts/kit-digits.ttf?url';
import map from '../plates/loop-plate-map.webp?inline';
import paper from '../plates/loop-plate-paper.webp?inline';
import pinBlue from '../plates/loop-plate-pin-blue.webp?inline';
import pinCerise from '../plates/loop-plate-pin-cerise.webp?inline';
import pinGrey from '../plates/loop-plate-pin-grey.webp?inline';
import starEmpty from '../plates/loop-plate-star-empty.webp?inline';
import star from '../plates/loop-plate-star-stamped.webp?inline';
import table from '../plates/loop-plate-table.webp?inline';

/** The screens' own plates (the metal, the glass, the price tag and the caps are the kit's), by the sheet's variable
 * each fills. */
const PLATES: Readonly<Record<string, string>> = {
  '--loop-map': map, '--loop-paper': paper, '--loop-table': table,
  '--loop-pin-blue': pinBlue, '--loop-pin-cerise': pinCerise, '--loop-pin-grey': pinGrey, '--loop-star': star, '--loop-star-empty': starEmpty,
};

/** The URL the page can load file `url` by. */
const loadable = (url: string): Promise<string> => (url.startsWith('data:') ? Promise.resolve(url) : fetch(url).then(r => r.blob()).then(b => URL.createObjectURL(b)));

/** Puts the screens' plates and the numerals' face in the page (once). A plate that cannot be loaded leaves its
 * variable unset, and the sheet's paint under it shows. */
export function useOuterPlates(): void {
  if (document.getElementById('outer-plates')) return;
  const sheet = document.head.appendChild(Object.assign(document.createElement('style'), { id: 'outer-plates' }));
  void Promise.all(Object.entries(PLATES).map(([name, url]) => loadable(url).then(src => `${name}: url("${src}");`, () => ''))).then(vars => { sheet.textContent = `.loop.kit { ${vars.join(' ')} }`; });
  void loadable(digits).then(src => new FontFace('Loop Digits', `url("${src}")`, { unicodeRange: 'U+24-25, U+2B, U+2E-3A, U+78, U+D7, U+2212' }).load()).then(face => document.fonts.add(face), () => { /* The system face stays. */ });
}
