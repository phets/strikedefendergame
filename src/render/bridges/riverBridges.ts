/**
 * Where the river's bridges stand (in the strike video game; bridgeKit.ts builds them): each road of the area that the
 * map marks a bridge (network.json `bridge`) where it crosses a river's course (the patch's `rivers`, its water's
 * level every 4 m), and each of the battle's crossings made for the game that crosses one (a front's `crossings`,
 * src/rules/mission.ts: the rules take it as a bridge from the battle's start). A bridge spans its line from bank to
 * bank: its ends where the ground along the line first stands `CLEAR` m over the water each side, its deck at the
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
const LOOK = [1.5, 18] as const;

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
  const endAt = (dir: number) => {
    for (let d = wet + LOOK[0]; d <= wet + LOOK[1]; d += 0.5) {
      const px = x.x + x.ux * d * dir, py = x.y + x.uy * d * dir;
      if (groundAt(px, py) >= x.level + CLEAR) return { d: d + 0.5, z: Math.max(x.level + CLEAR, groundAt(x.x + x.ux * (d + 0.5) * dir, x.y + x.uy * (d + 0.5) * dir)) };
    }
    return { d: wet + LOOK[1], z: x.level + CLEAR };
  };
  const a = endAt(-1), b = endAt(1);
  return {
    a: [x.x - x.ux * a.d, x.y - x.uy * a.d], b: [x.x + x.ux * b.d, x.y + x.uy * b.d], za: a.z + 0.04, zb: b.z + 0.04, width, kind,
    level: x.level, bed: x.level - BED, shore: [a.d - wet, a.d + wet],
  };
}

/** The road paint a bridge changes: cut under its deck from end to end. */
export function cutUnder(s: BridgeSpec): RoadSeg {
  return [s.a[0], s.a[1], s.b[0], s.b[1], s.width / 2 + 1.2];
}

/** The road paint a crossing made for the game adds: its line from each of its ends to the deck, `half` m wide. */
export function approaches(line: readonly (readonly [number, number])[], s: BridgeSpec, half: number): RoadSeg[] {
  const first = line[0]!, last = line[line.length - 1]!;
  return [[first[0], first[1], s.a[0], s.a[1], half], [s.b[0], s.b[1], last[0], last[1], half]];
}
