/**
 * The briefings' sheets painted off the page's thread (in the strike video game; the owner, 2026-12-20: "We definitely
 * need to do this, even before it becomes a desktop app"; the load's profile: the briefings' painting was some 3.9 s of
 * the page's thread): the table's load (tableBrief.ts preload) sends its slides to a few workers (briefWorker.ts), each
 * painting its share with OffscreenCanvas in the sheets' own faces, and keeps the marks and maps they hand back as
 * bitmaps (boardArt.ts keepMarks, briefArt.ts keepMaps), so the wall lays them as it laid its own. Where there is no
 * worker or no OffscreenCanvas, or one fails, the answer is false and the load paints them on the page as before.
 *
 * @module
 */
import { keepMarks, keptMarks, slideFaceUrls, TRACES } from './boardArt';
import { briefMapSource, keepMaps, paintedMaps } from './briefArt';
import type { Picture } from '../table/canvasKit';
import type { Slide } from './boardLayout';
import type { BriefAnswer, BriefAsk } from './briefWorker';
// (The worker's code inlined in the page, as text: a page opened from disk can load no file of its own.)
import BriefWorker from './briefWorker?worker&inline';

/** The most workers the briefings take (one a slide up to this: the load's pool, the KTX2 loader's and meshopt's run
 * beside them), and the longest a worker is waited for before the page paints its share itself, ms. */
const MOST_WORKERS = 2;
const WAIT_MS = 30_000;

/** Whether this page can paint the briefings in a worker: workers, OffscreenCanvas with its bitmaps, the faces in (their
 * urls to send), and the felt's traces on (`?traces=off`, the pictures' before-and-after, is read from the page's
 * address, which a worker does not have); `?briefWorker=off` paints them on the page (the check's, and the measures'
 * before). */
export function canPaintOffThread(): boolean {
  return typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && 'transferToImageBitmap' in OffscreenCanvas.prototype && !!slideFaceUrls() && TRACES.on && new URLSearchParams(location.search).get('briefWorker') !== 'off';
}

/** `slides` split among `n` workers, round the list (each about the same share of maps). */
export function shareOut<T>(slides: readonly T[], n: number): T[][] {
  const parts = Array.from({ length: Math.max(1, Math.min(n, slides.length)) }, (): T[] => []);
  slides.forEach((s, k) => parts[k % parts.length]!.push(s));
  return parts.filter(p => p.length);
}

/** What one worker is asked for `slides`: the faces' urls (made whole: a worker's own address is not the page's),
 * every map's source. */
function askOf(slides: Slide[]): BriefAsk {
  const urls = slideFaceUrls()!, whole = (u: string) => new URL(u, location.href).href;
  const ids = slides.flatMap(s => s.items.flatMap(it => (it.kind === 'map' ? [it.key] : [])));
  return {
    fonts: { typed: whole(urls.typed), lettered: whole(urls.lettered) },
    sources: ids.flatMap(id => { const src = briefMapSource(id); return src ? [[id, src] as BriefAsk['sources'][number]] : []; }),
    slides,
  };
}

/** One worker's answer for `slides` (rejects on its failure or after WAIT_MS); the worker ended either way. */
function paintIn(slides: Slide[]): Promise<BriefAnswer> {
  const worker = new BriefWorker();
  return new Promise<BriefAnswer>((done, fail) => {
    const timer = setTimeout(() => fail(new Error(`no answer in ${WAIT_MS} ms`)), WAIT_MS);
    worker.onmessage = (e: MessageEvent<BriefAnswer>) => { clearTimeout(timer); if (e.data.error !== undefined) fail(new Error(e.data.error)); else done(e.data); };
    worker.onerror = e => { e.preventDefault(); clearTimeout(timer); fail(new Error(e.message)); };
    worker.postMessage(askOf(slides));
  }).finally(() => worker.terminate());
}

/** `slides` painted in workers and their marks and maps kept: true once all are in; false where this page cannot, or a
 * worker failed (the caller then paints them all on the page, as before). */
export async function paintBriefsOffThread(slides: readonly Slide[]): Promise<boolean> {
  if (!slides.length) return true;
  if (!canPaintOffThread()) return false;
  try {
    const answers = await Promise.all(shareOut([...slides], MOST_WORKERS).map(paintIn));
    for (const a of answers) { keepMarks(a.marks ?? []); keepMaps(a.maps ?? []); }
    console.info(`briefings painted in ${answers.length} worker(s): ${answers.map(a => Math.round(a.ms ?? 0)).join(' + ')} ms`);
    return true;
  } catch (e) {
    console.warn(`the briefings are painted on the page: ${String(e)}`);
    return false;
  }
}

/** How a worker's painting of `slides` compares with the page's own marks and maps (the check's: a page opened with
 * `?briefWorker=off` paints them on its thread, then a worker paints them again): how many were compared, missing on
 * the page or of another size, the pixels that differ, the largest channel's difference, and the worst marks. */
export async function compareOffThread(slides: Slide[]): Promise<Record<string, unknown>> {
  const a = await paintIn(slides), mine = new Map(keptMarks()), myMaps = new Map(paintedMaps());
  const pixelsOf = (c: Picture) => { const q = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height }).getContext('2d', { willReadFrequently: true })!; q.drawImage(c, 0, 0); return q.getImageData(0, 0, c.width, c.height).data; };
  const out = { marks: 0, maps: 0, missing: [] as string[], otherSize: [] as string[], pixels: 0, differ: 0, most: 0, worst: [] as [string, number, number][] };
  const compare = (key: string, theirs: Picture, ours: Picture | undefined) => {
    if (!ours) { out.missing.push(key); return; }
    if (ours.width !== theirs.width || ours.height !== theirs.height) { out.otherSize.push(key); return; }
    const p = pixelsOf(theirs), q = pixelsOf(ours);
    let differ = 0, most = 0;
    for (let k = 0; k < p.length; k += 4) {
      const d = Math.max(Math.abs(p[k]! - q[k]!), Math.abs(p[k + 1]! - q[k + 1]!), Math.abs(p[k + 2]! - q[k + 2]!), Math.abs(p[k + 3]! - q[k + 3]!));
      if (d) { differ++; most = Math.max(most, d); }
    }
    out.pixels += p.length / 4; out.differ += differ; out.most = Math.max(out.most, most);
    if (differ) out.worst.push([key, differ, most]);
  };
  for (const [key, p] of a.marks ?? []) {
    out.marks++;
    const m = mine.get(key);
    if (m && (m.ox !== p.ox || m.oy !== p.oy || m.w !== p.w)) out.otherSize.push(`${key} (origin)`);
    compare(key, p.c, m?.c);
  }
  for (const [key, c] of a.maps ?? []) { out.maps++; compare(key, c, myMaps.get(key)); }
  out.worst.sort((x, y) => y[1] - x[1]).splice(12);
  return { ...out, workerMs: a.ms };
}
