/**
 * A worker that paints the briefings' sheets (in the strike video game; the owner, 2026-12-20: the load's work off the
 * page's thread): the very marks the table's load used to paint on the page (tableBrief.ts preload: boardArt.ts
 * warmSteps, its words, rules, ticks and stars, and each briefing's map, briefArt.ts), painted here on OffscreenCanvas
 * with the same code, in the same faces (loaded into the worker's own `fonts`), and handed back as bitmaps (transferred,
 * not copied) for the page to keep (briefOffThread.ts).
 *
 * @module
 */
import { keptMarks, slideFaceIn, warmSteps, type Painted } from './boardArt';
import { paintedMaps, registerBriefMap, type MapSource } from './briefArt';
import type { Hand, Slide } from './boardLayout';
import type { Picture } from '../table/canvasKit';

/** What the worker is sent: the faces' urls, the maps' sources by mission id, and the slides to paint. */
export interface BriefAsk { fonts: Readonly<Record<Hand, string>>; sources: [string, MapSource][]; slides: Slide[] }

/** A mark handed back: its key and the painted mark, its picture a bitmap. */
type MarkOut = [string, Painted & { c: ImageBitmap }];

/** What the worker answers: the marks and the maps painted, and its painting's time, ms; or the error's text. */
export interface BriefAnswer { marks?: MarkOut[]; maps?: [string, ImageBitmap][]; ms?: number; error?: string }

/** Every slide of `ask` painted whole: its marks and maps as bitmaps, and the bitmaps to transfer. */
async function paintAll(ask: BriefAsk): Promise<{ answer: BriefAnswer; transfer: ImageBitmap[] }> {
  if (typeof OffscreenCanvas === 'undefined' || !(self as unknown as { fonts?: unknown }).fonts) throw new Error('no OffscreenCanvas or no fonts in the worker');
  await slideFaceIn(ask.fonts);
  for (const [id, src] of ask.sources) registerBriefMap(id, src);
  const from = performance.now();
  const steps = warmSteps(ask.slides);
  for (let k = 0; k < steps.length;) if (steps[k]!() !== true) k++;
  const ms = performance.now() - from;
  // (Each canvas made a bitmap once: a mark and its map are their own canvases, but one picture is never sent twice.)
  const bitmaps = new Map<Picture, ImageBitmap>();
  const bitmapOf = (c: Picture): ImageBitmap => {
    let b = bitmaps.get(c);
    if (!b) { b = c instanceof ImageBitmap ? c : (c as unknown as OffscreenCanvas).transferToImageBitmap(); bitmaps.set(c, b); }
    return b;
  };
  const marks = keptMarks().map(([key, p]): MarkOut => [key, { ...p, c: bitmapOf(p.c) }]);
  const maps = paintedMaps().map(([key, c]): [string, ImageBitmap] => [key, bitmapOf(c)]);
  return { answer: { marks, maps, ms }, transfer: [...bitmaps.values()] };
}

onmessage = (e: MessageEvent<BriefAsk>) => {
  paintAll(e.data).then(
    ({ answer, transfer }) => (self as unknown as Worker).postMessage(answer, transfer),
    (err: unknown) => postMessage({ error: String(err) } satisfies BriefAnswer),
  );
};
