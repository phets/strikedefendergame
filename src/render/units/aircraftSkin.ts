/**
 * The aircraft's skin under the day's light, in the strike video game (the owner, 2026-11-30: the graphics "AT LEAST AS
 * GOOD as Wargame AirLand Battle"; his choice: "fix the light, then roll out the other models"). Next to Wargame's, our
 * aircraft read flat: pale, with no shine, and nearly black from below. Wargame's painted metal shows the sky in it, a
 * soft sheen, a sky-and-ground fill under the wings and shade in its recesses. Here:
 *
 * - **The sky probe** (`skyProbe`): a small picture of the day's sky and ground all round (an equirectangular gradient,
 *   made here, no file): the zenith's blue, the pale horizon of the haze, a warm glow on the sun's side, and the sunlit
 *   meadows' warm bounce below. three prefilters it (PMREM) the first time a skin is drawn, so each pixel finds the sky
 *   reflected in it (sharper on smooth paint, blurred on rough) with its fresnel, and the sky and the ground's fill from
 *   its normal. Only the aircraft read it (the material's own `envMap`, not the scene's environment), so the ground,
 *   the houses and the trees are as they were.
 * - **Painted metal** (`SKIN`): the model's roughness (its ORM's green) a little smoother, and a little metal everywhere
 *   (its blue, where the model has some, kept when higher): the sheen and a sky-tinted shine on the grey.
 * - **The recesses:** the model's baked occlusion (its ORM's red) darkens the sky's fill and reflections there.
 *
 * Every rung draws it (one material per model: no pipeline changes between rungs); the aircraft are a few thousand
 * pixels of the screen, so its two extra lookups cost little (docs/roles/rendering.md).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { SUN } from '../look/daylight';

/** Painted metal: the model's roughness times `smooth` (never under `leastRough`), its metalness at least `metal`; the
 * sky probe's strength on it (`env`) and on a glass canopy (`glass`). */
export const SKIN = { smooth: 0.68, leastRough: 0.28, metal: 0.5, env: 0.85, glass: 1.3 } as const;

/** The sky probe's colours (linear, the light's units): the zenith, the horizon's haze over the ground's (a band
 * `band` high, of the sine of the height), the ground below (the sunlit meadows' bounce), and the sun side's glow
 * (`glowPower`: how tight round the sun). */
export const PROBE = {
  zenith: [0.2, 0.34, 0.72], horizon: [0.66, 0.75, 0.88], haze: [0.6, 0.62, 0.58], ground: [0.3, 0.27, 0.17],
  glow: [0.9, 0.75, 0.5], glowPower: 6, band: 0.08,
} as const;
/** The probe's size, px (a gradient: small is enough; the prefilter's mips go from it). */
const PROBE_PX = { w: 128, h: 64 } as const;

let probe: THREE.DataTexture | null = null;

/** The colour seen in direction (`x`, `y`, `z`) (three's axes, unit length; `sun` the direction to the sun), into
 * `out`. */
export function probeColour(x: number, y: number, z: number, sun: THREE.Vector3, out: number[]): number[] {
  const mixed = (a: readonly number[], b: readonly number[], t: number, k: number) => a[k]! + (b[k]! - a[k]!) * t;
  const glow = Math.max(0, x * sun.x + y * sun.y + z * sun.z) ** PROBE.glowPower;
  for (let k = 0; k < 3; k++) {
    // (Above: the haze's horizon to the zenith, by the sine of the height, square-rooted so the blue comes in early;
    // below: the haze to the ground across a narrow band, then the ground.)
    const sky = mixed(PROBE.horizon, PROBE.zenith, Math.sqrt(Math.max(0, y)), k) + PROBE.glow[k]! * glow * Math.max(0, Math.min(1, (y + 0.1) * 4));
    const below = mixed(PROBE.haze, PROBE.ground, Math.min(1, -y / PROBE.band), k);
    out[k] = y >= 0 ? sky : below;
  }
  return out;
}

/** The sky probe (made once): an equirectangular picture of the day's sky and ground, half floats. */
export function skyProbe(): THREE.DataTexture {
  if (probe) return probe;
  const { w, h } = PROBE_PX, data = new Uint16Array(w * h * 4), c = [0, 0, 0];
  const el = (SUN.el * Math.PI) / 180, az = (SUN.az * Math.PI) / 180;
  // (daylight.ts sunDirection's own, without the look pages' URL tuning: a bearing from north clockwise.)
  const sun = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  for (let j = 0; j < h; j++) {
    // (three's equirectangular mapping: v = asin(y) / π + ½, u = atan2(z, x) / 2π + ½; row 0 is v = 0, straight down.)
    const y = Math.sin(((j + 0.5) / h - 0.5) * Math.PI), r = Math.sqrt(1 - y * y);
    for (let i = 0; i < w; i++) {
      const phi = ((i + 0.5) / w - 0.5) * 2 * Math.PI;
      probeColour(Math.cos(phi) * r, y, Math.sin(phi) * r, sun, c);
      for (let k = 0; k < 3; k++) data[(j * w + i) * 4 + k] = THREE.DataUtils.toHalfFloat(c[k]!);
      data[(j * w + i) * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  }
  probe = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  probe.mapping = THREE.EquirectangularReflectionMapping;
  probe.colorSpace = THREE.LinearSRGBColorSpace;
  probe.magFilter = probe.minFilter = THREE.LinearFilter;
  probe.needsUpdate = true;
  return probe;
}

/** `src` (a packed aircraft's material: its albedo, normal and ORM maps) as painted metal under the day's sky probe. */
export function aircraftSkin(src: THREE.MeshStandardMaterial): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ map: src.map, normalMap: src.normalMap, aoMap: src.aoMap, envMap: skyProbe(), envMapIntensity: SKIN.env });
  mat.name = src.name;
  const orm = src.roughnessMap ?? src.metalnessMap;
  if (orm) {
    const t = texture(orm);
    mat.roughnessNode = t.g.mul(SKIN.smooth).max(SKIN.leastRough);
    mat.metalnessNode = t.b.max(SKIN.metal);
  } else {
    mat.roughness = 0.5;
    mat.metalness = SKIN.metal;
  }
  return mat;
}

/** A blended material of a model (the F-16's glass canopy, `f16_glass`) given the sky probe, kept otherwise as the model
 * has it: its smooth surface then shows the sky's reflection, bright at grazing angles, so it reads as glass. */
export function glassUnderSky(glass: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  glass.envMap = skyProbe();
  glass.envMapIntensity = SKIN.glass;
  return glass;
}
