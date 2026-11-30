/**
 * The water: open water with reflections (a video game; the owner, 2026-11-30: water "at least as good as Wargame
 * AirLand Battle", and his pick of the study's third rival, #315). Drawn by the ground's own materials (patchGround.ts
 * through hardEdges.ts on the patch, farGround.ts beyond), so it costs no draw of its own:
 *
 * - the deep water's own dark navy, a dark green in the shallows near the shore;
 * - the sky mirrored by the Fresnel term (Schlick) on waves at two scales, a swell and the wind's ripples (sums of sines
 *   at deep water's speed, in groups, each fading out as it nears four pixels);
 * - the sun's glint and its broad sheen; foam lapping along the shore;
 * - what stands on the banks mirrored in it by screen-space reflections over the mask the ground writes (`waterMaskOf`;
 *   daylight.ts, the full chain's rungs only).
 *
 * The plain rungs (the laptop's, `liteGround`) draw it lighter: `waterDetail` 0 keeps the four longest waves without
 * their groups, and the plain chain has no reflections; the plain ground's bake (lookScene.ts) takes the sky as seen
 * from the battle's tilt into its colour (`bakedSky`).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { cameraPosition, cos, dot, float, Fn, fwidth, If, max, mix, mx_noise_float, normalize, positionWorld, reflect, smoothstep, time, uniform, vec2, vec3 } from 'three/tsl';
import { sunDirection } from '../look/daylight';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V = THREE.Node<'vec3'>;

/** What the water gives the ground where it is: its lit colour (the water's body, foam), its own light (the sky and the
 * sun mirrored), its roughness, and its waves' slope (east, north) for the ground's normal. */
export interface WaterSurface { color: V; light: V; rough: F; slope: V2 }

/** The waves: their wavelength, m, steepest slope, and heading (rad from east), the swell first. Each runs at deep
 * water's speed (ω = √(g k)). */
export const WAVES: readonly { length: number; slope: number; heading: number }[] = [
  { length: 33, slope: 0.035, heading: 0.35 }, { length: 21, slope: 0.045, heading: 1.25 }, { length: 13.7, slope: 0.06, heading: -0.4 },
  { length: 8.3, slope: 0.08, heading: 0.75 }, { length: 5.1, slope: 0.09, heading: -0.05 }, { length: 3.3, slope: 0.1, heading: 1.6 },
  { length: 2.05, slope: 0.1, heading: 0.45 }, { length: 1.3, slope: 0.1, heading: -0.7 }, { length: 0.83, slope: 0.07, heading: 1.05 },
];

/** How many of WAVES the plain rungs keep (the longest), without their groups. */
export const PLAIN_WAVES = 4;

/** The water's detail: 1 on the full rungs (every wave, in groups), 0 on the plain ones (lookScene.ts setGroundLite). One
 * shader for both: a uniform branch, so a rung's change builds nothing. */
export const waterDetail = uniform(1);

/** The waves' slope (east, north) at (`east`, `north`): WAVES summed by `waterDetail` (the module comment). No texture:
 * the patch ground's material already samples 16, the per-stage limit. */
function wavesAt(east: F, north: F): V2 {
  // (The pixel's size in metres out of the branch: a derivative wants every pixel of its quad on the same path.)
  const pixel = fwidth(east).add(fwidth(north)).max(1e-4);
  const sum = (count: number, inGroups: boolean): V2 => {
    let slope: V2 = vec2(0, 0);
    WAVES.slice(0, count).forEach((w, n) => {
      const k = (2 * Math.PI) / w.length, omega = Math.sqrt(9.81 * k), dx = Math.cos(w.heading), dy = Math.sin(w.heading);
      const phase = east.mul(dx * k).add(north.mul(dy * k)).sub(time.mul(omega)).add(n * 2.39);
      const fade = float(1).sub(pixel.mul(4 / w.length)).clamp(0, 1);
      // (Each wave comes in groups: its height swells and fades over some ten of its lengths, so no stripes run across.)
      const group = inGroups ? mx_noise_float(vec3(east.div(w.length * 9), north.div(w.length * 9), n * 7.1)).mul(0.9).add(0.75).clamp(0.15, 1.6) : float(1);
      slope = slope.add(vec2(dx, dy).mul(cos(phase).mul(fade).mul(group).mul(w.slope)));
    });
    return slope;
  };
  return Fn(() => {
    const slope = vec2(0, 0).toVar();
    If(waterDetail.greaterThan(0.5), () => { slope.assign(sum(WAVES.length, true)); }).Else(() => { slope.assign(sum(PLAIN_WAVES, false)); });
    return slope;
  })() as unknown as V2;
}

/** sRGB 0–255 to a linear colour node. */
const srgb = (r: number, g: number, b: number): V => vec3((r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2);

/** The sky mirrored in direction `r` (three's axes): the horizon's pale haze to the zenith's blue (the day's sky,
 * daylight.ts); and the sun's glint, a sharp core and a broad sheen. */
function skyIn(r: V): V {
  const sun = sunDirection(), up = r.y.max(0);
  const sky = mix(srgb(196, 214, 232), srgb(64, 112, 190), up.pow(0.45)).mul(1.05);
  const toSun = max(dot(r, vec3(sun.x, sun.y, sun.z)), float(0));
  return sky.add(vec3(1, 0.95, 0.85).mul(toSun.pow(900).mul(26).add(toSun.pow(40).mul(0.25))));
}

/** The sky in the plain ground's bake (lookScene.ts): what the battle's tilt (about 45 degrees) sees mirrored, as a
 * colour the plain material lights again (a share of it). */
export const BAKED_SKY: readonly [number, number, number] = [0.3, 0.42, 0.66].map(v => v * 0.05) as unknown as [number, number, number];

/** The water at (`east`, `north`), `edge` m from its shore (negative in the water; the open sea beyond the patch gives a
 * large one; the patch's water areas reach only −12.8 m, so the water is deepest from 12 m out). */
export function waterSurface(east: F, north: F, edge: F): WaterSurface {
  const view = normalize(cameraPosition.sub(positionWorld)), depth = smoothstep(float(0), float(-12), edge);
  const slope = wavesAt(east, north);
  // (Three's axes: x east, y up, z south; the slope rises east and north.)
  const n = normalize(vec3(slope.x.negate(), float(1), slope.y));
  const facing = max(dot(n, view), float(0)), r = reflect(view.negate(), n);
  const fresnel = float(1).sub(facing).pow(5).mul(0.98).add(0.02);
  // The water's body: a deep navy, a dark green toward the shore.
  const body = mix(vec3(0.026, 0.06, 0.052), vec3(0.006, 0.026, 0.072), depth);
  // Foam lapping along the shore: a band that comes and goes with the waves, broken by noise.
  const lap = mx_noise_float(vec3(east.div(2.5), north.div(2.5), time.mul(0.35))).mul(0.7);
  const foam = smoothstep(float(-1.6), float(-0.2), edge.add(lap)).mul(smoothstep(float(-0.2), float(0.5), mx_noise_float(vec3(east.div(0.9), north.div(0.9), time.mul(0.5))).add(0.3)));
  // (The plain rungs' bake keeps a sky of its own in the colour: `waterDetail` is 0 while it is drawn.)
  const baked = vec3(...BAKED_SKY).mul(float(1).sub(waterDetail));
  const color = mix(body.mul(float(1).sub(fresnel)).add(baked), vec3(0.62, 0.64, 0.62), foam.mul(0.85));
  return { color, light: skyIn(r).mul(fresnel).mul(float(1).sub(foam)), rough: float(0.85), slope };
}

/** The ground materials that hold water and how much of each pixel is water (the reflections' mask, daylight.ts). */
export const waterMaskOf = new WeakMap<THREE.Material, F>();
