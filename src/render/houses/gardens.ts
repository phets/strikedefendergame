/**
 * The gardens drawn (the look trial's step 6b): the plots' ground (tools/bake/plots.ts, plots.bin) over the natural
 * ground, and their hedges (hedges.bin).
 *
 * - **lawn** in the front gardens: shorter, more even than the meadow, mown in bands;
 * - **yards** in the old town: cobbles or packed earth by plot, a strip of grass along their edges;
 * - **vegetable beds** in some back gardens: rows of leaves on dark soil across the plot, each plot its own direction;
 * - **orchard grass** in the others: longer, yellower;
 * - **hedges:** a bush on each plot's edge, rounded and lumpy, a hedge where they stand in a row; their shade deepened
 *   on the ground along the plots' edges.
 *
 * @module
 */
import { boundingSphereInPieces, vertexNormalsInPieces, type Pieces } from '../core/paced';

import * as THREE from 'three/webgpu';
import { abs, clamp, cos, float, Fn, fract, If, int, ivec2, mix, mx_noise_float, mx_noise_vec3, normalize, normalWorld, positionWorld, select, sin, smoothstep, textureLoad, transformNormalToView, vec2, vec3 } from 'three/tsl';
import type { PatchFile } from '../ground/patchGround';

/** TSL values: a number, a colour. */
type F = THREE.Node<'float'>;
type V = THREE.Node<'vec3'>;

/** A cheap hash of a 2D cell, 0..1 (instead of noise where only a random tone per cell is wanted). */
const cellHash = (x: F, y: F): F => fract(sin(x.mul(127.1).add(y.mul(311.7))).mul(43758.5453));

/** The plots' texture (nearest: a plot's use and hash are a cell's; its distances are filtered by hand: plotAt) and its
 * grid. */
export interface PlotTextures { cells: THREE.DataTexture; nx: number; ny: number; step: number }

/** How deep an old-town yard reaches from its house, m (tools/bake/plots.ts YARD_DEPTH). */
const YARD_DEPTH = 8;

/** The gardens' ground at every zoom (the village study's A, 3D Models' rules, the owner's pick of 2026-12-02), linear
 * colours: a lawn's tone wandering ±11 % by plot, a worn verge (packed earth, about one plot in four, 1.5 m in from its
 * edge); a yard's trodden earth round the house and a darker trodden band at its walls; beds' soil and leaf rows strong
 * enough to read as a striped plot from the battle camera; a puddle of wet mud in about one plot in three. */
const A = {
  tone: 0.11, verge: { share: 0.25, width: 1.5, amount: 0.38, earth: [0.215, 0.163, 0.089] },
  trodden: { earth: [0.342, 0.262, 0.147], reach: 8, amount: [0.45, 0.7], dark: [0.073, 0.043, 0.022], wall: 2.5 },
  beds: { soil: [0.055, 0.03, 0.013], leaf: [0.107, 0.162, 0.047], share: 0.85 },
  puddle: { share: 0.33, mud: [0.043, 0.027, 0.016], sheen: [0.095, 0.107, 0.12], cell: 9, size: 0.75 },
} as const;

/** The plots' texture from plots.bin. */
export function plotTextures(p: PatchFile, bytes: Uint8Array): PlotTextures {
  const { nx, ny } = p.weights, t = new THREE.DataTexture(bytes, nx, ny, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return { cells: t, nx, ny, step: p.weights.step };
}

/** The plot at (`east`, `north`): its use (0 none, 1 lawn, 2 yard, 3 beds, 4 orchard), hash (0..1) and distance to
 * its edge, m. The lookup is warped by noise (1.7 m over about 3 m) so a plot's 2 m cells do not stair its edges. */
export function plotAt(t: PlotTextures, p: PatchFile, east: F, north: F): { use: THREE.Node<'int'>; hash: F; edge: F } {
  const n = mx_noise_float(vec3(east.div(3.2), north.div(3.2), 71)), w = vec2(n, mx_noise_float(vec3(east.div(3.2), north.div(3.2), 73))).mul(1.7);
  const cx = int(clamp(east.add(w.x).sub(p.box.x0).div(t.step).round(), 0, t.nx - 1)), cy = int(clamp(north.add(w.y).sub(p.box.y0).div(t.step).round(), 0, t.ny - 1));
  const c = textureLoad(t.cells, ivec2(cx, cy));
  return { use: int(c.r.mul(255).round()), hash: c.g, edge: c.b.mul(25.5) };
}

/** The gardens' ground over `base` (the natural ground's colour) at (`east`, `north`), with the ground's own grass,
 * soil and gravel colours there. */
export function plotLook(t: PlotTextures, p: PatchFile, east: F, north: F, base: V, s: { grass: V; soil: V; gravel: V }, house: F): V {
  // Worked out only where there is a plot (most of the patch has none, and every branch of a select is computed).
  return Fn(() => {
    const { use, hash, edge } = plotAt(t, p, east, north), out = vec3(base).toVar();
    If(use.greaterThan(int(0)), () => { out.assign(gardenLook(use, hash, edge, house, east, north, base, s)); });
    return out;
  })() as unknown as V;
}

/** A plot's ground (plotLook), its use, hash and edge distance given. */
function gardenLook(use: THREE.Node<'int'>, hash: F, edge: F, house: F, east: F, north: F, base: V, s: { grass: V; soil: V; gravel: V }): V {
  const a = hash.mul(Math.PI), along = east.mul(cos(a)).add(north.mul(sin(a))), across = east.mul(sin(a).negate()).add(north.mul(cos(a)));
  // Lawn: even, a touch greener, mown in bands 1.6 m wide.
  const bands = smoothstep(float(0.4), float(0.6), fract(across.div(3.2))).mul(0.08).add(0.96);
  const lawn = mix(base, s.grass.mul(vec3(0.92, 1.04, 0.86)), 0.6).mul(bands);
  // Yards: cobbles (cells of 0.25 m, each its own tone, dark joints) or packed earth, by plot; grass along the edge.
  const cob = vec2(east.div(0.25), north.div(0.25)), cell = fract(cob), joint = smoothstep(float(0.06), float(0.14), cell.x.min(cell.y).min(float(1).sub(cell.x)).min(float(1).sub(cell.y)));
  // Cobbles a warm grey-brown (not the road's grey), packed earth browner.
  const stone = s.gravel.mul(vec3(0.5, 0.44, 0.36)).mul(cellHash(cob.x.floor(), cob.y.floor()).mul(0.3).add(0.75)).mul(joint.mul(0.45).add(0.55));
  // Packed earth is trodden grey-brown (the soil texture alone is a ploughed field's rust).
  const earth = mix(s.soil, s.gravel, 0.35).mul(vec3(0.8, 0.7, 0.55)).mul(cellHash(east.div(1.5).floor(), north.div(1.5).floor()).mul(0.1).add(0.9));
  // The yard reaches YARD_DEPTH from the nearest house's walls (so neighbours' yards join into one, its edges the walls'
  // offsets, squared to them; the lead on step 7): cobbles end at a kerb of stone 0.25 m wide; packed earth fades into
  // the garden over its last 2.5 m.
  const cobbled = hash.greaterThan(0.6);
  const kerb = smoothstep(float(0.22), float(0.12), abs(house.sub(YARD_DEPTH))).mul(select(cobbled, float(1), float(0)));
  const paving = mix(select(cobbled, stone, earth), s.gravel.mul(vec3(0.55, 0.53, 0.5)), kerb);
  const garden = select(hash.lessThan(0.25), mix(base, s.grass.mul(vec3(0.92, 1.04, 0.86)), 0.6), base.mul(vec3(1.06, 1.02, 0.84)));
  const yard = mix(paving, garden, select(cobbled, smoothstep(float(YARD_DEPTH + 0.1), float(YARD_DEPTH + 0.3), house), smoothstep(float(YARD_DEPTH - 2.5), float(YARD_DEPTH + 0.3), house)));
  // Vegetable beds: rows 0.7 m apart of leaves (green) on dark soil, a path of earth between beds every 4 m.
  const row = smoothstep(float(0.15), float(0.32), abs(fract(across.div(0.7)).sub(0.5)));
  const path = smoothstep(float(0.04), float(0.08), abs(fract(along.div(4)).sub(0.5)).sub(0.42).max(0).negate().add(0.08));
  const leaves = mix(vec3(0.07, 0.14, 0.03), vec3(0.12, 0.2, 0.05), cellHash(along.div(0.5).floor(), across.div(0.7).floor()));
  const beds = mix(mix(leaves, s.soil.mul(0.7), row.mul(0.35)), s.soil.mul(0.85), path.mul(0.7));
  // Orchard grass: longer and yellower than the lawn.
  const orchard = base.mul(vec3(1.06, 1.02, 0.84));
  // (The village study's A over each kind, A's numbers: the lawn's tone by plot and its worn verge; the yard trodden.)
  const vergeNoise = mx_noise_float(vec3(east.div(3), north.div(3), 4)).mul(0.5).add(0.5);
  const verge = select(fract(hash.mul(7.3)).lessThan(A.verge.share), smoothstep(float(A.verge.width), float(0.3), edge).mul(vergeNoise).mul(A.verge.amount), float(0));
  const lawnA = mix(lawn.mul(hash.sub(0.5).mul(2 * A.tone).add(1)), vec3(...A.verge.earth), verge);
  const trodNoise = mx_noise_float(vec3(east.div(2), north.div(2), 9)).mul(0.5).add(0.5);
  const trodden = smoothstep(float(A.trodden.reach), float(0), house).mul(mix(float(A.trodden.amount[0]), float(A.trodden.amount[1]), trodNoise));
  const yardA = mix(mix(yard, vec3(...A.trodden.earth), trodden), vec3(...A.trodden.dark), smoothstep(float(A.trodden.wall), float(0.4), house).mul(0.5));
  const bedsA = mix(base, mix(vec3(...A.beds.soil), vec3(...A.beds.leaf), float(1).sub(row)), A.beds.share);
  const look0 = select(use.equal(int(1)), lawnA, select(use.equal(int(2)), yardA, select(use.equal(int(3)), mix(mix(beds, bedsA, 0.7), base, smoothstep(float(1.2), float(0.6), edge)), select(use.equal(int(4)), orchard, base))));
  // A puddle: one A.puddle.cell m cell in a few of a third of the plots, a ragged blob of wet mud, a dull sheen at its middle.
  const puddleCell = vec2(east.div(A.puddle.cell).floor(), north.div(A.puddle.cell).floor()), pin = cellHash(puddleCell.x, puddleCell.y);
  const at = vec2(cellHash(puddleCell.y, puddleCell.x).mul(0.6).add(0.2), fract(pin.mul(13.1)).mul(0.6).add(0.2)).mul(A.puddle.cell).add(puddleCell.mul(A.puddle.cell));
  const r = vec2(east, north).sub(at).length().add(mx_noise_float(vec3(east.div(0.6), north.div(0.6), 3)).mul(0.25));
  const puddle = select(fract(hash.mul(3.7)).lessThan(A.puddle.share).and(pin.lessThan(0.35)).and(use.notEqual(int(3))).and(edge.greaterThan(1.5)), smoothstep(float(A.puddle.size), float(A.puddle.size * 0.6), r), float(0));
  const look = mix(look0, mix(vec3(...A.puddle.mud), vec3(...A.puddle.sheen), smoothstep(float(A.puddle.size * 0.6), float(0.1), r)), puddle);
  // The shade at a hedge's foot, deeper than its cast shadow alone.
  const hedged = select(use.equal(int(2)).or(use.equal(int(0))), float(1), smoothstep(float(0.2), float(1.8), edge).mul(0.4).add(0.6));
  return vec3(look).mul(hedged);
}

/** A hedge's cross-section (across −1 … 1, up 0 … 1): upright sides, a clipped top rounded at its shoulders. */
const PROFILE = [[-1, -0.08], [-1, 0.78], [-0.82, 0.95], [-0.45, 1], [0.45, 1], [0.82, 0.95], [1, 0.78], [1, -0.08]] as const;
/** A run's height and width, m (each run its own within these), how far its height and width wander along it, and how
 * often it is sampled along, m. */
const HEDGE_SIZE = { height: [1.1, 1.7], width: [0.75, 0.95], wander: 0.12, every: 0.8 } as const;

/** The hedges (hedges.bin: runs along the plots' boundaries, each its points x, y, z): each run one continuous clipped
 * hedge, its cross-section PROFILE swept along it, mitred at its corners, its height and width wandering a little; its
 * leaves from noise in the world (the owner: bushes on the grid's cell edges made "this awful staircase effect").
 * Built in pieces (src/render/core/paced.ts): a yield between runs and through its normals. */
export function* hedgesInPieces(bin: Float32Array): Pieces<THREE.Mesh> {
  const pos: number[] = [], index: number[] = [], P = PROFILE.length;
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0, run = 0; k < bin.length; run++) {
    if (run % 4 === 3) yield;
    const count = bin[k++]!, pts: number[][] = [];
    for (let j = 0; j < count; j++, k += 3) pts.push([bin[k]!, bin[k + 1]!, bin[k + 2]!]);
    if (pts.length < 2) continue;
    const H = HEDGE_SIZE.height[0] + random() * (HEDGE_SIZE.height[1] - HEDGE_SIZE.height[0]), Wd = HEDGE_SIZE.width[0] + random() * (HEDGE_SIZE.width[1] - HEDGE_SIZE.width[0]), phase = random() * 100;
    // The run sampled along: at every corner, and every HEDGE_SIZE.every m between, each with its side direction (the
    // corners' mitred: the two sides' bisector, widened by 1 / cos of half the turn, at most twice).
    const samples: { x: number; y: number; z: number; sx: number; sy: number; s: number }[] = [];
    let along = 0;
    for (let j = 0; j + 1 < pts.length; j++) {
      const [ax, ay, az] = pts[j]!, [bx, by, bz] = pts[j + 1]!, len = Math.hypot(bx! - ax!, by! - ay!), n = Math.max(1, Math.round(len / HEDGE_SIZE.every));
      const side = (q: number) => { const [px, py] = pts[q]!, [nx, ny] = pts[q + 1]!, l = Math.hypot(nx! - px!, ny! - py!) || 1; return [-(ny! - py!) / l, (nx! - px!) / l]; };
      const here = side(j);
      for (let t = j === 0 ? 0 : 1; t <= n; t++) {
        let [sx, sy] = here;
        if (t === n && j + 2 < pts.length) {
          const next = side(j + 1), mx = here[0]! + next[0]!, my = here[1]! + next[1]!, ml = Math.hypot(mx, my) || 1, cosHalf = (mx * here[0]! + my * here[1]!) / ml;
          sx = (mx / ml) / Math.max(0.5, cosHalf); sy = (my / ml) / Math.max(0.5, cosHalf);
        }
        samples.push({ x: ax! + ((bx! - ax!) * t) / n, y: ay! + ((by! - ay!) * t) / n, z: az! + ((bz! - az!) * t) / n, sx: sx!, sy: sy!, s: along + (len * t) / n });
      }
      along += len;
    }
    const base = pos.length / 3;
    for (const q of samples) {
      const h = H * (1 + HEDGE_SIZE.wander * Math.sin(q.s * 0.9 + phase) * Math.sin(q.s * 0.37 + phase * 2)), w = (Wd / 2) * (1 + HEDGE_SIZE.wander * Math.sin(q.s * 1.3 + phase));
      for (const [a, u] of PROFILE) pos.push(q.x + q.sx * a * w, q.z + u * h - 0.1, -(q.y + q.sy * a * w));
    }
    for (let r = 0; r + 1 < samples.length; r++) for (let c = 0; c + 1 < P; c++) {
      const v = base + r * P + c;
      index.push(v, v + 1, v + P, v + 1, v + P + 1, v + P);
    }
    // The ends closed (a fan from each end's first profile point).
    for (const r of [0, samples.length - 1]) for (let c = 1; c + 1 < P; c++) { const v = base + r * P; index.push(v, v + c, v + c + 1); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(index);
  yield;
  yield* vertexNormalsInPieces(geometry, a => new THREE.BufferAttribute(a, 3));
  yield* boundingSphereInPieces(geometry, (x, y, z, r) => new THREE.Sphere(new THREE.Vector3(x, y, z), r));
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  const leaf = positionWorld.mul(11);
  const tone = mx_noise_float(leaf).mul(0.5).add(0.5), clump = mx_noise_float(positionWorld.mul(1.3)).mul(0.5).add(0.5);
  material.colorNode = mix(vec3(0.025, 0.055, 0.018), vec3(0.07, 0.125, 0.032), tone.mul(0.6).add(clump.mul(0.4)));
  // The leaves' facets break the hedge's normal; its top leans up to the sun.
  material.normalNode = transformNormalToView(normalize(normalWorld.add(vec3(0, 0.25, 0)).add(mx_noise_vec3(leaf).mul(0.55))));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = new URLSearchParams(globalThis.location?.search ?? '').get('hedges') !== '0';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
