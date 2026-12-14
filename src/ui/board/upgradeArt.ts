/**
 * The upgrade sheets' drawings loaded (in the strike video game, a 1985 tower defence on a painted sand table): each a
 * picture copied onto film offline (tools/art/upgradeArt), one toner colour with its darkness in alpha, laid into the
 * slide multiplied on (boardArt.ts drawItem's `drawing`). In the page's one file (inlined, as every asset), decoded the
 * first time a sheet asks, before it comes on (warmSteps: the sheet waits for its drawing, as for its other marks).
 *
 * @module
 */

/** The drawings' files, by name (assets/ui/upgrades/<name>.webp). */
const FILES: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(import.meta.glob<string>('../../../assets/ui/upgrades/*.webp', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.webp$/g, ''), url]));

/** The drawings asked for: decoded (null: still loading, or failed: `failed`). */
const loaded = new Map<string, { image: HTMLImageElement | null; failed: boolean }>();

/** Drawing `key` asked for (its decoding started once). */
function ask(key: string): { image: HTMLImageElement | null; failed: boolean } {
  let had = loaded.get(key);
  if (had) return had;
  had = { image: null, failed: !FILES[key] };
  loaded.set(key, had);
  if (!had.failed) {
    const img = new Image(), entry = had;
    img.src = FILES[key]!;
    img.decode().then(() => { entry.image = img; }, () => { entry.failed = true; });
  }
  return had;
}

/** Drawing `key` when it is decoded (null: not yet, its decoding started; or none). */
export const drawingImage = (key: string): HTMLImageElement | null => ask(key).image;

/** Whether drawing `key` is still on its way (warmSteps waits while it is: a step that answers true has more to do). */
export const isDrawingComing = (key: string): boolean => { const d = ask(key); return !d.image && !d.failed; };
