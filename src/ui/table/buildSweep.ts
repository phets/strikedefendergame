/**
 * A table's paint, and the world's build shown on it (a video game; the lead's calls of 2026-11-27, after the owner's
 * laptop showed only a blinking Start for minutes and the room's tables jumped as one was focused).
 *
 * - **At rest**, every chapter's model wears its area's baked look (the Architect's bake, the battle's own paint), toned
 *   as the room's lamps light it; an area with no bake keeps the relief's painted map.
 * - **After Start**, while the world is still being built, a front of fresh wet varnish sweeps across it from the west
 *   as far as the build has got: the front a bright band catching the lamp, the varnished ground behind it a little
 *   richer and glossier than the dry paint ahead; never quite still, so the wait never reads as stuck.
 *
 * Pure picture: the screen (tableScreen.ts) says how far the build is, a share 0 to 1.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, mix, mx_noise_float, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { bakedLook, bakedUv, markTop, type Relief } from './relief';

/** The paint and the varnish: the bake toned down for the lamps (`paint`, as the far tables had it); the front's width
 * and wobble (in the relief's width); the bright band's width and its light (`shine`), the varnish's gloss (`gloss`, its
 * roughness; the dry paint's `dry`), its richness (`rich`: contrast and colour up); how fast the shown share follows the
 * build's (`follow`, per s) and the front's drift (`drift`, per s). */
export const SWEEP = { paint: 0.72, front: 0.03, wobble: 0.05, band: 0.035, shine: 1.8, gloss: 0.3, dry: 0.85, rich: 0.35, follow: 1.5, drift: 0.12 } as const;

/** A table's paint: `set` puts the shown share of the varnish toward `share` (0 to 1) at time `t`, s; `clear` takes it
 * off at once (a new wait). */
export interface BuildSweep { set(share: number, t: number): void; clear(): void; shown(): number }

/** Relief `relief` (of area `area`) painted with its area's bake and ready for the varnish's sweep (its painted map where
 * the area has no bake). */
export async function createBuildSweep(relief: Relief, area: string, ktx2: { loadAsync(url: string): Promise<THREE.Texture> }): Promise<BuildSweep> {
  const baked = await bakedLook(area, ktx2), old = relief.mesh.material as THREE.MeshStandardMaterial;
  const edge = uniform(-1, 'float'), drift = uniform(0, 'float');
  const bakedPaint = baked ? (() => { const u = bakedUv(baked, relief.cut); return texture(baked.map, uv().mul(vec2(...u.scale)).add(vec2(...u.offset))).rgb.mul(baked.paint); })() : null;
  const paint = bakedPaint ?? texture(old.map!).rgb;
  // (West to east with a little of the north in it, along a slowly drifting, uneven front: never a ruled line.)
  const at = uv().x.mul(0.85).add(uv().y.mul(0.15)).add(mx_noise_float(uv().mul(vec2(14, 7)).add(vec2(drift, drift.mul(0.4)))).mul(SWEEP.wobble));
  const done = smoothstep(at.sub(SWEEP.front), at, edge), behind = edge.sub(at);
  // The band at the front: brightest just behind it, gone over `band`.
  const band = smoothstep(float(0), float(SWEEP.front), behind).mul(float(1).sub(smoothstep(float(SWEEP.front), float(SWEEP.front + SWEEP.band), behind)));
  // Varnished: the paint's contrast and colour lifted round its own grey.
  // (A bake lit as the day is the world's own tone already: its varnish only a gloss, its colour as the world laid in.)
  const grey = paint.dot(vec3(0.3, 0.59, 0.11)), rich = baked?.isLit ? paint : mix(vec3(grey, grey, grey), paint, 1 + SWEEP.rich).mul(1 + SWEEP.rich * 0.4).max(0);
  const material = new THREE.MeshStandardNodeMaterial({ roughness: SWEEP.dry, metalness: 0 });
  material.colorNode = mix(paint, rich, done);
  material.roughnessNode = mix(float(SWEEP.dry), float(SWEEP.gloss), done).sub(band.mul(SWEEP.gloss - 0.08));
  // (The wet edge catching the lamp: a warm sheen on the band.)
  material.emissiveNode = vec3(1, 0.9, 0.72).mul(band.mul(SWEEP.shine));
  // (Marked as the relief's top: the world is laid in wherever the room sees it, relief.ts RELIEF_MARK.)
  markTop(material);
  relief.mesh.material = material;
  if (baked) old.map?.dispose();
  old.dispose();
  let shown = 0, lastAt = NaN;
  // (0: nothing varnished, the front off the west edge; 1: the front and its band past the far corner.)
  const from = -SWEEP.front - SWEEP.wobble, to1 = 1 + SWEEP.wobble + SWEEP.front + SWEEP.band + 0.01;
  const put = () => { edge.value = shown <= 0 ? -1 : from + (to1 - from) * shown; };
  put();
  return {
    set(share, t) {
      const dt = Number.isNaN(lastAt) ? 0 : Math.min(0.25, Math.max(0, t - lastAt));
      lastAt = t;
      const to = Math.min(1, Math.max(0, share));
      // (Eased toward the build's share both ways: a build's steps glide.)
      shown += (to - shown) * Math.min(1, SWEEP.follow * dt);
      if (Math.abs(to - shown) < 1e-3) shown = to;
      put();
      if (shown > 0 && shown < 1) drift.value += SWEEP.drift * dt;
    },
    clear() { shown = 0; put(); },
    shown: () => shown,
  };
}
