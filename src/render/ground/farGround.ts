/**
 * The ground beyond the patch (the lead on the look view's edge: "no straight boundary anywhere: the detailed ground
 * must continue past the patch as real terrain with the same materials at lower detail"): the area's 30 m grid out to
 * REACH m round the patch, drawn with the patch's own ground textures (patchGround.ts groundSample: meadow, field soil,
 * forest floor, gravel, rock) blended by the grid's land class, and its farmland split into fields by rule (the grid
 * has no fields of its own): long strips some 230 × 95 m, turned block by block, their edges wandering, each with its
 * crop from the patch's own crop table (fieldShading.ts: ripe grain, maize, potatoes, clover, stubble, ploughed soil),
 * grass strips between them.
 *
 * It overlaps the patch's outer BLEND m and dissolves into it there (blended over it), on the patch's own surface, so the patch has no outline; just outside the patch its heights ease from the patch's edge onto the grid.
 *
 * @module
 */
import { boundingSphereInPieces, vertexNormalsInPieces, type Pieces } from '../core/paced';

import * as THREE from 'three/webgpu';
import { attribute, cos, normalize, transformNormalToView, float, floor, fract, int, luminance, mix, mx_cell_noise_float, mx_noise_float, positionWorld, select, sin, smoothstep, step, vec2, vec3, normalWorldGeometry } from 'three/tsl';
import { BATTLE_LOOK, PAINT, reliefShade } from '../core/battleLook';
import { groundLife, groundSample, type PatchFile } from './patchGround';
import { waterMaskOf, waterSurface } from './waterLook';
import { fromWater } from './riverWater';
import { biasTowardEye, GROUND_BIAS } from './groundBias';

type F = THREE.Node<'float'>;
type V = THREE.Node<'vec3'>;

/** How far round the patch's middle the far ground reaches, m; how deep into the patch it overlaps and dissolves, m;
 * over how far outside the patch its heights ease onto the grid's, m. */
export const REACH = 6500;
const BLEND = 260, EASE = 90;
/** How far over the patch's surface the far ground's nodes on it lie, m. */
const NODE_LIFT = 0.08;
/** On the patch, how far from a river course's water the far ground is wholly left out, m, and from how far it is drawn
 * as elsewhere, m (its 30 m triangles span the carved channel at the banks' height and hid the water: the Ulster south
 * of Geisa stopped some 200 m short of the patch's south edge, the owner, 2026-12-15). A point of the water lies in a
 * triangle whose corners are at most about 42 m from it. */
const RIVER_CUT = 45, RIVER_KEEP = 75;
/** The far wood's canopy paints (linear): the near trees' darkest and a mid crown green (battleLook.ts paintTree). */
const CANOPY = { dark: vec3(...([46, 74, 42].map(v => (v / 255) ** 2.2) as [number, number, number])), light: vec3(...([92, 122, 70].map(v => (v / 255) ** 2.2) as [number, number, number])) } as const;
/** The land classes (src/area/area.ts LAND) as the far ground's six weights: meadow, farmland, forest floor, rock,
 * built-up (meadow and gravel), water. */
const WEIGHTS: Record<number, readonly number[]> = {
  // (Forest: rough grass with a share of forest floor. Under the trees the crowns hide it; where the grid says wood but
  // no trees stand (the cleared border strip), a dark floor read as long dark strips.)
  0: [1, 0, 0, 0, 0, 0], 1: [0, 1, 0, 0, 0, 0], 2: [0.6, 0, 0.4, 0, 0, 0], 3: [0, 0, 0, 1, 0, 0], 5: [0, 0, 0, 0, 0, 1], 6: [0, 0, 0, 0, 0, 1],
  // (Cleared ground, bare ground and moss read as rough meadow: with the forest floor's dark share and no trees on them
  // the cut corridors through the woods showed as dark strips, "like shadows of nothing".)
  7: [0.4, 0, 0, 0, 0.6, 0], 9: [0, 0, 0, 1, 0, 0], 10: [0.75, 0, 0.25, 0, 0, 0], 11: [0.7, 0.3, 0, 0, 0, 0], 12: [0.85, 0, 0.15, 0, 0, 0],
  13: [0.9, 0, 0.1, 0, 0, 0], 15: [0.92, 0, 0.08, 0, 0, 0], 16: [0, 0, 0, 0, 0, 1],
};
/** The fields: a strip's length and width, m; the blocks within which strips share a direction, m; how far their edges
 * wander, m; the grass strip between fields, m. */
const FIELD = { length: 230, width: 95, block: 700, wander: 14, verge: 2.5 } as const;
/** The crops as seen from above in late summer (fieldShading.ts LOOK, linear; ripe grain, then the rest), and how often
 * each is sown (out of the table's length). */
const CROPS: readonly (readonly [number, number, number])[] = [[0.42, 0.29, 0.07], [0.5, 0.37, 0.12], [0.34, 0.28, 0.13], [0.04, 0.1, 0.02], [0.05, 0.09, 0.025], [0.16, 0.18, 0.06], [0.42, 0.33, 0.15], [-1, -1, -1], [0.42, 0.29, 0.07], [-1, -1, -1]];

/** How far outside the patch's box a point is, m (negative inside). */
const outsideOf = (patch: PatchFile) => { const b = patch.box; return (x: number, y: number) => Math.max(b.x0 - x, x - (b.x0 + b.w), b.y0 - y, y - (b.y0 + b.h)); };

/** The far ground's height (its roads and villages stand on it): the grid's, bilinear; just outside the patch easing
 * from the patch's edge (`surfaceAt`, clamped to its box) onto it, over EASE m. */
export function farHeight(grid: FarGrid, patch: PatchFile, surfaceAt: (x: number, y: number) => number): (x: number, y: number) => number {
  const outside = outsideOf(patch);
  const gridAt = (x: number, y: number) => {
    const gx = Math.min(grid.nx - 1.001, Math.max(0, (x - grid.x0) / grid.step)), gy = Math.min(grid.ny - 1.001, Math.max(0, (y - grid.y0) / grid.step));
    const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * grid.nx + i, h = grid.heights;
    return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - v) + (h[k + grid.nx]! * (1 - u) + h[k + grid.nx + 1]! * u) * v;
  };
  return (x, y) => { const d = outside(x, y); return d <= 0 ? surfaceAt(x, y) : THREE.MathUtils.lerp(surfaceAt(x, y), gridAt(x, y), THREE.MathUtils.smoothstep(d, 0, EASE)); };
}

/** How much of the far ground's paint is drawn at a node (x, y) on patch `patch` (1 beyond its rivers' courses, 0 near
 * their water: RIVER_CUT, RIVER_KEEP); 1 off the patch and on a patch without courses. */
export function farKeepAt(patch: PatchFile, x: number, y: number): number {
  const courses = patch.rivers?.list;
  if (!courses?.length || outsideOf(patch)(x, y) > 0) return 1;
  return THREE.MathUtils.smoothstep(fromWater(courses, x, y, RIVER_KEEP), RIVER_CUT, RIVER_KEEP);
}

/** A far road's height at (x, y), m: on the patch, ROAD_LIFT_ON_PATCH over the higher of the patch's surface and the
 * far ground's drawn triangles (farSurface: they overlap the patch's outer BLEND m); beyond it, ROAD_LIFT over farHeight. */
export function farRoadHeight(grid: FarGrid, patch: PatchFile, surfaceAt: (x: number, y: number) => number): (x: number, y: number) => number {
  const height = farHeight(grid, patch, surfaceAt), drawn = farSurface(grid, patch, surfaceAt), outside = outsideOf(patch);
  return (x, y) => (outside(x, y) <= 0 ? Math.max(surfaceAt(x, y), drawn(x, y)) + ROAD_LIFT_ON_PATCH : height(x, y) + ROAD_LIFT);
}

/** How finely a far cell is searched for the patch's surface standing over its triangles, m (the patch's heights lie
 * every 4 m). */
const SAG_EVERY = 3;
/** Each grid's cells' sag under each patch surface, by cell (j × nx + i): how far the patch's surface stands over the
 * cell's two triangles at most, m, their corners on the patch's surface (0 where it never does). */
const sagOfGrid = new WeakMap<FarGrid, WeakMap<(x: number, y: number) => number, Map<number, number>>>();

/** The far ground's node (i, j) on the patch, m: NODE_LIFT over the patch's surface, raised by the most the patch's
 * surface stands over any triangle round it, so no 30 m triangle of the far ground ever dips under the patch where
 * they overlap. (They did by decimetres between the nodes; a slope-scaled depth bias hid that, and drew the far ground
 * and roads over the vehicles: groundBias.ts.) */
function patchNodeHeight(grid: FarGrid, patch: PatchFile, surfaceAt: (x: number, y: number) => number): (i: number, j: number) => number {
  const outside = outsideOf(patch), bySurface = sagOfGrid.get(grid) ?? new WeakMap(), sags = bySurface.get(surfaceAt) ?? new Map<number, number>();
  sagOfGrid.set(grid, bySurface);
  bySurface.set(surfaceAt, sags);
  const at = (i: number, j: number) => surfaceAt(grid.x0 + i * grid.step, grid.y0 + j * grid.step);
  const cellSag = (i: number, j: number) => {
    const key = j * grid.nx + i, known = sags.get(key);
    if (known !== undefined) return known;
    const z00 = at(i, j), z10 = at(i + 1, j), z01 = at(i, j + 1), z11 = at(i + 1, j + 1), n = Math.ceil(grid.step / SAG_EVERY);
    let sag = 0;
    for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) {
      const u = a / n, v = b / n, x = grid.x0 + (i + u) * grid.step, y = grid.y0 + (j + v) * grid.step;
      if (outside(x, y) > 0) continue;
      // (Split along the (i + 1, j)-(i, j + 1) diagonal, as the mesh's index has it.)
      const plane = u + v <= 1 ? z00 + u * (z10 - z00) + v * (z01 - z00) : z11 + (1 - u) * (z01 - z11) + (1 - v) * (z10 - z11);
      sag = Math.max(sag, surfaceAt(x, y) - plane);
    }
    sags.set(key, sag);
    return sag;
  };
  return (i, j) => at(i, j) + NODE_LIFT + Math.max(cellSag(i - 1, j - 1), cellSag(i, j - 1), cellSag(i - 1, j), cellSag(i, j));
}

/** The far ground's drawn surface (its 30 m triangles, as farGroundInPieces lays them: a node on the patch a hair over
 * the patch's surface `surfaceAt`, patchNodeHeight, beyond it farHeight), so a ribbon laid on it (farRivers.ts) is never under it. */
export function farSurface(grid: FarGrid, patch: PatchFile, surfaceAt: (x: number, y: number) => number): (x: number, y: number) => number {
  const height = farHeight(grid, patch, surfaceAt), outside = outsideOf(patch), onPatch = patchNodeHeight(grid, patch, surfaceAt);
  const node = (i: number, j: number) => { const x = grid.x0 + i * grid.step, y = grid.y0 + j * grid.step; return outside(x, y) <= 0 ? onPatch(i, j) : height(x, y); };
  return (x, y) => {
    const fx = (x - grid.x0) / grid.step, fy = (y - grid.y0) / grid.step, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    // (The cell's two triangles split along its (i + 1, j)-(i, j + 1) diagonal, as the mesh's index has them.)
    if (u + v <= 1) { const z0 = node(i, j); return z0 + u * (node(i + 1, j) - z0) + v * (node(i, j + 1) - z0); }
    const z1 = node(i + 1, j + 1);
    return z1 + (1 - u) * (node(i, j + 1) - z1) + (1 - v) * (node(i + 1, j) - z1);
  };
}

/** A road of the area's network (network.json). */
interface NetRoad { kind?: string; cls?: string; surface?: string; width?: number; pts: [number, number][] }
/** The far roads' colours (linear): asphalt, gravel and earth (an unpaved road or track); their lift over the far ground
 * (its triangles lie off the bilinear heights by up to some decimetres between its 30 m nodes), m; their sampling, m. */
const ROAD_COLOR = { asphalt: [0.05, 0.05, 0.052], gravel: [0.2, 0.18, 0.15], earth: [0.16, 0.12, 0.08] } as const, ROAD_LIFT = 0.35, ROAD_EVERY = 10;
/** On the patch, where the vehicles drive, the far roads' lift over the higher of the patch's surface and the far
 * ground's drawn triangles, m: a hand's breadth, not ROAD_LIFT's 35 cm, which the vehicles' tracks sank into. */
export const ROAD_LIFT_ON_PATCH = 0.1;
/** The painted model's far roads (battleLook.ts): the patch's own road paint, its asphalt's and gravel's (PAINT, as the
 * patch's ground reads them through a dark texture's grain, patchGround.ts), so a road runs on over the patch's edge
 * in one paint (the owner, 2026-12-14: the B278 turned from the patch's white to a dark ribbon near Borsch). */
const PAINTED_ROAD = { asphalt: PAINT[4]!.map(v => v * 0.9), gravel: PAINT[3]!.map(v => v * 0.9) } as const;
/** A road's full width by its class, m: the patch's own (tools/bake/patchFields.ts ROAD_WIDTH, its paint's width), so
 * a far road meets the patch's at its width; any other class its network width. */
const PATCH_ROAD_WIDTH: Readonly<Record<string, number>> = { residential: 4.2, living_street: 4, service: 3, unclassified: 4.5, tertiary: 5.5, secondary: 6.2, primary: 6.8, trunk: 7.5, pedestrian: 3.5 };

/** The network's roads beyond the patch (the patch draws its own; they overlap in its outer BLEND m), as ribbons on the
 * far ground, their edges soft. Built in pieces (src/render/core/paced.ts): a yield every few dozen roads and through
 * its bounds; out to `reach` m round the patch's middle (REACH; the map room's relief bake, the whole area). */
export function* farRoadsInPieces(roads: readonly NetRoad[], grid: FarGrid, patch: PatchFile, surfaceAt: (x: number, y: number) => number, reach = REACH): Pieces<THREE.Mesh> {
  const outside = outsideOf(patch), b = patch.box, cx = b.x0 + b.w / 2, cy = b.y0 + b.h / 2;
  const roadAt = farRoadHeight(grid, patch, surfaceAt);
  const pos: number[] = [], colour: number[] = [], across: number[] = [], index: number[] = [];
  for (const [nr, r] of roads.entries()) {
    if (nr % 40 === 39) yield;
    const paved = r.surface !== 'unpaved' && r.cls !== 'track', isPainted = BATTLE_LOOK === 'painted';
    // (The painted patch paints every road and track its asphalt's white, hardEdges.ts: the far ones the same.)
    const c = isPainted ? (paved || r.cls === 'track' ? PAINTED_ROAD.asphalt : PAINTED_ROAD.gravel) : r.cls === 'track' ? ROAD_COLOR.earth : paved ? ROAD_COLOR.asphalt : ROAD_COLOR.gravel;
    const half = Math.max(1.5, (PATCH_ROAD_WIDTH[r.cls ?? ''] ?? r.width ?? 4) / 2);
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, ay] = r.pts[k - 1]!, [bx, by] = r.pts[k]!, len = Math.hypot(bx - ax, by - ay);
      if (len < 0.01 || outside((ax + bx) / 2, (ay + by) / 2) < -BLEND || Math.hypot((ax + bx) / 2 - cx, (ay + by) / 2 - cy) > reach) continue;
      const nx = -(by - ay) / len, ny = (bx - ax) / len, n = Math.max(1, Math.ceil(len / ROAD_EVERY)), base = pos.length / 3;
      for (let j = 0; j <= n; j++) for (const a of [-1, 1]) {
        const x = ax + ((bx - ax) * j) / n + nx * half * a, y = ay + ((by - ay) * j) / n + ny * half * a;
        pos.push(x, roadAt(x, y), -y);
        colour.push(...c);
        across.push(a);
      }
      for (let j = 0; j < n; j++) { const v = base + 2 * j; index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geometry.setAttribute('aAcross', new THREE.Float32BufferAttribute(across, 1));
  geometry.setIndex(index);
  yield;
  yield* boundingSphereInPieces(geometry, (x, y, z, r) => new THREE.Sphere(new THREE.Vector3(x, y, z), r));
  // (Drawn further toward the eye than the far ground itself, which is offset too.)
  // (A constant bias only: a slope-scaled one drew the road over the vehicles on it, groundBias.ts.)
  const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, transparent: true });
  biasTowardEye(material, GROUND_BIAS.farRoads);
  material.opacityNode = float(1).sub(smoothstep(0.6, 1, attribute<'float'>('aAcross', 'float').abs()));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}

/** The area's grid as the far ground reads it. */
interface FarGrid { x0: number; y0: number; step: number; nx: number; ny: number; heights: Float32Array; classes: Uint8Array }

/** The far ground round `patch`, on the grid, drawn with the ground's colour textures `colors`; `surfaceAt` the patch's
 * drawn surface (bilinear; clamped to its box outside it). Built in pieces (src/render/core/paced.ts): a yield every
 * few rows and through its normals and bounds; out to
 * `reach` m round the patch's middle (REACH; the map room's relief bake, the whole area), and over the patch too where
 * `isWhole` (the bake draws the whole area in this one paint). */
export function* farGroundInPieces(grid: FarGrid, patch: PatchFile, surfaceAt: (x: number, y: number) => number, colors: THREE.DataArrayTexture, reach = REACH, isWhole = false, floorAt: (x: number, y: number) => number = () => Infinity): Pieces<THREE.Mesh> {
  const b = patch.box, cx = b.x0 + b.w / 2, cy = b.y0 + b.h / 2, height = farHeight(grid, patch, surfaceAt);
  const outside = outsideOf(patch), onPatch = patchNodeHeight(grid, patch, surfaceAt);
  const i0 = Math.max(0, Math.floor((cx - reach - grid.x0) / grid.step)), i1 = Math.min(grid.nx - 1, Math.ceil((cx + reach - grid.x0) / grid.step));
  const j0 = Math.max(0, Math.floor((cy - reach - grid.y0) / grid.step)), j1 = Math.min(grid.ny - 1, Math.ceil((cy + reach - grid.y0) / grid.step));
  const w = i1 - i0 + 1, h = j1 - j0 + 1;
  const pos = new Float32Array(w * h * 3), wa = new Float32Array(w * h * 4), wb = new Float32Array(w * h * 2), keep = new Float32Array(w * h), index: number[] = [];
  for (let j = 0; j < h; j++, j % 8 === 0 ? yield : 0) for (let i = 0; i < w; i++) {
    const k = (j0 + j) * grid.nx + i0 + i, v = j * w + i, x = grid.x0 + (i0 + i) * grid.step, y = grid.y0 + (j0 + j) * grid.step, d = outside(x, y);
    // On the patch: its own surface (a hair over it, and over it between the nodes: patchNodeHeight); beyond: farHeight.
    // (Beyond it, sunk under the rivers drawn on past the patch, `floorAt`: farRivers.ts.)
    const z = d <= 0 ? onPatch(i0 + i, j0 + j) : Math.min(height(x, y), floorAt(x, y));
    pos.set([x, z, -y], 3 * v);
    // (Left out round the patch's rivers in its overlap: the patch's own carved water shows.)
    keep[v] = isWhole || d <= -BLEND - RIVER_KEEP ? 1 : farKeepAt(patch, x, y);
    const cw = WEIGHTS[grid.classes[k]!] ?? WEIGHTS[0]!;
    wa.set(cw.slice(0, 4), 4 * v);
    wb.set(cw.slice(4, 6), 2 * v);
    // Cells wholly deeper in the patch than BLEND are left out.
    if (i < w - 1 && j < h - 1 && (isWhole || Math.max(d, outside(x + grid.step, y + grid.step), outside(x + grid.step, y), outside(x, y + grid.step)) > -BLEND)) index.push(v, v + 1, v + w, v + 1, v + w + 1, v + w);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('aWa', new THREE.BufferAttribute(wa, 4));
  geometry.setAttribute('aWb', new THREE.BufferAttribute(wb, 2));
  geometry.setAttribute('aKeep', new THREE.BufferAttribute(keep, 1));
  geometry.setIndex(index);
  yield;
  yield* vertexNormalsInPieces(geometry, a => new THREE.BufferAttribute(a, 3));
  yield* boundingSphereInPieces(geometry, (x, y, z, r) => new THREE.Sphere(new THREE.Vector3(x, y, z), r));
  // Blended, not alpha-hashed: the hash is fixed per place, so with a still camera its dither showed as speckle.
  // (Drawn a little toward the eye: where the patch's own ground stands a few centimetres above it, along the patch's
  // edge, the patch showed through as a dark line down the edge.)
  const material = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.95, transparent: true });
  biasTowardEye(material, GROUND_BIAS.farGround);
  const east = positionWorld.x, north = positionWorld.z.negate(), A = attribute<'vec4'>('aWa', 'vec4'), B = attribute<'vec2'>('aWb', 'vec2');
  const meadow = groundLife(groundSample(colors, 0, east, north), east, north), soil = groundSample(colors, 1, east, north);
  const crops = fields(east, north, soil, meadow), farm = crops.color;
  const color: V = meadow.mul(A.x).add(farm.mul(A.y)).add(groundSample(colors, 2, east, north).mul(A.z)).add(groundSample(colors, 5, east, north).mul(A.w))
    // (Built-up: mostly gardens and yards, a little gravel, darker than either (roofs' and walls' shade). Gravel-pale,
    // the haze made the far villages' ground white mist.)
    .add(mix(meadow, groundSample(colors, 3, east, north), 0.3).mul(0.8).mul(B.x)).add(vec3(0.05, 0.075, 0.085).mul(B.y));
  const total = A.x.add(A.y).add(A.z).add(A.w).add(B.x).add(B.y).max(0.001);
  // (The painted model (battleLook.ts): the far ground in the table's paints by the same weights.)
  const P = (m: number) => vec3(...PAINT[m]!);
  // (Its farmland painted field by field, as the patch's: each field its tone, some green with a crop, its furrows the
  // made-up fields' own light and shade; one flat cream read as unpainted plaster.)
  const furrows = luminance(farm).div(luminance(mix(soil, meadow, 0.5)).max(0.001)).clamp(0.82, 1.15);
  const farmPaint = mix(P(1), P(0).mul(1.05), step(float(0.72), crops.pick)).mul(crops.pick.mul(0.3).add(0.84)).mul(furrows);
  // (The woods' paint by a smoothed, wandering share: the 30 m cells' weights, blended across their triangles, drew
  // every wood's edge as a stair of 30 m steps; cut at a half through noise it runs as a painted line.)
  // (A forest cell's weights are 0.4 forest floor and 0.6 meadow, so pure wood reads 0.4: cut at 0.5, as it was, every far
  // wood past the trees drawn was painted meadow, the Harz's forested mountains bald, the lead's shots of 2026-11-30.)
  const woodLine = smoothstep(float(0.22), float(0.34), A.z.div(total).add(mx_noise_float(vec3(east.div(45), north.div(45), 9)).mul(0.12)));
  const rest: V = P(0).mul(A.x).add(farmPaint.mul(A.y)).add(P(5).mul(A.w)).add(P(7).mul(B.x)).add(P(6).mul(B.y));
  // The far wood's canopy as the trees' crowns read from above (battleLook.ts paintTree's dark to light wood greens):
  // mottled by crowns (about 9 m) and stands (about 40 m), not the forest floor's flat paint.
  const crowns = mx_noise_float(vec3(east.div(9), north.div(9), 31)).mul(0.6).add(mx_noise_float(vec3(east.div(40), north.div(40), 37)).mul(0.4)).mul(0.5).add(0.5);
  const canopy: V = mix(CANOPY.dark, CANOPY.light, smoothstep(float(0.25), float(0.85), crowns));
  const painted: V = mix(rest.div(total.sub(A.z).max(0.001)), canopy, woodLine);
  const ground: V = BATTLE_LOOK === 'painted' ? painted.mul(reliefShade(normalWorldGeometry)) : color.div(total);
  // The water (waterLook.ts): the coast cut where the water's share, wandering by noise as the woods' line does (else a
  // stair of 30 m cells), passes a half; its shore that far from it.
  // (No foam on the far ground's shore: its 30 m cells cut the band into a row of small white triangles along the
  // waterline, the lead's Ecker reservoir of 2026-11-30; the patch's water keeps its foam.)
  const share = B.y.div(total).add(mx_noise_float(vec3(east.div(45), north.div(45), 23)).mul(0.22)), water = waterSurface(east, north, float(0.5).sub(share).mul(60).min(-2));
  const wet = smoothstep(float(0.44), float(0.52), share);
  material.colorNode = mix(ground, water.color, wet);
  material.emissiveNode = water.light.mul(wet);
  material.roughnessNode = mix(float(0.95), water.rough, wet);
  material.normalNode = transformNormalToView(normalize(normalWorldGeometry.add(vec3(water.slope.x.negate(), float(0), water.slope.y).mul(wet))));
  waterMaskOf.set(material, wet);
  // Dissolving into the patch over its outer BLEND m (opaque at its edge and beyond).
  const dx = float(b.x0).sub(east).max(east.sub(b.x0 + b.w)), dy = float(b.y0).sub(north).max(north.sub(b.y0 + b.h));
  // (Wholly opaque outside the patch: nothing lies under it there.)
  const out = dx.max(dy);
  // Its made-up fields stay out of the band (the lead: pale blotches where they lay over the patch's own fields): where
  // its land is farmland, it lets the patch's ground show, a whole field at a time, by where the field's middle lies
  // (a field reaching further in than about 60 m, give or take, is the patch's), so the made-up fields and the patch's
  // own meet along the fields' edges, not along the patch's straight edge.
  const outOf = (q: THREE.Node<'vec2'>) => float(b.x0).sub(q.x).max(q.x.sub(b.x0 + b.w)).max(float(b.y0).sub(q.y)).max(q.y.sub(b.y0 + b.h));
  const farmShare = A.y.div(total), inside = step(outOf(crops.middle).add(crops.pick.mul(120)), float(-60)).mul(step(out, float(0)));
  // (A made-up field is drawn whole or not at all; the other land dissolves into the patch as before.)
  const dissolve = smoothstep(float(-BLEND), float(-BLEND * 0.15), out.add(mx_noise_float(vec2(east, north).mul(0.012)).mul(60)));
  // (Opaque everywhere where it is drawn whole: the relief bake shows it alone, the patch's ground left out.)
  material.opacityNode = isWhole ? float(1) : mix(dissolve, float(1).sub(inside), farmShare).mul(attribute<'float'>('aKeep', 'float')).max(step(float(0), out));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

/** Farmland by rule: strips turned block by block, each its crop, grass verges between (the module comment); and the
 * middle of the strip at (`east`, `north`), with a seeded number of its own. */
function fields(east: F, north: F, soil: V, grass: V): { color: V; middle: THREE.Node<'vec2'>; pick: F } {
  const block = floor(vec2(east, north).div(FIELD.block)), turn = mx_cell_noise_float(vec3(block, 3)).mul(Math.PI);
  const c = cos(turn), s = sin(turn);
  const warp = vec2(mx_noise_float(vec3(east.div(160), north.div(160), 11)), mx_noise_float(vec3(east.div(160), north.div(160), 17))).mul(FIELD.wander);
  const p = vec2(east.mul(c).add(north.mul(s)), north.mul(c).sub(east.mul(s))).add(warp).div(vec2(FIELD.length, FIELD.width));
  const cell = floor(p), f = fract(p), pick = mx_cell_noise_float(vec3(cell, block.x.add(block.y.mul(7.13))));
  const k = int(pick.mul(CROPS.length).floor().min(CROPS.length - 1));
  let crop: V = vec3(...CROPS[0]!);
  CROPS.forEach((colour, n) => { if (n > 0) crop = select(k.equal(int(n)), vec3(...colour), crop); });
  // Ploughed (no crop): the soil itself, a little darker; else the crop, its texture the soil's grain.
  const ploughed = crop.x.lessThan(0);
  const lum = soil.dot(vec3(0.33, 0.33, 0.33)).div(0.18).clamp(0.6, 1.4);
  const field = select(ploughed, mix(soil, vec3(0.2, 0.13, 0.055), 0.72), crop.mul(lum).mul(mx_cell_noise_float(vec3(cell, 5)).mul(0.25).add(0.88)));
  // The grass verge where fields meet.
  const edge = f.min(vec2(1, 1).sub(f)).mul(vec2(FIELD.length, FIELD.width)), toEdge = edge.x.min(edge.y);
  const middle = cell.add(0.5).mul(vec2(FIELD.length, FIELD.width)).sub(warp), mid = vec2(middle.x.mul(c).sub(middle.y.mul(s)), middle.x.mul(s).add(middle.y.mul(c)));
  return { color: mix(grass, field, smoothstep(float(FIELD.verge * 0.5), float(FIELD.verge), toEdge)), middle: mid, pick };
}
