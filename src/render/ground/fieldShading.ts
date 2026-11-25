/**
 * The fields' look (the look trial's step 2): what the farm layer of the ground shows instead of one soil texture.
 * Each spot reads its field (patch.ts fields.bin: nearest, so a field's edge stays sharp) and the field's crop,
 * direction, tint and stage (a small table), then draws what a farm leaves on its ground, seen from a few metres to a
 * few kilometres:
 *
 * - the crop's colour, from green to ripe by its stage, lusher or drier by its tint;
 * - rows along the field's direction where they show: maize and potatoes in rows 0.75 m apart with soil between,
 *   plough furrows every 0.35 m, the straw swaths a harvest leaves on stubble every 6 m;
 * - the tramlines a sprayer drives every 24 m in the grain and potato fields: two wheel tracks, 1.8 m apart;
 * - the headland, the strip along the edge where the plough turned: within HEADLAND m of the edge the rows run along
 *   the edge-distance contours, which lie parallel to the edge; a tramline runs round it;
 * - a grass margin along every edge (about 3 m).
 *
 * TSL, for three r186's WebGPU renderer; the soil and grass colours come from the ground's own textures.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { abs, clamp, cos, float, fract, int, ivec2, mix, select, sin, smoothstep, texture, textureLoad, uniformArray, vec2, vec3 } from 'three/tsl';

/** TSL values: a number, a colour. */
type F = THREE.Node<'float'>;
type V = THREE.Node<'vec3'>;
import type { PatchFile } from './patchGround';

/** The width of the headland, m. */
const HEADLAND = 12;
/** The spacing of tramlines, m, and of their two wheel tracks. */
const TRAM = 24, TRACK = 1.8;

/** Each crop (patch.json fields.crops order: wheat, barley, rye, maize, potato, clover, stubble, ploughed): its
 * colour green and ripe (linear), its row spacing (m; 0: none that show), and whether tramlines show. */
const LOOK = [
  { green: [0.1, 0.2, 0.04], ripe: [0.32, 0.22, 0.06], rows: 0, tram: 1 },
  { green: [0.14, 0.22, 0.06], ripe: [0.4, 0.3, 0.1], rows: 0, tram: 1 },
  { green: [0.14, 0.2, 0.08], ripe: [0.34, 0.29, 0.15], rows: 0, tram: 1 },
  { green: [0.07, 0.17, 0.04], ripe: [0.1, 0.2, 0.05], rows: 0.75, tram: 0 },
  { green: [0.09, 0.2, 0.05], ripe: [0.12, 0.21, 0.06], rows: 0.75, tram: 1 },
  { green: [0.07, 0.16, 0.04], ripe: [0.1, 0.18, 0.05], rows: 0, tram: 0 },
  { green: [0.42, 0.34, 0.17], ripe: [0.48, 0.39, 0.2], rows: 6, tram: 0 },
  { green: [0.16, 0.11, 0.07], ripe: [0.16, 0.11, 0.07], rows: 0.35, tram: 0 },
] as const;

/** The field textures: the cells (field id, edge distance) and the table (crop, angle, tint, stage per field). */
export interface FieldTextures { cells: THREE.DataTexture; edge: THREE.DataTexture; table: THREE.DataTexture }

/** The field textures from patch.json and fields.bin. */
export function fieldTextures(p: PatchFile & { fields: { n: number; list: number[][] } }, bytes: Uint8Array): FieldTextures {
  const n = p.fields.n, cells = new THREE.DataTexture(bytes, n, n, THREE.RGBAFormat);
  cells.magFilter = cells.minFilter = THREE.NearestFilter;
  cells.needsUpdate = true;
  const edgeBytes = new Uint8Array(n * n);
  for (let c = 0; c < n * n; c++) edgeBytes[c] = bytes[4 * c + 2]!;
  const edge = new THREE.DataTexture(edgeBytes, n, n, THREE.RedFormat);
  edge.magFilter = edge.minFilter = THREE.LinearFilter;
  edge.needsUpdate = true;
  // Row 0 is "no field"; field i is row i.
  const list = [[0, 0, 0, 0], ...p.fields.list], table = new THREE.DataTexture(new Float32Array(list.flat()), list.length, 1, THREE.RGBAFormat, THREE.FloatType);
  table.magFilter = table.minFilter = THREE.NearestFilter;
  table.needsUpdate = true;
  return { cells, edge, table };
}

/** A soft band round 0 of half-width `w` in periodic coordinate `x` of period `p` (1 on the band, 0 off it). */
const band = (x: F, p: number | F, w: number): F => smoothstep(float(w), float(w * 0.5), abs(fract(x.div(p).add(0.5)).sub(0.5)).mul(p));

/** The farm layer's colour at (`east`, `north`) (the area's frame, m), drawn over `soil` and `grass` (the ground's own
 * textures there); and the row relief across the field, for the normal (−1 to 1). */
export function fieldLook(f: FieldTextures, p: PatchFile, east: F, north: F, soil: V, grass: V): { color: V; relief: F } {
  const { n, step } = (p as PatchFile & { fields: { n: number; step: number } }).fields;
  const cx = int(clamp(east.sub(p.box.x0).div(step).round(), 0, n - 1)), cy = int(clamp(north.sub(p.box.y0).div(step).round(), 0, n - 1));
  const cell = textureLoad(f.cells, ivec2(cx, cy));
  const id = int(cell.r.mul(255).add(cell.g.mul(255 * 256)).round());
  const row = textureLoad(f.table, ivec2(id, int(0)));
  const crop = int(row.x), angle = row.y, tint = row.z, stage = row.w;
  const edge = texture(f.edge, vec2(east.sub(p.box.x0).div(p.box.size), north.sub(p.box.y0).div(p.box.size))).r.mul(255);
  const green = uniformArray(LOOK.map(l => new THREE.Color(...l.green)), 'color').element(crop) as unknown as V;
  const ripe = uniformArray(LOOK.map(l => new THREE.Color(...l.ripe)), 'color').element(crop) as unknown as V;
  const rows = uniformArray(LOOK.map(l => l.rows)).element(crop) as unknown as F, tram = uniformArray(LOOK.map(l => l.tram)).element(crop) as unknown as F;
  // Across the field (the rows' own coordinate): along the field's direction everywhere but the headland, where the
  // rows follow the edge.
  const across = east.mul(sin(angle).negate()).add(north.mul(cos(angle)));
  const isHead = smoothstep(float(HEADLAND), float(HEADLAND - 2), edge);
  const coord = mix(across, edge, isHead);
  // A field's stage (0.6 to 1 as baked) spread over green to ripe, and its tint a quarter darker or lighter.
  const crown = mix(green, ripe, stage.sub(0.5).mul(2).clamp(0, 1)).mul(tint.mul(0.25).add(1));
  const furrow = select(rows.greaterThan(0), band(coord, rows.max(0.01), 0.18), float(0));
  const isPlough = crop.equal(int(7)), isStubble = crop.equal(int(6));
  // Rows show soil between them; stubble's swaths are straw lighter than the stubble; furrows are shadowed soil.
  let color: V = mix(crown, soil, furrow.mul(select(isStubble, float(0), float(0.55))));
  color = select(isStubble, mix(crown, crown.mul(1.25), band(coord, rows.max(0.01), 0.75)), color);
  color = select(isPlough, mix(soil.mul(0.8), soil.mul(1.15), furrow), color);
  // Tramlines: two wheel tracks either side of each line, and one round the headland.
  const wheels = band(across.add(TRACK / 2), TRAM, 0.3).add(band(across.sub(TRACK / 2), TRAM, 0.3)).min(1);
  const ring = band(edge.sub(HEADLAND - 4), 1000, 0.3).add(band(edge.sub(HEADLAND - 4 - TRACK), 1000, 0.3)).min(1);
  const tracks = wheels.mul(float(1).sub(isHead)).add(ring).min(1).mul(tram);
  color = mix(color, soil.mul(0.9), tracks.mul(0.7));
  // A grass margin on every edge, about 3 m: the field's visible outline is then the smooth 3 m contour of its edge
  // distance, and the 2 m grid's staircase lies under grass, which runs on into the meadow beside it.
  color = mix(grass, color, smoothstep(float(2.5), float(3.5), edge));
  return { color: vec3(color), relief: furrow.mul(2).sub(1).mul(select(rows.greaterThan(0), float(1), float(0))) };
}
