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
 * - **A strafe's chevrons on film** (the black aim; the owner, 2026-12-12, his picture 4): a row of open chevrons down
 *   the lane pointing the attack's way, spaced evenly from its start to its end, nothing else (no pill, dots, end rings
 *   or ticks), on one band of film shaped to the lane.
 * - **On film every mark is held to the map** (the owner, 2026-12-12: "All strokes on the map have the same width"):
 *   one pen (projector.ts PEN_M), and every size given in px laid at MAP_MPP, so rings, dots, ticks and spikes keep
 *   their proportions at every zoom.
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import type { WeaponSpec } from '../rules/spec';
import { offset, outlineOf, rocketsOf, type Laid, type XY } from '../rules/pattern';
import { appearedShare, type MarkStyle } from './marks';
import { isOnGround } from '../render/marks/markLayout';
import { mppFor, spotOf, thrown } from './thrownKit';
import { FILM_INKS, MAP_MPP, PEN_M } from '../render/marks/projector';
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
 * its own cutout, a lighter hand than the call drawn (the same pen, its ink `ink` as strong: a grey; its dots `dot`
 * times as large, its tint `fill` of the drawn call's), so a press still reads as the call inked in; no pale
 * under-stroke (the film's cut holds it apart from the trees and roofs). */
const FILM_PREVIEW = { ink: 0.55, dot: 0.7, fill: 0.5 } as const;

/** The size of a call's dots (1 drawn; FILM_PREVIEW's for a preview on film). */
const dotOf = (m: MarkStyle, call: CallMark) => (call.isMuted && FILM_INKS.has(m.call.rgb) ? FILM_PREVIEW.dot : 1);

/** Whether a call of weapon `w` is drawn as a gun's burst in style `m` (the black aim's salvo: burst()). */
export const isBurst = (m: MarkStyle, w: WeaponSpec) => w.pattern.shape === 'salvo' && FILM_INKS.has(m.call.rgb);
/** Whether a call of weapon `w` is drawn as a row of chevrons in style `m` (the black aim's strafe: chevrons()). */
export const isChevrons = (m: MarkStyle, w: WeaponSpec) => w.pattern.shape === 'strafe' && FILM_INKS.has(m.call.rgb);

/** The call `call` added to `layer` in style `m`. */
export function mountCallMarks(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark): void {
  const k = m.call, onFilm = FILM_INKS.has(k.previewRgb), f = onFilm ? FILM_PREVIEW.fill : 1 / 3;
  const style = call.isMuted ? { ...m, call: { ...k, rgb: k.previewRgb, core: k.previewRgb, edge: k.edge * (onFilm ? 1 : 1.5), fill: k.fill * f, fillDense: k.fillDense * f, area: k.area * f } } : m;
  const drawn = call.isMuted && onFilm ? { ...call, alpha: call.alpha * FILM_PREVIEW.ink } : call;
  if (m.call.shape === 'lane' && isBurst(style, call.weapon)) burst(layer, c, style, drawn);
  else if (m.call.shape === 'lane' && isChevrons(style, call.weapon)) chevrons(layer, c, style, drawn);
  else if (m.call.shape === 'lane') lane(layer, c, style, drawn);
  else plain(layer, c, style, drawn);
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
  const { laid, weapon: w, alpha } = call, k = m.call, p = w.pattern, a = appearedShare(m, `lane ${call.key}`), mpp = mppFor(k.rgb, c.metresPerPx(lift(c, laid.start))), dot = dotOf(m, call);
  const end = offset(laid.start, laid.heading, laid.length, 0), isDrawn = laid.length > 0 && p.shape !== 'salvo', onFilm = FILM_INKS.has(k.rgb), uncut = { filmUncut: onFilm };
  const area = laneArea(w, laid, Math.max(w.radius, BAND_PX * mpp));
  // The area's tint (its hatching's share of colour laid in with it), then its edge.
  const tint = k.area * alpha + (k.fill + k.fillDense) * alpha * a * HATCH_SHARE;
  if (onFilm) filmCarrier(layer, c, m, call, area, END.b + END.grow * (1 - a), dot);
  else polygon(layer, c, area, { rgb: k.rgb, alpha: tint, keep: true });
  haloUnder(layer, m, call, [...area, area[0]!]);
  layer.ground.polyline([...area, area[0]!], { ...thrown(k.rgb, alpha, k.edge), ...uncut });
  if (isDrawn) {
    layer.ground.segment(laid.start, end, { ...thrown(k.core, alpha, k.line), ...uncut });
    // The range ticks: one every `ticks` m (fewer on a long call or from far), every other one long.
    const step = k.ticks * Math.max(1, Math.ceil(laid.length / k.ticks / 14), Math.ceil((14 * mpp) / k.ticks));
    for (let j = 0; j < Math.max(0, Math.ceil(laid.length / step) - 1); j++) {
      const d = (j + 1) * step, px = j % 2 ? 8 : 4;
      layer.ground.segment(offset(laid.start, laid.heading, d, -px * mpp), offset(laid.start, laid.heading, d, px * mpp), { ...thrown(k.rgb, alpha, TICK_PX), ...uncut });
    }
    endRing(layer, c, m, laid.start, END.a, alpha, onFilm);
  }
  aimMarks(layer, c, m, call.aims, alpha * 0.9, dot, onFilm);
  // The aim point: a ring, closing in as it appears (the call's line ends at its middle).
  endRing(layer, c, m, end, END.b + END.grow * (1 - a), alpha, onFilm);
}

/** A gun's burst, the zone's radius R, drawn by hand (the art director's review of #656: properly irregular): `spikes`
 * spikes, their gaps uneven (each `gap` of its even share, from, to), their valleys `valley` R out (give or take
 * `wobble` R), their lengths `length` R on average, from a stub (`shortest` of it) to `longest` times it, short ones
 * the most; each tip set `lean` of its gap from its middle either way at most (a long one leaning further than a
 * stub). The same for every call of a weapon (seeded by its name: the preview, the held call and the ordered one
 * match, never flicker). All in metres on the map, its stroke the one pen (PEN_M): its proportions the same at every
 * zoom. Its fill's strength (`&burst=fill`, the owner's comparison) and the preview's share of it. */
const BURST = { spikes: 20, gap: [0.45, 1.6], valley: 0.94, wobble: 0.04, length: 0.24, shortest: 0.2, longest: 2, lean: 0.38, fill: 0.45, previewFill: 0.6 } as const;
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

/** A gun's burst (the black aim's salvo; the owner, 2026-12-12, his picture 5): the spiky outline round the zone, a
 * felt-tip stroke, or (`&burst=fill`) filled grey from its middle with no stroke; laid on one disc of film centred on
 * the aim, cut FILM.marginM round the outline's ink (the disc is the carrier: drawn with no ink, the burst's shapes
 * `filmUncut`). Past the marks' ground, its outline on the screen. */
function burst(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark): void {
  const { laid, weapon: w, alpha } = call, k = m.call, at = laid.start, pts = burstOutline(at, laid.length, w.name);
  const s = spotOf(layer, c, at, 0), reach = Math.max(...pts.map(p => Math.hypot(p.x - at.x, p.y - at.y)));
  if (!s || !pts.every(p => isOnGround(layer.gpu.box, p))) {
    const q = pts.map(p => c.project(lift(c, p)));
    if (q.every(p => p.isVisible)) layer.screen.polyline([...q, q[0]!], { rgb: k.rgb, alpha, width: k.edge, ...casedBy(m) });
    return;
  }
  // (The carrier: a disc reaching the outline's ink, the pen's half width past its farthest tip.)
  layer.ground.disc(at, reach + (BURST_FILL ? 0 : PEN_M / 2), { rgb: k.rgb, alpha: 0, whole: true, keep: true });
  if (BURST_FILL) {
    const fan = pts.flatMap((p, j) => [at, p, pts[(j + 1) % pts.length]!]);
    layer.ground.fill(fan, { rgb: k.rgb, alpha: BURST.fill * alpha * (call.isMuted ? BURST.previewFill : 1), whole: true, keep: true, filmUncut: true });
    return;
  }
  layer.ground.polyline([...pts, pts[0]!], { ...thrown(k.rgb, alpha), filmUncut: true });
}

/** A strafe's chevrons (the black aim; the owner's picture 4, 2026-12-12), in metres on the map as everything on film:
 * each a hollow chevron (a band bent to a point, outlined with the one pen) as wide as the lane, its point `point` of
 * its half width ahead of its wings, its band `band` of it deep; nested as in his picture, each one's point just inside
 * the notch of the one ahead, an even gap between their bands (`pitch` of the half width apart, about: the row is
 * stretched to fit), the first's wings on the lane's start and the last's point on its end, whole. */
const CHEVRON = { point: 0.8, band: 0.55, pitch: 0.95 } as const;

/** The rockets' flank lines' dashes, px on and off. */
const ROCKET_DASH = [14, 9] as const;

/** A strafe's lane as a row of open chevrons pointing the attack's way (`laid.heading`), spaced evenly from its start to
 * its end, the one pen; on one band of film round the lane (filmCarrier's own band: its cut the margin past the
 * chevrons' ink); with rockets (rocketsOf), their reach dashed down either flank, the film wide enough for it. No
 * pill, dots, rings or ticks. Past the marks' ground, its line on the screen. */
function chevrons(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark): void {
  const { laid, weapon: w, alpha } = call, k = m.call, half = Math.max(w.radius, BAND_PX * MAP_MPP), end = offset(laid.start, laid.heading, laid.length, 0);
  const point = CHEVRON.point * half, deep = CHEVRON.band * half, n = Math.max(1, Math.round((laid.length - point - deep) / (CHEVRON.pitch * half)) + 1);
  const step = n > 1 ? (laid.length - point - deep) / (n - 1) : 0, rows = Array.from({ length: n }, (_, j) => deep + j * step);
  // (With rockets, their reach either side: their farthest aim, half the footprint's width, and their blast's radius.)
  const rocketReach = rocketsOf(w.pattern) && w.pattern.shape === 'strafe' ? w.pattern.width / 2 + w.radius : 0, outer = Math.max(half, rocketReach);
  if (![laid.start, end].every(p => isOnGround(layer.gpu.box, p, outer + PEN_M))) {
    const a = c.project(lift(c, laid.start)), b = c.project(lift(c, end));
    if (a.isVisible && b.isVisible) layer.screen.segment(a, b, { rgb: k.rgb, alpha, width: k.line, ...casedBy(m) });
    return;
  }
  // (The film: a band round the lane's line reaching the pen's half width past the wings, round at its ends.)
  polygon(layer, c, band(laid, outer + PEN_M / 2), { rgb: k.rgb, alpha: 0, keep: true });
  // The rockets' reach: a long dashed line down either flank, the lane's whole length (the upgrade sheet's ROCKETS).
  if (rocketReach) for (const side of [1, -1]) layer.ground.segment(offset(laid.start, laid.heading, 0, side * rocketReach), offset(end, laid.heading, 0, side * rocketReach), { ...thrown(k.rgb, alpha), dash: ROCKET_DASH, filmUncut: true });
  for (const at of rows) {
    const put = (along: number, across: number) => offset(laid.start, laid.heading, at + along, across);
    const outline = [put(0, half), put(point, 0), put(0, -half), put(-deep, -half), put(point - deep, 0), put(-deep, half)];
    layer.ground.polyline([...outline, outline[0]!], { ...thrown(k.rgb, alpha), filmUncut: true });
  }
}

/** A range tick's line, px. */
const TICK_PX = 1.8;
/** A long range tick's reach either side of the line, px. */
const TICK_REACH_PX = 8;

/** A lane's piece of film (the black aim): a band round its line reaching past the farthest of its shapes' ink, the
 * edge's stroke, the rings (B's `ringB` px) and the dots, drawn with no ink: the film's one cut, centred on the line,
 * even all round, its margin FILM.marginM past it (the lane's shapes cut none of their own: `filmUncut`). (Their
 * cutouts each joined smoothly to the next bulged the cut in lobes where a ring or a dot poked past the band.) On film
 * every size is the map's (MAP_MPP a px), every stroke the one pen. */
function filmCarrier(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark, area: readonly XY[], ringB: number, dot: number): void {
  const { laid, aims } = call, pen = PEN_M / 2;
  // (How far a point lies from the lane's line, m.)
  const across = (q: XY) => Math.abs((q.x - laid.start.x) * Math.cos(laid.heading) - (q.y - laid.start.y) * Math.sin(laid.heading));
  const half = Math.max(
    Math.max(...area.map(across)) + pen,
    ringB * MAP_MPP + pen,
    TICK_REACH_PX * MAP_MPP + pen,
    ...aims.map(q => across(q) + DOT_PX * 0.5 * dot * MAP_MPP),
  );
  polygon(layer, c, band(laid, half), { rgb: m.call.rgb, alpha: 0, keep: true });
}

/** The rings at a lane's ends: A's radius (clear of the impact mark that may lie on it), B's (the aim point's, the larger) and how much wider it starts, px, and
 * their line, px. */
const END = { a: 9, b: 13, grow: 12, px: 3 } as const;

/** A ring `r` px round a lane's end `at` (on film, at the map's scale), its line END.px, on the ground as the
 * projector's light (on its lane's film, cutting none, where `isUncut`); past the marks' ground, on the screen, inked. */
function endRing(layer: MarkLayer, c: CallContext, m: MarkStyle, at: XY, r: number, alpha: number, isUncut = false): void {
  const s = spotOf(layer, c, at, r + 8);
  if (s) { layer.ground.arc(at, r * mppFor(m.call.core, s.mpp), 0, 1, { ...thrown(m.call.core, alpha, END.px), whole: true, filmUncut: isUncut }); return; }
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
    if (s) { layer.ground.disc(q, DOT_PX * 0.5 * weight * mppFor(k.core, s.mpp), { rgb: k.core, alpha, whole: true, keep: true, filmUncut: isUncut }); continue; }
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
