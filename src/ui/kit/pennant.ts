/**
 * The objective as a scale-model flag (the table-kit mock-up `?flaglook=pennant`, in the strike video game; the
 * owner's list of 2026-12-10, "Scale-Model Flags"): in place of the flag tag floating over the post (the console's
 * reticle, src/ui/positionMarks.ts), a cloth pennant on a steel wire stuck into the ground beside the post, stirring
 * in the wind, and a chalk ring round the wire's foot (drawn by the marks: `chalkRing`). The pennant's colour is the
 * position's (calm, pressed, lost); it slides down the wire as the hold drains, as the post's own flag does its mast.
 *
 * It keeps a least size on the screen (WIRE.px over the metres a px at its foot).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, mix, positionLocal, sin, step, time, uniform, uv, vec3 } from 'three/tsl';
import type { MarkLayer, Pt } from '../../render/marks/markLayer';
import { KIT, kept, toThree } from './kitParts';
import { WIND } from '../../render/units/smokeTuning';

/** The way the wind blows the cloth (the post's own flag's: commandPost.ts). */
const DOWNWIND = Math.atan2(WIND[1], WIND[0]);

/** The wire: its height, m and px on the screen; its radius as a share of its height; the pennant's length and drop as
 * shares of the height. */
const WIRE = { heightM: 26, px: 74, radius: 0.012, cloth: 0.56, drop: 0.36 } as const;
/** Where the wire stands: on the road nearest the post's middle at least `fromM` and at most `toM` m from it (clear of
 * the mast and the roofs, so the chalk ring is seen), else `fallback` (m east, m north) off it. */
const FOOT = { fromM: 28, toM: 110, fallback: [-22, -26] } as const;

/** The wire's foot the frame's pennant stands on (the chalk ring's middle: positionMarks.ts), or null. */
export const PENNANT_AT: { foot: Pt | null } = { foot: null };

/** The wire's foot for a post at `at` among `roads` (each a line of [x, y], m). */
export function footOf(at: Pt, roads: readonly { pts: readonly (readonly [number, number])[] }[]): Pt {
  let best: Pt | null = null, bestD = Infinity;
  for (const r of roads) for (let k = 1; k < r.pts.length; k++) {
    const [ax, ay] = r.pts[k - 1]!, [bx, by] = r.pts[k]!, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 6));
    for (let j = 0; j <= n; j++) { const x = ax + ((bx - ax) * j) / n, y = ay + ((by - ay) * j) / n, d = Math.hypot(x - at.x, y - at.y); if (d >= FOOT.fromM && d <= FOOT.toM && d < bestD) { bestD = d; best = { x, y }; } }
  }
  return best ?? { x: at.x + FOOT.fallback[0], y: at.y + FOOT.fallback[1] };
}

/** The pennant in `props`; `draw(foot, rgb, hold, mpp)` each frame (`foot` where its wire stands, m; `rgb` "r,g,b"; `hold` 0
 * to 1; `mpp` the metres a px there; null: none). */
export function createPennant(props: THREE.Group, heightAt: (x: number, y: number) => number) {
  const root = new THREE.Group(); root.name = 'kit: pennant'; props.add(root);
  const wire = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0), KIT.steel()), knob = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), KIT.brass());
  // The cloth: a long triangle from the wire, flying along local x, its waves in the shader.
  const shape = new THREE.BufferGeometry(), cols = 14, rows = 4, pos: number[] = [], uvs: number[] = [], idx: number[] = [];
  for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) { const u = i / cols, v = j / rows; pos.push(u, (v - 0.5) * (1 - u * 0.92), 0); uvs.push(u, v); }
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const a = i * (rows + 1) + j, b = a + rows + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  shape.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); shape.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); shape.setIndex(idx); shape.computeVertexNormals();
  const tint = uniform(new THREE.Vector3(0.2, 0.7, 0.35)), cloth = KIT.keep(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.95, metalness: 0 }));
  const along = positionLocal.x, phase = along.mul(5.5).sub(time.mul(3.1)), wave = sin(phase).add(sin(phase.mul(2.1).add(1.3)).mul(0.35)).mul(along);
  cloth.positionNode = positionLocal.add(vec3(along.mul(along).mul(-0.06), wave.mul(0.03).sub(along.mul(along).mul(0.08)), wave.mul(0.09)));
  // (Felt: the cloth's folds lit and shaded, a white stripe at the hoist, a little of its own light.)
  cloth.colorNode = kept(mix(vec3(tint).mul(vec3(0.55, 0.7, 0.55)), vec3(0.92, 0.9, 0.84), step(uv().x, float(0.07))).mul(sin(phase.add(1.2)).mul(0.18).add(0.86)));
  cloth.emissiveNode = kept(vec3(tint).mul(0.22));
  const flag = new THREE.Mesh(shape, cloth);
  for (const o of [wire, knob, flag]) { o.castShadow = true; root.add(o); }
  KIT.neverCulled(root);
  const p = new THREE.Vector3();
  return {
    draw(foot: Pt | null, rgb: string, hold: number, mpp: number): void {
      root.position.y = foot ? 0 : -20000;
      PENNANT_AT.foot = foot;
      if (!foot) return;
      const g = heightAt(foot.x, foot.y), h = Math.max(WIRE.heightM, WIRE.px * mpp);
      const [r, gr, b] = rgb.split(',').map(c => Number(c) / 255) as [number, number, number];
      tint.value.set(...(new THREE.Color().setRGB(r, gr, b, THREE.SRGBColorSpace).toArray() as [number, number, number]));
      wire.position.copy(toThree({ ...foot, z: g - 1 }, p)); wire.scale.set(h * WIRE.radius, h + 1, h * WIRE.radius);
      knob.position.copy(toThree({ ...foot, z: g + h }, p)); knob.scale.setScalar(h * WIRE.radius * 2.2);
      // (The pennant at the wire's top when the hold is full, lower as it drains; flying downwind, as the post's flag.)
      const top = g + h * (0.97 - (1 - Math.max(0, Math.min(1, hold))) * 0.5) - h * WIRE.drop * 0.5;
      flag.position.copy(toThree({ ...foot, z: top }, p)); flag.scale.set(h * WIRE.cloth, h * WIRE.drop, h * WIRE.cloth);
      flag.rotation.y = DOWNWIND;
    },
    dispose(): void { props.remove(root); },
  };
}

/** A chalk ring on the ground round `at` (m), `radius` m: a dry, broken white stroke drawn twice, a little apart. */
export function chalkRing(layer: MarkLayer, at: Pt, radius: number, alpha: number): void {
  for (const [k, turn] of [[0, 0.03], [1, 0.41]] as const) {
    const n = 36, pts: Pt[] = [];
    for (let j = 0; j <= n; j++) { const a = 2 * Math.PI * (turn + (j / n) * 1.04), r = radius * (1 + 0.035 * Math.sin(a * 3 + k * 2) + 0.02 * k); pts.push({ x: at.x + Math.sin(a) * r, y: at.y + Math.cos(a) * r }); }
    layer.ground.polyline(pts, { rgb: '238,234,222', alpha: alpha * (k ? 0.55 : 0.9), width: k ? 2 : 3, dash: [9, 2.5], casing: 0.5, under: 0.15, keep: true });
  }
}
