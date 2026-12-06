/**
 * A HUD object's outline cut out of the page's layers (a video game's HUD; the owner, 2026-11-28: "EVERYTHING except
 * the debris ... has to be behind the watch"): the coverage of a picture drawn on the GPU, read back once per size and
 * turned into a mask picture, laid over each of the page's battle layers so nothing they draw shows where the object
 * stands. Used by the stopwatch (src/ui/stopwatch.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** A box on the screen, CSS px. */
interface ScreenBox { left: number; top: number; right: number; bottom: number }

/** The half floats in one row of a picture `w` texels wide as read back: `w * 4` when the rows come packed, else each
 * row padded to 256 bytes (a GPU copy's rule; 8 bytes a texel, 2 a half float). */
const rowStrideHalfFloats = (pixels: Uint16Array, w: number, h: number): number => (pixels.length === w * h * 4 ? w * 4 : (Math.ceil((w * 8) / 256) * 256) / 2);

/** The coverage of a half-float RGBA picture `w` × `h` as read back (its rows from its top, as a WebGPU target's run,
 * padded or not), as RGBA bytes whose alpha is that coverage (0 to 255, from the picture's alpha clamped to 1) and whose
 * colour is black. */
export function coverageOf(pixels: Uint16Array, w: number, h: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4), row = rowStrideHalfFloats(pixels, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[(y * w + x) * 4 + 3] = Math.round(Math.min(1, THREE.DataUtils.fromHalfFloat(pixels[y * row + x * 4 + 3]!)) * 255);
  return data;
}

/** RGBA bytes `w` × `h` as a PNG's data address. A data address, not a blob's: a mask's picture is fetched as another
 * origin's, and the page opened from disk, as the owner opens it, has none, so a blob's was refused and the mask did
 * nothing. */
export async function pngDataUrl(data: Uint8ClampedArray, w: number, h: number): Promise<string> {
  const canvas = new OffscreenCanvas(w, h);
  canvas.getContext('2d')!.putImageData(new ImageData(data, w, h), 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return new Promise<string>(done => { const f = new FileReader(); f.onload = () => done(String(f.result)); f.readAsDataURL(blob); });
}

/** The mask for one layer whose box starts at `layer` (CSS px): the outline picture `outline` taken out of the whole
 * view (`view`, CSS px), standing in `box` raised by `lift` px. What it covers is hidden, partly at its soft rim; the
 * layers' fixed parts stand outside their own box, so nothing is clipped to it. */
export function maskOf(outline: string, box: ScreenBox, lift: number, layer: { left: number; top: number }, view: { w: number; h: number }) {
  const ox = -layer.left, oy = -layer.top;
  return {
    maskImage: `url(${outline}), linear-gradient(#000 0 0)`,
    maskPosition: `${box.left + ox}px ${box.top - lift + oy}px, ${ox}px ${oy}px`,
    maskSize: `${box.right - box.left}px ${box.bottom - box.top}px, ${view.w}px ${view.h}px`,
    maskRepeat: 'no-repeat', maskComposite: 'exclude', maskClip: 'no-clip',
  };
}

/** Each of the page's layers `under` masked by the outline `outline` in `box` raised by `lift` px (maskOf), or, with
 * no outline yet, unmasked. */
export function maskLayers(under: readonly HTMLElement[], outline: string, box: ScreenBox, lift: number): void {
  for (const el of under) {
    if (!outline) { el.style.maskImage = ''; continue; }
    Object.assign(el.style, maskOf(outline, box, lift, el.getBoundingClientRect(), { w: innerWidth, h: innerHeight }));
  }
}
