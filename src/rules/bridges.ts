/**
 * Bridges that drop (a video game's rules; the owner, 2026-12-01: docs/STRIKE-GAME-CONCEPT.md, "Bridges can drop"). A
 * mission names its destructible bridges: each a span (from, to: its two ends on the road, m), its hit points, and its
 * next crossing: a junction of a real one (`via`), or a crossing made for the game (`link`, its line from bank to bank). At the battle's start each route that runs over a bridge gets two more
 * routes, made once: its detour (from its entry by its next crossing to its position, never over the bridge) and its
 * turn-back (back along its own road from the bridge to where the detour leaves it, then the detour). A burst takes its
 * damage times the weapon's structure factor off a bridge whose span it reaches (as off a building,
 * src/rules/buildings.ts). A bridge at 0 drops: what is on it is lost with it; a vehicle behind it takes the detour
 * from where it stands (before the fork, on the detour; past it, turning back); every wave sent after takes the
 * detour. Rubble anywhere else leaves the roads open. Fixed routes made at the start, so the battle stays the same
 * battle every time. Pure.
 *
 * @module
 */
import type { XY } from './pattern';
import { routeOf, type Route } from './road';
import { joinedTo, nearestNode, shortestWay, type RoadGraph } from './roadGraph';

/** A destructible bridge as a mission names it (its file's `bridges`): its id, its span's two ends on the road (m,
 * the area's frame), its hit points, and its next crossing: either a junction of a real one that its detours go by
 * (`via`: a junction, since the roads' graph has nodes only where roads end or meet, src/rules/roadGraph.ts), or one
 * made for the game (`link`: its line, m, from a road's end on one bank to a road's end on the other, driven at road
 * speed; the owner, 2026-12-02: "Invented near crossing", BRIDGE's pontoons on the old Herrenfähre's line, drawn by
 * the picture along it). */
export interface BridgeSpec { id: string; from: [number, number]; to: [number, number]; hp: number; via?: [number, number]; link?: [number, number][];
  /** The share of its road speed a vehicle keeps on the crossing made for the game (pontoons: one at a time, slowly);
   * LINK_SHARE when absent. */
  linkShare?: number }

/** The share of its road speed a vehicle keeps on a crossing made for the game, unless the bridge names its own. */
export const LINK_SHARE = 0.25;

/** How far along route `r` a vehicle at `along` m gets when it would get to `next` m on the road: slowed through the
 * route's slow stretch (its share of the speed there), at the same speed before and after it. */
export function throughSlow(r: Route, along: number, next: number, dtS: number): number {
  const sl = r.slow;
  if (!sl || next <= sl.from || along >= sl.to || dtS <= 0) return next;
  const speed = (next - along) / dtS;
  if (speed <= 0) return next;
  let t = dtS, at = along;
  if (at < sl.from) { t -= (sl.from - at) / speed; at = sl.from; }
  const inside = (sl.to - at) / (speed * sl.share);
  return t <= inside ? at + speed * sl.share * t : sl.to + speed * (t - inside);
}

/** A route that runs over a bridge: the route, the bridge, where along it the span starts and ends (m), where its
 * detour leaves it (m along it: the two share the road up to there), and the indices of its detour and turn-back
 * routes in the battle's routes. */
export interface Crossing { route: number; bridge: string; at: number; end: number; fork: number; detour: number; turnback: number }

/** How near a route must pass a bridge's two ends to run over it, m: wide enough for either deck of a dual
 * carriageway (the Herrenbrücke's two decks are about 18 m apart). */
const ON_M = 25;
/** How far from its span's line a burst still reaches a bridge, beyond its radius, m (half a deck's width). */
const DECK_M = 8;

/** The nearest point of segment a–b to `p`, as its distance. */
function segmentGap(p: XY, a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a[0] + t * dx - p.x, a[1] + t * dy - p.y);
}

/** Where along route `r` it passes nearest `p` (m), and how near (m). */
function nearestAlong(r: Route, p: readonly [number, number]): { along: number; gap: number } {
  let best = { along: 0, gap: Infinity };
  for (let i = 0; i < r.pts.length; i++) { const g = Math.hypot(r.pts[i]![0] - p[0], r.pts[i]![1] - p[1]); if (g < best.gap) best = { along: r.cum[i]!, gap: g }; }
  return best;
}

/** Graph `g` with the edges along bridge `br`'s span made impassable (a detour never takes it). */
function without(g: RoadGraph, br: BridgeSpec): RoadGraph {
  const onSpan = (pts: [number, number][]) => pts.length > 1 && pts.every(([x, y]) => segmentGap({ x, y }, br.from, br.to) < ON_M);
  return { ...g, edges: g.edges.map(e => (onSpan(e.pts) ? { ...e, cost: Infinity } : e)) };
}

/** The way along `g` from `a` to `b`, or null. */
function way(g: RoadGraph, a: readonly [number, number], b: readonly [number, number]): [number, number][] | null {
  const to = nearestNode(g, b[0], b[1]);
  return shortestWay(g, nearestNode(g, a[0], a[1], joinedTo(g, to)), to);
}

/** Way `w` (to a junction) ending at ramp `p` instead: unchanged when the ramp is the junction, its last leg cut at the
 * ramp when the ramp lies on it, else the ramp after it. */
function toRamp(w: [number, number][], p: [number, number]): [number, number][] {
  const end = w.at(-1)!, prev = w.at(-2);
  if (Math.hypot(p[0] - end[0], p[1] - end[1]) < 0.5) return w;
  const isOnLast = !!prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) < Math.hypot(end[0] - prev[0], end[1] - prev[1]);
  return isOnLast ? [...w.slice(0, -1), p] : [...w, p];
}

/** Way `w` (from a junction) starting at ramp `p` instead: its first leg cut at the ramp when the ramp lies on it, else
 * the ramp before it. */
function fromRamp(w: [number, number][], p: [number, number]): [number, number][] {
  return toRamp([...w].reverse(), p).reverse();
}

/** The length along `pts` that `p` and `q` share from their start (where two ways over the same roads part). */
function sharedFrom(p: Route, q: Route): number {
  let k = 0;
  while (k < p.pts.length && k < q.pts.length && p.pts[k]![0] === q.pts[k]![0] && p.pts[k]![1] === q.pts[k]![1]) k++;
  return k ? p.cum[k - 1]! : 0;
}

/** Routes `routes` (the battle's, one a wave) with the detours of each that runs over one of `bridges` added after
 * them, and those crossings. A crossing whose detour finds no way is left out (its bridge then only falls). */
export function withDetours(g: RoadGraph, routes: readonly Route[], bridges: readonly BridgeSpec[] | undefined): { routes: Route[]; crossings: Crossing[] } {
  const all = [...routes], crossings: Crossing[] = [];
  for (const br of bridges ?? []) {
    const open = without(g, br);
    routes.forEach((r, i) => {
      const a = nearestAlong(r, br.from), b = nearestAlong(r, br.to);
      if (a.gap > ON_M || b.gap > ON_M) return;
      const at = Math.min(a.along, b.along), end = Math.max(a.along, b.along);
      // By the junction of the next crossing, or over the crossing made for the game, between its two road ends.
      const near = br.link?.[0] ?? br.via, far = br.link?.at(-1) ?? br.via;
      if (!near || !far) return;
      const ways = [way(open, r.pts[0]!, near), way(open, far, r.pts.at(-1)!)];
      if (!ways[0] || !ways[1]) return;
      // A ramp on a road short of its junction: the way leaves the road there (the owner's ramps land on open road).
      const first = br.link ? toRamp(ways[0], near) : ways[0], second = br.link ? fromRamp(ways[1], far) : ways[1];
      const over = br.link ? [...br.link.slice(1, -1), ...second] : second.slice(1);
      const made = routeOf([...first, ...over]), onLink = br.link ? routeOf(first).length : 0;
      // (The crossing made for the game is driven slowly: from the near ramp to the far one.)
      const slow = br.link ? { from: onLink, to: onLink + routeOf([near, ...br.link.slice(1, -1), far]).length, share: br.linkShare ?? LINK_SHARE } : null;
      const detour = { ...made, ...(slow ? { slow } : {}), ...(r.to ? { to: r.to } : {}) }, fork = Math.min(sharedFrom(r, detour), at);
      // The turn-back: from the span's start back along the road to the fork, then on along the detour.
      const back = r.pts.filter((_, k) => r.cum[k]! >= fork && r.cum[k]! <= at).reverse(), on = detour.pts.filter((_, k) => detour.cum[k]! > fork);
      const backLength = at - fork, turned = routeOf([...back, ...on]);
      const turnback = { ...turned, ...(slow ? { slow: { ...slow, from: backLength + slow.from - fork, to: backLength + slow.to - fork } } : {}), ...(r.to ? { to: r.to } : {}) };
      all.push(detour, turnback);
      crossings.push({ route: i, bridge: br.id, at, end, fork, detour: all.length - 2, turnback: all.length - 1 });
    });
  }
  return { routes: all, crossings };
}

/** A burst at `p` (radius, damage, the weapon's structure factor) on bridges `bridges` not yet down: each whose span
 * it reaches takes the damage times the factor (`damage`, by bridge id). Returns the ids of those it brought down. */
export function hurtBridges(bridges: readonly BridgeSpec[] | undefined, damage: Record<string, number>, down: Readonly<Record<string, unknown>>, p: XY, radius: number, hit: number, structure: number): string[] {
  const out: string[] = [];
  if (structure <= 0) return out;
  for (const br of bridges ?? []) {
    if (down[br.id] || segmentGap(p, br.from, br.to) >= radius + DECK_M) continue;
    damage[br.id] = Math.min(br.hp, (damage[br.id] ?? 0) + hit * structure);
    if (damage[br.id]! >= br.hp) out.push(br.id);
  }
  return out;
}

/** Each destructible bridge's damage so far as a share of its hit points (0 whole, 1 down), by id, written into `into`
 * (kept frame to frame, no new object), for the picture's stages (the rules-must-show audit's row 17). */
export function bridgeHurt(bridges: readonly BridgeSpec[] | undefined, damage: Readonly<Record<string, number>>, into: Record<string, number>): Record<string, number> {
  for (const br of bridges ?? []) into[br.id] = Math.min(1, (damage[br.id] ?? 0) / br.hp);
  return into;
}

/** What a bridge's fall does to a vehicle on route `route` at `along` (m), by the crossings: lost (on the span),
 * moved onto its detour or its turn-back (route and along), or nothing (past it, or on no road over it). */
export function afterFall(crossings: readonly Crossing[], bridge: string, route: number, along: number): 'lost' | { route: number; along: number } | null {
  const c = crossings.find(q => q.bridge === bridge && q.route === route);
  if (!c || along > c.end) return null;
  if (along >= c.at) return 'lost';
  return along <= c.fork ? { route: c.detour, along } : { route: c.turnback, along: c.at - along };
}
