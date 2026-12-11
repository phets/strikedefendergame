/**
 * The fields' look (the look trial's step 2 and its proof under light): what the farm layer of the ground shows
 * instead of one soil texture. Each spot reads its field (patch.ts fields.bin: nearest, so a field's edge stays
 * sharp), the field's crop, direction, tint and stage (a small table), its distance to the field's edge and its
 * wetness (smoothly), and draws what a farm leaves on its ground, seen from a few metres to a few kilometres:
 *
 * - the crop: ripening grain gold, maize deep green, potatoes dark green on brown ridges, clover and hay, stubble,
 *   plough furrows; grain streaked along its rows;
 * - rows as relief: a height profile across the rows (potato ridges, maize rows, furrows, swaths) whose slope tilts
 *   the ground's normal, so the sun lights one side and shades the other; faded as the rows shrink below a pixel;
 * - variation inside a field: patchy growth at two scales, wetter and greener in the ground's hollows (the bake's
 *   wetness from the real heights), lodged patches in the grain;
 * - tramlines every 24 m in the grain and potatoes: two wheel tracks of wavering width, sunk a little, broken here and
 *   there; the headland, where the rows follow the edge, with a tramline round it;
 * - a grass margin along every edge, darker than the crops.
 *
 * TSL, for three r186's WebGPU renderer; the soil and grass colours come from the ground's own textures.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { abs, cameraPosition, clamp, cos, float, fract, fwidth, int, ivec2, mix, mx_noise_float, select, sin, smoothstep, texture, textureLoad, uniformArray, vec2, vec3 } from 'three/tsl';
import type { PatchFile } from './patchGround';

/** Where the near ground's blades stand (nearGround.ts: about 54 m round the camera), the rows' drawn pattern gives
 * way to plain crop: from UNDER_BLADES.full m in it is gone, from UNDER_BLADES.from it fades (the lead on step 4b: the
 * flat rows showed through the stalks as a printing screen). */
const UNDER_BLADES = { full: 36, from: 52 } as const;

/** TSL values: a number, a pair, a colour. */
type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V = THREE.Node<'vec3'>;

/** The width of the headland, m. */
const HEADLAND = 12;
/** The spacing of tramlines, m, and of their two wheel tracks. */
const TRAM = 24, TRACK = 1.8;

/** Each crop (patch.json fields.crops order: wheat, barley, rye, maize, potato, clover, stubble, ploughed): its colour
 * green and ripe (linear), the width of the machine's pass (m: a drill's, a planter's, a mower's, a combine's; a
 * plough's land), its rows' spacing and relief (m), whether tramlines show, whether it is grain (streaks, lodging) and
 * how much soil shows between its rows. */
const LOOK = [
  { pass: 3, green: [0.1, 0.17, 0.03], ripe: [0.42, 0.29, 0.07], rows: 0.15, relief: 0.03, tram: 1, grain: 1, soil: 0 },
  { pass: 3, green: [0.13, 0.19, 0.04], ripe: [0.5, 0.37, 0.12], rows: 0.15, relief: 0.03, tram: 1, grain: 1, soil: 0 },
  { pass: 3, green: [0.11, 0.16, 0.05], ripe: [0.34, 0.28, 0.13], rows: 0.15, relief: 0.03, tram: 1, grain: 1, soil: 0 },
  { pass: 4.5, green: [0.03, 0.09, 0.015], ripe: [0.04, 0.1, 0.02], rows: 0.75, relief: 0.35, tram: 0, grain: 0, soil: 0.25 },
  { pass: 3, green: [0.04, 0.08, 0.02], ripe: [0.05, 0.09, 0.025], rows: 0.75, relief: 0.25, tram: 1, grain: 0, soil: 0.45 },
  { pass: 3, green: [0.07, 0.13, 0.03], ripe: [0.16, 0.18, 0.06], rows: 5, relief: 0, tram: 0, grain: 0, soil: 0 },
  { pass: 6, green: [0.36, 0.28, 0.12], ripe: [0.42, 0.33, 0.15], rows: 6, relief: 0, tram: 0, grain: 0, soil: 0 },
  { pass: 15, green: [0.1, 0.07, 0.04], ripe: [0.1, 0.07, 0.04], rows: 0.35, relief: 0.12, tram: 0, grain: 0, soil: 1 },
] as const;

/** The field textures: the cells (field id), the edge distance and wetness (smooth), and the table (crop, angle,
 * tint, stage per field). */
export interface FieldTextures { cells: THREE.DataTexture; edge: THREE.DataTexture; table: THREE.DataTexture; edgeUnit: number }

/** The field textures from patch.json and fields.bin. */
export function fieldTextures(p: PatchFile & { fields: { nx: number; ny: number; list: number[][]; edgeUnit?: number } }, bytes: Uint8Array): FieldTextures {
  const { nx, ny } = p.fields, cells = new THREE.DataTexture(bytes, nx, ny, THREE.RGBAFormat);
  cells.magFilter = cells.minFilter = THREE.NearestFilter;
  cells.needsUpdate = true;
  const rg = new Uint8Array(nx * ny * 2);
  for (let c = 0; c < nx * ny; c++) { rg[2 * c] = bytes[4 * c + 2]!; rg[2 * c + 1] = bytes[4 * c + 3]!; }
  const edge = new THREE.DataTexture(rg, nx, ny, THREE.RGFormat);
  edge.magFilter = edge.minFilter = THREE.LinearFilter;
  edge.needsUpdate = true;
  // Row 0 is "no field"; field i is row i.
  const list = [[0, 0, 0, 0], ...p.fields.list], table = new THREE.DataTexture(new Float32Array(list.flat()), list.length, 1, THREE.RGBAFormat, THREE.FloatType);
  table.magFilter = table.minFilter = THREE.NearestFilter;
  table.needsUpdate = true;
  return { cells, edge, table, edgeUnit: p.fields.edgeUnit ?? 1 };
}

/** A soft band round 0 of half-width `w` in periodic coordinate `x` of period `p` (1 on the band, 0 off it). */
const band = (x: F, p: number | F, w: F): F => smoothstep(w, w.mul(0.5), abs(fract(x.div(p).add(0.5)).sub(0.5)).mul(p));

/** One table value per crop, picked by `crop`. */
const perCrop = (crop: THREE.Node<'int'>, values: readonly number[]) => uniformArray([...values]).element(crop) as unknown as F;
const perCropColor = (crop: THREE.Node<'int'>, values: readonly (readonly number[])[]) => uniformArray(values.map(v => new THREE.Color(v[0]!, v[1]!, v[2]!)), 'color').element(crop) as unknown as V;

/** The field at (`east`, `north`): whether there is one, its crop, direction, tint and stage. */
export function fieldAt(f: FieldTextures, p: PatchFile, east: F, north: F): { isField: THREE.Node<'bool'>; crop: THREE.Node<'int'>; angle: F; tint: F; stage: F } {
  const { nx, ny, step } = (p as PatchFile & { fields: { nx: number; ny: number; step: number } }).fields;
  const cx = int(clamp(east.sub(p.box.x0).div(step).round(), 0, nx - 1)), cy = int(clamp(north.sub(p.box.y0).div(step).round(), 0, ny - 1));
  const cell = textureLoad(f.cells, ivec2(cx, cy)), id = int(cell.r.mul(255).add(cell.g.mul(255 * 256)).round());
  const row = textureLoad(f.table, ivec2(id, int(0)));
  return { isField: id.greaterThan(int(0)), crop: int(row.x), angle: row.y, tint: row.z, stage: row.w };
}

/** How tall each crop stands in late summer, m (wheat, barley, rye, maize, potato, clover, stubble, ploughed). */
const STAND = [0.85, 0.75, 1.1, 2.1, 0.5, 0.3, 0.12, 0];

/** A crop's standing look near the camera (the near ground's stalks, nearGround.ts): its height, m, its rows' spacing,
 * m, and its colour at ripeness `ripe` and `tint` (as the field's crown, fieldLook). */
export function cropStand(crop: THREE.Node<'int'>, ripe: F, tint: F): { height: F; rows: F; color: V } {
  const color = mix(perCropColor(crop, LOOK.map(l => l.green)), perCropColor(crop, LOOK.map(l => l.ripe)), ripe).mul(tint.mul(0.18).add(1));
  return { height: perCrop(crop, STAND), rows: perCrop(crop, LOOK.map(l => l.rows)), color };
}

/** The farm layer at (`east`, `north`) (the area's frame, m), over `soil` and `grass` (the ground's own textures
 * there): its colour, and the tilt of its relief (the ground's slope from rows, tracks and lodging, east and north). */
export function fieldLook(f: FieldTextures, p: PatchFile, east: F, north: F, soil: V, grass: V): { color: V; tilt: V2 } {
  const { crop, angle, tint, stage } = fieldAt(f, p, east, north);
  const at = (de: number, dn: number) => texture(f.edge, vec2(east.add(de).sub(p.box.x0).div(p.box.w), north.add(dn).sub(p.box.y0).div(p.box.h)));
  const here = at(0, 0), edge = here.r.mul(255 * f.edgeUnit), wet = here.g;
  // The edge distance's gradient (its contours run along the edge): the headland's rows run across it.
  const gEdge = vec2(at(1, 0).r.sub(at(-1, 0).r), at(0, 1).r.sub(at(0, -1).r)).mul((255 * f.edgeUnit) / 2);
  const acrossDir = vec2(sin(angle).negate(), cos(angle)), alongDir = vec2(cos(angle), sin(angle));
  const across = east.mul(acrossDir.x).add(north.mul(acrossDir.y)), along = east.mul(alongDir.x).add(north.mul(alongDir.y));
  const isHead = smoothstep(float(HEADLAND), float(HEADLAND - 2), edge);
  const coord = mix(across, edge, isHead), coordDir = mix(acrossDir, gEdge.div(gEdge.length().max(1e-3)), isHead);
  // The rows: a cosine profile across them, its slope for the normal; faded as they shrink below about a pixel.
  const spacing = perCrop(crop, LOOK.map(l => l.rows)), reliefH = perCrop(crop, LOOK.map(l => l.relief));
  const underBlades = smoothstep(float(UNDER_BLADES.full), float(UNDER_BLADES.from), vec2(east, north.negate()).sub(cameraPosition.xz).length());
  const seen = smoothstep(spacing.mul(0.5), spacing.mul(0.2), fwidth(coord)).mul(underBlades);
  const phase = coord.div(spacing).mul(Math.PI * 2), ridge = cos(phase).mul(0.5).add(0.5);
  const slope = sin(phase).negate().mul(reliefH.mul(Math.PI).div(spacing)).mul(seen);
  // The crop's colour: its stage spread by patchy growth at two scales, its tint, greener and darker where wet.
  const patchA = mx_noise_float(vec3(east.div(18), north.div(18), 5)), patchB = mx_noise_float(vec3(east.div(60), north.div(60), 6));
  const ripe = stage.sub(0.5).mul(2).add(patchA.mul(0.25)).add(patchB.mul(0.2)).clamp(0, 1);
  let crown: V = mix(perCropColor(crop, LOOK.map(l => l.green)), perCropColor(crop, LOOK.map(l => l.ripe)), ripe).mul(tint.mul(0.18).add(1));
  crown = mix(crown, crown.mul(vec3(0.7, 0.92, 0.62)), wet.mul(0.85));
  // Grain: streaked along its rows near the camera; lodged patches lie lighter.
  const isGrain = perCrop(crop, LOOK.map(l => l.grain));
  const streak = mx_noise_float(vec3(along.div(1.8), coord.div(0.09), 9)).mul(seen).mul(0.22).mul(isGrain);
  const lodged = smoothstep(float(0.25), float(0.75), mx_noise_float(vec3(east.div(14), north.div(14), 33))).mul(isGrain).mul(ripe).mul(0.6);
  crown = crown.mul(streak.add(1)).mul(lodged.mul(0.22).add(1));
  // The machine's passes: bands a pass wide, lighter and darker by turns as the crop or the soil was laid one way, then
  // the other. What a field shows from a few hundred metres, where its rows (a few pixels apart) are averaged away by
  // the temporal antialiasing; they stay at every height. Softer in the headland, worked round the edge.
  const passW = perCrop(crop, LOOK.map(l => l.pass));
  const lane = fract(coord.div(passW.mul(2))), laneSign = smoothstep(float(0.46), float(0.54), lane).sub(smoothstep(float(0.96), float(1), lane)).mul(2).sub(1);
  // The bands' strength wanders along them (the crop leaning more or less, the light catching it unevenly), so no band
  // is a ruler line.
  const laneVary = mx_noise_float(vec3(along.div(40), coord.div(25), 47)).mul(0.5).add(0.6).clamp(0.15, 1);
  crown = crown.mul(laneSign.mul(0.07).mul(laneVary).mul(isHead.mul(-0.5).add(1)).add(1));
  // Soil between the rows (maize, potatoes, stubble, plough), shaded in its furrows.
  const soilShare = perCrop(crop, LOOK.map(l => l.soil)).mul(ridge.oneMinus().mul(seen).add(float(1).sub(seen).mul(0.5)));
  let color: V = mix(crown, soil.mul(mix(float(0.7), float(1), ridge)), soilShare.clamp(0, 1));
  color = color.mul(select(crop.equal(int(7)), laneSign.mul(0.045).mul(laneVary).add(1), float(1)));
  // Stubble's straw swaths lie lighter than the stubble; clover's mown swaths likewise.
  // Hay and straw lie in narrow windrows (about a metre wide, 6 m apart), not broad waves: a smooth 5 m relief read as
  // smeared streaks at treetop height.
  const isSwathed = select(crop.equal(int(6)).or(crop.equal(int(5))), float(1), float(0));
  const swath = band(coord, 6, float(0.55)).mul(isSwathed);
  color = mix(color, color.mul(1.35), swath.mul(0.65));
  // A windrow stands proud: its profile's slope (a finite difference across it) tilts the ground, lit on one side.
  const swathSlope = band(coord.add(0.15), 6, float(0.55)).sub(band(coord.sub(0.15), 6, float(0.55))).div(0.3).mul(0.35).mul(isSwathed);
  // Gritty detail under the crop: uneven density (darker thin patches over a few metres), soil specks and stones.
  const thin = mx_noise_float(vec3(east.div(3.5), north.div(3.5), 41)).mul(0.5).add(0.5);
  const specks = smoothstep(float(0.55), float(0.75), mx_noise_float(vec3(east.div(0.45), north.div(0.45), 43))).mul(seen.max(0.3));
  color = color.mul(thin.mul(0.22).add(0.86));
  color = mix(color, soil.mul(1.1), specks.mul(0.35).mul(isGrain.add(isSwathed).min(1)));
  // Tramlines: two wheel tracks of wavering width, broken here and there, and one round the headland.
  const wobble = mx_noise_float(vec3(along.div(7), coord.div(30), 13)).mul(0.12).add(0.3);
  const broken = smoothstep(float(-0.55), float(-0.35), mx_noise_float(vec3(along.div(45), coord.div(45), 17)));
  const wheels = band(across.add(TRACK / 2), TRAM, wobble).add(band(across.sub(TRACK / 2), TRAM, wobble)).min(1).mul(isHead.oneMinus()).mul(broken);
  const ring = band(edge.sub(HEADLAND - 4), 1000, wobble).add(band(edge.sub(HEADLAND - 4 - TRACK), 1000, wobble)).min(1);
  const tracks = wheels.add(ring).min(1).mul(perCrop(crop, LOOK.map(l => l.tram)));
  color = mix(color, soil.mul(0.75), tracks.mul(0.75));
  // A grass margin along every edge, darker than the crops; the field's visible outline is its edge distance's smooth
  // 3 m contour.
  const inside = smoothstep(float(2.5), float(3.5), edge);
  color = mix(grass.mul(0.72), color, inside);
  // The relief's tilt: the rows' slope across them, the tracks sunk a little, lodging laid over.
  const tilt = coordDir.mul(slope.add(swathSlope).add(tracks.mul(0.15))).add(vec2(lodged.mul(0.25), lodged.mul(0.1)));
  return { color: vec3(color), tilt: tilt.mul(inside) };
}
