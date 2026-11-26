/**
 * The HUD's kit (a video game): "the forward air controller's field kit, 1985", one family of physical things (worn
 * olive-drab metal, matte display glass) drawn with DOM, CSS and pre-made plate images only, in perspective, every
 * length scaled with the screen's height. Its sheet (src/ui/kit.css) rides inside the script, so both one-file builds
 * carry it with no change to their pages; `useKit` puts it in the page once.
 *
 * @module
 */
import sheet from './kit.css?inline';
import { useStyles } from './style';
import frame from './plates/hud-plate-metal-frame.webp?inline';
import solid from './plates/hud-plate-metal-solid.webp?inline';
import glass from './plates/hud-plate-glass.webp?inline';
import struck from './plates/hud-plate-tag-struck.webp?inline';
import tag from './plates/hud-plate-tag.webp?inline';
import capUp from './plates/hud-plate-button-round-up.webp?inline';
import capDown from './plates/hud-plate-button-round-pressed.webp?inline';
import keyUp from './plates/hud-plate-button-square-up.webp?inline';
import keyDown from './plates/hud-plate-button-square-pressed.webp?inline';
import acetate from './plates/hud-plate-acetate.webp?inline';
import lever from './plates/hud-plate-lever.webp?inline';
import stencil from './fonts/kit-stencil.ttf?url';
import digits from './fonts/kit-digits.ttf?url';

/** The style "kit"'s material plates (src/ui/plates: generated images), by their token's name (src/ui/styles/kit.css);
 * another style sets those tokens itself, or leaves them `none`. */
const PLATES: Readonly<Record<string, string>> = { frame, solid, glass, struck, tag, acetate, lever, 'cap-up': capUp, 'cap-down': capDown, 'key-up': keyUp, 'key-down': keyDown };

/** The kit's one family, "Kit", of two bundled faces (src/ui/fonts, each a subset under the SIL Open Font License, its
 * text beside it): a stencil for names (capitals, the space, the hyphen) and a display mono for numerals and their
 * signs. Each answers only for its own characters, so the sheet's one variable (--kit-face) names one family. */
const FACES: readonly { url: string; unicodeRange: string }[] = [
  { url: stencil, unicodeRange: 'U+20, U+2D, U+41-5A' },
  { url: digits, unicodeRange: 'U+24-25, U+2B, U+2E-3A, U+78, U+D7, U+2212' },
];

/** Each picture's URL as the page can load it, by its URL in the build: a data URL as it is; a file the page's own
 * fetch answers (the look's one-file build keeps its files inside the page, tools/lookGame.mjs), fetched once and
 * handed on as a blob's URL. */
const pictures = new Map<string, Promise<string>>();
const pictureOf = (url: string): Promise<string> => {
  if (!pictures.has(url)) pictures.set(url, url.startsWith('data:') ? Promise.resolve(url) : fetch(url).then(r => r.blob()).then(b => URL.createObjectURL(b)));
  return pictures.get(url)!;
};

/** Puts the kit's sheet in the page (once) and marks `host` as one of the kit's things; `own` is that thing's own
 * sheet, put in the page once under `own.id`. The styles' sheets go in first (src/ui/style.ts). The style "kit"'s plates follow as its
 * tokens once they are loaded (with its plate, the solid metal needs no paint under it), and the kit's two faces. */
export function useKit(host: HTMLElement, own?: { id: string; sheet: string }): void {
  const add = (id: string, textContent: string) => document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent }));
  if (own && !document.getElementById(own.id)) add(own.id, own.sheet);
  if (!document.getElementById('kit-sheet')) {
    useStyles();
    add('kit-sheet', sheet);
    void Promise.all(Object.entries(PLATES).map(async ([name, url]) => `--kit-plate-${name}: url("${await pictureOf(url)}");`))
      .then(vars => add('kit-plates', `:root[data-style="kit"] .kit { ${vars.join(' ')} --kit-solid-bg: none; }`), () => { /* The painted fallbacks stay. */ });
    for (const f of FACES) void pictureOf(f.url).then(src => new FontFace('Kit', `url("${src}")`, { unicodeRange: f.unicodeRange }).load()).then(face => document.fonts.add(face), () => { /* The system face stays. */ });
  }
  host.classList.add('kit');
}

/** Loads the pictures of `root`'s images named by `data-src` (pictureOf). */
export function loadPictures(root: HTMLElement): void {
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-src]')) void pictureOf(img.dataset.src!).then(src => { img.src = src; }, () => { img.remove(); });
}

/** Sets `plates` on `host` as its own sheet's variables (`--name: url(...)`, each by its variable's whole name), every
 * plate loaded as the kit's are (pictureOf), so a thing's own backgrounds draw in every build. */
export function usePlates(host: HTMLElement, plates: Readonly<Record<string, string>>): void {
  for (const [name, url] of Object.entries(plates)) void pictureOf(url).then(src => host.style.setProperty(name, `url("${src}")`), () => { /* Its painted fallback stays. */ });
}
