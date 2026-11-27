/**
 * The world's build shown on the sand table (a video game; the lead's ask of 2026-11-27, after the owner's laptop
 * showed only a blinking Start for minutes): while the picked mission's world is built behind the table, the world's
 * own colours (the area's baked look, the far tables' paint) are swept across the relief's pastel paint from the west,
 * as far as the build has got; the brushed front still wet (darker, glossier) and never quite still, so the wait never
 * reads as stuck. All swept: the world is laid in where its picture already lies.
 *
 * Pure picture: the screen (tableScreen.ts) says how far the build is, a share 0 to 1.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { color, float, mix, mx_noise_float, smoothstep, texture, uniform, uv, vec2 } from 'three/tsl';
import { bakedLook, bakedUv, markTop, type Relief } from './relief';

/** The sweep's look: the bake toned down as on the far tables (`paint`); the brushed front's width and wobble (in the
 * relief's width), the wet band behind it (`wet` wide, `dark` its darkening, `gloss` its roughness), and how fast the
 * shown share follows the build's (`follow`, per s) and the wet front's drift (`drift`, per s). */
export const SWEEP = { paint: 0.72, front: 0.05, wobble: 0.07, wet: 0.06, dark: 0.35, gloss: 0.4, follow: 1.5, drift: 0.12, primed: 0.4 } as const;
/** The primer the unswept relief shows through its pastel paint (`primed` of it): the colour arriving reads as such. */
const PRIMER = 0xdcd5c6;

/** The sweep on one relief: `set` puts the shown share toward the build's `share` (0 to 1) at time `t`, s. */
export interface BuildSweep { set(share: number, t: number): void; shown(): number }

/** Relief `relief` (of area `area`) repainted to show a build's sweep, its pastel map under the area's baked look; null
 * where the area has no bake (its paint left as it is). */
export async function sweepOn(relief: Relief, area: string, ktx2: { loadAsync(url: string): Promise<THREE.Texture> }): Promise<BuildSweep | null> {
  const baked = await bakedLook(area, ktx2), old = relief.mesh.material as THREE.MeshStandardMaterial;
  if (!baked || !old.map) return null;
  const edge = uniform(-SWEEP.front, 'float'), drift = uniform(0, 'float');
  const u = bakedUv(baked, relief.cut), world = texture(baked.map, uv().mul(vec2(...u.scale)).add(vec2(...u.offset))).rgb.mul(SWEEP.paint);
  // (West to east with a little of the north in it, along a brushed, slowly drifting front: never a ruled line.)
  const at = uv().x.mul(0.85).add(uv().y.mul(0.15)).add(mx_noise_float(uv().mul(vec2(14, 7)).add(vec2(drift, drift.mul(0.4)))).mul(SWEEP.wobble));
  const painted = smoothstep(at.sub(SWEEP.front), at, edge), behind = edge.sub(at);
  // The wet band: just behind the front, fading over `wet`.
  const wet = smoothstep(float(0), float(SWEEP.front), behind).mul(float(1).sub(smoothstep(float(SWEEP.front), float(SWEEP.front + SWEEP.wet), behind)));
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: old.roughness, metalness: 0 });
  mat.colorNode = mix(mix(texture(old.map).rgb, color(PRIMER), SWEEP.primed), world.mul(float(1).sub(wet.mul(SWEEP.dark))), painted);
  mat.roughnessNode = mix(float(old.roughness), float(SWEEP.gloss), wet);
  markTop(mat);
  relief.mesh.material = mat;
  old.dispose();
  let shown = 0, lastAt = NaN;
  // (0: nothing swept, the front off the west edge; 1: the front and its wet band past the far corner.)
  const from = -SWEEP.front - SWEEP.wobble, to1 = 1 + SWEEP.wobble + SWEEP.front + SWEEP.wet + 0.01;
  return {
    set(share, t) {
      const dt = Number.isNaN(lastAt) ? 1 : Math.min(0.25, Math.max(0, t - lastAt));
      lastAt = t;
      const to = Math.min(1, Math.max(0, share));
      // (Eased toward the build's share both ways: a build's steps glide, another mission's world comes back down.)
      shown += (to - shown) * Math.min(1, SWEEP.follow * dt);
      if (Math.abs(to - shown) < 1e-3) shown = to;
      edge.value = from + (to1 - from) * shown;
      // (The wet front's drift stops once all is swept.)
      if (shown < 1) drift.value += SWEEP.drift * dt;
    },
    shown: () => shown,
  };
}
