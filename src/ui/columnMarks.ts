/**
 * The enemy columns' marks drawn in the 3D world (a video game): what the convoy's chevrons and the lead marks drew
 * over the picture, as the world's marks (src/render/marks).
 *
 * - **Not drawing:** a small stop square at a stopped column's head, the projector's light on the ground; no chevrons on the road (the owner, 2026-12-10).
 * - **Drawing** (an asset picked and the pointer over the map, pressed or not): for each column whose head will be near
 *   the pattern, at each vehicle's place at T by dead reckoning (on along its heading at its speed now, a straight
 *   line, never the road it will take: src/game/columns.ts deadReckoned) its ghost, a plain black felt-tip circle in
 *   the one pen, joined to its vehicle by a black dashed line (the owner, 2026-12-14: "Try drawing a black circle
 *   instead of the bullseye marker, connected to its unit with a dashed line"; no line where the circle lies on its
 *   vehicle); over the call's pattern (drawn in the world before it: src/ui/callMarks.ts), at full strength and
 *   popping when the pattern will hit it there, a little quieter when not; ghosts closer than their width merge into
 *   one with a count (no count of the column on its head's ghost: the owner, 2026-12-10).
 *   Columns far from the pattern keep only a stopped one's square, dimmed. A weapon that picks a unit (guided) draws none of
 *   this: its bullseyes lie under the units where they are now (src/ui/pickMarks.ts). A call that hits from a side (a
 *   gun's: `ColumnAim.sides`) puts the steel plate on each ghost's front and lights the ghosts it would hit, green
 *   for a side hit, grey for a front hit (src/ui/bullseyePlate.ts).
 * - After the release the lines and circles stay 0.4 s and fade over 0.3 s.
 *
 * @module
 */
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import type { Column, ColumnVehicle } from '../game/columns';
import type { XY } from '../rules/pattern';
import { easeOutCubic } from './easing';
import { isOnGround } from '../render/marks/markLayout';
import { steelPlate, type HitSide, type Plate } from './bullseyePlate';
import { put, spotOf, thrown } from './thrownKit';
import { writeOn } from './inkWriting';
import { AIM_BLACK_INK, MAP_MPP } from '../render/marks/projector';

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
export interface ColumnAim { inside(p: XY): boolean; centre: XY; length: number; inS: number; sides?: ReadonlyMap<string, HitSide>;
  /** How far `p` is outside the call's impact zone, m (0 inside). */
  distance?(p: XY): number }

/** Whether a bullseye `px` wide on the screen at `at` (`mpp` m a px there) shows for the call `aim` (the owner,
 * 2026-12-10: "a unit's bullseye icon is displayed only when the unit or its bullseye are within a bullseye icon's
 * diameter from the edge of the currently drawn impact zone"): the bullseye's nearest point within one diameter of
 * the zone, so its centre within one and a half. */
export const isBullseyeShown = (aim: Pick<ColumnAim, 'distance'>, at: XY, px: number, mpp: number): boolean =>
  !aim.distance || aim.distance(at) <= 1.5 * px * mpp;

/** The colours: the enemy's, a gun's, a missile's, and the bullseye's two lights, a side hit's and a front hit's
 * ("r,g,b"). */
export interface ColumnInks { enemy: string; gun: string; missile: string; side: string; front: string }

/** The chevrons: size, gap and start past the head (px), how many; drawing: their spacing (px) and the seconds a
 * spacing flows, the slide out and back (ms); a column shorter than `few` px keeps two, shorter than `none` none. */
const CHEVRON = { px: 9, gap: 7, from: 4, count: 3, every: 12, flowS: 0.6, outMs: 200, backMs: 150, few: 20, none: 10 } as const;
/** The prediction's ink: black, the aim's felt tip (projector.ts AIM_BLACK_INK); the dashed line's dash and gap (px at
 * play distance) and the least length of it left outside the circle to be drawn (m; shorter, the circle sits on its
 * vehicle and the line is left out). */
const PREDICTED = { rgb: AIM_BLACK_INK, dash: [6, 4] as [number, number], leastM: 4 } as const;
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
        if (near) ghosts(layer, c, column, shown, inks, { out: easeOutCubic(out), strength, now, inside });
        else stopSquare(layer, c, column, ink, shown && strength > 0 ? NEAR.dim : 1);
      }
    },
  };
}

/** A vehicle's colour: its kind's, else the enemy's. */
const inkOf = (v: ColumnVehicle, k: ColumnInks) => (v.kind === 'gun' ? k.gun : v.kind === 'missile' ? k.missile : k.enemy);
/** A ground point with its height. */
const lift = (c: ColumnContext, p: XY) => ({ x: p.x, y: p.y, z: c.heightAt(p.x, p.y) });

/** Whether any of the column's vehicles will be within NEAR of the call. Not only its head: a compact call (a gun's
 * salvo, NEAR.least) on the middle or the tail of a long column, its head hundreds of metres on, drew no ghost at all
 * (the owner, 2026-12-21: "sometimes they're not drawn"). */
function isNear(column: Column, aim: ColumnAim): boolean {
  const reach = Math.max(NEAR.least, NEAR.lengths * aim.length);
  return column.vehicles.some(v => Math.hypot(v.then.x - aim.centre.x, v.then.y - aim.centre.y) <= reach);
}

/** The stop square's half size on the ground, px. */
const STOP_PX = 5.5;

/** Off the draw: a small stop square at a stopped column's head; nothing for a moving one (no chevrons on the road: the
 * owner, 2026-12-10, "I don't want to see these red chevrons anymore"). */
function stopSquare(layer: MarkLayer, c: ColumnContext, column: Column, rgb: string, alpha: number): void {
  if (!column.isStopped) return;
  const p = column.at(column.vehicles[0]!.along), s = spotOf(layer, c, p, STOP_PX * 2);
  // (On the ground a square of light with its line round it, its size on the screen held; past the marks' ground, on the screen, inked.)
  if (s) {
    const k = STOP_PX, a = put(s, -k, -k), b = put(s, k, -k), d = put(s, k, k), e = put(s, -k, k);
    layer.ground.fill([a, b, d, a, d, e], { rgb, alpha, whole: true, keep: true });
    layer.ground.polyline([a, b, d, e, a], { ...thrown(rgb, alpha, 2.4), whole: true });
    return;
  }
  layer.screen.rect({ x: 0, y: 0 }, { x: 4, y: 4 }, 1, { rgb, alpha, casing: 1, under: 0.8 }, layer.anchorAt({ ...lift(c, p), z: c.heightAt(p.x, p.y) + 3 }));
}

/** What moves while drawing: the slide (0 to 1), the strength, the page's clock (ms), when each ghost came under. */
interface Motion { out: number; strength: number; now: number; inside: Map<string, number> }

/** A ghost to draw: its vehicles (one, or several merged), where, on the screen, how many of them under the call, and
 * its plate where the call's hit has a side (lit by where the call would hit it; a merged ghost by the first of its
 * vehicles the call would hit). */
interface Ghost { vehicles: ColumnVehicle[]; at: XY & { heading: number }; px: Pt; under: number; plate?: Plate }

/** The column's ghosts at T (dead reckoned): merged where closer than their width; each vehicle shown joined to its
 * ghost by a dashed line from where it is now (sliding out with `m.out`); the circles once out. */
function ghosts(layer: MarkLayer, c: ColumnContext, column: Column, aim: ColumnAim, inks: ColumnInks, m: Motion): void {
  const px = bullseyePx(c.view().h), radius = (px / 2) * MAP_MPP, merged: Ghost[] = [];
  for (const v of column.vehicles) {
    const at = v.then, q = c.project(lift(c, at));
    if (!q.isVisible || !isBullseyeShown(aim, at, px, c.metresPerPx(lift(c, at)))) continue;
    const g = merged[merged.length - 1];
    const hit = aim.sides?.get(v.id) ?? null;
    if (g && Math.hypot(q.x - g.px.x, q.y - g.px.y) < GHOST.merge * px) { g.vehicles.push(v); g.under += aim.inside(at) ? 1 : 0; if (g.plate) g.plate.hit ??= hit; continue; }
    merged.push({ vehicles: [v], at, px: q, under: aim.inside(at) ? 1 : 0, plate: aim.sides ? { facing: at.heading, hit, side: inks.side, front: inks.front } : undefined });
  }
  for (const g of merged) for (const v of g.vehicles) dashTo(layer, v.now, g.at, radius, m.out, m.strength);
  if (m.out >= 1) for (const g of merged) ghost(layer, c, g, px, m);
}

/** The dashed line from a vehicle's place now `from` toward its circle's middle `to`, stopping at the circle's edge
 * (`radius` m), run out to `out` of its length, at strength `alpha`; none when less than PREDICTED.leastM of it would
 * show (the circle sits on its vehicle). */
function dashTo(layer: MarkLayer, from: XY, to: XY, radius: number, out: number, alpha: number): void {
  const d = Math.hypot(to.x - from.x, to.y - from.y), shown = (d - radius) * out;
  if (shown < PREDICTED.leastM) return;
  const k = shown / d, end = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
  layer.ground.segment(from, end, { ...thrown(PREDICTED.rgb, alpha), dash: PREDICTED.dash, whole: true });
}

/** A unit's prediction (the one symbol for "where this unit will be"): a black circle a ghost's width (`px` on the
 * screen at play distance, held to the map) round `then`, joined by a dashed line from the unit's place `now` (none
 * where the circle sits on it), at strength `alpha`; with `plate`, the steel plate on the circle (src/ui/bullseyePlate.ts). */
export function predictionMark(layer: MarkLayer, c: Pick<ColumnContext, 'project' | 'heightAt'>, now: XY, then: XY, px: number, alpha: number, plate?: Plate): void {
  const radius = (px / 2) * MAP_MPP;
  dashTo(layer, now, then, radius, 1, alpha);
  circle(layer, c, then, radius, alpha);
  if (plate) steelPlate(layer, then, radius, plate, alpha);
}

/** One ghost: a black felt-tip circle on the ground where it will be, at full strength under the call; its pop and
 * ring as it comes under; its count when merged. */
function ghost(layer: MarkLayer, c: ColumnContext, g: Ghost, px: number, m: Motion): void {
  const v = g.vehicles[0]!, rgb = PREDICTED.rgb, key = v.id, all = g.under === g.vehicles.length, none = g.under === 0;
  if (none) m.inside.delete(key); else if (!m.inside.has(key)) m.inside.set(key, m.now);
  const age = m.inside.has(key) ? m.now - m.inside.get(key)! : Infinity, pop = age < GHOST.popMs ? 1 + (GHOST.popScale - 1) * (1 - easeOutCubic(age / GHOST.popMs)) : 1;
  // (Its size held to the map: `px` wide at play distance, scaling with the map at every zoom (the owner, 2026-12-12).)
  const mpp = MAP_MPP, radius = (px / 2) * mpp, alpha = m.strength;
  // Under the call at full strength (and popping as it comes under), outside a little quieter; a merged ghost partly
  // under, between.
  const strength = (none ? GHOST.outside : all ? 1 : (1 + GHOST.outside) / 2) * alpha;
  circle(layer, c, g.at, radius * pop, strength);
  if (g.plate) steelPlate(layer, g.at, radius * pop, g.plate, strength);
  if (age < GHOST.ringMs) layer.ground.arc(g.at, radius + ((GHOST.ringPx * age) / GHOST.ringMs) * mpp, 0, 1, { rgb, alpha: (1 - age / GHOST.ringMs) * alpha, width: 2, whole: true, keep: true, pen: true });
  if (g.vehicles.length <= 1) return;
  // (How many it holds, written in its ink on the sheet by it: the projector's felt tip, as the ghost; the owner,
  // 2026-12-12: no symbol over the table that is not in the world.)
  const s = spotOf(layer, c, g.at, px * 1.4);
  if (s) writeOn(layer, s, px * 0.62, -px * 0.3, String(g.vehicles.length), rgb, { px: 13, line: 2, alpha });
}

/** A ghost's circle, `radius` m round `at`, in the one pen and the prediction's black: on the ground, or past the
 * layer's ground the ground's circle as the screen sees it, inked on the screen. */
function circle(layer: MarkLayer, c: Pick<ColumnContext, 'project' | 'heightAt'>, at: Pt, radius: number, alpha: number): void {
  const ink = { ...thrown(PREDICTED.rgb, alpha), whole: true };
  if (isOnGround(layer.gpu.box, at, radius * PLATE_REACH)) { layer.ground.arc(at, radius, 0, 1, ink); return; }
  const pts = Array.from({ length: RING_POINTS + 1 }, (_, k) => { const a = (2 * Math.PI * k) / RING_POINTS, x = at.x + radius * Math.cos(a), y = at.y + radius * Math.sin(a); return c.project({ x, y, z: c.heightAt(x, y) }); });
  if (pts.every(p => p.isVisible)) layer.screen.polyline(pts, ink);
}
