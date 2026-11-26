/**
 * The prepared spots for our ground units on the overlay (a video game's HUD; src/rules/ground.ts), with no words
 * (docs/HOUSE-RULES.md 0b): an empty spot a hollow square on the ground that takes a press (a pane): pressed, it is
 * picked, lit, and the shop's units light up to fill it; a unit on its way, a dashed square with its seconds; a unit
 * standing, a small square with its hit points as a bar. The 3D look (the cerise recognition panels, the units'
 * models) is the picture's; this is the press target and the state.
 *
 * @module
 */
import type { XY } from '../rules/pattern';

/** What drawing the spots needs of the page. */
export interface SpotsContext { project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean }; heightAt(x: number, y: number): number }

/** One spot as the overlay shows it: its id and place, whether it is picked, and its unit, if any (its health as a
 * share, and its seconds to arrive while on its way). */
export interface SpotView { id: string; at: XY; isPicked: boolean; unit: { health: number; inS: number } | null }

/** The half-size of a spot's square on the screen, px. */
const HALF = 11;

/** The spots as SVG for this frame. */
export function spotsSvg(c: SpotsContext, spots: readonly SpotView[]): string {
  let svg = '';
  for (const sp of spots) {
    const q = c.project({ x: sp.at.x, y: sp.at.y, z: c.heightAt(sp.at.x, sp.at.y) });
    if (!q.isVisible) continue;
    const x = q.x.toFixed(1), y = q.y.toFixed(1), box = `x="${(q.x - HALF).toFixed(1)}" y="${(q.y - HALF).toFixed(1)}" width="${2 * HALF}" height="${2 * HALF}"`;
    if (!sp.unit) {
      // Empty: a hollow square to press (lit when picked).
      svg += `<g class="pane" data-spot="${sp.id}"><rect ${box} rx="2" fill="rgba(255,210,74,${sp.isPicked ? 0.35 : 0.06})" stroke="rgba(255,210,74,${sp.isPicked ? 1 : 0.7})" stroke-width="2"/><path d="M${x} ${(q.y - 5).toFixed(1)}V${(q.y + 5).toFixed(1)}M${(q.x - 5).toFixed(1)} ${y}H${(q.x + 5).toFixed(1)}" stroke="rgba(255,210,74,0.8)" stroke-width="1.5"/></g>`;
    } else if (sp.unit.inS > 0) {
      // On its way: dashed, its seconds.
      const s = Math.ceil(sp.unit.inS);
      svg += `<rect ${box} rx="2" fill="none" stroke="rgba(140,200,255,0.9)" stroke-width="2" stroke-dasharray="4 3"/><text x="${(q.x + HALF + 4).toFixed(1)}" y="${(q.y + 5).toFixed(1)}" fill="#8cc8ff" stroke="rgba(0,0,0,0.6)" stroke-width="3" paint-order="stroke" style="font:bold 12px monospace">${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</text>`;
    } else {
      // Standing: its health as a bar under it.
      const w = 2 * HALF, h = Math.max(0, Math.min(1, sp.unit.health));
      svg += `<rect x="${(q.x - HALF).toFixed(1)}" y="${(q.y + HALF + 3).toFixed(1)}" width="${w}" height="4" fill="rgba(10,12,16,0.8)"/><rect x="${(q.x - HALF).toFixed(1)}" y="${(q.y + HALF + 3).toFixed(1)}" width="${(w * h).toFixed(1)}" height="4" fill="${h > 0.5 ? '#6fd36f' : h > 0.25 ? '#ffd24a' : '#ff5a45'}"/>`;
    }
  }
  return svg;
}
