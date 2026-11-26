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
import mono from './fonts/kit-mono.ttf?url';
import segments from './fonts/kit-segments.ttf?url';

/** The style "kit"'s material plates (src/ui/plates: generated images), by their token's name (src/ui/styles/kit.css);
 * another style sets those tokens itself, or leaves them `none`. */
const PLATES: Readonly<Record<string, string>> = { frame, solid, glass, struck, tag, acetate, lever, 'cap-up': capUp, 'cap-down': capDown, 'key-up': keyUp, 'key-down': keyDown };

/** The kit's one family, "Kit", of two bundled faces (src/ui/fonts, each a subset under the SIL Open Font License, its
 * text beside it): a stencil for names (capitals, the space, the hyphen) and a display mono for numerals and their
 * signs. Each answers only for its own characters, so the sheet's one variable (--kit-face) names one family. */
const FACES: readonly { family: string; url: string; unicodeRange?: string }[] = [
  { family: 'Kit', url: stencil, unicodeRange: 'U+20, U+2D, U+41-5A' },
  { family: 'Kit', url: digits, unicodeRange: 'U+24-25, U+2B, U+2E-3A, U+78, U+D7, U+2212' },
  // The faces other styles name (src/ui/styles): a plain mono for names on glass, a seven-segment face for numerals
  // (tools/segFont.mjs).
  { family: 'Kit Mono', url: mono },
  { family: 'Kit Segments', url: segments },
];

/** A style's own plates (src/ui/styles/<style>/plates/<name>.png), each the token `--<style>-plate-<name>` under that
 * style; and its own portraits (src/ui/styles/<style>/portraits/<model>-<variant>.png: a treatment of the card
 * portraits baked for that style, tools/consoleBake.mjs), each the variable `--art-<style>-<variant>` on the element
 * that holds the portrait's image, so the style's sheet draws it in the image's place. */
const STYLE_PLATES = import.meta.glob<string>('./styles/*/plates/*.png', { query: '?url', import: 'default', eager: true });
const STYLE_ART = import.meta.glob<string>('./styles/*/portraits/*.png', { query: '?url', import: 'default', eager: true });
/** A style file's style and name, from its path. */
const partsOf = (path: string) => { const m = /styles\/([^/]+)\/[^/]+\/(.+)\.png$/.exec(path)!; return { style: m[1]!, name: m[2]! }; };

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
 * tokens once they are loaded (with its plate, the solid metal needs no paint under it), then every other style's own
 * plates as its tokens, and the bundled faces. */
export function useKit(host: HTMLElement, own?: { id: string; sheet: string }): void {
  const add = (id: string, textContent: string) => document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent }));
  if (own && !document.getElementById(own.id)) add(own.id, own.sheet);
  if (!document.getElementById('kit-sheet')) {
    useStyles();
    add('kit-sheet', sheet);
    void Promise.all(Object.entries(PLATES).map(async ([name, url]) => `--kit-plate-${name}: url("${await pictureOf(url)}");`))
      .then(vars => add('kit-plates', `:root[data-style="kit"] .kit { ${vars.join(' ')} --kit-solid-bg: none; }`), () => { /* The painted fallbacks stay. */ });
    for (const f of FACES) void pictureOf(f.url).then(src => new FontFace(f.family, `url("${src}")`, f.unicodeRange ? { unicodeRange: f.unicodeRange } : {}).load()).then(face => document.fonts.add(face), () => { /* The system face stays. */ });
    for (const style of new Set(Object.keys(STYLE_PLATES).map(p => partsOf(p).style))) {
      void Promise.all(Object.entries(STYLE_PLATES).filter(([p]) => partsOf(p).style === style).map(async ([p, url]) => `--${style}-plate-${partsOf(p).name}: url("${await pictureOf(url)}");`))
        .then(vars => add(`kit-plates-${style}`, `:root[data-style="${style}"] .kit { ${vars.join(' ')} }`), () => { /* That style's painted fallbacks stay. */ });
    }
  }
  host.classList.add('kit');
}

/** Loads the pictures of `root`'s images named by `data-src` (pictureOf); an image that names its portrait's model
 * (`data-art`) also gets each style's own treatment of it as variables on its parent (STYLE_ART). */
export function loadPictures(root: HTMLElement): void {
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-src]')) {
    void pictureOf(img.dataset.src!).then(src => { img.src = src; }, () => { img.remove(); });
    const art = img.dataset.art, holder = img.parentElement;
    if (!art || !holder) continue;
    for (const [path, url] of Object.entries(STYLE_ART)) {
      const { style, name } = partsOf(path);
      if (name.startsWith(`${art}-`)) void pictureOf(url).then(src => holder.style.setProperty(`--art-${style}-${name.slice(art.length + 1)}`, `url("${src}")`), () => { /* That style shows the plain portrait. */ });
    }
  }
}

/** Sets `plates` on `host` as its own sheet's variables (`--name: url(...)`, each by its variable's whole name), every
 * plate loaded as the kit's are (pictureOf), so a thing's own backgrounds draw in every build. */
export function usePlates(host: HTMLElement, plates: Readonly<Record<string, string>>): void {
  for (const [name, url] of Object.entries(plates)) void pictureOf(url).then(src => host.style.setProperty(name, `url("${src}")`), () => { /* Its painted fallback stays. */ });
}
