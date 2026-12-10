/**
 * The position the player holds, drawn in the 3D world (a video game; src/render/marks): what positionSvg drew over
 * the picture, the same shapes in the same style's look (src/ui/marks.ts), as the world's marks:
 *
 * - the reticle (the console): its tint, its ring by quarters (lit while that quarter of the hold is left), the dashed
 *   inner ring and the ticks on the ground; the cross-hair, the drop line and the flag tag held to its centre on the
 *   screen, faint where a hill or a wood hides the centre;
 * - the disc (the kit): its tint, rim and hold's arc on the ground, its flag post on the screen;
 * - off the screen, the chip at the screen's edge pointing to it, with the hold as an arc round it.
 *
 * @module
 */
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import { GEL_OURS_INK, THROWN_WIDTH } from '../render/marks/projector';
import { edgePoint } from './edgeChip';
import { appearedShare, marksNow, mixRgb, type MarkStyle } from './marks';
import { catchBox } from './pane';
import type { PositionContext, PositionState } from './position';

/** What the chip at the screen's edge is for (MarkLayer.pick). */
const POSITION_CHIP = 'pane:position';

/** The position `s` added to `layer` for this frame; the SVG of the chip's catch box when the chip is drawn (it takes
 * the presses on it until the page's presses go through MarkLayer.pick), else ''. */
export function positionMarks(layer: MarkLayer, c: PositionContext, s: PositionState): string {
  const m = marksNow(), p = m.position, isLost = s.hold <= 0, { w, h } = c.view(), centre = c.project({ x: s.x, y: s.y, z: c.heightAt(s.x, s.y) });
  if (!(centre.isVisible && centre.x >= 0 && centre.x <= w && centre.y >= 0 && centre.y <= h)) return edgeChip(layer, m, centre, w, h, s.hold, isLost);
  if (s.isInWorld && !p.overWorld) return '';
  const rgb = isLost ? p.lost : mixRgb(p.calm, p.pressed, pulseOf(s));
  const anchor = layer.anchorAt({ x: s.x, y: s.y, z: c.heightAt(s.x, s.y) });
  if (p.shape === 'reticle') reticle(layer, m, c, s, rgb, anchor);
  else disc(layer, m, s, rgb, anchor);
  return '';
}

/** How far toward its pressed colour the mark is this frame (0 calm): it beats faster the more of the enemy are inside. */
const pulseOf = (s: PositionState): number => (s.inside > 0 ? 0.5 + 0.5 * Math.sin(s.time * (3 + s.inside)) : 0);

/** The kit's disc: its tint, its rim and the hold's arc on the ground, a flag post on the screen. */
function disc(layer: MarkLayer, m: MarkStyle, s: PositionState, rgb: string, anchor: number): void {
  const p = m.position, isLost = s.hold <= 0, at = { x: s.x, y: s.y };
  layer.ground.disc(at, s.radius, { rgb: isLost ? p.lost : rgb, alpha: isLost ? 0.35 : p.fill, vital: true });
  layer.ground.arc(at, s.radius, 0, 1, { rgb: p.rim, alpha: p.rimAlpha, width: p.rimWidth, vital: true });
  if (!isLost) layer.ground.arc(at, s.radius, 0, Math.min(1, s.hold), { rgb: p.arc, alpha: 0.95, width: p.arcWidth, vital: true });
  layer.screen.segment({ x: 0, y: 0 }, { x: 0, y: -26 }, { rgb: p.post, width: 2, vital: true }, anchor);
  layer.screen.triangle({ x: 0, y: -26 }, { x: 14, y: -21 }, { x: 0, y: -16 }, { rgb: isLost ? p.lost : p.flag, vital: true }, anchor);
}

/** The reticle's lines on the ground, thrown by the projector as the front's zones' outlines are (Ink.thrown): the
 * ring's width theirs, the dashed inner ring's and the ticks' thinner, px. */
const THROWN = { ring: THROWN_WIDTH, inner: 1.4, tick: 1.5 } as const;

/** The console's reticle: on the ground, as the projector's light (in our gel's green while it is calm), its tint, its
 * ring by quarters, the dashed inner ring and the ticks; on the screen, held to its centre, the cross-hair, the drop
 * line and the flag tag with its corner brackets. */
function reticle(layer: MarkLayer, m: MarkStyle, c: PositionContext, s: PositionState, rgb: string, anchor: number): void {
  const p = m.position, isLost = s.hold <= 0, hold = Math.max(0, Math.min(1, s.hold)), a = appearedShare(m, `position ${s.x} ${s.y}`), at = { x: s.x, y: s.y };
  const r = s.radius * (1 + 0.25 * (1 - a)), isLit = (quarter: number) => isLost || hold > quarter / 4, light = { vital: true, thrown: true };
  // (On the ground the projector's own green, the front's zones'; pressed and lost as the style's.)
  const gel = isLost ? p.lost : mixRgb(GEL_OURS_INK, p.pressed, pulseOf(s));
  // (The metres a px covers at the centre, for the ticks' length on the screen.)
  const centre = c.project({ x: s.x, y: s.y, z: c.heightAt(s.x, s.y) }), east = c.project({ x: s.x + 10, y: s.y, z: c.heightAt(s.x, s.y) });
  const mpp = 10 / Math.max(1, Math.hypot(east.x - centre.x, east.y - centre.y));
  if (p.fill > 0) layer.ground.disc(at, r, { rgb: gel, alpha: p.fill * a, vital: true });
  for (let quarter = 0; quarter < 4; quarter++) layer.ground.arc(at, r, quarter / 4, (quarter + 1) / 4, { rgb: gel, alpha: (isLit(quarter) ? p.rimAlpha : p.rimDim) * a, width: THROWN.ring, ...light });
  layer.ground.arc(at, r * 0.75, 0, 1, { rgb: gel, alpha: p.innerAlpha * a, width: THROWN.inner, dash: [2, 7], ...light });
  const round = (turn: number, far: number): Pt => ({ x: s.x + Math.sin(2 * Math.PI * turn) * far, y: s.y + Math.cos(2 * Math.PI * turn) * far });
  for (let k = 0; k < p.ticks; k++) {
    const lit = isLit(Math.floor((4 * k) / p.ticks));
    layer.ground.segment(round(k / p.ticks, r), round(k / p.ticks, r + (k % 9 === 0 ? 9 : 4) * mpp), { rgb: gel, alpha: (lit ? p.rimAlpha : p.rimDim) * a, width: THROWN.tick, ...light });
  }
  const pen = { rgb, alpha: a, casing: m.casing, under: m.casingAlpha, vital: true, glow: m.glow > 0 ? 1 : 0 }, top = -58;
  layer.screen.segment({ x: -6, y: 0 }, { x: 6, y: 0 }, { ...pen, width: 2 }, anchor);
  layer.screen.segment({ x: 0, y: -4 }, { x: 0, y: 4 }, { ...pen, width: 2 }, anchor);
  layer.screen.segment({ x: 0, y: -6 }, { x: 0, y: top }, { ...pen, width: 1.6, dash: [5, 4] }, anchor);
  layer.screen.rect({ x: 0, y: top - 16 }, { x: 22, y: 16 }, 3, { rgb: '0,26,10', alpha: 0.62 * a, vital: true }, anchor);
  layer.screen.rect({ x: 0, y: top - 16 }, { x: 22, y: 16 }, 3, { ...pen, width: 2.4 }, anchor);
  // The flag, as the SVG's: its pole and its pennant filled and outlined at the box's width.
  const flag: Pt[] = [{ x: -8, y: top - 27 }, { x: 9, y: top - 21.5 }, { x: -8, y: top - 16 }];
  // (The outline first, its dark under-stroke with it, the fill over: else the under-stroke darkens the small pennant.)
  layer.screen.segment({ x: -8, y: top - 6 }, flag[0]!, { ...pen, width: 2.4 }, anchor);
  layer.screen.segment(flag[0]!, flag[1]!, { ...pen, width: 2.4 }, anchor);
  layer.screen.segment(flag[1]!, flag[2]!, { ...pen, width: 2.4 }, anchor);
  layer.screen.triangle(flag[0]!, flag[1]!, flag[2]!, { rgb, alpha: 0.7 * a, vital: true }, anchor);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const x = sx * 28, y = top - 16 + sy * 21;
    layer.screen.segment({ x, y }, { x, y: y - sy * 6 }, { ...pen, width: 1.4 }, anchor);
    layer.screen.segment({ x, y }, { x: x - sx * 7, y }, { ...pen, width: 1.4 }, anchor);
  }
}

/** The chip at the screen's edge for the position out of view, pointing to it, the hold an arc round it; its SVG
 * catch box returned. */
function edgeChip(layer: MarkLayer, m: MarkStyle, p: { x: number; y: number; isVisible: boolean }, w: number, h: number, hold: number, isLost: boolean): string {
  // (Behind the camera the projection mirrors: the direction is turned round.)
  let dx = p.x - w / 2, dy = p.y - h / 2;
  if (!p.isVisible) { dx = -dx; dy = -dy; }
  const { x, y } = edgePoint(dx, dy, w, h, 34), a = Math.atan2(dy, dx), r = 15, colour = isLost ? m.chip.lost : m.chip.ours, id = POSITION_CHIP;
  const at = (turn: number, far: number): Pt => ({ x: x + Math.cos(turn) * far, y: y + Math.sin(turn) * far });
  layer.screen.triangle(at(a, r + 11), at(a + 0.5, r), at(a - 0.5, r), { rgb: colour, id });
  layer.screen.disc({ x, y }, r, { rgb: colour, alpha: 0.85, id });
  layer.screen.arc({ x, y }, r, 0, 1, { rgb: m.chip.ink, width: 1.5 });
  layer.screen.segment({ x: x - 3, y: y + 7 }, { x: x - 3, y: y - 8 }, { rgb: m.chip.ink, width: 2 });
  layer.screen.triangle({ x: x - 3, y: y - 8 }, { x: x + 6, y: y - 5 }, { x: x - 3, y: y - 2 }, { rgb: m.chip.ink });
  if (hold > 0 && !isLost) layer.screen.arc({ x, y }, r + 4, 0.75, 0.75 + Math.min(0.9999, hold), { rgb: m.chip.arc, alpha: 0.95, width: 3 });
  return `<g class="pane">${catchBox(x, y, r + 11)}</g>`;
}
