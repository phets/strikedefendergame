/**
 * The dam and its flood in the battle (in the strike video game; the owner's approval of 2026-12-02): drawn from the
 * snapshot's dam (Snapshot.dam: its wear, its breach, its flood's table), deciding nothing.
 *
 * - **The dam's wear:** its masonry face cracking, spalling and seeping as the rules wear it down (damFace.ts).
 * - **The breach:** from the breach's time, the gap opening along the crest from the point nearest the hit (WIDEN m/s),
 *   its masonry thrown out, white water and mist pouring through it (floodSpray.ts).
 * - **The flood:** the water rising over the valley cell by cell as the rules' table says, its front churning and
 *   throwing spray (floodWater.ts over floodGrid.ts).
 *
 * - **The lake:** drawn down as the water leaves it (lakeDrain.ts).
 * - **What it hits:** debris riding it (floodDebris.ts); the woods it sweeps torn away (src/render/trees/swept.ts).
 *
 * The drawn dam is the patch's own (areaSpecials.ts `dam`): its crest and its footprint, which the solver cut.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { BurstPose, DamPose } from '../../contract/snapshot';
import type { FxSpot } from '../units/explosions/gpuFx';
import type { HeightFn } from '../types';
import { floodGrid, type DamCut, type FloodGrid } from './floodGrid';
import { breachAt, floodGeometry, floodMaterial, floodSince, WIDEN } from './floodWater';
import { createFloodSpray } from './floodSpray';
import { createDamFace, GAP_REACH, HITS, ROAD_M } from './damFace';
import { createDamModel } from '../dam/damModel';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { createFloodDebris } from './floodDebris';
import { createLakeDrain } from './lakeDrain';
import { useSwept } from '../trees/swept';
import type { FloodFile } from '../../rules/dam';
import type { PatchBox } from '../../area/patchBox';

/** A patch's drawn dam: its crest (the area's frame, m, end to end along its top), its crest's height, m, and the
 * footprint the breach cuts (floodGrid.ts DamCut). */
export interface DrawnDam extends DamCut { crest: readonly (readonly [number, number])[]; top: number;
  /** The lake's level before the breach, m NN (the ground's water, waterLook.ts). */
  level: number;
  /** 3D Models' model of the dam, drawn in place of the stand-in wall when loaded (src/render/dam/damModel.ts), and its
   * valve house's place at the foot (the map's building there, the area's frame, m). */
  model?: GLTF | null; valve?: readonly [number, number] }

/** Where the lake is (the area's land classes) and the patch's square it is drawn in. */
interface LakePlace { box: PatchBox; isLake(x: number, y: number): boolean }

/** The front's spray: the most bursts at once, the share of the cells that throw one, and how long after the water
 * comes a cell still counts as the front, s. */
const FRONT = { most: 120, share: 0.3, s: 4 } as const;
/** The woods swept: over how long after the front's arrival a cell's trees go, s, and the water that takes them
 * wholly, m. */
const SWEEP = { s: 3, deep: 2.5 } as const;
/** No flood (the lake's when the battle has none). */
const EMPTY: FloodFile = { version: '', about: '', x0: 0, y0: 0, cell: 8, n: 0, wet: 0.3, cells: [] };
/** How far down the valley face the gap's sheet runs, m from the crest. */
const GAP_FOOT = 70;
/** How near the crest a hit is drawn as wearing it, m. */
const HIT_REACH = 30;
/** The gap's emitters' spacing along the crest, m. */
const GAP_STEP = 26;

/** A point along polyline `line` at `s` m from its start, and the way along it there (unit, east and north). */
function along(line: readonly (readonly [number, number])[], s: number): { x: number; y: number; dx: number; dy: number } {
  let left = s;
  for (let k = 0; k + 1 < line.length; k++) {
    const [ax, ay] = line[k]!, [bx, by] = line[k + 1]!, l = Math.hypot(bx - ax, by - ay);
    if (left <= l || k + 2 === line.length) { const u = Math.min(1, left / (l || 1)); return { x: ax + (bx - ax) * u, y: ay + (by - ay) * u, dx: (bx - ax) / (l || 1), dy: (by - ay) / (l || 1) }; }
    left -= l;
  }
  const [x, y] = line[0]!;
  return { x, y, dx: 1, dy: 0 };
}

/** How far along polyline `line` the point nearest (x, y) is, m, and the line's whole length. */
export function nearestAlong(line: readonly (readonly [number, number])[], x: number, y: number): { s: number; length: number; off: number } {
  let best = Infinity, at = 0, run = 0;
  for (let k = 0; k + 1 < line.length; k++) {
    const [ax, ay] = line[k]!, [bx, by] = line[k + 1]!, dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (l * l || 1)));
    const d = Math.hypot(ax + dx * u - x, ay + dy * u - y);
    if (d < best) { best = d; at = run + u * l; }
    run += l;
  }
  return { s: at, length: run, off: best };
}

/** How far along the crest from where it broke the gap's mist rises, m. */
const MIST_REACH = 45;
/** No emitters. */
const NONE: readonly FxSpot[] = [];
/** Whether the flood is drawn (the measures' switch, `__strike.setFloodShown`: its cost in play against none). */
let shown = true;

/** The flood drawn or not (the measures' switch; the dam's face stays). */
export function setFloodShown(on: boolean): void { shown = on; }

/** A cell's hash, 0 to 1 (which cells throw the front's spray). */
const hashOf = (r: number, c: number): number => (((r * 73856093) ^ (c * 19349663)) >>> 0) % 1000 / 1000;

/** The dam and its flood over `scene`, on the drawn ground `heightAt`, for the patch's drawn dam `dam`; `smoke` the
 * baked smoke sheet (the mist). */
export function createFloodLayer(scene: THREE.Scene, heightAt: HeightFn, dam: DrawnDam, smoke: THREE.Texture, lakeAt: LakePlace) {
  const material = floodMaterial(), water = new THREE.Mesh(floodGeometry(null), material);
  water.name = 'flood water';
  water.receiveShadow = true;
  water.visible = false;
  scene.add(water);
  // The way downstream across the crest: the side whose ground is lower.
  const mid = along(dam.crest, nearestAlong(dam.crest, dam.crest[0]![0], dam.crest[0]![1]).length / 2);
  const sideOf = (sign: number) => heightAt(mid.x + mid.dy * sign * 60, mid.y - mid.dx * sign * 60);
  const downSign = sideOf(1) < sideOf(-1) ? 1 : -1;
  const spray = createFloodSpray(scene, smoke), face = dam.model ? createDamModel(scene, heightAt, dam, downSign, dam.model) : createDamFace(scene, heightAt, dam, downSign), debris = createFloodDebris(scene);
  const lake = createLakeDrain(scene, lakeAt.box, dam.level, heightAt, (x, y) => lakeAt.isLake(x, y), mid);
  let swept: ReturnType<typeof useSwept> | null = null, sweptSince = -1e6;
  /** The woods swept by grid `g`'s flood `since` s after the breach: each cell from the front's arrival over SWEEP.s s,
   * as much as its water is deep (wholly from SWEEP.deep m); the cells the front is crossing written each frame, every
   * cell again when the time goes back. */
  const sweep = (g: FloodGrid, since: number) => {
    if (!swept) return;
    const all = since < sweptSince - 0.5, cols = g.across - 1, list = g.byArrival;
    if (all) swept.data.fill(0);
    let changed = all;
    for (const [r, c, a] of list) {
      if (a > since) break;
      if (!all && since - a > SWEEP.s + 1) continue;
      const v = (r - g.row0 + 1) * g.across + (c - g.col0 + 1), deep = g.cells[0]![v * 4 + 2]!, t = Math.min(1, Math.max(0, (since - a) / SWEEP.s));
      swept.data[(r - g.row0) * cols + (c - g.col0)] = Math.round(255 * t * t * (3 - 2 * t) * Math.min(1, deep / SWEEP.deep));
      changed = true;
    }
    sweptSince = since;
    if (changed) swept.changed();
  };
  const crestLength = nearestAlong(dam.crest, dam.crest[0]![0], dam.crest[0]![1]).length;
  /** Whether (x, y) is in the breach's gap: on the crest's middle stretch, from its road down its valley face to the
   * bank's foot (where the sheet of water runs over the drawn bank). */
  const isGap = (x: number, y: number) => {
    const n = nearestAlong(dam.crest, x, y), p = along(dam.crest, n.s), side = ((x - p.x) * p.dy - (y - p.y) * p.dx) * downSign;
    return Math.abs(n.s - crestLength / 2) < crestLength * GAP_REACH && side > -ROAD_M - 1 && side < GAP_FOOT && heightAt(x, y) > dam.floor + 4;
  };
  /** The heavy hits on the dam drawn round (along the crest, their height, their weight), made again as marks land. */
  const hits: { along: number; z: number; weight: number }[] = [];
  let marksSeen = 0;
  /** A mark near enough the crest to wear it, as a hit: along the crest, its height and its weight (by its radius). */
  const hitOf = (m: BurstPose) => { const n = nearestAlong(dam.crest, m.x, m.y); return n.off < HIT_REACH ? { along: n.s, z: m.z, weight: Math.min(1, m.radius / 20) } : null; };
  let gridFor: DamPose['flood'] | null = null, grid: FloodGrid | null = null, breachFor: DamPose['breach'] = null, breachAlong = 0;
  const gap: FxSpot[] = [], mist: FxSpot[] = [], breach: FxSpot[] = [], front: FxSpot[] = Array.from({ length: FRONT.most }, () => ({ x: 0, y: 0, z: 0, t: 0, seed: 0, scale: 1, sparks: 0 }));
  /** The gap's emitters and the masonry's for breach `b`: along the crest from the point nearest it, each from when the
   * gap reaches it. */
  const placeBreach = (b: NonNullable<DamPose['breach']>) => {
    gap.length = mist.length = breach.length = 0;
    const { s: s0, length } = nearestAlong(dam.crest, b.x, b.y);
    breachAlong = s0;
    for (let s = GAP_STEP / 2; s < length; s += GAP_STEP) {
      // (Downstream: the crest's way turned a quarter toward the lower side; rad clockwise from north.)
      const p = along(dam.crest, s), east = p.dy * downSign, north = -p.dx * downSign;
      const spot = { x: p.x + east * 6, y: dam.top - 4, z: -(p.y + north * 6), t: b.t + Math.abs(s - s0) / WIDEN, seed: (s * 0.618) % 1, scale: 1, sparks: Math.atan2(east, north) };
      gap.push(spot);
      // (The mist only round where it broke: along the whole gap it stood as a wall.)
      if (Math.abs(s - s0) < MIST_REACH) mist.push(spot);
    }
    const p = along(dam.crest, s0), east = p.dy * downSign, north = -p.dx * downSign;
    breach.push({ x: p.x, y: dam.top, z: -p.y, t: b.t, seed: 0.37, scale: 1, sparks: Math.atan2(east, north) });
    breachAt.value.set(p.x, p.y);
  };
  return {
    /** The frame's dam (none: no dam in this battle) at game time `time`. */
    update(d: DamPose | undefined, marks: readonly BurstPose[], time: number): void {
      if (!d) gap.length = mist.length = breach.length = 0;
      face.mesh.visible = !!d;
      if (!d || !shown) { water.visible = false; floodSince.value = -1e6; spray.place(NONE, NONE, NONE, NONE, time, 0); debris.update(null, 0); lake.update(d?.flood ?? EMPTY, -1); if (grid) sweep(grid, -1e6); return; }
      // (A new battle's marks start again.)
      if (marks.length < marksSeen) { marksSeen = 0; hits.length = 0; }
      for (; marksSeen < marks.length; marksSeen++) { const h = hitOf(marks[marksSeen]!); if (h) { hits.unshift(h); hits.length = Math.min(hits.length, HITS); } }
      if (d.flood !== gridFor) {
        gridFor = d.flood; grid = floodGrid(d.flood, heightAt, dam, isGap); water.geometry.dispose(); water.geometry = floodGeometry(grid);
        swept?.dispose(); swept = useSwept({ x0: grid.x0, y0: grid.y0, across: grid.across - 1, up: grid.up - 1, cell: grid.cell }); sweptSince = -1e6;
      }
      if (d.breach !== breachFor) { breachFor = d.breach; if (d.breach) placeBreach(d.breach); else gap.length = mist.length = breach.length = 0; }
      const since = d.breach ? time - d.breach.t : -1e6;
      floodSince.value = since;
      water.visible = since > -0.5;
      face.update(d.damage, d.breach ? { since, along: breachAlong } : null, hits);
      lake.update(d.flood, since);
      debris.update(d.breach ? grid : null, since);
      if (grid) sweep(grid, since);
      let m = 0;
      if (grid && d.breach && since >= 0) {
        // The front's cells: those the water reached in the last FRONT.s s, a share of them.
        const list = grid.byArrival;
        let lo = 0, hi = list.length;
        while (lo < hi) { const k = (lo + hi) >> 1; if (list[k]![2] < since - FRONT.s) lo = k + 1; else hi = k; }
        for (let k = lo; k < list.length && m < FRONT.most; k++) {
          const [r, c, a] = list[k]!;
          if (a > since) break;
          if (hashOf(r, c) > FRONT.share) continue;
          const i = c - grid.col0 + 1, j = r - grid.row0 + 1, v = j * grid.across + i, x = grid.place[v * 2]! - grid.cell / 2, y = grid.place[v * 2 + 1]! - grid.cell / 2;
          // (The vertex at the cell's north-east corner: the cell is its south-west one.)
          const deep = grid.cells[0]![v * 4 + 2]!, bed = grid.cells[0]![v * 4]!;
          const s = front[m++]!;
          s.x = x; s.y = bed + Math.min(deep, 3) + 1; s.z = -y; s.t = d.breach.t + a; s.seed = hashOf(c, r); s.scale = Math.min(1.4, 0.5 + deep / 6);
          s.sparks = Math.atan2(grid.run[v * 2]!, grid.run[v * 2 + 1]!);
        }
      }
      spray.place(gap, mist, breach, front, time, m);
    },
    /** Freed with the view. */
    dispose(): void { scene.remove(water); water.geometry.dispose(); material.dispose(); spray.dispose(); face.dispose(); debris.dispose(); lake.dispose(); swept?.dispose(); },
  };
}
