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
import { clamp, dot, float, max, mix, normalWorld, pow, smoothstep, texture, vec3 } from 'three/tsl';
import { SUN } from '../core/sun';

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
  // (sun.ts sunDirection's own, without the look pages' URL tuning: a bearing from north clockwise.)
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

/** The direction toward the sun (three's axes), as sun.ts sunDirection without the look pages' URL tuning. */
function sunToward(): THREE.Vector3 {
  const el = (SUN.el * Math.PI) / 180, az = (SUN.az * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

/**
 * The sky probe worked out in the shader (the same colours as `probeColour`), for the skins' environment: three hands an
 * environment node the direction to look in and the roughness through its context, as it does its prefiltered maps.
 * The roughness widens the horizon's band and loosens the sun's glow, as a prefilter's blur would. A picture of the probe
 * given as the skin's `envMap` was prefiltered by three (PMREM) and sampled by its cube-UV lookup in every aircraft
 * shader: some 1 to 3 s more of the world's warm-up behind the sand table (the lead's start-to-battle, 2026-11-30).
 */
class SkyNode extends THREE.TempNode {
  static get type(): string { return 'SkyNode'; }
  constructor() { super('vec3'); }
  override setup(builder: THREE.NodeBuilder): THREE.Node {
    const ctx = builder.context as { getUV?: (n: THREE.Node, b: THREE.NodeBuilder) => THREE.Node<'vec3'>; getTextureLevel?: (n: THREE.Node) => THREE.Node<'float'> };
    const dir = (ctx.getUV ? ctx.getUV(this, builder) : normalWorld).normalize(), rough = ctx.getTextureLevel ? ctx.getTextureLevel(this) : float(1);
    const blur = rough.mul(rough), y = dir.y, s = sunToward();
    const c = (k: readonly number[]) => vec3(k[0]!, k[1]!, k[2]!);
    const glow = pow(max(dot(dir, vec3(s.x, s.y, s.z)), 0), mix(float(PROBE.glowPower), float(1.5), blur)).mul(clamp(y.add(0.1).mul(4), 0, 1));
    const sky = mix(c(PROBE.horizon), c(PROBE.zenith), max(y, 0).sqrt()).add(c(PROBE.glow).mul(glow));
    const below = mix(c(PROBE.haze), c(PROBE.ground), clamp(y.negate().div(mix(float(PROBE.band), float(0.6), blur)), 0, 1));
    const edge = mix(float(0.01), float(0.45), blur);
    return mix(below, sky, smoothstep(edge.negate(), edge, y));
  }
}

/** The skins' one sky (an environment node: SkyNode). */
let sky: SkyNode | null = null;

/** `src` (a packed aircraft's material: its albedo, normal and ORM maps) as painted metal under the day's sky (SkyNode). */
export function aircraftSkin(src: THREE.MeshStandardMaterial): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial({ map: src.map, normalMap: src.normalMap, aoMap: src.aoMap, envMapIntensity: SKIN.env });
  material.envNode = sky ??= new SkyNode();
  material.name = src.name;
  const orm = src.roughnessMap ?? src.metalnessMap;
  if (orm) {
    const t = texture(orm);
    material.roughnessNode = t.g.mul(SKIN.smooth).max(SKIN.leastRough);
    material.metalnessNode = t.b.max(SKIN.metal);
  } else {
    material.roughness = 0.5;
    material.metalness = SKIN.metal;
  }
  return material;
}

/** A blended material of a model (the F-16's glass canopy, `f16_glass`) given the sky probe, kept otherwise as the model
 * has it: its smooth surface then shows the sky's reflection, bright at grazing angles, so it reads as glass. */
export function glassUnderSky(glass: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  glass.envMap = skyProbe();
  glass.envMapIntensity = SKIN.glass;
  return glass;
}
