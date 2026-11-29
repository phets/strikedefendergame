/**
 * The threat to the aircraft while a pass is drawn (a video game; Gameplay's spec 5 of 2026-11-28, the owner's own
 * design): no flight path, a floating "!" over the call, in the colour of the threat with the larger share of the
 * forecast loss (amber guns, violet missiles), on a dark disc with a rim of that colour, split into both colours by
 * their shares when both shoot. It drops in and settles, bobs, flashes when the forecast says the aircraft is lost, and
 * shrinks away when the forecast is back to 0. Drawn in the 3D world (src/render/marks), held 24 px inside the screen
 * and moved out from under the watch.
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import type { XY } from '../rules/pattern';

/** What the sign needs of the view: a ground point on the screen, the ground's height, the screen's size, and the
 * box the watch takes (px) where it is drawn. */
export interface SignContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  view(): { w: number; h: number };
  watch?(): { x0: number; y0: number; x1: number; y1: number } | null;
}

/** The threat to the pass drawn: the call's middle, the loss's shares by kind (any units: guns and missiles), and
 * whether the aircraft would be lost. */
export interface SignThreat { centre: XY; guns: number; missiles: number; isLost: boolean }

/** The sign: its height at 1080 px of screen height, its lift over the call and the bob (px, Hz), the drop in and the
 * shrink (px, ms), the flash when lost (Hz), the margin it keeps inside the screen (px). */
const SIGN = { px: 34, lift: 46, bob: 3, bobHz: 1.2, drop: 12, dropMs: 180, goneMs: 150, flashHz: 3, margin: 24 } as const;

/** The "!" sign, keeping its appearing and going from frame to frame. */
export function threatSign() {
  let since = -1, goneAt = -Infinity, last: SignThreat | null = null, shownAt: { x: number; y: number } | null = null;
  return {
    /** Where the sign was last drawn on the screen (px), or null: the call's countdown window keeps clear of it. */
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

/** Back-ease: overshoots a little, then settles (0 to 1). */
const settleOf = (t: number) => { const s = 1.7; return 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2; };

/** The sign drawn: over the call's middle, held inside the screen and out from under the watch; where (px). */
function sign(layer: MarkLayer, c: SignContext, t: SignThreat, inks: { gun: string; missile: string }, m: { now: number; scale: number; settle: number }): { x: number; y: number } | null {
  const base = c.project({ ...t.centre, z: c.heightAt(t.centre.x, t.centre.y) });
  if (!base.isVisible) return null;
  const { w, h } = c.view(), s = m.scale, r = SIGN.px * 0.68 * s;
  const bob = Math.sin((m.now / 1000) * Math.PI * 2 * SIGN.bobHz) * SIGN.bob * s, drop = (1 - settleOf(m.settle)) * SIGN.drop * s;
  let x = base.x, y = base.y - SIGN.lift * s + bob - drop;
  x = Math.min(w - SIGN.margin - r, Math.max(SIGN.margin + r, x));
  y = Math.min(h - SIGN.margin - r, Math.max(SIGN.margin + r, y));
  const watch = c.watch?.();
  if (watch && x + r > watch.x0 && x - r < watch.x1 && y + r > watch.y0 && y - r < watch.y1) x = watch.x0 - r - 4;
  const total = t.guns + t.missiles, gunShare = t.guns / total, main = gunShare >= 0.5 ? inks.gun : inks.missile;
  const flash = t.isLost && Math.sin((m.now / 1000) * Math.PI * 2 * SIGN.flashHz) > 0 ? 1 : 0, at = { x, y };
  layer.screen.disc(at, r, { rgb: '14,8,6', alpha: 0.82, keep: true });
  // The rim: one colour, or the guns' share in amber and the rest in violet, from the top clockwise.
  if (gunShare > 0 && gunShare < 1) {
    layer.screen.arc(at, r, -0.25, -0.25 + gunShare, { rgb: inks.gun, width: 2, keep: true });
    layer.screen.arc(at, r, -0.25 + gunShare, 0.75, { rgb: inks.missile, width: 2, keep: true });
  } else layer.screen.arc(at, r, 0, 1, { rgb: main, width: 2, keep: true });
  layer.screen.text({ x, y: y + s }, '!', { face: 'stencil', px: (SIGN.px / 0.7) * s * 0.8, align: 'centre', ink: { rgb: flash ? '255,255,255' : main, casing: 1.5, under: 1, keep: true } });
  return at;
}
