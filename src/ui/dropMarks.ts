/**
 * The C-130 drop's marks drawn in the 3D world (a video game; the UI expert's FINAL-SPEC of 2026-11-28, the owner's pick
 * "A + C"): while a drop is aimed or drawn, each team's target house is lit (a soft spill of light round it, its outline
 * glowing, its own roof faces tinted our blue with a crisp edge, a pennant with the team's pips on its roof) and a
 * ghost canopy hangs over it; every free roof within reach carries a faint rim; each aim is a blue disc with the team's
 * pips and a dotted drift line to its house, or a hollow dashed ring where a team finds no house: the disc, the rings
 * and the drift line on the ground as the projector's light (src/ui/thrownKit.ts), the pips on the screen over them.
 *
 * - **Sizes** follow the mock's zoom scale L (1 close, 0.35 far), from the metres a px covers at the house.
 * - **Far off,** the canopy is simplified, not shrunk: under DOME.far px wide a clean dome, two lines, no gores, never
 *   smaller than DOME.least.
 * - **Neighbours never merge:** placed front to back on the screen, each canopy takes the first of its spots (plain,
 *   leaning, leaning and lifted, leaning further, lifted) clear of the canopies placed and of the other houses and
 *   their pennants; its lines still end at its own roof's middle.
 *
 * Every colour is `keep`: the plan is made paused, and it must read on the drained world.
 *
 * @module
 */
import type { Ink, MarkLayer, Pt } from '../render/marks/markLayer';
import type { XY } from '../rules/pattern';
import { spotOf as groundSpot, thrown } from './thrownKit';

/** What the marks need of the view. */
interface DropContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
}

/** A team's house: its outline (x, y pairs, m), its middle, its roof's height (m, above sea level) and its own (m). */
export interface DropHouse { ring: ArrayLike<number>; centre: XY; roof: number; high: number }

/** The drop being drawn: each aim (one a team, in order) and its house (null: it finds none), whether the drop may be
 * released, and the free roofs within reach. */
export interface DropView { aims: XY[]; houses: (DropHouse | null)[]; isValid: boolean; reachable: DropHouse[] }

/** The spec's colours. */
const DROP_INK = { blue: '74,138,216', rim: '120,180,255', line: '150,205,255', light: '234,244,255', canopy: '190,220,255', refused: '178,182,188', mast: '20,26,34' } as const;
/** The lit house's own light (the lead's review of #277: lit like a house, warm, never the reachable rims' blue): its
 * spill on the ground, its roof's glow, its roof's lit edge. */
const LIT = { spill: '255,186,104', glow: '255,206,140', edge: '255,236,200' } as const;
/** The canopy: its real span (m), its height of its width, the width under which it is drawn simplified, the least
 * width and height, px; the space over the pennant's top (px at L 1, least). */
const DOME = { span: 9, high: 0.45, far: 40, least: { w: 30, h: 14 }, gap: 36, gapLeast: 10, pad: 3 } as const;
/** The pennant's mast and cloth (px at L 1, the part that does not scale, least). */
const PENNANT = { mast: 34, mastAdd: 12, mastLeast: 18, cloth: 18, clothAdd: 6, clothLeast: 11 } as const;

/** The scale L of the mock from the metres a px covers at a house: 1 close up, 0.35 far off. */
export const zoomOf = (mpp: number): number => Math.min(1, Math.max(0.35, 0.8 / Math.max(1e-3, mpp)));

/** A box on the screen, px. */
interface Box { x0: number; y0: number; x1: number; y1: number }
/** Whether two boxes overlap, each grown by `pad`. */
const overlaps = (a: Box, b: Box, pad: number) => a.x0 - pad < b.x1 && b.x0 - pad < a.x1 && a.y0 - pad < b.y1 && b.y0 - pad < a.y1;

/** A target placed on the screen: its house, team, where its roof's middle is (px), its L and canopy size, the box its
 * house and pennant take. */
interface Placed { house: DropHouse; team: number; at: Pt; anchor: number; mpp: number; l: number; mast: number; cloth: number; w: number; h: number; houseBox: Box; depth: number }

/** The drop's marks added to `layer` for this frame. */
export function mountDropMarks(layer: MarkLayer, c: DropContext, v: DropView): void {
  const strength = v.isValid ? 1 : 0.55;
  for (const r of v.reachable) layer.ground.roof(r.ring, r.high, { rgb: DROP_INK.rim, alpha: 0.5, width: 1.3, keep: true });
  const placed = v.houses.flatMap((h, k) => (h ? [place(layer, c, h, k + 1)] : [])).filter((p): p is Placed => !!p).sort((a, b) => a.depth - b.depth);
  for (const p of placed) litHouse(layer, c, p, strength);
  const domes: Box[] = [];
  for (const p of placed) canopy(layer, p, spotOf(p, placed, domes), strength);
  v.aims.forEach((a, k) => aim(layer, c, a, k + 1, v.houses[k] ?? null, strength));
}

/** A target's place on the screen and its sizes; null when its roof is not in front of the camera. */
function place(layer: MarkLayer, c: DropContext, h: DropHouse, team: number): Placed | null {
  const top = { x: h.centre.x, y: h.centre.y, z: h.roof }, at = c.project(top);
  if (!at.isVisible) return null;
  const mpp = c.metresPerPx(top), l = zoomOf(mpp);
  const mast = Math.max(PENNANT.mastLeast, PENNANT.mast * l + PENNANT.mastAdd), cloth = Math.max(PENNANT.clothLeast, PENNANT.cloth * l + PENNANT.clothAdd);
  const w = Math.max(DOME.least.w, DOME.span / mpp), h2 = Math.max(DOME.least.h, w * DOME.high);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < h.ring.length; k += 2) { const q = c.project({ x: h.ring[k]!, y: h.ring[k + 1]!, z: h.roof }); x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
  // (The house's box and its pennant's, standing over its middle.)
  const houseBox = { x0: Math.min(x0, at.x), y0: Math.min(y0, at.y - mast), x1: Math.max(x1, at.x + cloth), y1 };
  return { house: h, team, at, anchor: layer.anchorAt({ ...top, z: h.roof + 1 }), mpp, l, mast, cloth, w, h: h2, houseBox, depth: mpp };
}

/** The lit house: the light spilled round it, its outline glowing, its roof tinted with a crisp edge, its pennant. */
function litHouse(layer: MarkLayer, c: DropContext, p: Placed, strength: number): void {
  const h = p.house, ring = Array.from({ length: h.ring.length / 2 + 1 }, (_, k) => ({ x: h.ring[(2 * k) % h.ring.length]!, y: h.ring[(2 * k + 1) % h.ring.length]! }));
  const reach = Math.max(...ring.map(q => Math.hypot(q.x - h.centre.x, q.y - h.centre.y))), spill = Math.max(reach * 1.5, 13 * p.mpp);
  const keep = (ink: Ink): Ink => ({ ...ink, alpha: (ink.alpha ?? 1) * strength, keep: true });
  // (Lit warm: a soft spill of house light on the ground round it, a low warm glow round its foot, its roof warmed and
  // its edge catching the light.)
  layer.ground.disc(h.centre, spill, keep({ rgb: LIT.spill, alpha: 0.32, metres: spill }));
  layer.ground.polyline(ring, keep({ rgb: LIT.spill, alpha: 0.45, width: p.l > 0.6 ? 7 : 5, glow: 1 }));
  layer.ground.roof(h.ring, h.high, keep({ rgb: LIT.glow, alpha: 0.32 }));
  layer.ground.roof(h.ring, h.high, keep({ rgb: LIT.edge, alpha: 0.9, width: p.l > 0.6 ? 2 : 1.5 }));
  // The pennant: a dark mast on the roof, a blue cloth with a light edge, the team's pips printed on it.
  const top = { x: 0, y: -p.mast }, tip = { x: p.cloth, y: -p.mast + p.cloth * 0.32 }, foot = { x: 0, y: -p.mast + p.cloth * 0.64 };
  layer.screen.segment({ x: 0, y: 0 }, top, keep({ rgb: DROP_INK.mast, width: 2.5 }), p.anchor);
  layer.screen.triangle(top, tip, foot, keep({ rgb: DROP_INK.blue }), p.anchor);
  layer.screen.polyline([top, tip, foot, top], keep({ rgb: DROP_INK.light, width: 1.2 }), p.anchor);
  pips(layer, { x: p.cloth * 0.36, y: -p.mast + p.cloth * 0.32 }, p.team, Math.max(1.2, p.cloth * 0.09), p.cloth * 0.2, keep({ rgb: '255,255,255' }), p.anchor, true);
  void c;
}

/** The team's pips (1 to 3 dots) round `at`, `r` px each, `step` apart, in a row (`down`: along the cloth's height). */
function pips(layer: MarkLayer, at: Pt, team: number, r: number, step: number, ink: Ink, anchor: number, down = false): void {
  for (let k = 0; k < team; k++) { const o = (k - (team - 1) / 2) * step; layer.screen.disc(down ? { x: at.x - Math.abs(o) * 0.3, y: at.y + o } : { x: at.x + o, y: at.y }, r, ink, anchor); }
}

/** The spot a target's canopy takes (its rim's middle from its roof's middle, px): the first of the spec's spots whose
 * dome is clear of the domes placed and of the other houses (with their pennants); the dome taken added to `domes`. */
function spotOf(p: Placed, all: readonly Placed[], domes: Box[]): Pt {
  const lift = -(p.mast + Math.max(DOME.gapLeast, DOME.gap * p.l + 2)), w = p.w, h = p.h;
  const tries: Pt[] = [{ x: 0, y: 0 }, { x: -1.3 * w, y: 0 }, { x: 1.3 * w, y: 0 }, { x: -1.3 * w, y: -h }, { x: 1.3 * w, y: -h }, { x: -2.4 * w, y: 0 }, { x: 2.4 * w, y: 0 }, { x: 0, y: -h }, { x: 0, y: -2 * h }];
  const boxAt = (o: Pt): Box => ({ x0: p.at.x + o.x - w / 2, y0: p.at.y + lift + o.y - h, x1: p.at.x + o.x + w / 2, y1: p.at.y + lift + o.y });
  const others = all.filter(q => q !== p).map(q => q.houseBox);
  const free = tries.find(o => { const b = boxAt(o); return !domes.some(d => overlaps(b, d, DOME.pad)) && !others.some(d => overlaps(b, d, DOME.pad)); }) ?? tries[0]!;
  domes.push(boxAt(free));
  return { x: free.x, y: lift + free.y };
}

/** The ghost canopy at `rim` (its rim's middle from the roof's middle, px): its fill, its edge, its gores close up, its
 * lines down to the roof's middle. */
function canopy(layer: MarkLayer, p: Placed, rim: Pt, strength: number): void {
  const isFar = p.w < DOME.far, half = p.w / 2, h = p.h, keep = (ink: Ink): Ink => ({ ...ink, alpha: (ink.alpha ?? 1) * strength, keep: true });
  layer.screen.dome(rim, half, h, keep({ rgb: DROP_INK.canopy, alpha: isFar ? 0.55 : 0.42 }), p.anchor);
  layer.screen.dome(rim, half, h, keep({ rgb: DROP_INK.light, width: isFar ? 1.4 : 1.6 }), p.anchor);
  if (!isFar) for (const g of [-0.5, 0, 0.5]) layer.screen.quad({ x: rim.x, y: rim.y - h }, { x: rim.x + g * half * 0.9, y: rim.y - h * 0.6 }, { x: rim.x + g * half, y: rim.y }, keep({ rgb: DROP_INK.light, alpha: 0.35, width: 1 }), p.anchor);
  const ends = isFar ? [-1, 1] : [-1, -0.35, 0.35, 1];
  for (const e of ends) layer.screen.segment({ x: rim.x + e * half, y: rim.y }, { x: 0, y: 0 }, keep({ rgb: DROP_INK.light, alpha: 0.6, width: 1 }), p.anchor);
}

/** A team's aim on the ground: its ring's radius and the "no house" ring's, px; the rings' lines, px; the hollow
 * ring's dashes and the drift line's dots, px (their gaps wide enough that the light's glow leaves them open). */
const AIM = { r: 10, bare: 21, px: 3, barePx: 2.8, dash: [6, 7] as const, driftPx: 2.2, dots: [2, 6] as const } as const;

/** A team's aim: a blue ring of light round its pips (no disc in it: a disc of light under a light ring was one white
 * blob on a lit roof, the pips lost in it), and a dotted drift line to its house; a larger dashed ring, grey (clear of
 * the lane's end rings it may lie round), with its pips where it finds none. On the ground, the projector's light; the pips on the screen. */
function aim(layer: MarkLayer, c: DropContext, a: XY, team: number, house: DropHouse | null, strength: number): void {
  const anchor = layer.anchorAt({ ...a, z: c.heightAt(a.x, a.y) + 2 }), keep = (ink: Ink): Ink => ({ ...ink, alpha: (ink.alpha ?? 1) * strength, keep: true, vital: true });
  const s = groundSpot(layer, c, a, AIM.bare + 8);
  if (!house) {
    if (s) layer.ground.arc(a, AIM.bare * s.mpp, 0, 1, { ...thrown(DROP_INK.refused, strength, AIM.barePx), dash: AIM.dash, whole: true });
    else layer.screen.arc({ x: 0, y: 0 }, 11, 0, 1, keep({ rgb: DROP_INK.refused, width: 1.6, dash: [4, 3] }), anchor);
    pips(layer, { x: 0, y: 0 }, team, 1.6, 4.2, keep({ rgb: DROP_INK.refused }), anchor);
    return;
  }
  layer.ground.segment(a, house.centre, { ...thrown(DROP_INK.rim, strength, AIM.driftPx), dash: AIM.dots });
  if (s) layer.ground.arc(a, AIM.r * s.mpp, 0, 1, { ...thrown(DROP_INK.rim, strength, AIM.px), whole: true });
  else {
    layer.screen.disc({ x: 0, y: 0 }, 8.5, keep({ rgb: DROP_INK.blue }), anchor);
    layer.screen.arc({ x: 0, y: 0 }, 8.5, 0, 1, keep({ rgb: DROP_INK.light, width: 1.6 }), anchor);
  }
  pips(layer, { x: 0, y: 0 }, team, 1.4, 3.6, keep({ rgb: '255,255,255' }), anchor);
}

/** A house we hold: its house and how much of its team is left (0 to 1). */
export interface HeldHouse { house: DropHouse; health: number }

/** The hit-point blocks under a held house's flag: how many, each one's size and gap, px. */
const BLOCKS = { count: 3, w: 6, h: 4, gap: 2 } as const;

/** The houses we hold, always (the spec's item 6: a steady state, never the target's glow): a plain rim round the roof
 * at 90 %, a small square blue flag on a dark pole, and three hit-point blocks under it, lit for what is left. */
export function heldMarks(layer: MarkLayer, c: DropContext, held: readonly HeldHouse[]): void {
  for (const { house: h, health } of held) {
    const top = { x: h.centre.x, y: h.centre.y, z: h.roof }, at = c.project(top);
    if (!at.isVisible) continue;
    const anchor = layer.anchorAt({ ...top, z: h.roof + 1 }), keep = (ink: Ink): Ink => ({ ...ink, keep: true, vital: true });
    layer.ground.roof(h.ring, h.high, { rgb: DROP_INK.rim, alpha: 0.9, width: 1.6, keep: true });
    layer.screen.segment({ x: 0, y: 0 }, { x: 0, y: -22 }, keep({ rgb: DROP_INK.mast, width: 2 }), anchor);
    layer.screen.rect({ x: 5, y: -18 }, { x: 5, y: 4 }, 0.5, keep({ rgb: DROP_INK.blue, casing: 1, under: 0.8 }), anchor);
    const lit = Math.ceil(Math.max(0, Math.min(1, health)) * BLOCKS.count - 1e-6), row = BLOCKS.count * BLOCKS.w + (BLOCKS.count - 1) * BLOCKS.gap;
    for (let k = 0; k < BLOCKS.count; k++) {
      const x = -row / 2 + k * (BLOCKS.w + BLOCKS.gap) + BLOCKS.w / 2;
      layer.screen.rect({ x, y: 8 }, { x: BLOCKS.w / 2, y: BLOCKS.h / 2 }, 0.5, keep(k < lit ? { rgb: DROP_INK.rim, casing: 1, under: 0.8 } : { rgb: '30,36,44', alpha: 0.85 }), anchor);
    }
  }
}
