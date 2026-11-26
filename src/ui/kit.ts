/**
 * The HUD's kit (a video game): "the forward air controller's field kit, 1985", one family of physical things (worn
 * olive-drab metal, matte display glass) drawn with DOM, CSS and pre-made plate images only, in perspective, every
 * length scaled with the screen's height. Its sheet (src/ui/kit.css) rides inside the script, so both one-file builds
 * carry it with no change to their pages; `useKit` puts it in the page once.
 *
 * @module
 */
import sheet from './kit.css?inline';
import frame from './plates/hud-plate-metal-frame.webp?inline';
import solid from './plates/hud-plate-metal-solid.webp?inline';
import glass from './plates/hud-plate-glass.webp?inline';
import struck from './plates/hud-plate-tag-struck.webp?inline';

/** The material plates (src/ui/plates: generated images, inside the script as data URLs in the one-file build), by
 * the sheet's variable each fills. */
const PLATES: Readonly<Record<string, string>> = { '--kit-plate-frame': frame, '--kit-plate-solid': solid, '--kit-plate-glass': glass, '--kit-plate-struck': struck };

/** Puts the kit's sheet in the page (once), and marks `host` as one of the kit's things. The plates follow as the
 * sheet's variables once each can be drawn (`pictureOf`: at once in the one-file build); with its plate, the solid
 * metal needs no paint under it. */
export function useKit(host: HTMLElement): void {
  if (!document.getElementById('kit-sheet')) {
    document.head.appendChild(Object.assign(document.createElement('style'), { id: 'kit-sheet', textContent: sheet }));
    void Promise.all(Object.entries(PLATES).map(([name, url]) => pictureOf(url).then(src => `${name}: url("${src}");`, () => ''))).then(rules => {
      document.head.appendChild(Object.assign(document.createElement('style'), { id: 'kit-plates', textContent: `.kit { ${rules.join(' ')} } .kit .kit-solid { background: none; }` }));
    });
  }
  host.classList.add('kit');
}

/** Each picture's URL as an image can load it, by its URL in the build. */
const pictures = new Map<string, Promise<string>>();

/** The URL an image or a sheet can load picture `url` by: a picture's URL in the build is a data URL, or a file the
 * page's own fetch answers (the look's one-file build keeps its files inside the page, tools/lookGame.mjs): that one
 * is fetched once and handed on as a blob's URL. */
export function pictureOf(url: string): Promise<string> {
  if (!pictures.has(url)) pictures.set(url, url.startsWith('data:') ? Promise.resolve(url) : fetch(url).then(r => r.blob()).then(b => URL.createObjectURL(b)));
  return pictures.get(url)!;
}

/** Loads the pictures of `root`'s images named by `data-src` (`pictureOf`); an image whose picture is missing is
 * taken out. */
export function loadPictures(root: HTMLElement): void {
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-src]')) void pictureOf(img.dataset.src!).then(src => { img.src = src; }, () => { img.remove(); });
}

/** Sets `plates` on `host` as its sheet's variables (`--name: url(...)`, each by its variable's name), every plate
 * loaded as `pictureOf` says, so a sheet's backgrounds draw in every build. */
export function usePlates(host: HTMLElement, plates: Readonly<Record<string, string>>): void {
  for (const [name, url] of Object.entries(plates)) void pictureOf(url).then(src => host.style.setProperty(name, `url("${src}")`), () => {});
}
