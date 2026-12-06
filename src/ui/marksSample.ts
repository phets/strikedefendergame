/**
 * A sample of the marks' text and curves (a video game; ?marksSample in the address): the clock's "m:ss", a tag, the
 * run-in's "!", a dome's curve on the ground and a dashed polyline, drawn round the position, for the shots that check
 * the atlas (tools/worldMarks.mjs). Nothing in play draws it.
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import type { PositionContext } from './position';

/** Whether the address asks for the sample. */
export const wantsMarksSample = (): boolean => new URLSearchParams(globalThis.location?.search ?? '').has('marksSample');

/** The sample added to `layer` round the point (x, y), m. */
export function mountMarksSample(layer: MarkLayer, c: PositionContext, at: { x: number; y: number }): void {
  const anchor = layer.anchorAt({ x: at.x, y: at.y, z: c.heightAt(at.x, at.y) });
  const outlined = { casing: 1.5, under: 1, vital: true } as const;
  layer.screen.text({ x: 0, y: -60 }, '0:42', { face: 'digits', px: 40, align: 'centre', ink: { rgb: '255,179,64', pulse: true, ...outlined } }, anchor);
  layer.screen.text({ x: 40, y: 0 }, 'HOG 2', { face: 'stencil', px: 14, ink: { rgb: '235,228,205', ...outlined } }, anchor);
  layer.screen.text({ x: 40, y: 22 }, 'hold 1:05', { face: 'mono', px: 11, ink: { rgb: '235,228,205', ...outlined } }, anchor);
  layer.screen.glyph({ x: -50, y: 0 }, '!', { px: 30, ink: { rgb: '255,90,60', ...outlined } }, anchor);
  layer.screen.quad({ x: -30, y: 30 }, { x: 0, y: -10 }, { x: 30, y: 30 }, { rgb: '180,140,255', width: 3 }, anchor);
  layer.ground.quad({ x: at.x - 300, y: at.y - 250 }, { x: at.x, y: at.y + 150 }, { x: at.x + 300, y: at.y - 250 }, { rgb: '120,190,255', width: 3, casing: 1, under: 0.6 });
  layer.ground.polyline([{ x: at.x - 400, y: at.y + 300 }, { x: at.x - 100, y: at.y + 380 }, { x: at.x + 150, y: at.y + 300 }, { x: at.x + 400, y: at.y + 420 }], { rgb: '255,255,255', width: 2, dash: [10, 8] });
}
