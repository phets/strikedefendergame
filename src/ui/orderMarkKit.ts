/**
 * What the order's marks share (a video game; the marks drawn in the 3D world, src/render/marks): the view they need,
 * the style's under-stroke and dashes as the marks' ink takes them, a number on a dark plate, and a loss as the plates
 * write it. The marks themselves: the countdown windows (windowMarks.ts), the pass (passMarks.ts), the refusal
 * (refusedMarks.ts), the rings, chip and target (orderMarks.ts).
 *
 * @module
 */
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import type { XY } from '../rules/pattern';
import type { MarkStyle } from './marks';

/** What the marks need of the view: a ground point on the screen, the ground's height, the metres a px covers, the
 * screen's size (px). */
export interface OrderView {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
  view(): { w: number; h: number };
}

/** The dark under-stroke of the style, as the marks' ink takes it (every mark here kept through the pause's drain). */
export const cased = (m: MarkStyle) => ({ casing: m.casing, under: m.casingAlpha, keep: true });
/** An SVG dash ("3 7") as the marks' ink takes it. */
export const dashOf = (d: string): readonly [number, number] | undefined => { const [on, off] = d.split(/[ ,]+/).map(Number); return on && off ? [on, off] : undefined; };
/** The middle of a capital's height for type `px` set on baseline `y` (the SVG's text stands on its baseline). */
export const midOf = (y: number, px: number) => y - 0.35 * px;
/** A ground point with its height. */
export const lift = (v: OrderView, p: XY) => ({ x: p.x, y: p.y, z: v.heightAt(p.x, p.y) });

/** A number `text` on a dark plate, its left edge at `x`, its middle at `y` (px), edged `edge`, written `rgb`. */
export function plateMark(layer: MarkLayer, m: MarkStyle, at: Pt, text: string, edge: string, rgb: string): void {
  const w = 10 + 9.5 * text.length, mid = { x: at.x + w / 2, y: at.y };
  layer.screen.rect(mid, { x: w / 2, y: 11 }, 3, { rgb: m.plate, alpha: 0.85, keep: true });
  layer.screen.rect(mid, { x: w / 2, y: 11 }, 3, { rgb: edge, alpha: 0.9, width: 1, keep: true });
  layer.screen.text({ x: at.x + 5, y: at.y }, text, { face: 'mono', px: 15, ink: { rgb, keep: true } });
}

/** A loss as the plates write it (in the marks' faces: a plain minus and an X for shot down or destroyed). */
export const lossText = (loss: number, isDown: boolean): string => `${isDown ? 'X ' : ''}-${Math.round(loss)}`;
