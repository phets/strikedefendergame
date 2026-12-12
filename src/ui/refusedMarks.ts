/**
 * A call refused, drawn in the 3D world (a video game; src/render/marks; src/ui/order.ts): the call's reticle broken
 * into four quarters and a red cross, and its reason as a pictogram beside it, all on the ground as the projector's
 * felt-tip ink (src/ui/thrownKit.ts; the owner, 2026-12-12: no symbol over the table that is not in the world). Never
 * words.
 *
 * @module
 */
import type { Ink, MarkLayer, Pt } from '../render/marks/markLayer';
import type { MarkStyle } from './marks';
import { GEL_THEIRS_INK } from '../render/marks/projector';
import type { XY } from '../rules/pattern';
import { cased, lift, type OrderView } from './orderMarkKit';
import { dotInk, put, spotOf, thrown, type Spot } from './thrownKit';

/** The refusal's red, the enemy's own (a call that fires nothing). */
const REFUSED_RGB = '224,72,60';
/** The refusal mark's reticle radius, its quarters' gap from the middle and the cross's half size, px; and its reason's
 * pictogram: its middle off the reticle's and its size, px. */
const REFUSED = { r: 20, gap: 9, cross: 8, glyph: { x: 44, y: -22, px: 26 } } as const;
/** The mark on the ground: its quarters' radius and their gap from the middle, the trim of each quarter's ends (turns),
 * the cross's half size and the lines' widths, px (the cross bold), and the lamp's strength for each (over 1: brighter
 * than a line, so the refusal reads at once on the dark forest that refuses the call). */
const THROWN = { r: 24, gap: 12, trim: 0.06, cross: 12, crossPx: 6.4, arcPx: 4.4, arcs: 1.3, crossed: 1.5 } as const;
/** The reasons' pictograms' inks: the hidden gray (the covered vehicle's tree, #408), the smoke's, a coin's gold, the
 * empty magazine's. Felt tips on the sheet: each only darkens, a pale one to a grey. */
const GLYPH_RGB = { tree: '60,70,60', smoke: '110,110,104', coin: '206,150,30', coinDark: '120,84,10', empty: '80,80,76' } as const;

/** Why a call is refused, as the mark shows it (src/rules/refusal.ts Refusal, less the lost mission, whose cue is the
 * result; and the drop's roofless teams, which its own marks show). */
export type RefusedWhy = 'covered' | 'inSmoke' | 'noTarget' | 'noMoney' | 'noRounds' | 'notReady';

/** A call refused at ground point `at` (src/rules/refusal.ts refusalOf; the owner's c2 of 2026-12-02, and "silent
 * refusals are bugs"): over the vehicle under forest or in smoke that refuses it, or at the press when nothing of the
 * weapon's class runs, the drop can't be paid or no round is left. The call's reticle broken into four quarters splayed
 * apart, a red cross in the middle, thrown on the ground as the projector's light and whole (at its full strength over
 * the forest that refuses it); never words (the owner's rule: no instruction text). Its reason shows beside it on the
 * screen, and where the world can: the forest on the vehicle's tag and the column's band, the smoke cloud, the empty
 * rounds on the shelf. */
export function refusedMarks(layer: MarkLayer, v: OrderView, m: MarkStyle, at: XY, why?: RefusedWhy, of?: string): void {
  const q = v.project(lift(v, at)), s = spotOf(layer, v, at, REFUSED.glyph.x + REFUSED.glyph.px);
  if (s) {
    // (Its quarters between the screen's axes, the cross's arms pointing into them: the same from every side.)
    for (let j = 0; j < 4; j++) {
      const from = s.turn + j / 4, mid = (from + 0.125) * 2 * Math.PI, c = { x: at.x + Math.sin(mid) * THROWN.gap * s.mpp, y: at.y + Math.cos(mid) * THROWN.gap * s.mpp };
      layer.ground.arc(c, THROWN.r * s.mpp, from + THROWN.trim, from + 0.25 - THROWN.trim, { ...thrown(m.call.rgb, THROWN.arcs, THROWN.arcPx), whole: true });
    }
    for (const way of [1, -1]) layer.ground.segment(put(s, -THROWN.cross, -way * THROWN.cross), put(s, THROWN.cross, way * THROWN.cross), { ...thrown(GEL_THEIRS_INK, THROWN.crossed, THROWN.crossPx), whole: true });
    if (why) reasonGlyph(layer, s, why, m, of);
  } else if (q.isVisible) refusedOnScreen(layer, m, q);
}

/** The refusal past the marks' ground, at screen point `q`: the broken reticle and the red cross, inked. */
function refusedOnScreen(layer: MarkLayer, m: MarkStyle, q: Pt): void {
  const { r, gap, cross } = REFUSED, arc: Ink = { rgb: m.call.rgb, alpha: 0.75, width: 3.5, ...cased(m) };
  for (let j = 0; j < 4; j++) {
    const mid = ((j + 0.5) / 4) * 2 * Math.PI, ox = Math.cos(mid) * gap, oy = Math.sin(mid) * gap;
    layer.screen.arc({ x: q.x + ox, y: q.y + oy }, r, j / 4 + 0.05, (j + 1) / 4 - 0.05, arc);
  }
  const ink: Ink = { rgb: REFUSED_RGB, alpha: 1, width: 4.5, ...cased(m) };
  layer.screen.segment({ x: q.x - cross, y: q.y - cross }, { x: q.x + cross, y: q.y + cross }, ink);
  layer.screen.segment({ x: q.x - cross, y: q.y + cross }, { x: q.x + cross, y: q.y - cross }, ink);
}

/** The refusal's reason as a pictogram in felt tip on the sheet beside the mark at spot `sp` (the lead, 2026-12-02: the
 * cross says no, the glyph says why; no text): a conifer (under forest), puffs (in smoke), a dot in the missing class's
 * ink (none of the weapon's class runs; `of` its type), a coin (the drop can't be paid), an empty magazine (no round
 * left), the rearm arc (not ready). */
function reasonGlyph(layer: MarkLayer, sp: Spot, why: RefusedWhy, m: MarkStyle, of?: string): void {
  const s = REFUSED.glyph.px / 2, k = GLYPH_RGB, gx = REFUSED.glyph.x, gy = REFUSED.glyph.y, mpp = sp.mpp;
  const at = (x: number, y: number) => put(sp, gx + x * s, gy + y * s), line = (rgb: string, px = 2.4): Ink => ({ ...thrown(rgb, 1.2, px), whole: true });
  const ring = (x: number, y: number, r: number, rgb: string, from = 0, to = 1, px = 2.4) => layer.ground.arc(at(x, y), r * s * mpp, sp.turn - 0.25 + from, sp.turn - 0.25 + to, line(rgb, px));
  if (why === 'covered') {
    // A conifer: three tiers and its trunk.
    for (const [top, base, half] of [[-1, -0.35, 0.45], [-0.55, 0.15, 0.62], [-0.1, 0.62, 0.8]] as const) layer.ground.polyline([at(0, top), at(-half, base), at(half, base), at(0, top)], line(k.tree));
    layer.ground.segment(at(0, 0.62), at(0, 1), line(k.tree, 3));
  } else if (why === 'inSmoke') {
    for (const [dx, dy, r] of [[-0.42, 0.25, 0.42], [0.38, 0.22, 0.45], [0, -0.2, 0.55]] as const) ring(dx, dy, r, k.smoke);
  } else if (why === 'noTarget') {
    // (In the enemy's class colour, never our blue: SAM violet, AAA amber, the owner's of 2026-11-28.)
    const rgb = !of ? m.enemy.rgb : of.startsWith('sa') ? m.enemy.missile : of.startsWith('zsu') ? m.enemy.gun : m.enemy.rgb;
    layer.ground.arc(at(0, 0), 0.3 * s * mpp, 0, 1, { ...dotInk(rgb, 1.2, 0.6 * s), whole: true });
    ring(0, 0, 0.75, rgb);
  } else if (why === 'noMoney') {
    ring(0, 0, 0.8, k.coin, 0, 1, 2.8);
    layer.ground.segment(at(0, -0.4), at(0, 0.4), line(k.coinDark, 2.4));
  } else if (why === 'noRounds') {
    // A magazine's outline, its round slots empty.
    layer.ground.polyline([at(-0.42, -0.9), at(0.42, -0.9), at(0.42, 0.9), at(-0.42, 0.9), at(-0.42, -0.9)], line(k.empty));
    for (const dy of [-0.5, 0, 0.5]) ring(0, dy, 0.2, k.empty, 0, 1, 1.6);
  } else {
    // The rearm arc, as the cursor ring fills it.
    ring(0, 0, 0.78, k.empty, 0, 1, 1.6);
    ring(0, 0, 0.78, m.call.rgb, 0, 0.65, 3.2);
  }
}
