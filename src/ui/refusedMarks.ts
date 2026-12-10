/**
 * A call refused, drawn in the 3D world (a video game; src/render/marks; src/ui/order.ts): the call's reticle broken
 * into four quarters and a red cross, on the ground as the projector's light (src/ui/thrownKit.ts), and its reason as
 * a glyph on a dark plate beside it on the screen. Never words.
 *
 * @module
 */
import type { Ink, MarkLayer, Pt } from '../render/marks/markLayer';
import type { MarkStyle } from './marks';
import { GEL_THEIRS_INK } from '../render/marks/projector';
import type { XY } from '../rules/pattern';
import { cased, lift, type OrderView } from './orderMarkKit';
import { put, spotOf, thrown } from './thrownKit';

/** The refusal's red, the enemy's own (a call that fires nothing). */
const REFUSED_RGB = '224,72,60';
/** The refusal mark's reticle radius, its quarters' gap from the middle and the cross's half size, px; and its reason's
 * glyph: its plate's middle off the reticle's, its size, px, and the plate's ink. */
const REFUSED = { r: 20, gap: 9, cross: 8, glyph: { x: 40, y: -20, px: 26, plate: '18,22,20', plateAlpha: 0.72 } };
/** The mark on the ground: its quarters' radius and their gap from the middle, the trim of each quarter's ends (turns),
 * the cross's half size and the lines' widths, px (the cross bold), and the lamp's strength for each (over 1: brighter
 * than a line, so the refusal reads at once on the dark forest that refuses the call). */
const THROWN = { r: 24, gap: 12, trim: 0.06, cross: 12, crossPx: 6.4, arcPx: 4.4, arcs: 1.3, crossed: 1.5 } as const;
/** The reasons' glyphs' inks: the hidden gray (the covered vehicle's tree, #408), the smoke's, a coin's gold, the empty
 * magazine's and the rearm arc's (the cursor ring's wait). */
const GLYPH_RGB = { tree: '185,185,180', smoke: '214,214,208', coin: '226,186,72', coinDark: '150,112,30', empty: '210,210,200', wait: '238,196,90' } as const;

/** Why a call is refused, as the mark shows it (src/rules/refusal.ts Refusal, less the lost mission, whose cue is the
 * result; and the drop's roofless teams, which its own marks show). */
export type RefusedWhy = 'covered' | 'inSmoke' | 'noTarget' | 'noMoney' | 'noRounds' | 'notReady';

/** A call refused at ground point `at` (src/rules/refusal.ts refusalOf; the owner's c2 of 2026-12-02, and "silent
 * refusals are bugs"): over the vehicle under forest or in smoke that refuses it, or at the press when nothing of the
 * weapon's class runs, the drop can't be paid or no round is left. The call's reticle broken into four quarters splayed
 * apart, a red cross in the middle, thrown on the ground as the projector's light and whole (at its full strength over
 * the forest that refuses it); never words (the owner's rule: no instruction text). Its reason shows beside it on the
 * screen, and where the world can: the forest on the vehicle's tag and the column's band, the smoke cloud, the empty
 * rounds chip. */
export function refusedMarks(layer: MarkLayer, v: OrderView, m: MarkStyle, at: XY, why?: RefusedWhy, of?: string): void {
  const q = v.project(lift(v, at)), s = spotOf(layer, v, at, THROWN.r + THROWN.gap + 10);
  if (s) {
    // (Its quarters between the screen's axes, the cross's arms pointing into them: the same from every side.)
    for (let j = 0; j < 4; j++) {
      const from = s.turn + j / 4, mid = (from + 0.125) * 2 * Math.PI, c = { x: at.x + Math.sin(mid) * THROWN.gap * s.mpp, y: at.y + Math.cos(mid) * THROWN.gap * s.mpp };
      layer.ground.arc(c, THROWN.r * s.mpp, from + THROWN.trim, from + 0.25 - THROWN.trim, { ...thrown(m.call.rgb, THROWN.arcs, THROWN.arcPx), whole: true });
    }
    for (const way of [1, -1]) layer.ground.segment(put(s, -THROWN.cross, -way * THROWN.cross), put(s, THROWN.cross, way * THROWN.cross), { ...thrown(GEL_THEIRS_INK, THROWN.crossed, THROWN.crossPx), whole: true });
  } else if (q.isVisible) refusedOnScreen(layer, m, q);
  if (why && q.isVisible) reasonGlyph(layer, m, { x: q.x + REFUSED.glyph.x, y: q.y + REFUSED.glyph.y }, why, of);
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

/** The refusal's reason as a glyph on a dark plate centred at `g` (the lead, 2026-12-02: the cross says no, the glyph
 * says why; no text): a tree (under forest), a puff (in smoke), the missing class's silhouette (`of`: none of the
 * weapon's class runs), a coin (the drop can't be paid), an empty magazine (no round left), the rearm arc (not ready). */
function reasonGlyph(layer: MarkLayer, m: MarkStyle, g: Pt, why: RefusedWhy, of?: string): void {
  const s = REFUSED.glyph.px / 2, k = GLYPH_RGB, line = (rgb: string, width = 2.2): Ink => ({ rgb, alpha: 1, width, ...cased(m) });
  layer.screen.rect(g, { x: s + 5, y: s + 5 }, 6, { rgb: REFUSED.glyph.plate, alpha: REFUSED.glyph.plateAlpha, keep: true });
  if (why === 'covered') {
    // A conifer: three tiers and its trunk.
    for (const [top, base, half] of [[-s, -s * 0.35, 0.45], [-s * 0.55, s * 0.15, 0.62], [-s * 0.1, s * 0.62, 0.8]] as const) layer.screen.triangle({ x: g.x, y: g.y + top }, { x: g.x - s * half, y: g.y + base }, { x: g.x + s * half, y: g.y + base }, { rgb: k.tree, alpha: 1, keep: true });
    layer.screen.rect({ x: g.x, y: g.y + s * 0.8 }, { x: s * 0.12, y: s * 0.18 }, 0, { rgb: k.tree, alpha: 1, keep: true });
  } else if (why === 'inSmoke') {
    for (const [dx, dy, r] of [[-0.42, 0.25, 0.42], [0.38, 0.22, 0.45], [0, -0.2, 0.55]] as const) layer.screen.disc({ x: g.x + dx * s, y: g.y + dy * s }, r * s, { rgb: k.smoke, alpha: 0.95, keep: true });
  } else if (why === 'noTarget') {
    // (In the enemy's class colour, never our green: SAM violet, AAA amber, the owner's of 2026-11-28; as the ghosts draw
    // a type: a dark drop, a light rim, then the class's ink.)
    const rgb = !of ? m.enemy.rgb : of.startsWith('sa') ? m.enemy.missile : of.startsWith('zsu') ? m.enemy.gun : m.enemy.rgb, px = REFUSED.glyph.px * 1.15;
    const drawn = !!of && layer.screen.picture({ x: g.x, y: g.y + 1.5 }, of, { px, bold: 2.5, ink: { rgb: '0,0,0', alpha: 0.7, vital: true, keep: true } });
    if (drawn) { layer.screen.picture(g, of!, { px, bold: 1, ink: { rgb: '238,242,246', alpha: 0.55, vital: true, keep: true } }); layer.screen.picture(g, of!, { px, ink: { rgb, alpha: 1, vital: true, keep: true } }); }
    else layer.screen.disc(g, s * 0.6, line(rgb));
  } else if (why === 'noMoney') {
    layer.screen.disc(g, s * 0.85, { rgb: k.coin, alpha: 1, keep: true });
    layer.screen.arc(g, s * 0.62, 0, 1, line(k.coinDark, 1.8));
    layer.screen.segment({ x: g.x, y: g.y - s * 0.38 }, { x: g.x, y: g.y + s * 0.38 }, line(k.coinDark, 2));
  } else if (why === 'noRounds') {
    // A magazine's outline, its round slots empty.
    layer.screen.rect(g, { x: s * 0.42, y: s * 0.9 }, 2, { rgb: k.empty, alpha: 1, width: 2, ...cased(m) });
    for (const dy of [-0.5, 0, 0.5]) layer.screen.arc({ x: g.x, y: g.y + dy * s }, s * 0.2, 0, 1, line(k.empty, 1.4));
  } else {
    // The rearm arc, as the cursor ring fills it.
    layer.screen.arc(g, s * 0.78, 0, 1, line(k.empty, 1.4));
    layer.screen.arc(g, s * 0.78, -0.25, 0.4, line(k.wait, 3.2));
  }
}
