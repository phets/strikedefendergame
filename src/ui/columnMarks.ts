/**
 * The enemy columns' marks drawn in the 3D world (a video game): what the convoy's chevrons and the lead marks drew
 * over the picture, as the world's marks (src/render/marks).
 *
 * - **Not drawing:** three short chevrons at each column's head, along its road (a direction, never a distance; static);
 *   a small stop square at a stopped column's head; fewer, then none, when the column is a few px long on the screen.
 * - **Drawing** (an asset picked and the pointer over the map, pressed or not): for each column whose head will be near
 *   the pattern, the time strip on its road from its tail now to its head's place at T (the rules' forecast,
 *   src/game/columns.ts), thin and quiet, the path to the ghosts; the chevrons run out along it and flow to the head's
 *   ghost; at each vehicle's place at T its ghost, a bullseye painted flat on the ground (the owner's mock-up of
 *   2026-12-08, in place of a side-on silhouette standing up): a border ring in its threat's colour (armour red, AAA
 *   amber, SAM violet, as on the shelf), white, a dark ring, white, a centre in the border's colour, a white dot; over
 *   the call's pattern (drawn in the world before it: src/ui/callMarks.ts), at full strength and popping when the
 *   pattern will hit it there, a little quieter when not; ghosts closer than their width merge into one with a
 *   count; the head's ghost carries the column's count; a column that stops before T ends at a bar across its road.
 *   Columns far from the pattern keep their chevrons only, dimmed. A weapon that picks a unit (guided) draws none of
 *   this: its bullseyes lie under the units where they are now (src/ui/pickMarks.ts). A call that hits from a side (a
 *   gun's: `ColumnAim.sides`) puts the steel plate on each ghost's front and lights the ghosts it would hit, green
 *   for a side hit, grey for a front hit (src/ui/bullseyePlate.ts).
 * - After the release the strips stay 0.4 s and fade over 0.3 s; the chevrons slide back.
 *
 * @module
 */
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import type { Column, ColumnVehicle } from '../game/columns';
import type { XY } from '../rules/pattern';
import { easeOutCubic } from './easing';
import { isOnGround } from '../render/marks/markLayout';
import { steelPlate, type HitSide, type Plate } from './bullseyePlate';

/** What the marks need of the view. */
interface ColumnContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
  view(): { w: number; h: number };
}

/** The call being drawn: whether a point on the ground is under it as the rules would hit it, its middle and length
 * (m), and T, its seconds to impact; and, for a weapon whose hit has a side (a gun, a missile), `sides`: where it
 * would hit each vehicle it would hit, by the vehicle's id (the rules' answer, src/rules/armour.ts plannedSidesOf,
 * never the marks'; empty: a call that hits none yet). */
export interface ColumnAim { inside(p: XY): boolean; centre: XY; length: number; inS: number; sides?: ReadonlyMap<string, HitSide> }

/** The colours: the enemy's, a gun's, a missile's, and the bullseye's two lights, a side hit's and a front hit's
 * ("r,g,b"). */
export interface ColumnInks { enemy: string; gun: string; missile: string; side: string; front: string }

/** The chevrons: size, gap and start past the head (px), how many; drawing: their spacing (px) and the seconds a
 * spacing flows, the slide out and back (ms); a column shorter than `few` px keeps two, shorter than `none` none. */
const CHEVRON = { px: 9, gap: 7, from: 4, count: 3, every: 12, flowS: 0.6, outMs: 200, backMs: 150, few: 20, none: 10 } as const;
/** The strip: its width (m), its least width (px), its strength at the vehicles and at the ghosts: quiet, the path to
 * the ghosts (the ghosts are the loudest thing while drawing). */
const STRIP = { metres: 3, px: 2.5, from: 0.06, to: 0.3 } as const;
/** The ghosts: size at 1080 px of screen height and least (px; at least 26 at 1366 × 768: the bullseye's width, the
 * side-on silhouette's it took the place of); closer than `merge` of it they merge; the pop (scale, ms) and its ring
 * (px past the edge, ms); a ghost outside the call's strength; armour's red. */
const GHOST = { px: 40, least: 26, merge: 0.8, popScale: 1.35, popMs: 220, ringPx: 22, ringMs: 300, outside: 0.72, red: '225,35,20' } as const;
/** The bullseye's light and dark (the white rings and the dot, the dark ring). */
const BULLSEYE = { light: '246,244,238', dark: '26,24,22' } as const;

/** A ghost's bullseye as discs laid one over the next, outside in (radius, its share of the whole; ink, 'border' the
 * ghost's threat colour): a border ring, white, a dark ring, white, a centre in the border's colour, a small white dot. */
export const BULLSEYE_RINGS: readonly { r: number; ink: 'border' | 'light' | 'dark' }[] = [
  { r: 1, ink: 'border' }, { r: 0.78, ink: 'light' }, { r: 0.64, ink: 'dark' }, { r: 0.5, ink: 'light' }, { r: 0.36, ink: 'border' }, { r: 0.1, ink: 'light' },
];

/** Points round a ring laid on the screen where the layer's ground has no room (past its box). */
const RING_POINTS = 12;
/** A bullseye laid on the screen costs many of the frame's shapes (each ring a fan of triangles: about 60, about 80
 * with its plate; about 20 on the ground). With fewer than `below` shapes left in the frame it is laid `spare`: only
 * its border, one white ring and its centre (BULLSEYE_RINGS' `rings`), each of `points` sides, its plate without
 * rivets (about 35 in all), so forty targets past the marks' ground fit a frame; with fewer than `least` left it is
 * not laid at all: the marks drawn after it (the call's countdown) keep their room. */
export const SPARE = { below: 900, least: 120, rings: [0, 3, 4], points: 8 } as const;
/** How far a bullseye with its plate's light reaches, in its radii (the room it needs on the layer's ground). */
const PLATE_REACH = 1.4;

/** `rgb` (the ghost's threat colour) as a bullseye on the ground: discs centred on `at` (m), `radius` m, outside in,
 * whole (over trees and roofs, as the standing silhouettes were). Past the layer's ground (an entry far from the
 * patch) each ring is the ground's circle as the screen sees it, filled on the screen: still lying flat. With `plate`
 * (a weapon whose hit has a side is in hand), the steel plate on its vehicle's front and the hit's light round it
 * (src/ui/bullseyePlate.ts). */
export function bullseye(layer: MarkLayer, c: Pick<ColumnContext, 'project' | 'heightAt'>, at: Pt, radius: number, rgb: string, alpha: number, plate?: Plate): void {
  const onGround = isOnGround(layer.gpu.box, at, radius * PLATE_REACH), isSpare = !onGround && layer.left() < SPARE.below, points = isSpare ? SPARE.points : RING_POINTS;
  if (!onGround && layer.left() < SPARE.least) return;
  for (const ring of isSpare ? SPARE.rings.map(k => BULLSEYE_RINGS[k]!) : BULLSEYE_RINGS) {
    const ink = { rgb: ring.ink === 'border' ? rgb : BULLSEYE[ring.ink], alpha, whole: true, keep: true }, r = radius * ring.r;
    if (onGround) { layer.ground.disc(at, r, ink); continue; }
    const pts = Array.from({ length: points }, (_, k) => { const a = (2 * Math.PI * k) / points, x = at.x + r * Math.cos(a), y = at.y + r * Math.sin(a); return c.project({ x, y, z: c.heightAt(x, y) }); });
    if (pts.every(p => p.isVisible)) layer.screen.polygon(pts, ink);
  }
  if (plate) steelPlate(layer, at, radius, plate, alpha, onGround ? undefined : { isSpare, at: p => { const q = c.project({ x: p.x, y: p.y, z: c.heightAt(p.x, p.y) }); return q.isVisible ? q : null; } });
}
/** A bullseye's width on a screen `h` px high, px (a ghost's, and a picked-target weapon's on each unit it can pick). */
export const bullseyePx = (h: number): number => Math.max(GHOST.least, (GHOST.px * h) / 1080);

/** A bullseye's border colour for a vehicle of `kind` (an AAA gun's, a SAM's, else armour's deeper red). */
export const bullseyeRgb = (kind: ColumnVehicle['kind'] | undefined, inks: ColumnInks): string => (kind === 'gun' ? inks.gun : kind === 'missile' ? inks.missile : GHOST.red);

/** After the release: the strips held, then faded (ms); a column whose head's ghost is further than `near` pattern
 * lengths (and at least `least` m) from the call keeps only its chevrons, at `dim`. */
const AFTER = { holdMs: 400, fadeMs: 300 } as const, NEAR = { lengths: 2, least: 150, dim: 0.35 } as const;

/** The marks of the enemy's columns, keeping what moves from frame to frame (the ghosts' pops, the slides). */
export function createColumnMarker() {
  let aimAt = -1, endedAt = -Infinity, last: ColumnAim | null = null, released = false;
  const inside = new Map<string, number>();
  return {
    /** T as last drawn (the columns are worked out for it while the strips linger), s. */
    inS: () => last?.inS ?? 0,
    /** The call was ordered (the strips linger after it). */
    release() { released = true; },
    /** The columns' marks added to `layer` for this frame, `aim` the call being drawn (null: none), `now` ms. */
    draw(layer: MarkLayer, c: ColumnContext, columns: readonly Column[], aim: ColumnAim | null, inks: ColumnInks, now: number): void {
      if (aim && aimAt < 0) { aimAt = now; released = false; }
      if (!aim && aimAt >= 0) { aimAt = -1; endedAt = now; }
      if (aim) last = aim;
      const shown = aim ?? last, since = now - endedAt;
      // How far out the drawing's marks are: 0 to 1 sliding out, held, then back; after a release held out (strips and
      // ghosts lingering) while they fade.
      const out = aim ? Math.min(1, (now - aimAt) / CHEVRON.outMs) : released ? 1 : 1 - Math.min(1, since / CHEVRON.backMs);
      const strength = aim ? 1 : released ? 1 - Math.min(1, Math.max(0, since - AFTER.holdMs) / AFTER.fadeMs) : out;
      for (const column of columns) {
        const ink = inkOf(column.vehicles[0]!, inks), near = shown && strength > 0 && isNear(column, shown);
        if (near) drawn(layer, c, column, shown, ink, inks, { out: easeOutCubic(out), strength, now, inside });
        else chevrons(layer, c, column, ink, shown && strength > 0 ? NEAR.dim : 1);
      }
    },
  };
}

/** A vehicle's colour: its kind's, else the enemy's. */
const inkOf = (v: ColumnVehicle, k: ColumnInks) => (v.kind === 'gun' ? k.gun : v.kind === 'missile' ? k.missile : k.enemy);
/** A ground point with its height. */
const lift = (c: ColumnContext, p: XY) => ({ x: p.x, y: p.y, z: c.heightAt(p.x, p.y) });
/** A road point's way ahead (unit, the area's frame) from its heading (from north, clockwise). */
const ahead = (h: number): XY => ({ x: Math.sin(h), y: Math.cos(h) });

/** Whether the column's head will be within NEAR of the call. */
function isNear(column: Column, aim: ColumnAim): boolean {
  const head = column.at(column.vehicles[0]!.thenAlong);
  return Math.hypot(head.x - aim.centre.x, head.y - aim.centre.y) <= Math.max(NEAR.least, NEAR.lengths * aim.length);
}

/** The chevrons off the draw: three at the head, along its road, a fixed size on the screen (fewer when the column is
 * short on the screen); a stop square for a stopped column. */
function chevrons(layer: MarkLayer, c: ColumnContext, column: Column, rgb: string, alpha: number): void {
  const head = column.vehicles[0]!, tail = column.vehicles[column.vehicles.length - 1]!, p = column.at(head.along), mpp = c.metresPerPx(lift(c, p));
  if (column.isStopped) { layer.screen.rect({ x: 0, y: 0 }, { x: 4, y: 4 }, 1, { rgb, alpha, casing: 1, under: 0.8 }, layer.anchorAt({ ...lift(c, p), z: c.heightAt(p.x, p.y) + 3 })); return; }
  const long = Math.max(head.along - tail.along, 8) / mpp, n = long < CHEVRON.none ? 0 : long < CHEVRON.few ? 2 : CHEVRON.count;
  for (let k = 0; k < n; k++) chevron(layer, column, head.along + (CHEVRON.from + k * (CHEVRON.px + CHEVRON.gap) + CHEVRON.px / 2) * mpp, CHEVRON.px * mpp, { rgb, alpha });
}

/** A chevron on the road `d` m along it, `size` m long, pointing the way the road runs. */
function chevron(layer: MarkLayer, column: Column, d: number, size: number, ink: { rgb: string; alpha: number; keep?: boolean }): void {
  // (Pointing the way the column drives: forward along its route, a narrow V so its way reads at a glance.)
  const p = column.at(Math.min(column.length, d)), f = ahead(p.heading), n = { x: -f.y, y: f.x }, h = size / 2;
  const tip = { x: p.x + f.x * h, y: p.y + f.y * h }, arm = (s: number): Pt => ({ x: p.x - f.x * h + n.x * h * 0.75 * s, y: p.y - f.y * h + n.y * h * 0.75 * s });
  layer.ground.polyline([arm(1), tip, arm(-1)], { ...ink, width: 2.2, casing: 1, under: 0.6 });
}

/** What moves while drawing: the slide (0 to 1), the strength, the page's clock (ms), when each ghost came under. */
interface Motion { out: number; strength: number; now: number; inside: Map<string, number> }

/** A column near the call while drawing: its strip, its flowing chevrons, its ghosts. */
function drawn(layer: MarkLayer, c: ColumnContext, column: Column, aim: ColumnAim, rgb: string, inks: ColumnInks, m: Motion): void {
  const head = column.vehicles[0]!, tail = column.vehicles[column.vehicles.length - 1]!, p = column.at(head.along), mpp = c.metresPerPx(lift(c, p));
  // The strip: the road from the tail now to the head at T, sampled every few px.
  const from = tail.along, to = head.along + (head.thenAlong - head.along) * m.out;
  if (to - from > 1) {
    const step = Math.max(4, 6 * mpp), n = Math.min(64, Math.ceil((to - from) / step)), pts = Array.from({ length: n + 1 }, (_, k) => column.at(from + ((to - from) * k) / n));
    layer.ground.polyline(pts, { rgb, keep: true, alpha: STRIP.from * m.strength, fadeTo: STRIP.to * m.strength, metres: STRIP.metres, width: STRIP.px, casing: 1, under: 0.5 * m.strength });
  }
  // The chevrons: flowing from the head now to its ghost, a spacing every CHEVRON.flowS s, at least two.
  const span = to - head.along, every = Math.min(CHEVRON.every * mpp, span / 2), phase = (m.now / 1000 / CHEVRON.flowS) % 1;
  if (span > 1) for (let d = head.along + every * phase; d < to - every * 0.5; d += every) chevron(layer, column, d, CHEVRON.px * mpp, { rgb, alpha: m.strength, keep: true });
  if (m.out >= 1) ghosts(layer, c, column, aim, inks, m);
}

/** A ghost to draw: its vehicles (one, or several merged), where, on the screen, how many of them under the call, and
 * its plate where the call's hit has a side (lit by where the call would hit it; a merged ghost by the first of its
 * vehicles the call would hit). */
interface Ghost { vehicles: ColumnVehicle[]; at: XY & { heading: number }; px: Pt; under: number; plate?: Plate }

/** The column's ghosts at T: merged where closer than their width, the head's carrying the count; a bar across the
 * road where the column stops before T. */
function ghosts(layer: MarkLayer, c: ColumnContext, column: Column, aim: ColumnAim, inks: ColumnInks, m: Motion): void {
  const px = bullseyePx(c.view().h), merged: Ghost[] = [];
  for (const v of column.vehicles) {
    const at = column.at(v.thenAlong), q = c.project(lift(c, at));
    if (!q.isVisible) continue;
    const g = merged[merged.length - 1];
    const hit = aim.sides?.get(v.id) ?? null;
    if (g && Math.hypot(q.x - g.px.x, q.y - g.px.y) < GHOST.merge * px) { g.vehicles.push(v); g.under += aim.inside(at) ? 1 : 0; if (g.plate) g.plate.hit ??= hit; continue; }
    merged.push({ vehicles: [v], at, px: q, under: aim.inside(at) ? 1 : 0, plate: aim.sides ? { facing: at.heading, hit, side: inks.side, front: inks.front } : undefined });
  }
  merged.forEach((g, k) => ghost(layer, c, g, px, inks, m, k === 0 ? column.vehicles.length : 0));
  const end = column.vehicles[0]!;
  if (end.isAtEnd) {
    const p = column.at(column.length), f = ahead(p.heading), mpp = c.metresPerPx(lift(c, p)), r = 8 * mpp;
    layer.ground.segment({ x: p.x - f.y * r, y: p.y + f.x * r }, { x: p.x + f.y * r, y: p.y - f.x * r }, { rgb: inkOf(end, inks), width: 3, casing: 1, under: 0.7, alpha: m.strength });
  }
}

/** One ghost: a bullseye in its threat's colour painted flat on the ground where it will be, at full strength under
 * the call; its pop and ring as it comes under; its count when merged; the column's count over the head's. */
function ghost(layer: MarkLayer, c: ColumnContext, g: Ghost, px: number, inks: ColumnInks, m: Motion, count: number): void {
  // (Armour's ghost in a deeper red than the enemy's line colour: painted into the world, a light red greys under the
  // tone map, and the ghost must stay the loudest thing while drawing.)
  const v = g.vehicles[0]!, rgb = bullseyeRgb(v.kind, inks), key = v.id, all = g.under === g.vehicles.length, none = g.under === 0;
  if (none) m.inside.delete(key); else if (!m.inside.has(key)) m.inside.set(key, m.now);
  const age = m.inside.has(key) ? m.now - m.inside.get(key)! : Infinity, pop = age < GHOST.popMs ? 1 + (GHOST.popScale - 1) * (1 - easeOutCubic(age / GHOST.popMs)) : 1;
  // (Its size held on the screen: `px` wide at its place, whatever the camera's distance.)
  const mpp = c.metresPerPx(lift(c, g.at)), radius = (px / 2) * mpp, alpha = m.strength;
  // Under the call at full strength (and popping as it comes under), outside a little quieter; a merged ghost partly
  // under, between.
  const strength = (none ? GHOST.outside : all ? 1 : (1 + GHOST.outside) / 2) * alpha;
  bullseye(layer, c, g.at, radius * pop, rgb, strength, g.plate);
  if (age < GHOST.ringMs) layer.ground.arc(g.at, radius + ((GHOST.ringPx * age) / GHOST.ringMs) * mpp, 0, 1, { rgb, alpha: (1 - age / GHOST.ringMs) * alpha, width: 2, whole: true, keep: true });
  if (g.vehicles.length <= 1 && count <= 0) return;
  // (The counts on the screen over it, held 3 m over the ground: the road is drawn a little above it, and an anchor
  // under its surface would be hidden.)
  const anchor = layer.anchorAt({ ...lift(c, g.at), z: c.heightAt(g.at.x, g.at.y) + 3 });
  if (g.vehicles.length > 1) layer.screen.text({ x: px * 0.62, y: -px * 0.3 }, String(g.vehicles.length), { face: 'digits', px: 14, ink: { rgb, alpha, casing: 1.5, under: 1, keep: true } }, anchor);
  if (count > 0) countDiamond(layer, { x: 0, y: -px * 0.5 - 20 }, count, inks.enemy, alpha, anchor);
}

/** The column's count in a diamond (the group's mark, carried by the head's ghost while drawing). */
function countDiamond(layer: MarkLayer, at: Pt, count: number, rgb: string, alpha: number, anchor: number): void {
  const r = 14, top = { x: at.x, y: at.y - r }, right = { x: at.x + r, y: at.y }, bottom = { x: at.x, y: at.y + r }, left = { x: at.x - r, y: at.y };
  layer.screen.triangle(top, right, bottom, { rgb: '46,0,0', alpha: 0.72 * alpha, keep: true }, anchor);
  layer.screen.triangle(top, bottom, left, { rgb: '46,0,0', alpha: 0.72 * alpha, keep: true }, anchor);
  layer.screen.polyline([top, right, bottom, left, top], { rgb, alpha, width: 2.4, casing: 1, under: 0.7, keep: true }, anchor);
  layer.screen.text(at, String(count), { face: 'digits', px: 18, align: 'centre', ink: { rgb, alpha, casing: 1.5, under: 1, keep: true } }, anchor);
}
