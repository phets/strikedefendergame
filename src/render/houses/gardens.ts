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

import * as THREE from 'three/webgpu';
import { abs, clamp, cos, float, Fn, fract, If, int, ivec2, mix, mx_noise_float, normalize, normalWorld, select, sin, smoothstep, textureLoad, transformNormalToView, vec2, vec3 } from 'three/tsl';
import type { PatchFile } from '../ground/patchGround';

/** TSL values: a number, a colour. */
type F = THREE.Node<'float'>;
type V = THREE.Node<'vec3'>;

/** A cheap hash of a 2D cell, 0..1 (instead of noise where only a random tone per cell is wanted). */
const cellHash = (x: F, y: F): F => fract(sin(x.mul(127.1).add(y.mul(311.7))).mul(43758.5453));

/** The plots' texture (nearest: a plot's use and hash are a cell's; its distances are filtered by hand: plotAt) and its
 * grid. */
export interface PlotTextures { cells: THREE.DataTexture; n: number; step: number }

/** How deep an old-town yard reaches from its house, m (tools/bake/plots.ts YARD_DEPTH). */
const YARD_DEPTH = 8;

/** The plots' texture from plots.bin. */
export function plotTextures(p: PatchFile, bytes: Uint8Array): PlotTextures {
  const n = p.weights.n, t = new THREE.DataTexture(bytes, n, n, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return { cells: t, n, step: p.weights.step };
}

/** The plot at (`east`, `north`): its use (0 none, 1 lawn, 2 yard, 3 beds, 4 orchard), hash (0..1) and distance to
 * its edge, m. The lookup is warped by noise (1.7 m over about 3 m) so a plot's 2 m cells do not stair its edges. */
export function plotAt(t: PlotTextures, p: PatchFile, east: F, north: F): { use: THREE.Node<'int'>; hash: F; edge: F; house: F } {
  const n = mx_noise_float(vec3(east.div(3.2), north.div(3.2), 71)), w = vec2(n, mx_noise_float(vec3(east.div(3.2), north.div(3.2), 73))).mul(1.7);
  const cx = int(clamp(east.add(w.x).sub(p.box.x0).div(t.step).round(), 0, t.n - 1)), cy = int(clamp(north.add(w.y).sub(p.box.y0).div(t.step).round(), 0, t.n - 1));
  const c = textureLoad(t.cells, ivec2(cx, cy));
  // The distance to the house, bilinear between the cells by hand (unwarped; the ground's shader is at WebGPU's 16
  // sampled textures, so no second, filtered copy): the yard's edge follows the walls.
  const gx = clamp(east.sub(p.box.x0).div(t.step), 0, t.n - 1.001), gy = clamp(north.sub(p.box.y0).div(t.step), 0, t.n - 1.001);
  const ix = int(gx.floor()), iy = int(gy.floor()), fx = fract(gx), fy = fract(gy);
  const a = (dx: number, dy: number) => textureLoad(t.cells, ivec2(ix.add(dx), iy.add(dy))).a;
  const house = mix(mix(a(0, 0), a(1, 0), fx), mix(a(0, 1), a(1, 1), fx), fy).mul(25.5);
  return { use: int(c.r.mul(255).round()), hash: c.g, edge: c.b.mul(25.5), house };
}

/** The gardens' ground over `base` (the natural ground's colour) at (`east`, `north`), with the ground's own grass,
 * soil and gravel colours there. */
export function plotLook(t: PlotTextures, p: PatchFile, east: F, north: F, base: V, s: { grass: V; soil: V; gravel: V }): V {
  // Worked out only where there is a plot (most of the patch has none, and every branch of a select is computed).
  return Fn(() => {
    const { use, hash, edge, house } = plotAt(t, p, east, north), out = vec3(base).toVar();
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
  // The yard reaches YARD_DEPTH from the house, its edge a kerb of stone 0.25 m wide; behind it the plot's garden.
  const kerb = smoothstep(float(0.22), float(0.12), abs(house.sub(YARD_DEPTH)));
  const paving = mix(select(hash.greaterThan(0.6), stone, earth), s.gravel.mul(vec3(0.55, 0.53, 0.5)), kerb);
  const garden = select(hash.lessThan(0.25), mix(base, s.grass.mul(vec3(0.92, 1.04, 0.86)), 0.6), base.mul(vec3(1.06, 1.02, 0.84)));
  const yard = mix(paving, garden, smoothstep(float(YARD_DEPTH + 0.1), float(YARD_DEPTH + 0.3), house));
  // Vegetable beds: rows 0.7 m apart of leaves (green) on dark soil, a path of earth between beds every 4 m.
  const row = smoothstep(float(0.15), float(0.32), abs(fract(across.div(0.7)).sub(0.5)));
  const path = smoothstep(float(0.04), float(0.08), abs(fract(along.div(4)).sub(0.5)).sub(0.42).max(0).negate().add(0.08));
  const leaves = mix(vec3(0.07, 0.14, 0.03), vec3(0.12, 0.2, 0.05), cellHash(along.div(0.5).floor(), across.div(0.7).floor()));
  const beds = mix(mix(leaves, s.soil.mul(0.7), row.mul(0.35)), s.soil.mul(0.85), path.mul(0.7));
  // Orchard grass: longer and yellower than the lawn.
  const orchard = base.mul(vec3(1.06, 1.02, 0.84));
  const look = select(use.equal(int(1)), lawn, select(use.equal(int(2)), yard, select(use.equal(int(3)), mix(beds, base, smoothstep(float(1.2), float(0.6), edge)), select(use.equal(int(4)), orchard, base))));
  // The shade at a hedge's foot, deeper than its cast shadow alone.
  const hedged = select(use.equal(int(2)).or(use.equal(int(0))), float(1), smoothstep(float(0.2), float(1.8), edge).mul(0.4).add(0.6));
  return vec3(look).mul(hedged);
}

/** The hedges: a rounded, leafy bush at each place in `bin` (hedges.bin: x, y, z, turn per bush), its shape and leaves
 * from noise in the world, each bush its own size. */
export function hedges(bin: Float32Array): THREE.InstancedMesh {
  // Low detail (20 triangles: 19,000 bushes cast shadows in four cascades): a hedge is seen from 30 m and more. Its lumps are in the geometry (each vertex pushed out
  // or in a little), its tone in vertex colours; each bush is turned and sized on its own, so neighbours differ.
  const geo = new THREE.IcosahedronGeometry(1, 0), pos = geo.getAttribute('position') as THREE.BufferAttribute, n = bin.length / 4;
  const tones = new Float32Array(pos.count * 3);
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k), h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453, r = h - Math.floor(h);
    pos.setXYZ(k, x * (0.85 + r * 0.3), y * (0.85 + r * 0.3), z * (0.85 + r * 0.3));
    const t = 0.6 + 0.4 * r + 0.3 * y;
    tones.set([0.045 * t, 0.09 * t, 0.028 * t], 3 * k);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(tones, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0, vertexColors: true });
  // A hedge's top catches the sun: its normal leans up.
  mat.normalNode = transformNormalToView(normalize(normalWorld.add(vec3(0, 0.7, 0))));
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, n)), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < n; k++) {
    const h = 0.6 + rnd() * 0.35;
    m.compose(new THREE.Vector3(bin[4 * k]!, bin[4 * k + 2]! + h * 0.7, -bin[4 * k + 1]!), q.setFromAxisAngle(up, bin[4 * k + 3]! + (rnd() - 0.5) * 0.6), new THREE.Vector3(1.25 + rnd() * 0.3, h, 0.55 + rnd() * 0.15)).toArray(mesh.instanceMatrix.array as Float32Array, 16 * k);
  }
  mesh.count = new URLSearchParams(globalThis.location?.search ?? '').get('hedges') === '0' ? 0 : n;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
