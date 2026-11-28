/**
 * The enemy columns' marks drawn in the 3D world (a video game; Gameplay's specs 1 and 2 of 2026-11-28, the owner's
 * picks "1 C" and "2 C"): what the convoy's chevrons and the lead marks drew over the picture, as the world's marks
 * (src/render/marks).
 *
 * - **Not drawing:** three short chevrons at each column's head, along its road (a direction, never a distance; static);
 *   a small stop square at a stopped column's head; fewer, then none, when the column is a few px long on the screen.
 * - **Drawing** (an asset picked and the pointer over the map, pressed or not): for each column whose head will be near
 *   the pattern, the time strip on its road from its tail now to its head's place at T (the rules' forecast,
 *   src/game/columns.ts), thin and quiet, the path to the ghosts; the chevrons run out along it and flow to the head's
 *   ghost; at each vehicle's place at T its ghost, its own side-on silhouette, solid in its threat's colour with a
 *   light rim and a dark drop, over the call's pattern (cut away under it), at full strength and popping when the
 *   pattern will hit it there, a little quieter when not; ghosts closer than their width merge into one with a
 *   count; the head's ghost carries the column's count; a column that stops before T ends at a bar across its road.
 *   Columns far from the pattern keep their chevrons only, dimmed.
 * - After the release the strips stay 0.4 s and fade over 0.3 s; the chevrons slide back.
 *
 * @module
 */
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import type { Column, ColumnVehicle } from '../game/columns';
import type { XY } from '../rules/pattern';

/** What the marks need of the view. */
export interface ColumnContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
  view(): { w: number; h: number };
}

/** The call being drawn: whether a point on the ground is under it as the rules would hit it, its middle and length
 * (m), and T, its seconds to impact. */
export interface ColumnAim { inside(p: XY): boolean; centre: XY; length: number; inS: number }

/** The colours: the enemy's, a gun's, a missile's ("r,g,b"). */
export interface ColumnInks { enemy: string; gun: string; missile: string }

/** The chevrons: size, gap and start past the head (px), how many; drawing: their spacing (px) and the seconds a
 * spacing flows, the slide out and back (ms); a column shorter than `few` px keeps two, shorter than `none` none. */
const CHEVRON = { px: 9, gap: 7, from: 4, count: 3, every: 12, flowS: 0.6, outMs: 200, backMs: 150, few: 20, none: 10 } as const;
/** The strip: its width (m), its least width (px), its strength at the vehicles and at the ghosts: quiet, the path to
 * the ghosts (the lead's review of #273: the ghosts are the loudest thing while drawing). */
const STRIP = { metres: 3, px: 2.5, from: 0.06, to: 0.3 } as const;
/** The ghosts: length at 1080 px of screen height and least (px; the lead: at least 22 at 1366 × 768); closer than
 * `merge` of their length they merge; the pop (scale, ms) and its ring (px, ms); a ghost outside the call's strength;
 * its light rim and its dark drop (px grown, the drop's fall, px). */
const GHOST = { px: 40, least: 26, merge: 0.8, popScale: 1.35, popMs: 220, ringPx: 22, ringMs: 300, outside: 0.72, rim: 1, rimRgb: '238,242,246', rimAlpha: 0.55, drop: 2.5, fall: 2, red: '225,35,20' } as const;
/** After the release: the strips held, then faded (ms); a column whose head's ghost is further than `near` pattern
 * lengths (and at least `least` m) from the call keeps only its chevrons, at `dim`. */
const AFTER = { holdMs: 400, fadeMs: 300 } as const, NEAR = { lengths: 2, least: 150, dim: 0.35 } as const;

/** The marks of the enemy's columns, keeping what moves from frame to frame (the ghosts' pops, the slides). */
export function columnMarker() {
  let aimAt = -1, endedAt = -Infinity, last: ColumnAim | null = null, released = false;
  const inside = new Map<string, number>(), holes: Hole[] = [];
  return {
    /** The boxes the ghosts took this frame (px). */
    holes: (): readonly Hole[] => holes,
    /** T as last drawn (the columns are worked out for it while the strips linger), s. */
    inS: () => last?.inS ?? 0,
    /** The call was ordered (the strips linger after it). */
    release() { released = true; },
    /** The columns' marks added to `layer` for this frame, `aim` the call being drawn (null: none), `now` ms. */
    draw(layer: MarkLayer, c: ColumnContext, columns: readonly Column[], aim: ColumnAim | null, inks: ColumnInks, now: number): void {
      if (aim && aimAt < 0) { aimAt = now; released = false; }
      if (!aim && aimAt >= 0) { aimAt = -1; endedAt = now; }
      if (aim) last = aim;
      holes.length = 0;
      const shown = aim ?? last, since = now - endedAt;
      // How far out the drawing's marks are: 0 to 1 sliding out, held, then back; after a release held out (strips and
      // ghosts lingering) while they fade.
      const out = aim ? Math.min(1, (now - aimAt) / CHEVRON.outMs) : released ? 1 : 1 - Math.min(1, since / CHEVRON.backMs);
      const strength = aim ? 1 : released ? 1 - Math.min(1, Math.max(0, since - AFTER.holdMs) / AFTER.fadeMs) : out;
      for (const col of columns) {
        const ink = inkOf(col.vehicles[0]!, inks), near = shown && strength > 0 && isNear(col, shown);
        if (near) drawn(layer, c, col, shown, ink, inks, { out: ease(out), strength, now, inside, holes });
        else chevrons(layer, c, col, ink, shown && strength > 0 ? NEAR.dim : 1);
      }
    },
  };
}

/** A vehicle's colour: its kind's, else the enemy's. */
const inkOf = (v: ColumnVehicle, k: ColumnInks) => (v.kind === 'gun' ? k.gun : v.kind === 'missile' ? k.missile : k.enemy);
/** Ease out (cubic). */
const ease = (t: number) => 1 - (1 - t) ** 3;
/** A ground point with its height. */
const lift = (c: ColumnContext, p: XY) => ({ x: p.x, y: p.y, z: c.heightAt(p.x, p.y) });
/** A road point's way ahead (unit, the area's frame) from its heading (from north, clockwise). */
const ahead = (h: number): XY => ({ x: Math.sin(h), y: Math.cos(h) });

/** Whether the column's head will be within NEAR of the call. */
function isNear(col: Column, aim: ColumnAim): boolean {
  const head = col.at(col.vehicles[0]!.thenAlong);
  return Math.hypot(head.x - aim.centre.x, head.y - aim.centre.y) <= Math.max(NEAR.least, NEAR.lengths * aim.length);
}

/** The chevrons off the draw: three at the head, along its road, a fixed size on the screen (fewer when the column is
 * short on the screen); a stop square for a stopped column. */
function chevrons(layer: MarkLayer, c: ColumnContext, col: Column, rgb: string, alpha: number): void {
  const head = col.vehicles[0]!, tail = col.vehicles[col.vehicles.length - 1]!, p = col.at(head.along), mpp = c.metresPerPx(lift(c, p));
  if (col.isStopped) { layer.screen.rect({ x: 0, y: 0 }, { x: 4, y: 4 }, 1, { rgb, alpha, casing: 1, under: 0.8 }, layer.anchorAt({ ...lift(c, p), z: c.heightAt(p.x, p.y) + 3 })); return; }
  const long = Math.max(head.along - tail.along, 8) / mpp, n = long < CHEVRON.none ? 0 : long < CHEVRON.few ? 2 : CHEVRON.count;
  for (let k = 0; k < n; k++) chevron(layer, col, head.along + (CHEVRON.from + k * (CHEVRON.px + CHEVRON.gap) + CHEVRON.px / 2) * mpp, CHEVRON.px * mpp, { rgb, alpha });
}

/** A chevron on the road `d` m along it, `size` m long, pointing the way the road runs. */
function chevron(layer: MarkLayer, col: Column, d: number, size: number, ink: { rgb: string; alpha: number; keep?: boolean }): void {
  // (Pointing the way the column drives: forward along its route, a narrow V so its way reads at a glance.)
  const p = col.at(Math.min(col.length, d)), f = ahead(p.heading), n = { x: -f.y, y: f.x }, h = size / 2;
  const tip = { x: p.x + f.x * h, y: p.y + f.y * h }, arm = (s: number): Pt => ({ x: p.x - f.x * h + n.x * h * 0.75 * s, y: p.y - f.y * h + n.y * h * 0.75 * s });
  layer.ground.polyline([arm(1), tip, arm(-1)], { ...ink, width: 2.2, casing: 1, under: 0.6 });
}

/** What moves while drawing: the slide (0 to 1), the strength, the page's clock (ms), when each ghost came under. */
interface Motion { out: number; strength: number; now: number; inside: Map<string, number>; holes: Hole[] }

/** A box on the screen a ghost takes (px): the call's SVG pattern is cut away there, so the ghost is over it. */
export interface Hole { x0: number; y0: number; x1: number; y1: number }

/** A column near the call while drawing: its strip, its flowing chevrons, its ghosts. */
function drawn(layer: MarkLayer, c: ColumnContext, col: Column, aim: ColumnAim, rgb: string, inks: ColumnInks, m: Motion): void {
  const head = col.vehicles[0]!, tail = col.vehicles[col.vehicles.length - 1]!, p = col.at(head.along), mpp = c.metresPerPx(lift(c, p));
  // The strip: the road from the tail now to the head at T, sampled every few px.
  const from = tail.along, to = head.along + (head.thenAlong - head.along) * m.out;
  if (to - from > 1) {
    const step = Math.max(4, 6 * mpp), n = Math.min(64, Math.ceil((to - from) / step)), pts = Array.from({ length: n + 1 }, (_, k) => col.at(from + ((to - from) * k) / n));
    layer.ground.polyline(pts, { rgb, keep: true, alpha: STRIP.from * m.strength, fadeTo: STRIP.to * m.strength, metres: STRIP.metres, width: STRIP.px, casing: 1, under: 0.5 * m.strength });
  }
  // The chevrons: flowing from the head now to its ghost, a spacing every CHEVRON.flowS s, at least two.
  const span = to - head.along, every = Math.min(CHEVRON.every * mpp, span / 2), phase = (m.now / 1000 / CHEVRON.flowS) % 1;
  if (span > 1) for (let d = head.along + every * phase; d < to - every * 0.5; d += every) chevron(layer, col, d, CHEVRON.px * mpp, { rgb, alpha: m.strength, keep: true });
  if (m.out >= 1) ghosts(layer, c, col, aim, inks, m);
}

/** A ghost to draw: its vehicles (one, or several merged), where, on the screen, and whether under the call. */
interface Ghost { vehicles: ColumnVehicle[]; at: XY & { heading: number }; px: Pt; under: number }

/** The column's ghosts at T: merged where closer than their width, the head's carrying the count; a bar across the
 * road where the column stops before T. */
function ghosts(layer: MarkLayer, c: ColumnContext, col: Column, aim: ColumnAim, inks: ColumnInks, m: Motion): void {
  const { h } = c.view(), px = Math.max(GHOST.least, (GHOST.px * h) / 1080), merged: Ghost[] = [];
  for (const v of col.vehicles) {
    const at = col.at(v.thenAlong), q = c.project(lift(c, at));
    if (!q.isVisible) continue;
    const g = merged[merged.length - 1];
    if (g && Math.hypot(q.x - g.px.x, q.y - g.px.y) < GHOST.merge * px) { g.vehicles.push(v); g.under += aim.inside(at) ? 1 : 0; continue; }
    merged.push({ vehicles: [v], at, px: q, under: aim.inside(at) ? 1 : 0 });
  }
  merged.forEach((g, k) => ghost(layer, c, g, px, inks, m, k === 0 ? col.vehicles.length : 0));
  const end = col.vehicles[0]!;
  if (end.isAtEnd) {
    const p = col.at(col.length), f = ahead(p.heading), mpp = c.metresPerPx(lift(c, p)), r = 8 * mpp;
    layer.ground.segment({ x: p.x - f.y * r, y: p.y + f.x * r }, { x: p.x + f.y * r, y: p.y - f.x * r }, { rgb: inkOf(end, inks), width: 3, casing: 1, under: 0.7, alpha: m.strength });
  }
}

/** One ghost: the silhouette facing its way along the road, solid, at full strength under the call; its pop and ring
 * as it comes under; its count when merged; the column's count over the head's; its box kept for the cut. */
function ghost(layer: MarkLayer, c: ColumnContext, g: Ghost, px: number, inks: ColumnInks, m: Motion, count: number): void {
  // (Armour's ghost in a deeper red than the enemy's line colour: painted into the world, a light red greys under the
  // tone map, and the ghost must stay the loudest thing while drawing.)
  const v = g.vehicles[0]!, rgb = v.kind ? inkOf(v, inks) : GHOST.red, key = v.id, all = g.under === g.vehicles.length, none = g.under === 0;
  if (none) m.inside.delete(key); else if (!m.inside.has(key)) m.inside.set(key, m.now);
  const age = m.inside.has(key) ? m.now - m.inside.get(key)! : Infinity, pop = age < GHOST.popMs ? 1 + (GHOST.popScale - 1) * (1 - ease(age / GHOST.popMs)) : 1;
  // (Held 3 m over the ground: the road is drawn a little above it, and an anchor under its surface would be hidden.)
  const anchor = layer.anchorAt({ ...lift(c, g.at), z: c.heightAt(g.at.x, g.at.y) + 3 }), f = ahead(g.at.heading), q2 = c.project(lift(c, { x: g.at.x + f.x * 5, y: g.at.y + f.y * 5 }));
  const flip = q2.x < g.px.x, at = { x: 0, y: -px * 0.3 }, alpha = m.strength, size = px * pop;
  // A solid silhouette in its threat's colour: a soft dark drop under it, a light rim round it; under the call at full
  // strength (and popping as it comes under), outside a little quieter; some of a merged ghost under, between.
  const strength = (none ? GHOST.outside : all ? 1 : (1 + GHOST.outside) / 2) * alpha;
  layer.screen.picture({ x: at.x, y: at.y + GHOST.fall }, v.type, { px: size, flip, bold: GHOST.drop, ink: { rgb: '0,0,0', alpha: 0.7 * strength, vital: true, keep: true } }, anchor);
  layer.screen.picture(at, v.type, { px: size, flip, bold: GHOST.rim, ink: { rgb: GHOST.rimRgb, alpha: GHOST.rimAlpha * strength, vital: true, keep: true } }, anchor);
  const drawnOk = layer.screen.picture(at, v.type, { px: size, flip, ink: { rgb, alpha: strength, vital: true, keep: true } }, anchor);
  m.holes.push({ x0: g.px.x - size * 0.6, y0: g.px.y + at.y - size * 0.45, x1: g.px.x + size * 0.6, y1: g.px.y + at.y + size * 0.4 });
  // (No silhouette yet in the atlas: a plain mark in its place.)
  if (!drawnOk) layer.screen.disc(at, px / 4, none ? { rgb, alpha: 0.5 * alpha } : { rgb, alpha, casing: 1, under: 0.9 }, anchor);
  if (age < GHOST.ringMs) layer.screen.arc(at, (GHOST.ringPx * age) / GHOST.ringMs, 0, 1, { rgb, alpha: (1 - age / GHOST.ringMs) * alpha, width: 2, keep: true }, anchor);
  if (g.vehicles.length > 1) layer.screen.text({ x: at.x + px * 0.55, y: at.y - px * 0.3 }, String(g.vehicles.length), { face: 'digits', px: 14, ink: { rgb, alpha, casing: 1.5, under: 1, keep: true } }, anchor);
  if (count > 0) countDiamond(layer, { x: at.x, y: at.y - px * 0.5 - 20 }, count, inks.enemy, alpha, anchor);
}

/** The column's count in a diamond (the group's mark, carried by the head's ghost while drawing). */
function countDiamond(layer: MarkLayer, at: Pt, count: number, rgb: string, alpha: number, anchor: number): void {
  const r = 14, top = { x: at.x, y: at.y - r }, right = { x: at.x + r, y: at.y }, bottom = { x: at.x, y: at.y + r }, left = { x: at.x - r, y: at.y };
  layer.screen.triangle(top, right, bottom, { rgb: '46,0,0', alpha: 0.72 * alpha, keep: true }, anchor);
  layer.screen.triangle(top, bottom, left, { rgb: '46,0,0', alpha: 0.72 * alpha, keep: true }, anchor);
  layer.screen.polyline([top, right, bottom, left, top], { rgb, alpha, width: 2.4, casing: 1, under: 0.7, keep: true }, anchor);
  layer.screen.text(at, String(count), { face: 'digits', px: 18, align: 'centre', ink: { rgb, alpha, casing: 1.5, under: 1, keep: true } }, anchor);
}
