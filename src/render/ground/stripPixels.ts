/**
 * A strip image's pixels and their mip chain off the page's thread (a video game; the one-page plan, src/game/stage.ts):
 * reading back three strips of eight 1024 px layers through a canvas, and filtering their levels, held the sand
 * table's frames for about 0.8 s while a world built behind it. A small worker does both on the decoded bitmap handed
 * to it, and hands the levels back; where a worker cannot be made, the page does it itself (the same levels).
 *
 * @module
 */

/** One level of a strip's chain: every layer's pixels (RGBA8) stacked, and its side, px. */
export interface Level { data: Uint8Array; width: number; height: number }

/** The levels of `layers` square RGBA8 images (`side` px, stacked in `data`), each a box filter of the one before. Kept
 * free of anything outside it: the worker runs its own copy (its source, below). */
export function mipChain(data: Uint8Array, side: number, layers: number): Level[] {
  const out = [{ data, width: side, height: side }];
  for (let s = side; s > 1;) {
    const prev = out[out.length - 1]!.data, half = s >> 1, next = new Uint8Array(half * half * 4 * layers);
    for (let l = 0; l < layers; l++) {
      const src = l * s * s * 4, dst = l * half * half * 4;
      for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) for (let c = 0; c < 4; c++) {
        const a = src + ((2 * y) * s + 2 * x) * 4 + c, b = a + s * 4;
        next[dst + (y * half + x) * 4 + c] = (prev[a]! + prev[a + 4]! + prev[b]! + prev[b + 4]! + 2) >> 2;
      }
    }
    out.push({ data: next, width: half, height: half });
    s = half;
  }
  return out;
}

/** The pixels of `bmp` (a strip `layers` images tall), read on a canvas here (the page's own way, when no worker). */
function pixelsHere(bmp: ImageBitmap, layers: number): Level[] {
  const side = bmp.width, canvas = new OffscreenCanvas(side, side * layers), ctx = canvas.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0);
  return mipChain(new Uint8Array(ctx.getImageData(0, 0, side, side * layers).data.buffer), side, layers);
}

/** The worker's source: the chain's maker, and the canvas read, on every bitmap it is sent. */
const WORKER = `const mipChain = ${mipChain.toString()};
onmessage = e => {
  const { id, bmp, layers } = e.data, side = bmp.width, canvas = new OffscreenCanvas(side, side * layers), ctx = canvas.getContext('2d');
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const chain = mipChain(new Uint8Array(ctx.getImageData(0, 0, side, side * layers).data.buffer), side, layers);
  postMessage({ id, chain }, chain.map(l => l.data.buffer));
};`;

/** The page's worker once made (null where one cannot be: the page reads the strips itself), and the reads it awaits. */
let worker: Worker | null | undefined;
const waiting = new Map<number, { done(chain: Level[]): void; failed(e: unknown): void }>();
let next = 0;

/** The worker, made on the first call (from its source in memory: a page opened from disk has no file to load it by). */
function workerOf(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })));
    worker.onmessage = (e: MessageEvent<{ id: number; chain: Level[] }>) => { waiting.get(e.data.id)?.done(e.data.chain); waiting.delete(e.data.id); };
    // A worker that fails (no canvas in a worker on this browser): its reads fail, and the page reads the strips itself.
    worker.onerror = e => { for (const w of waiting.values()) w.failed(e); waiting.clear(); worker = null; };
  } catch { worker = null; }
  return worker;
}

/** The levels of the strip image `blob` (`layers` images tall): by the worker, else here. */
export async function stripPixels(blob: Blob, layers: number): Promise<Level[]> {
  const w = workerOf();
  if (w) {
    try {
      const bmp = await createImageBitmap(blob), id = next++;
      return await new Promise<Level[]>((done, failed) => { waiting.set(id, { done, failed }); w.postMessage({ id, bmp, layers }, [bmp]); });
    } catch { /* read here */ }
  }
  return pixelsHere(await createImageBitmap(blob), layers);
}
