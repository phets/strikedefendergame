/**
 * The reservoir drawn down after the breach (in the strike video game; the owner's word of 2026-12-08, through the
 * lead: "the lake drains after the breach, its level falling in step with the rules' flood table"). The lake is the
 * ground's own water (waterLook.ts, at its 1985 level), so its fall is drawn as what it leaves: a band of wet mud along
 * every shore, as wide as the bed the fallen level lays bare, and the lake's water drawn toward the gap in streaks.
 *
 * - **The bed:** as the solver estimated it (tools/flood/damBreak.py on branch proto/flood: the survey's model holds
 *   the water's surface, not its bed): deeper by BED.slope a metre from the shore, to at most BED.most.
 * - **The level:** the water gone from the lake, the flood table's water standing in the valley (its most so far) and
 *   what has run out of the table's square since the water reached its far edge, at a rate that empties OUT_600 m3 by
 *   600 s as the solver did; the level's fall is that volume over the bed's (`dropFor`).
 *
 * The arithmetic in `lakeGrid`, `standingAt`, `drainedOf`, `volumesOf` and `dropFor`; the band drawn by one mesh.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { attribute, float, Fn, If, Discard, mix, mx_noise_float, positionWorld, smoothstep, uniform, vec2, vec3, max, fract } from 'three/tsl';
import type { FloodFile } from '../../rules/dam';
import type { HeightFn } from '../types';
import { depthAt } from './floodGrid';
import { breachAt, floodSince } from './floodWater';
import type { PatchBox } from '../../area/patchBox';

type V = THREE.Node<'vec3'>;

/** The reservoir's estimated bed (the solver's): deeper by `slope` a metre from the shore, to at most `most` m. */
const BED = { slope: 0.35, most: 50 } as const;
/** The water the solver's lake lost in its 600 s of flood, m3 (the prototype's results, 9.55 to 7.52 million m3). */
const OUT_600 = 2.03e6;
/** The band's grid cell, m, and how far from the shore it reaches (the most the level lays bare, and the gap's
 * streaks, which reach DRAW_M from the breach). */
const CELL = 8, BAND_MOST = 60, DRAW_M = 170;
/** The fall's step in the lake's volume table, m. */
const STEP_M = 0.05;
/** The fall's table: its last second (the solver's frames' end), and the seconds summed a frame while it is made. */
const UNTIL_S = 600, SUMS_A_FRAME = 4;

/** The lake's grid: its corner and cells across and up, and per cell its distance to the shore, m (0: not lake). */
interface LakeGrid { x0: number; y0: number; cell: number; across: number; up: number; shore: Float32Array }

/** The lake within `box` at `level` (m NN): each `cell`-m cell whose ground is the lake's water (`isLake`, its drawn
 * height within half a metre of the level), with its distance to the nearest cell that is not (a chamfer pass). */
function lakeGrid(box: PatchBox, level: number, heightAt: HeightFn, isLake: (x: number, y: number) => boolean, cell = CELL): LakeGrid {
  const across = Math.floor(box.w / cell), up = Math.floor(box.h / cell), shore = new Float32Array(across * up), big = 1e9;
  for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) {
    const x = box.x0 + (i + 0.5) * cell, y = box.y0 + (j + 0.5) * cell;
    shore[j * across + i] = isLake(x, y) && Math.abs(heightAt(x, y) - level) < 0.5 ? big : 0;
  }
  const d = cell, dd = cell * Math.SQRT2, at = (i: number, j: number) => (i < 0 || j < 0 || i >= across || j >= up ? 0 : shore[j * across + i]!);
  const pass = (j: number, i: number, ...from: [number, number, number][]) => { const k = j * across + i; if (shore[k]! > 0) for (const [di, dj, w] of from) shore[k] = Math.min(shore[k]!, at(i + di, j + dj) + w); };
  for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) pass(j, i, [-1, 0, d], [0, -1, d], [-1, -1, dd], [1, -1, dd]);
  for (let j = up - 1; j >= 0; j--) for (let i = across - 1; i >= 0; i--) pass(j, i, [1, 0, d], [0, 1, d], [1, 1, dd], [-1, 1, dd]);
  // (Measured from the shore line, half a cell out.)
  for (let k = 0; k < shore.length; k++) if (shore[k]! > 0) shore[k] = shore[k]! - cell / 2;
  return { x0: box.x0, y0: box.y0, cell, across, up, shore };
}

/** Table `f`'s water standing in the valley `since` s after the breach, m3. */
function standingAt(f: FloodFile, since: number): number {
  const area = f.cell * f.cell;
  let sum = 0;
  for (const c of f.cells) sum += depthAt(c[2], c[3] / 100, c[4], since) * area;
  return sum;
}

/** The water gone from the lake each second after the breach, m3, from table `f`'s water standing in the valley each
 * second (`standing`, standingAt): the most of it so far, and what has run out past the table's far edge since the
 * water reached it, at the rate that makes OUT_600 by the last second. */
function drainedOf(f: FloodFile, standing: readonly number[]): Float32Array {
  const top = Math.max(...f.cells.map(c => c[0])), exit = Math.min(...f.cells.filter(c => c[0] === top).map(c => c[2]));
  const out = new Float32Array(standing.length), last = standing.length - 1;
  let most = 0;
  for (let k = 0; k <= last; k++) out[k] = most = Math.max(most, standing[k]!);
  const rate = Math.max(0, OUT_600 - out[last]!) / Math.max(1, last - exit);
  for (let k = 0; k <= last; k++) out[k] = out[k]! + rate * Math.max(0, k - exit);
  return out;
}

/** The water gone from grid `g`'s lake over its estimated bed when its level has fallen 0, STEP_M, 2 STEP_M, ... up to
 * BED.most, m3 (rising with the fall). */
function volumesOf(g: LakeGrid): Float32Array {
  const area = g.cell * g.cell, beds = Array.from(g.shore).filter(s => s > 0).map(s => Math.min(BED.most, s * BED.slope)).sort((p, q) => p - q);
  const out = new Float32Array(Math.round(BED.most / STEP_M) + 1);
  // (A cell gives the fall's depth until its bed is bared, then its own: walked over the beds sorted.)
  let k = 0, bared = 0;
  for (let n = 0; n < out.length; n++) {
    const drop = n * STEP_M;
    while (k < beds.length && beds[k]! <= drop) bared += beds[k++]!;
    out[n] = (bared + (beds.length - k) * drop) * area;
  }
  return out;
}

/** The fall, m, that takes `volume` m3 from a lake whose volumes by fall are `volumes` (volumesOf). */
function dropFor(volumes: Float32Array, volume: number): number {
  let n = 0;
  while (n + 1 < volumes.length && volumes[n + 1]! < volume) n++;
  const a = volumes[n]!, b = volumes[Math.min(volumes.length - 1, n + 1)]!;
  return (n + (b > a ? Math.min(1, Math.max(0, (volume - a) / (b - a))) : 0)) * STEP_M;
}

/** The fall of the level now, m (set each frame). */
const fall = uniform(0);

/** The band's mesh: the lake's cells within BAND_MOST of the shore or DRAW_M of the crest's middle `near`, a quad each
 * just over the water, its corners carrying their distance to the shore. */
function bandGeometry(g: LakeGrid, level: number, near: { x: number; y: number }): THREE.BufferGeometry {
  const pos: number[] = [], shore: number[] = [], index: number[] = [];
  for (let j = 0; j < g.up; j++) for (let i = 0; i < g.across; i++) {
    const s = g.shore[j * g.across + i]!, x = g.x0 + (i + 0.5) * g.cell, y = g.y0 + (j + 0.5) * g.cell;
    if (s <= 0 || (s > BAND_MOST && Math.hypot(x - near.x, y - near.y) > DRAW_M)) continue;
    const v = pos.length / 3;
    for (const [dx, dy] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] as const) {
      pos.push(x + dx * g.cell, level + 0.08, -(y + dy * g.cell));
      shore.push(s);
    }
    index.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('shore', new THREE.Float32BufferAttribute(shore, 1));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** sRGB 0–255 to a linear colour node. */
const srgb = (r: number, g: number, b: number): V => vec3((r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2);

/** The band's material: the bared bed's wet mud with the old waterlines on it, a lapping edge, and near the gap the
 * lake's water drawn toward it in white streaks; nothing elsewhere (the ground's water shows). */
function bandMaterial(): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.4, metalness: 0 });
  const shore = attribute<'float'>('shore', 'float'), east = positionWorld.x, north = positionWorld.z.negate();
  // The bared width: the fall over the bed's slope, its edge ragged.
  const jitter = mx_noise_float(vec3(east.div(14), north.div(14), 3)).mul(2.5);
  const bared = fall.div(BED.slope).add(jitter), edge = shore.sub(bared);
  const isMud = edge.lessThan(0).and(fall.greaterThan(0.02));
  // The mud: darker and wetter toward the water, the old levels' lines every half metre of fall.
  const lines = smoothstep(float(0.08), float(0), fract(shore.mul(BED.slope).div(0.5)).sub(0.5).abs().sub(0.42)).mul(0.25);
  const mud = mix(srgb(122, 104, 78), srgb(58, 50, 38), smoothstep(float(-6), float(0), edge)).mul(float(1).sub(lines)).mul(mx_noise_float(vec3(east.div(3), north.div(3), 7)).mul(0.12).add(1));
  // The lap at the water's new edge; the streaks drawn toward the gap.
  const lap = smoothstep(float(1.6), float(0), edge.abs()).mul(fall.greaterThan(0.02).select(float(1), float(0)));
  const toGap = vec2(east, north).sub(breachAt), d = toGap.length(), dir = toGap.div(max(d, 1));
  const along = east.mul(dir.x).add(north.mul(dir.y)), across = east.mul(dir.y).sub(north.mul(dir.x));
  const pull = smoothstep(float(DRAW_M), float(20), d).mul(smoothstep(float(0), float(6), floodSince));
  const streak = smoothstep(float(0.35), float(0.75), mx_noise_float(vec3(across.div(3), along.div(18).add(floodSince.mul(0.9)), 11)).mul(0.5).add(0.5)).mul(pull);
  material.colorNode = Fn(() => {
    const show = isMud.or(lap.greaterThan(0.3)).or(streak.greaterThan(0.25));
    If(show.not(), () => { Discard(); });
    return mix(mix(srgb(226, 222, 210), mud, isMud.select(float(1), float(0))), srgb(236, 232, 222), lap.mul(0.7));
  })();
  material.roughnessNode = isMud.select(mix(float(0.8), float(0.25), smoothstep(float(-8), float(0), edge)), float(0.6));
  return material;
}

/** The lake's band over `scene`: its grid within `box` at the lake's `level`, the flood's table `flood` (the drained
 * volume by time), and the crest's middle `near` (the gap's streaks round it). */
export function createLakeDrain(scene: THREE.Scene, box: PatchBox, level: number, heightAt: HeightFn, isLake: (x: number, y: number) => boolean, near: { x: number; y: number }) {
  const g = lakeGrid(box, level, heightAt, isLake), mesh = new THREE.Mesh(bandGeometry(g, level, near), bandMaterial());
  mesh.name = 'lake drain';
  mesh.receiveShadow = true;
  scene.add(mesh);
  // The fall by the second (to UNTIL_S), made once per flood table a few seconds a frame (its sums are 2,000 cells
  // each), long before the breach.
  const volumes = volumesOf(g), standing: number[] = [];
  let fallFor: FloodFile | null = null, falls: Float32Array | null = null;
  return {
    mesh,
    /** The fall at `since` s after the breach of table `f`'s flood (none before), m. */
    update(f: FloodFile, since: number): number {
      if (f !== fallFor) { fallFor = f; falls = null; standing.length = 0; }
      if (!falls) {
        for (let k = 0; k < SUMS_A_FRAME && standing.length <= UNTIL_S; k++) standing.push(standingAt(f, standing.length));
        if (standing.length > UNTIL_S) falls = drainedOf(f, standing).map(v => dropFor(volumes, v));
      }
      const k = Math.max(0, Math.min(UNTIL_S, since)), a = Math.floor(k), b = Math.min(UNTIL_S, a + 1);
      fall.value = since > 0 && falls ? falls[a]! + (falls[b]! - falls[a]!) * (k - a) : 0;
      return fall.value;
    },
    dispose(): void { scene.remove(mesh); mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); },
  };
}
