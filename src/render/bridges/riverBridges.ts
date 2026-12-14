/**
 * Where the river's bridges stand (in the strike video game; bridgeKit.ts builds them): each road of the area that the
 * map marks a bridge (network.json `bridge`) where it crosses a river's course (the patch's `rivers`, its water's
 * level every 4 m), and each of the battle's crossings made for the game that crosses one (a front's `crossings`,
 * src/rules/mission.ts: the rules take it as a bridge from the battle's start). A bridge spans its line from bank to
 * bank: its ends where the ground along the line stands `CLEAR` m over the water and has done rising, its deck at the
 * ground's height there, so the road runs onto it level; its abutments at the water's edges. The road paint under its
 * deck is cut (hardEdges.ts), and a crossing's approaches are painted on to its line's ends.
 *
 * @module
 */

import type { HeightFn } from '../types';
import type { RoadSeg } from '../ground/hardEdges';
import type { RiverCourse } from '../ground/riverWater';
import type { BridgeKind, BridgeSpec } from './bridgeKit';

/** How far over the water the deck's ends stand at least, m; the bed under the water (the bake's, riverCourse.ts), m. */
const CLEAR = 1.55, BED = 0.9;
/** How far past the water's edge (along the line) a deck's end is looked for, m. */
const LOOK = [1.5, 24] as const;

/** Where line `line` (x, y points, m) first crosses one of `courses`' middle lines: the point, how far along the line,
 * the line's direction there, the water's level and half width, and the sine of the angle between line and river. */
export function crossingOf(line: readonly (readonly [number, number])[], courses: readonly RiverCourse[]) {
  let along = 0;
  for (let k = 1; k < line.length; k++) {
    const [ax, ay] = line[k - 1]!, [bx, by] = line[k]!, rx = bx - ax, ry = by - ay, len = Math.hypot(rx, ry);
    for (const c of courses) for (let j = 3; j < c.pts.length; j += 3) {
      const cx = c.pts[j - 3]!, cy = c.pts[j - 2]!, sx = c.pts[j]! - cx, sy = c.pts[j + 1]! - cy, den = rx * sy - ry * sx;
      if (!den) continue;
      const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const sl = Math.hypot(sx, sy) || 1;
      return { x: ax + rx * t, y: ay + ry * t, along: along + len * t, ux: rx / len, uy: ry / len, level: c.pts[j - 1]! + (c.pts[j + 2]! - c.pts[j - 1]!) * u, half: c.half, sin: Math.abs(den) / (len * sl) };
    }
    along += len;
  }
  return null;
}

/** The bridge where `line` crosses `courses` over the ground `groundAt`: `width` its carriageway, m, `kind` its build;
 * null where it crosses none. */
export function bridgeOver(line: readonly (readonly [number, number])[], courses: readonly RiverCourse[], groundAt: HeightFn, width: number, kind: BridgeKind): BridgeSpec | null {
  const x = crossingOf(line, courses);
  if (!x) return null;
  // (The water's width along the line: wider where the line crosses it slantwise.)
  const wet = x.half / Math.max(0.35, x.sin);
  // (Each end where the bank has done rising: past the first point CLEAR m over the water, on while the ground still
  // climbs, so the road runs onto the deck level instead of over a grass hump short of it.)
  const groundOn = (d: number, dir: number) => groundAt(x.x + x.ux * d * dir, x.y + x.uy * d * dir);
  const endAt = (dir: number) => {
    let d = wet + LOOK[0];
    while (d < wet + LOOK[1] && groundOn(d, dir) < x.level + CLEAR) d += 0.5;
    while (d < wet + LOOK[1] && groundOn(d + 1, dir) - groundOn(d, dir) > 0.04) d += 0.5;
    return { d, z: Math.max(x.level + CLEAR, groundOn(d, dir)) };
  };
  const a = endAt(-1), b = endAt(1);
  return {
    a: [x.x - x.ux * a.d, x.y - x.uy * a.d], b: [x.x + x.ux * b.d, x.y + x.uy * b.d], za: a.z + 0.04, zb: b.z + 0.04, width, kind,
    level: x.level, bed: x.level - BED, shore: [a.d - wet, a.d + wet],
  };
}

/** The road paint a bridge changes: cut under its deck, the cut's rounded ends inside the deck's ends (a cut reaching
 * past them left a bare curve of grass between the road and the deck). */
export function cutUnder(s: BridgeSpec): RoadSeg {
  const half = s.width / 2 + 1.2, dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], len = Math.hypot(dx, dy) || 1, inset = Math.min(half + 0.3, len / 2 - 0.1);
  return [s.a[0] + (dx / len) * inset, s.a[1] + (dy / len) * inset, s.b[0] - (dx / len) * inset, s.b[1] - (dy / len) * inset, half];
}

/** The road paint a crossing made for the game adds: its line from each of its ends to the deck, `half` m wide. */
export function approaches(line: readonly (readonly [number, number])[], s: BridgeSpec, half: number): RoadSeg[] {
  const first = line[0]!, last = line[line.length - 1]!;
  return [[first[0], first[1], s.a[0], s.a[1], half], [s.b[0], s.b[1], last[0], last[1], half]];
}
