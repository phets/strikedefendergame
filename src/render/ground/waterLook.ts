/**
 * The water's look study (a video game; the owner, 2026-11-30: "Look at the water effects in these screenshots. We must
 * achieve this quality level", Wargame AirLand Battle's sea and bay): four rival water surfaces behind a development
 * switch, `?water=1..4` (0, or the built game: today's water, hardEdges.ts), for the owner to pick one before it is
 * built for good. Each is drawn by the ground's own materials (patchGround.ts on the patch, farGround.ts beyond), so it
 * costs no draw of its own:
 *
 * 1. **Painted**: the sand table's paint, deepening toward the middle in three painted steps, a white painted line along
 *    the shore, a paler sheen at a grazing view, a few sun dabs. Matte.
 * 2. **Open water**: the deep water's own dark colour, shallower and greener near the shore; the sky mirrored by the
 *    Fresnel term on waves at two scales (a swell and the wind's ripples, sums of sines); the sun's glint
 *    and its broad sheen; foam lapping along the shore.
 * 3. **Open water + reflections**: 2, and what stands on the banks (houses, trees, units) mirrored in it by screen-space
 *    reflections (daylight.ts: three's SSRNode over a water mask the ground writes; the full chain's rungs only).
 * 4. **Resin**: a model-maker's gloss resin poured over a painted bed: the bed's painted depth, a mirror finish with
 *    fine ripples only, the sun's sharp glint, no foam.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, cameraPosition, cos, dot, float, fwidth, max, mix, mx_noise_float, normalize, positionWorld, reflect, smoothstep, time, vec2, vec3 } from 'three/tsl';
import { sunDirection } from '../look/daylight';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V = THREE.Node<'vec3'>;

/** The study's looks: 0 today's, 1 painted, 2 open water, 3 open water with reflections, 4 resin. */
export type WaterLookId = 0 | 1 | 2 | 3 | 4;

/** The look `?water=` asks for (0 to 4), 0 when out of range. */
export function waterLookOf(search: string): WaterLookId {
  const n = Number(new URLSearchParams(search).get('water'));
  return (Number.isInteger(n) && n >= 1 && n <= 4 ? n : 0) as WaterLookId;
}

/** The look drawn: development pages only (the built game keeps today's water). */
export const WATER_LOOK: WaterLookId = import.meta.env?.DEV ? waterLookOf(globalThis.location?.search ?? '') : 0;

/** What a look gives the ground where the water is: its lit colour (the water's body, foam), its own light (the sky
 * and the sun mirrored), its roughness, and its waves' slope (east, north) for the ground's normal. */
export interface WaterSurface { color: V; light: V; rough: F; slope: V2 }

/** The waves: their wavelength, m, steepest slope, and heading (rad from east), at the open water's two scales (a
 * swell and the wind's ripples). Each runs at deep water's speed (ω = √(g k)). */
export const WAVES: readonly { length: number; slope: number; heading: number }[] = [
  { length: 33, slope: 0.035, heading: 0.35 }, { length: 21, slope: 0.045, heading: 1.25 }, { length: 13.7, slope: 0.06, heading: -0.4 },
  { length: 8.3, slope: 0.08, heading: 0.75 }, { length: 5.1, slope: 0.09, heading: -0.05 }, { length: 3.3, slope: 0.1, heading: 1.6 },
  { length: 2.05, slope: 0.1, heading: 0.45 }, { length: 1.3, slope: 0.1, heading: -0.7 }, { length: 0.83, slope: 0.07, heading: 1.05 },
]

/** The waves' slope (east, north) at (`east`, `north`), `scale` times as steep: a sum of sines (no texture: the
 * ground's material already samples 16, the per-stage limit), each fading out as its wavelength nears four of the
 * pixel's metres (no shimmer far off), with `shortest` m the shortest wave kept. */
function wavesAt(east: F, north: F, scale: number, shortest = 0): V2 {
  const pixel = fwidth(east).add(fwidth(north)).max(1e-4);
  let slope: V2 = vec2(0, 0);
  WAVES.forEach((w, n) => {
    if (w.length < shortest) return;
    const k = (2 * Math.PI) / w.length, omega = Math.sqrt(9.81 * k), dx = Math.cos(w.heading), dy = Math.sin(w.heading);
    const phase = east.mul(dx * k).add(north.mul(dy * k)).sub(time.mul(omega)).add(n * 2.39);
    const fade = float(1).sub(pixel.mul(4 / w.length)).clamp(0, 1);
    // (Each wave comes in groups: its height swells and fades over some ten of its lengths, so no stripes run across.)
    const group = mx_noise_float(vec3(east.div(w.length * 9), north.div(w.length * 9), n * 7.1)).mul(0.9).add(0.75).clamp(0.15, 1.6);
    slope = slope.add(vec2(dx, dy).mul(cos(phase).mul(fade).mul(group).mul(w.slope * scale)));
  });
  return slope;
}

/** sRGB 0–255 to a linear colour node. */
const srgb = (r: number, g: number, b: number): V => vec3((r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2);

/** The sky mirrored in direction `r` (three's axes): the horizon's pale haze to the zenith's blue (the day's sky,
 * daylight.ts), `bright` times; and the sun's glint, a sharp core and a broad sheen. */
function skyIn(r: V, bright: number, glint: number, sheen: number): V {
  const sun = sunDirection(), up = r.y.max(0);
  const sky = mix(srgb(196, 214, 232), srgb(64, 112, 190), up.pow(0.45)).mul(bright);
  const toSun = max(dot(r, vec3(sun.x, sun.y, sun.z)), float(0));
  return sky.add(vec3(1, 0.95, 0.85).mul(toSun.pow(900).mul(glint).add(toSun.pow(40).mul(sheen))));
}

/** The water's surface by the look drawn, at (`east`, `north`), `edge` m from its shore (negative in the water; the
 * open sea far beyond the patch gives a large one; the patch's water areas reach only −12.8 m, so the water is deepest
 * from 12 m out). Null for today's look (hardEdges.ts keeps its own). */
export function waterSurface(east: F, north: F, edge: F, look: WaterLookId = WATER_LOOK): WaterSurface | null {
  if (look === 0) return null;
  const view = normalize(cameraPosition.sub(positionWorld)), depth = smoothstep(float(0), float(-12), edge);
  if (look === 1) return paintedWater(east, north, edge, depth, view);
  const isResin = look === 4;
  const slope = isResin ? wavesAt(east, north, 0.35, 0) : wavesAt(east, north, 1);
  // (Three's axes: x east, y up, z south; the slope rises east and north.)
  const n = normalize(vec3(slope.x.negate(), float(1), slope.y));
  const cos = max(dot(n, view), float(0)), r = reflect(view.negate(), n);
  const f0 = isResin ? 0.05 : 0.02, fresnel = float(1).sub(cos).pow(5).mul(1 - f0).add(f0);
  if (isResin) {
    // The painted bed under the resin: pale at the shore, a deep blue-green in the middle.
    const bed = mix(srgb(120, 150, 140), srgb(34, 66, 88), depth);
    return { color: bed.mul(float(1).sub(fresnel)), light: skyIn(r, 1.5, 40, 0.35).mul(fresnel), rough: float(0.85), slope };
  }
  // The water's body: a deep navy, shallower toward a dark green near the shore; the shallows lighter where the waves
  // face the sun.
  const body = mix(vec3(0.026, 0.06, 0.052), vec3(0.006, 0.026, 0.072), depth);
  // Foam lapping along the shore: a band that comes and goes with the waves, broken by noise.
  const lap = mx_noise_float(vec3(east.div(2.5), north.div(2.5), time.mul(0.35))).mul(0.7);
  const foam = smoothstep(float(-1.6), float(-0.2), edge.add(lap)).mul(smoothstep(float(-0.2), float(0.5), mx_noise_float(vec3(east.div(0.9), north.div(0.9), time.mul(0.5))).add(0.3)));
  const color = mix(body.mul(float(1).sub(fresnel)), vec3(0.62, 0.64, 0.62), foam.mul(0.85));
  return { color, light: skyIn(r, 1.05, 26, 0.25).mul(fresnel).mul(float(1).sub(foam)), rough: float(0.85), slope };
}

/** Look 1, the painted water (the module comment): no waves, the paint's steps and strokes. */
function paintedWater(east: F, north: F, edge: F, depth: F, view: V): WaterSurface {
  // The paint deepening in three steps toward the middle, its bands wandering a little.
  const wander = mx_noise_float(vec3(east.div(18), north.div(18), 4)).mul(0.12);
  const step = depth.add(wander).mul(3).floor().div(2).clamp(0, 1);
  const paint = mix(srgb(150, 190, 206), srgb(62, 108, 160), step);
  // A little more sky at a grazing view.
  const sheen = float(1).sub(abs(view.y)).pow(3).mul(0.4);
  // A few sun dabs: small painted flecks where the noise peaks, twinkling slowly.
  const dab = smoothstep(float(0.62), float(0.66), mx_noise_float(vec3(east.div(1.6), north.div(1.6), time.mul(0.25))));
  // The painted white line along the shore, a metre wide, its edge broken.
  const line = smoothstep(float(-1.4), float(-0.9), edge.add(mx_noise_float(vec3(east.div(3), north.div(3), 2)).mul(0.4)));
  const color = mix(mix(paint, srgb(222, 236, 240), sheen), srgb(244, 244, 236), line);
  return { color, light: vec3(1, 0.97, 0.9).mul(dab.mul(0.5)).mul(float(1).sub(line)), rough: float(0.9), slope: vec2(0, 0) };
}

/** The ground materials that hold water and how much of each pixel is water (the reflections' mask, daylight.ts). */
export const waterMaskOf = new WeakMap<THREE.Material, F>();
