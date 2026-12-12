/**
 * The position the player holds, drawn in the 3D world (a video game; src/render/marks): what positionSvg drew over
 * the picture, the same shapes in the same style's look (src/ui/marks.ts), as the world's marks:
 *
 * - the reticle (the console): its tint and its ring by quarters (lit while that quarter of the hold is left), and a
 *   flag at its centre, all on the ground as the projector's felt-tip ink (the owner, 2026-12-12: no symbol over the
 *   table that is not in the world; the cross-hair, drop line and flag tag that stood on the screen are gone);
 * - the disc (the kit): its tint, rim and hold's arc on the ground, its flag post on the screen;
 * - off the screen, nothing here: an arrow on the ground at the screen's edge points to it (src/ui/edgeInk.ts).
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import { GEL_OURS_INK, THROWN_WIDTH } from '../render/marks/projector';
import { appearedShare, marksNow, mixRgb, type MarkStyle } from './marks';
import type { PositionContext, PositionState } from './position';
import { put, spotOf, thrown } from './thrownKit';

/** The position `s` added to `layer` for this frame (nothing when its centre is off the screen: src/ui/edgeInk.ts
 * points to it). Returns '' (no SVG of its own). */
export function positionMarks(layer: MarkLayer, c: PositionContext & { metresPerPx(p: { x: number; y: number; z: number }): number }, s: PositionState): string {
  const m = marksNow(), p = m.position, isLost = s.hold <= 0, { w, h } = c.view(), centre = c.project({ x: s.x, y: s.y, z: c.heightAt(s.x, s.y) });
  if (!(centre.isVisible && centre.x >= 0 && centre.x <= w && centre.y >= 0 && centre.y <= h)) return '';
  if (s.isInWorld && !p.overWorld) return '';
  const rgb = isLost ? p.lost : mixRgb(p.calm, p.pressed, pulseOf(s));
  if (p.shape === 'reticle') reticle(layer, c, m, s);
  else disc(layer, m, s, rgb, layer.anchorAt({ x: s.x, y: s.y, z: c.heightAt(s.x, s.y) }));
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

/** The flag at the reticle's centre: its pole's height, the pennant's length and half its height, its line, px. */
const FLAG = { pole: 30, length: 17, half: 5.5, line: 2.6 } as const;

/** The console's reticle, on the ground as the projector's felt-tip ink (in our gel's blue while it is calm): its tint
 * and its ring, one line as the front's zones' outlines are (Ink.thrown, their width), lit as far round as the hold
 * left by quarters and dim past it; a flag at its centre, its pennant inked in. */
function reticle(layer: MarkLayer, c: PositionContext & { metresPerPx(p: { x: number; y: number; z: number }): number }, m: MarkStyle, s: PositionState): void {
  const p = m.position, isLost = s.hold <= 0, hold = Math.max(0, Math.min(1, s.hold)), a = appearedShare(m, `position ${s.x} ${s.y}`), at = { x: s.x, y: s.y };
  const r = s.radius * (1 + 0.25 * (1 - a));
  // (On the ground the projector's own blue, the front's zones'; pressed and lost as the style's.)
  const gel = isLost ? p.lost : mixRgb(GEL_OURS_INK, p.pressed, pulseOf(s));
  if (p.fill > 0) layer.ground.disc(at, r, { rgb: gel, alpha: p.fill * a, vital: true });
  // (The quarters of the hold left, each whole quarter lit: one arc; the rest dim: one more. Whole when it is all held.)
  const lit = isLost ? 1 : Math.min(4, Math.ceil(hold * 4 - 1e-9)) / 4, ring = { rgb: gel, width: THROWN_WIDTH, vital: true, thrown: true };
  if (lit > 0) layer.ground.arc(at, r, 0, lit, { ...ring, alpha: p.rimAlpha * a });
  if (lit < 1) layer.ground.arc(at, r, lit, 1, { ...ring, alpha: p.rimDim * a });
  // The flag: its pole up the screen from the centre, its pennant to the right, inked in.
  const f = spotOf(layer, c, at, FLAG.pole + FLAG.length);
  if (!f) return;
  const ink = { ...thrown(gel, a, FLAG.line), whole: true, vital: true }, foot = put(f, 0, 0), top = put(f, 0, -FLAG.pole);
  const pennant = [top, put(f, FLAG.length, -FLAG.pole + FLAG.half), put(f, 0, -FLAG.pole + 2 * FLAG.half)];
  layer.ground.segment(foot, top, ink);
  layer.ground.fill(pennant, { rgb: gel, alpha: 0.55 * a, whole: true, vital: true });
  layer.ground.polyline([...pennant, top], ink);
}
