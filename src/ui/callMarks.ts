/**
 * The call's pattern drawn in the 3D world (a video game; src/render/marks): what src/ui/order.ts drew over the picture
 * as SVG, in the same style's look (src/ui/marks.ts), as the world's marks, so the enemy's ghosts (src/ui/columnMarks.ts)
 * lie over it by draw order: its tinted area is laid on the ground (whole: over trees and roofs, as before), and the
 * ghosts, flat bullseyes on the ground too, are added after it. The call's countdown window stays with order.ts.
 *
 * - **The lane** (the console): its area tinted, its edge, the line from A to B with range ticks across it, a ring at A
 *   and a larger one at the aim point B, a dot at each impact: all on the ground, following the terrain, as the
 *   projector's felt-tip ink in the aiming green (src/ui/thrownKit.ts; src/render/marks/projector.ts GEL_AIM_INK).
 * - **The plain call** (the kit): its outline tinted and stroked, or its line, and the impact marks.
 * - **A gun's burst on film** (the black aim, `?aim=black`; the owner, 2026-12-12): a gun's salvo is one hand-drawn
 *   spiky black outline round its zone, nothing else (no tint, no dots, no ring at the drag's end: it implied a way the
 *   salvo has not); `&burst=fill` fills it grey instead, to compare. It lies on one disc of film, centred.
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import type { WeaponSpec } from '../rules/spec';
import { offset, outlineOf, type Laid, type XY } from '../rules/pattern';
import { appearedShare, type MarkStyle } from './marks';
import { isOnGround } from '../render/marks/markLayout';
import { spotOf, thrown } from './thrownKit';
import { FILM, FILM_INKS } from '../render/marks/projector';
import { createRng } from '../rules/rng';

/** What the call's marks need of the view: a ground point on the screen, the ground's height, the metres a px covers. */
interface CallContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
}

/** A call to draw: as laid, where each hit is aimed, its weapon, its strength (1 drawn, the style's `pending` once
 * ordered), and its key (its appearing is kept by it: src/ui/marks.ts appear). */
interface CallMark { laid: Laid; aims: readonly XY[]; weapon: WeaponSpec; alpha: number; key: string;
  /** The preview under the pointer before any press: a sketch in the style's `call.previewRgb`, its edge half as wide again on a pale under-stroke, its fill a third. */
  isMuted?: boolean }

/** The share of a hatched area's colour the hatching gives it (its lines' width over their spacing, at their strength). */
const HATCH_SHARE = 0.16;
/** A lane's band is never thinner than this many px either side of its line. */
const BAND_PX = 11;

/** The area a lane covers: the pattern's own outline, else a band `half` m either side of its line, round at its ends. */
function laneArea(w: WeaponSpec, laid: Laid, half: number): XY[] {
  return outlineOf(w.pattern, laid) ?? band(laid, half);
}

/** A band `half` m either side of `laid`'s line, round at its ends (its edge's points, convex). */
function band(laid: Laid, half: number): XY[] {
  const end = offset(laid.start, laid.heading, laid.length, 0), cap = (at: XY, from: number) => Array.from({ length: 9 }, (_, j) => { const t = ((from + j * 22.5) * Math.PI) / 180; return offset(at, laid.heading, Math.cos(t) * half, Math.sin(t) * half); });
  return [...cap(end, -90), ...cap(laid.start, 90)];
}

/** The preview on film (its ink one of FILM_INKS: the owner's black aim, 2026-12-12): drawn in the aim's own black on
 * its own cutout, a lighter hand than the call drawn (its strokes `stroke` times as wide, its dots `dot` times, its
 * tint `fill` of the drawn call's), so a press still reads as the call inked in; no pale under-stroke (the film's cut
 * holds it apart from the trees and roofs). */
const FILM_PREVIEW = { stroke: 0.55, dot: 0.7, fill: 0.5 } as const;

/** The weight of a call's strokes and dots (1 drawn; FILM_PREVIEW's for a preview on film). */
const weightOf = (m: MarkStyle, call: CallMark) => (call.isMuted && FILM_INKS.has(m.call.rgb) ? FILM_PREVIEW : { stroke: 1, dot: 1 });

/** Whether a call of weapon `w` is drawn as a gun's burst in style `m` (the black aim's salvo: burst()). */
export const isBurst = (m: MarkStyle, w: WeaponSpec) => w.pattern.shape === 'salvo' && FILM_INKS.has(m.call.rgb);

/** The call `call` added to `layer` in style `m`. */
export function mountCallMarks(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark): void {
  const k = m.call, onFilm = FILM_INKS.has(k.previewRgb), f = onFilm ? FILM_PREVIEW.fill : 1 / 3;
  const style = call.isMuted ? { ...m, call: { ...k, rgb: k.previewRgb, core: k.previewRgb, edge: k.edge * (onFilm ? FILM_PREVIEW.stroke : 1.5), line: k.line * (onFilm ? FILM_PREVIEW.stroke : 1), fill: k.fill * f, fillDense: k.fillDense * f, area: k.area * f } } : m;
  if (m.call.shape === 'lane' && isBurst(style, call.weapon)) burst(layer, c, style, call);
  else if (m.call.shape === 'lane') lane(layer, c, style, call);
  else plain(layer, c, style, call);
}

/** A ground point with its height. */
const lift = (c: CallContext, p: XY) => ({ x: p.x, y: p.y, z: c.heightAt(p.x, p.y) });

/** The dark under-stroke of the style, as the marks' ink takes it. */
const casedBy = (m: MarkStyle) => ({ casing: m.casing, under: m.casingAlpha, keep: true });

/** The preview's pale under-stroke (Rendering, 2026-12-01: like the reach rings' band), so its dark line stays apart
 * from dark roofs and trees. */
const HALO = { rgb: '225,225,215', alpha: 0.35, px: 1 };
/** A muted preview's edge `pts` laid on its pale under-stroke first (nothing for a drawn call). */
function haloUnder(layer: MarkLayer, m: MarkStyle, call: CallMark, pts: XY[]): void {
  if (call.isMuted && !FILM_INKS.has(m.call.rgb)) layer.ground.polyline(pts, { rgb: HALO.rgb, alpha: HALO.alpha, width: m.call.edge + 2 * HALO.px, keep: true });
}

/** A lane: area, edge, line, ticks, its end rings and its impact dots, all on the ground as the projector's felt-tip
 * ink in the aiming green (the owner, 2026-12-12: no symbol over the table that is not in the world; the letters A and
 * B that stood on the screen are gone: the small ring is where the pass comes in, the large one its aim point).
 * On film (the black aim): no tint (the film is its one flat tint, the owner's of 2026-12-12), and every shape on one
 * piece of film, a band round all of them (filmCarrier). */
function lane(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark): void {
  const { laid, weapon: w, alpha } = call, k = m.call, p = w.pattern, a = appearedShare(m, `lane ${call.key}`), mpp = c.metresPerPx(lift(c, laid.start)), weight = weightOf(m, call);
  const end = offset(laid.start, laid.heading, laid.length, 0), isDrawn = laid.length > 0 && p.shape !== 'salvo', onFilm = FILM_INKS.has(k.rgb), uncut = { filmUncut: onFilm };
  const area = laneArea(w, laid, Math.max(w.radius, BAND_PX * mpp));
  // The area's tint (its hatching's share of colour laid in with it), then its edge.
  const tint = k.area * alpha + (k.fill + k.fillDense) * alpha * a * HATCH_SHARE;
  if (onFilm) filmCarrier(layer, c, m, call, area, END.b + END.grow * (1 - a));
  else polygon(layer, c, area, { rgb: k.rgb, alpha: tint, keep: true });
  haloUnder(layer, m, call, [...area, area[0]!]);
  layer.ground.polyline([...area, area[0]!], { ...thrown(k.rgb, alpha, k.edge), ...uncut });
  if (isDrawn) {
    layer.ground.segment(laid.start, end, { ...thrown(k.core, alpha, k.line), ...uncut });
    // The range ticks: one every `ticks` m (fewer on a long call or from far), every other one long.
    const step = k.ticks * Math.max(1, Math.ceil(laid.length / k.ticks / 14), Math.ceil((14 * mpp) / k.ticks));
    for (let j = 0; j < Math.max(0, Math.ceil(laid.length / step) - 1); j++) {
      const d = (j + 1) * step, px = j % 2 ? 8 : 4;
      layer.ground.segment(offset(laid.start, laid.heading, d, -px * mpp), offset(laid.start, laid.heading, d, px * mpp), { ...thrown(k.rgb, alpha, TICK_PX * weight.stroke), ...uncut });
    }
    endRing(layer, c, m, laid.start, END.a, alpha, weight.stroke, onFilm);
  }
  aimMarks(layer, c, m, call.aims, alpha * 0.9, weight.dot, onFilm);
  // The aim point: a ring, closing in as it appears (the call's line ends at its middle).
  endRing(layer, c, m, end, END.b + END.grow * (1 - a), alpha, weight.stroke, onFilm);
}

/** A gun's burst, the zone's radius R, drawn by hand (the art director's review of #656: properly irregular): `spikes`
 * spikes, their gaps uneven (each `gap` of its even share, from, to), their valleys `valley` R out (give or take
 * `wobble` R), their lengths `length` R on average, from a stub (`shortest` of it) to `longest` times it, short ones
 * the most; each tip set `lean` of its gap from its middle either way at most (a long one leaning further than a
 * stub). The same for every call of a weapon (seeded by its name: the preview, the held call and the ordered one
 * match, never flicker). Its stroke, m wide on the ground (held to the table as its film's margin is), and never under
 * `leastPx` px where the ground is seen square on, fewer where it is seen at a slant (to `leastSquash` of it: at a low
 * angle a spike's two sides lie a few px apart, and a full-width stroke ran them into streaks); both times the
 * preview's lighter hand. Its fill's strength (`&burst=fill`, the owner's comparison) and the preview's share of it. */
const BURST = { spikes: 20, gap: [0.45, 1.6], valley: 0.94, wobble: 0.04, length: 0.24, shortest: 0.2, longest: 2, lean: 0.38, strokeM: 0.9, leastPx: 2.4, leastSquash: 0.6, fill: 0.45, previewFill: 0.6 } as const;
/** How square on a play view sees the ground (the root of its squash, spotOf's: the screen's px a metre toward the
 * camera over a metre across), from which the burst's least stroke narrows. */
const SQUARE_ON = 0.8;
/** The burst filled grey, not outlined (`&burst=fill`: the owner's comparison, 2026-12-12). */
const BURST_FILL = typeof location !== 'undefined' && new URLSearchParams(location.search).get('burst') === 'fill';

/** The burst's outline round centre `at`, zone radius `r` (m), seeded by `seed`: valley, tip, valley, tip... */
function burstOutline(at: XY, r: number, seed: string): XY[] {
  let h = 2166136261;
  for (let j = 0; j < seed.length; j++) h = Math.imul(h ^ seed.charCodeAt(j), 16777619);
  const rng = createRng(h), n = BURST.spikes, [gap0, gap1] = BURST.gap;
  const steps = Array.from({ length: n }, () => gap0 + rng.next() * (gap1 - gap0)), whole = steps.reduce((x, y) => x + y, 0);
  const pts: XY[] = [], put = (turn: number, k: number) => pts.push({ x: at.x + Math.sin(turn * 2 * Math.PI) * r * k, y: at.y + Math.cos(turn * 2 * Math.PI) * r * k });
  let turn = rng.next();
  for (const s of steps) {
    const share = s / whole, valley = BURST.valley + (rng.next() * 2 - 1) * BURST.wobble;
    // (Short spikes the most: a stub to twice the average, its lean the more the longer it is.)
    const long = rng.next() ** 1.7, length = BURST.length * (BURST.shortest + (BURST.longest - BURST.shortest) * long);
    put(turn, valley);
    put(turn + share * (0.5 + (rng.next() * 2 - 1) * BURST.lean * (0.35 + 0.65 * long)), valley + length);
    turn += share;
  }
  return pts;
}

/** The burst's outline `pts` round `at` filled as one run of triangles: fanned from its middle and again from a point
 * BURST_FAN_OFF of the zone's radius `r` aside, twice (where every triangle of that fan keeps its turn): a fan's
 * triangles meet on its rays at half their cover each, a seam; the other fans' rays lie elsewhere and cover it. */
function burstFans(at: XY, pts: readonly XY[], r: number): XY[] {
  const fanFrom = (o: XY) => pts.flatMap((p, j) => [o, p, pts[(j + 1) % pts.length]!]);
  const turn = (a: XY, b: XY, c: XY) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  const fans = fanFrom(at), way = turn(at, pts[0]!, pts[1]!);
  for (let k = 0, more = 0; k < 8 && more < BURST_FANS - 1; k += 3) {
    const o = { x: at.x + Math.sin(k * 0.785) * BURST_FAN_OFF * r, y: at.y + Math.cos(k * 0.785) * BURST_FAN_OFF * r };
    if (pts.every((p, j) => turn(o, p, pts[(j + 1) % pts.length]!) === way)) { fans.push(...fanFrom(o)); more++; }
  }
  return fans;
}

/** How far aside the burst's other fans are centred, of the zone's radius, and how many fans (two left a faint seam
 * where their rays crossed). */
const BURST_FAN_OFF = 0.12, BURST_FANS = 3;

/** A gun's burst (the black aim's salvo; the owner, 2026-12-12, his picture 5): the spiky outline round the zone, a
 * felt-tip stroke, or (`&burst=fill`) filled grey from its middle with no stroke; laid on one disc of film centred on
 * the aim, cut FILM.marginM round the outline's ink (the disc is the carrier: drawn with no ink, the burst's shapes
 * `filmUncut`). Past the marks' ground, its outline on the screen. */
function burst(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark): void {
  const { laid, weapon: w, alpha } = call, k = m.call, at = laid.start, pts = burstOutline(at, laid.length, w.name);
  const s = spotOf(layer, c, at, 0), reach = Math.max(...pts.map(p => Math.hypot(p.x - at.x, p.y - at.y))), weight = weightOf(m, call).stroke;
  if (!s || !pts.every(p => isOnGround(layer.gpu.box, p))) {
    const q = pts.map(p => c.project(lift(c, p)));
    if (q.every(p => p.isVisible)) layer.screen.polyline([...q, q[0]!], { rgb: k.rgb, alpha, width: k.edge, ...casedBy(m) });
    return;
  }
  // (The carrier: a disc reaching the outline's ink, the stroke's half width past its farthest tip; its least px width
  // as many metres as a px covers toward the camera, the most it can.)
  const flat = c.metresPerPx(lift(c, at)), deep = (s.mpp * s.mpp) / flat, leastPx = BURST.leastPx * Math.max(BURST.leastSquash, Math.min(1, (flat / s.mpp) / SQUARE_ON));
  const inkHalf = BURST_FILL ? 0 : (Math.max(BURST.strokeM, leastPx * deep) * weight * FILM.inkWidth) / 2;
  layer.ground.disc(at, reach + inkHalf, { rgb: k.rgb, alpha: 0, whole: true, keep: true });
  if (BURST_FILL) {
    layer.ground.fill(burstFans(at, pts, laid.length), { rgb: k.rgb, alpha: BURST.fill * alpha * (call.isMuted ? BURST.previewFill : 1), whole: true, keep: true, filmUncut: true });
    return;
  }
  layer.ground.polyline([...pts, pts[0]!], { ...thrown(k.rgb, alpha, leastPx * weight), metres: BURST.strokeM * weight, filmUncut: true });
}

/** A range tick's line, px. */
const TICK_PX = 1.8;
/** A long range tick's reach either side of the line, px. */
const TICK_REACH_PX = 8;

/** A lane's piece of film (the black aim): a band round its line reaching past the farthest of its shapes' ink, the
 * edge's stroke, the rings (B's `ringB` px) and the dots, drawn with no ink: the film's one cut, centred on the line,
 * even all round, its margin FILM.marginM past it (the lane's shapes cut none of their own: `filmUncut`). (Their
 * cutouts each joined smoothly to the next bulged the cut in lobes where a ring or a dot poked past the band.) A stroke
 * is px wide across the screen: across a tilted ground, as many metres as a px covers toward the camera (`deep`). */
function filmCarrier(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark, area: readonly XY[], ringB: number): void {
  const { laid, aims } = call, k = m.call, weight = weightOf(m, call), flat = c.metresPerPx(lift(c, laid.start)), end = offset(laid.start, laid.heading, laid.length, 0);
  const spotMpp = (at: XY) => spotOf(layer, c, at, 0)?.mpp ?? flat, sm = Math.max(spotMpp(laid.start), spotMpp(end)), deep = (sm * sm) / flat, ink = (px: number) => (px * FILM.inkWidth) / 2;
  // (How far a point lies from the lane's line, m.)
  const across = (q: XY) => Math.abs((q.x - laid.start.x) * Math.cos(laid.heading) - (q.y - laid.start.y) * Math.sin(laid.heading));
  const half = Math.max(
    Math.max(...area.map(across)) + ink(k.edge) * deep,
    ringB * sm + ink(END.px * weight.stroke) * deep,
    TICK_REACH_PX * flat + ink(TICK_PX * weight.stroke) * deep,
    ...aims.map(q => across(q) + DOT_PX * 0.5 * weight.dot * sm),
  );
  polygon(layer, c, band(laid, half), { rgb: k.rgb, alpha: 0, keep: true });
}

/** The rings at a lane's ends: A's radius (clear of the impact mark that may lie on it), B's (the aim point's, the larger) and how much wider it starts, px, and
 * their line, px. */
const END = { a: 9, b: 13, grow: 12, px: 3 } as const;

/** A ring `r` px round a lane's end `at`, its line `weight` times END.px, on the ground as the projector's light (on its
 * lane's film, cutting none, where `isUncut`); past the marks' ground, on the screen, inked. */
function endRing(layer: MarkLayer, c: CallContext, m: MarkStyle, at: XY, r: number, alpha: number, weight = 1, isUncut = false): void {
  const s = spotOf(layer, c, at, r + 8);
  if (s) { layer.ground.arc(at, r * s.mpp, 0, 1, { ...thrown(m.call.core, alpha, END.px * weight), whole: true, filmUncut: isUncut }); return; }
  const q = c.project(lift(c, at));
  if (q.isVisible) layer.screen.arc(q, r, 0, 1, { rgb: m.call.core, alpha, width: 2.2, ...casedBy(m) });
}

/** The plain call: its outline tinted and stroked, or its line; its impact marks. */
function plain(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark): void {
  const { laid, weapon: w, alpha } = call, k = m.call, outline = outlineOf(w.pattern, laid);
  if (outline) {
    polygon(layer, c, outline, { rgb: k.rgb, alpha: k.fill + k.fillDense * alpha, keep: true });
    haloUnder(layer, m, call, [...outline, outline[0]!]);
    layer.ground.polyline([...outline, outline[0]!], { rgb: k.rgb, alpha, width: k.edge, ...casedBy(m) });
  } else if (laid.length > 0) layer.ground.segment(laid.start, offset(laid.start, laid.heading, laid.length, 0), { rgb: k.rgb, alpha: 0.5 * alpha, width: k.line, ...casedBy(m) });
  aimMarks(layer, c, m, call.aims, alpha);
}

/** The impact marks: a solid dab of the projector's ink at each hit's aim, its size held on the screen (every footprint
 * is fixed, so all at the dense size; on its lane's film, cutting none, where `isUncut`); past the marks' ground, on
 * the screen, inked. */
function aimMarks(layer: MarkLayer, c: CallContext, m: MarkStyle, aims: readonly XY[], alpha: number, weight = 1, isUncut = false): void {
  const k = m.call, r = k.aim + k.aimDense;
  for (const q of aims) {
    const s = spotOf(layer, c, q, DOT_PX + 4);
    if (s) { layer.ground.disc(q, DOT_PX * 0.5 * weight * s.mpp, { rgb: k.core, alpha, whole: true, keep: true, filmUncut: isUncut }); continue; }
    const p = c.project(lift(c, q));
    if (p.isVisible) layer.screen.disc(p, r, { rgb: k.core, alpha, ...casedBy(m) });
  }
}

/** An impact dab's width on the ground, px (a felt tip touched down). */
const DOT_PX = 5;

/** An area on the ground (its edge's points, convex) filled on the ground itself, a fan from its first point, whole:
 * under the marks laid after it, so the enemy's ghosts (flat bullseyes on the ground: src/ui/columnMarks.ts) read over
 * it. Where any of it lies past the layer's ground (an entry far from the patch), filled on the screen as the screen
 * sees it instead (none when any point is behind the camera). */
function polygon(layer: MarkLayer, c: CallContext, ring: readonly XY[], ink: { rgb: string; alpha: number; keep: boolean }): void {
  if (ring.every(p => isOnGround(layer.gpu.box, p))) {
    const fan: XY[] = [];
    for (let k = 2; k < ring.length; k++) fan.push(ring[0]!, ring[k - 1]!, ring[k]!);
    layer.ground.fill(fan, { ...ink, whole: true });
    return;
  }
  const pts = ring.map(p => c.project(lift(c, p)));
  if (pts.some(p => !p.isVisible)) return;
  layer.screen.polygon(pts, ink);
}
