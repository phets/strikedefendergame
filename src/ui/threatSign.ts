/**
 * The threat to the aircraft while a pass is drawn (a video game; Gameplay's spec 5 of 2026-11-28, the owner's own
 * design): no flight path, a bold "!" over the call, in the colour of the threat with the larger share of the forecast
 * loss (amber guns, violet missiles), its dot in the other's when both shoot. Written in felt tip on the projector's sheet, so it lies on the ground as ink (the owner, 2026-12-12: no symbol
 * over the table that is not in the world): it grows in, flashes when the forecast says the aircraft is lost, and
 * shrinks away when the forecast is back to 0.
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import { put, spotOf, thrown } from './thrownKit';
import type { XY } from '../rules/pattern';

/** What the sign needs of the view: a ground point on the screen, the ground's height, the screen's size, and the
 * box the watch takes (px) where it is drawn. */
interface SignContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
  view(): { w: number; h: number };
  watch?(): { x0: number; y0: number; x1: number; y1: number } | null;
}

/** The threat to the pass drawn: the call's middle, the loss's shares by kind (any units: guns and missiles), and
 * whether the aircraft would be lost. */
export interface SignThreat { centre: XY; guns: number; missiles: number; isLost: boolean }

/** The sign: its lift over the call at 1080 px of screen height (px), its growing in and its shrinking away (ms), the
 * flash when lost (Hz). */
const SIGN = { lift: 84, dropMs: 180, goneMs: 150, flashHz: 3 } as const;

/** The "!" sign, keeping its appearing and going from frame to frame. */
export function createThreatSign() {
  let since = -1, goneAt = -Infinity, last: SignThreat | null = null, shownAt: { x: number; y: number } | null = null;
  return {
    /** Where the sign was last drawn on the screen (px), or null: the hit vignette stands beside it. */
    at: () => shownAt,
    /** The sign for `threat` (null: no loss forecast) added to `layer`, `inks` the guns' and missiles' colours. */
    draw(layer: MarkLayer, c: SignContext, threat: SignThreat | null, inks: { gun: string; missile: string }, now: number): void {
      const isOn = !!threat && threat.guns + threat.missiles > 0;
      if (isOn && since < 0) since = now;
      if (!isOn && since >= 0) { since = -1; goneAt = now; }
      if (isOn) last = threat;
      const shrink = isOn ? 1 : 1 - Math.min(1, (now - goneAt) / SIGN.goneMs);
      shownAt = null;
      if (!last || shrink <= 0) return;
      const age = isOn ? now - since : Infinity, scale = (c.view().h / 1080) * shrink;
      shownAt = sign(layer, c, last, inks, { now, scale, settle: age < SIGN.dropMs ? age / SIGN.dropMs : 1 });
    },
  };
}

/** The sign written on the sheet: its height and line, px, and how strong it is at a flash's low. */
const INKED = { px: 48, line: 6, low: 0.35 } as const;

/** A threat's colour as a felt tip on the sheet: the same hue, its light half held back (an amber ink lets a pale
 * field's yellow through and is lost on it; ink only darkens, so it must take light away to read). */
export const deepInk = (rgb: string): string => rgb.split(',').map(c => Math.round(Number(c) * 0.62)).join(',');

/** The sign drawn on the ground as the projector's felt-tip ink: a bold "!" over the call's middle, its stroke in the
 * colour of the threat with the larger share, its dot in the other's when both shoot; flashing when the aircraft would
 * be lost. Where it stands on the screen (px), or null. */
function sign(layer: MarkLayer, c: SignContext, t: SignThreat, inks: { gun: string; missile: string }, m: { now: number; scale: number; settle: number }): { x: number; y: number } | null {
  const k = INKED, h = k.px * m.scale * (0.6 + 0.4 * m.settle), lift = SIGN.lift * m.scale, s = spotOf(layer, c, t.centre, lift + h);
  if (!s || h < 2) return null;
  const total = t.guns + t.missiles, gunShare = t.guns / total, main = gunShare >= 0.5 ? inks.gun : inks.missile, other = gunShare > 0 && gunShare < 1 ? (main === inks.gun ? inks.missile : inks.gun) : main;
  const alpha = t.isLost && Math.sin((m.now / 1000) * Math.PI * 2 * SIGN.flashHz) <= 0 ? k.low : 1, ink = (rgb: string) => ({ ...thrown(deepInk(rgb), alpha * 1.3, k.line), whole: true });
  // (Its stroke from the top down to two thirds, its dot under it: the sheet's own "!", inkWriting.ts, drawn in two inks.)
  layer.ground.segment(put(s, 0, -lift - h / 2), put(s, 0, -lift + h * 0.16), ink(main));
  layer.ground.segment(put(s, 0, -lift + h * 0.38), put(s, 0, -lift + h * 0.42), ink(other));
  const q = c.project({ ...put(s, 0, -lift), z: c.heightAt(t.centre.x, t.centre.y) });
  return q.isVisible ? { x: q.x, y: q.y } : null;
}
