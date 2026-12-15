/**
 * The rivers beyond the patch (in the strike video game; the owner, 2026-12-15, on Geisa's table: the Ulster "stops
 * short" south of the town). The patch's bake carves its rivers and gives their courses (riverWater.ts) only inside
 * its box; past it the far ground (farGround.ts) is the area's 30 m grid, too coarse to hold a 10 m river, so the
 * Ulster ended at the table's south edge, 60 m past the south bridge. Here each of the area's river lines (water.json,
 * the map's waterways of kind `river`, as the rules read them) is drawn on past the patch:
 *
 * - **its line:** resampled every STEP m, the stretches outside the box (from OVERLAP m inside it), downstream as the
 *   map's line runs;
 * - **its water's level:** the lowest of the far ground's drawn surface (farSurface) under its middle and its two
 *   banks, never rising downstream (the grid's 30 m heights do not see the valley's floor: laid on them, the water
 *   climbed two metres in ten and read as a wall) unless that is more than MOST_UNDER m under the ground there, eased
 *   over EDGE_EASE m onto the patch's own water where it leaves the box;
 * - **the far ground under it** sunk to a little under that level within FLOOR_REACH m (`floorOf`, farGround.ts), so
 *   no triangle of it covers the water;
 * - **its water:** a ribbon flat across at the level, LIFT m over it, in the river's own water (riverWater.ts
 *   riverMaterial), offset toward the eye as the far roads are.
 *
 * Only where the patch has courses of its own.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { riverMaterial } from './riverWater';
import type { PatchFile } from './patchGround';

/** A river line as the area's water.json gives it: its kind, its width, m, and its points (x, y), m. */
export interface WaterLine { kind: string; width: number; pts: readonly (readonly [number, number])[] }

/** A river's stretch beyond the patch: its half width, m, its points (x, y pairs), m, downstream, and each point's water
 * level, m (0 until `setFarLevels`). */
interface FarRun { half: number; pts: number[]; levels: number[] }

/** The points' spacing along a river, m; the ribbon's lift over its level, m; how far into the patch a stretch starts,
 * m (under its own water's last row, which stops a metre inside the box); over how far from the box's edge its level
 * eases onto the patch's water, m (the far ground's own ease onto the patch, farGround.ts EASE). */
const STEP = 4, LIFT = 0.35, OVERLAP = 4, EDGE_EASE = 90;
/** How far under the far ground's lowest point across it a river's level may lie, m. */
const MOST_UNDER = 1.5;
/** How far from a river's middle the far ground is sunk under its level, m (a point of the water lies in a triangle
 * whose corners are at most about 42 m from it), and how far under, m; the floor's lookup cell, m. */
const FLOOR_REACH = 45, FLOOR_SINK = 0.4, CELL = 50;
/** How near the patch's own course a point's level is read from it, m (its courses run 60 m past the box). */
const NEAR_COURSE = 20;

/** The half width of a river line of width `width` (the patch's bake's: the map's default 20 m is a 10 m river,
 * tools/bake/riverCourse.ts). */
const halfOf = (width: number) => (width === 20 ? 10 : width) / 2;

/** How far outside `patch`'s box (x, y) is, m (negative inside). */
const outsideOf = (b: PatchFile['box']) => (x: number, y: number) => Math.max(b.x0 - x, x - (b.x0 + b.w), b.y0 - y, y - (b.y0 + b.h));

/** The stretches of the river lines of `lines` outside `patch`'s box (from OVERLAP m inside it) and within `reach` m of
 * its middle, each resampled every STEP m. */
export function farRivers(lines: readonly WaterLine[], patch: PatchFile, reach: number): FarRun[] {
  const b = patch.box, cx = b.x0 + b.w / 2, cy = b.y0 + b.h / 2, outside = outsideOf(b);
  const isOut = (x: number, y: number) => outside(x, y) > -OVERLAP && Math.max(Math.abs(x - cx), Math.abs(y - cy)) < reach;
  const out: FarRun[] = [];
  for (const line of lines) {
    if (line.kind !== 'river') continue;
    let run: number[] = [];
    const flush = () => { if (run.length >= 4) out.push({ half: halfOf(line.width), pts: run, levels: new Array<number>(run.length / 2).fill(0) }); run = []; };
    for (let k = 1; k < line.pts.length; k++) {
      const [ax, ay] = line.pts[k - 1]!, [bx, by] = line.pts[k]!, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / STEP));
      for (let j = k === 1 ? 0 : 1; j <= n; j++) {
        const x = ax + ((bx - ax) * j) / n, y = ay + ((by - ay) * j) / n;
        if (isOut(x, y)) run.push(x, y); else flush();
      }
    }
    flush();
  }
  return out;
}

/** Each point's way across `run` (a unit vector to its left bank). */
function acrossAt(run: FarRun, k: number): [number, number] {
  const p = run.pts, n = p.length / 2, a = Math.max(0, k - 1), c = Math.min(n - 1, k + 1), dx = p[2 * c]! - p[2 * a]!, dy = p[2 * c + 1]! - p[2 * a + 1]!, len = Math.hypot(dx, dy) || 1;
  return [-dy / len, dx / len];
}

/** The water level of `patch`'s own course point nearest (x, y) within NEAR_COURSE m, or NaN. */
function patchLevelAt(patch: PatchFile, x: number, y: number): number {
  let best = NEAR_COURSE, level = NaN;
  for (const c of patch.rivers?.list ?? []) for (let k = 0; k < c.pts.length; k += 3) {
    const d = Math.hypot(c.pts[k]! - x, c.pts[k + 1]! - y);
    if (d < best) { best = d; level = c.pts[k + 2]!; }
  }
  return level;
}

/** Sets each of `runs`' levels (the module comment): the lowest of `surfaceAt` under its middle and banks, never rising
 * downstream, eased onto `patch`'s own water where the run leaves its box. */
export function setFarLevels(runs: readonly FarRun[], patch: PatchFile, surfaceAt: (x: number, y: number) => number): void {
  const outside = outsideOf(patch.box);
  for (const run of runs) {
    let least = Infinity;
    for (let k = 0; k < run.levels.length; k++) {
      const x = run.pts[2 * k]!, y = run.pts[2 * k + 1]!, [ux, uy] = acrossAt(run, k);
      const ground = Math.min(surfaceAt(x, y), surfaceAt(x + ux * run.half, y + uy * run.half), surfaceAt(x - ux * run.half, y - uy * run.half));
      // (At most MOST_UNDER under the ground there: where the map's line runs up a grid slope, a level held from a dip
      // upstream dug the far ground 5 m deep in a 90 m trench.)
      least = Math.max(Math.min(least, ground), ground - MOST_UNDER);
      run.levels[k] = least;
    }
    // (Near the box, onto the patch's own water: both ends, whichever leaves it.)
    for (let k = 0; k < run.levels.length; k++) {
      const x = run.pts[2 * k]!, y = run.pts[2 * k + 1]!, d = outside(x, y), own = d < EDGE_EASE ? patchLevelAt(patch, x, y) : NaN;
      if (!Number.isNaN(own)) run.levels[k] = THREE.MathUtils.lerp(own, run.levels[k]!, THREE.MathUtils.smoothstep(d, 0, EDGE_EASE));
    }
  }
}

/** The far ground's floor under `runs` (their levels set): at (x, y), FLOOR_SINK m under the level of the nearest point
 * of a run within FLOOR_REACH m, or Infinity. */
export function floorOf(runs: readonly FarRun[]): (x: number, y: number) => number {
  const cells = new Map<number, number[]>(), key = (i: number, j: number) => i * 100003 + j;
  for (const run of runs) for (let k = 0; k < run.levels.length; k++) {
    const x = run.pts[2 * k]!, y = run.pts[2 * k + 1]!, i = Math.floor(x / CELL), j = Math.floor(y / CELL);
    const list = cells.get(key(i, j)) ?? [];
    list.push(x, y, run.levels[k]!);
    cells.set(key(i, j), list);
  }
  return (x, y) => {
    const i0 = Math.floor(x / CELL), j0 = Math.floor(y / CELL);
    let best = FLOOR_REACH, level = Infinity;
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
      const list = cells.get(key(i, j));
      if (list) for (let q = 0; q < list.length; q += 3) { const d = Math.hypot(list[q]! - x, list[q + 1]! - y); if (d < best) { best = d; level = list[q + 2]!; } }
    }
    return level - FLOOR_SINK;
  };
}

/** The ribbon of `run`: three vertices across each point (a bank, the middle, the other bank) at its level and LIFT m
 * over it, their distance to the shore (`shore`, negative on the water) and down the river (`down`, m), as
 * riverWater.ts's ribbons have them. */
function farRiverGeometry(run: FarRun): THREE.BufferGeometry {
  const p = run.pts, n = p.length / 2, pos: number[] = [], shore: number[] = [], down: number[] = [], index: number[] = [];
  let along = 0;
  for (let k = 0; k < n; k++) {
    const x = p[2 * k]!, y = p[2 * k + 1]!, [ux, uy] = acrossAt(run, k);
    if (k) along += Math.hypot(x - p[2 * k - 2]!, y - p[2 * k - 1]!);
    for (const s of [-1, 0, 1]) {
      pos.push(x + ux * run.half * s, run.levels[k]! + LIFT, -(y + uy * run.half * s));
      shore.push(s ? 0 : -run.half);
      down.push(along);
    }
    if (k) for (let q = 0; q < 2; q++) { const v = 3 * k - 3 + q; index.push(v, v + 3, v + 1, v + 1, v + 3, v + 4); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('shore', new THREE.Float32BufferAttribute(shore, 1));
  g.setAttribute('down', new THREE.Float32BufferAttribute(down, 1));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** The rivers `runs` (their levels set) as one group of ribbons, drawn toward the eye as the far roads are (the far
 * ground is offset too). */
export function createFarRivers(runs: readonly FarRun[]): THREE.Group {
  const group = new THREE.Group(), material = riverMaterial();
  material.polygonOffset = true;
  material.polygonOffsetFactor = -6;
  material.polygonOffsetUnits = -12;
  group.name = 'far rivers';
  for (const run of runs) {
    const mesh = new THREE.Mesh(farRiverGeometry(run), material);
    mesh.name = 'far river water';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
