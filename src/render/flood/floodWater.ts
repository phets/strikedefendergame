/**
 * The flood's water (in the strike video game; the owner's approval of 2026-12-02): one mesh over the flood's grid
 * (floodGrid.ts), its surface worked out in the vertex shader from the time since the breach, so it rises and covers the
 * ground cell by cell as the rules' table says, and nothing moves on the CPU but one number a frame.
 *
 * - **The surface:** at each vertex the highest of its four cells' water (bed plus depth: depthAt's curve, the same in
 *   both); where none is wet yet, a little under the ground, so the shore is where the water meets the drawn slope.
 * - **The front:** where the water has just come, a surge a metre and a half high, churning and white (the first
 *   FRONT_S s of each cell), its height growing with the water behind it: the wall of water.
 * - **The gap:** over the dam's footprint, once the breach has opened there (from the breach's point outward at
 *   WIDEN m/s), a white sheet of water over the drawn bank, the cascade from the lake.
 * - **The look:** a muddy flood's brown-olive body, darker where deep, with foam carried along the water's run (a flow
 *   map: two phases of noise slid down the run, crossfaded), thick where it runs fast, at its shore and on its front;
 *   the sky mirrored where it is calm (the reflections' mask, waterLook.ts's). The sand table's painted look comes
 *   from the grade, as for the ground's own water.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, dFdx, dFdy, dot, float, Fn, fract, max, mix, mx_noise_float, normalize, positionWorld, reflect, select, smoothstep, time, transformNormalToView, uniform, varying, vec2, vec3 } from 'three/tsl';
import { waterMaskOf } from '../ground/waterLook';
import { NEVER, type FloodGrid } from './floodGrid';

type F = THREE.Node<'float'>;
type V = THREE.Node<'vec3'>;
type V4 = THREE.Node<'vec4'>;

/** The front's surge: how long a cell churns after the water comes, s, and the surge's height, m. */
const FRONT_S = 7, SURGE_M = 1.2, SURGE_PER_M = 0.4, SURGE_MOST = 7;
/** The breach's gap: how fast it opens along the crest from the breach's point, m/s, and the sheet's depth over the
 * drawn bank, m. */
export const WIDEN = 9;
const SHEET_M = 1.4;

/** The flood's uniforms: the time since the breach, s (a large negative before it: nothing drawn), and the breach's
 * point (the area's frame, m). */
export const floodSince = uniform(-1e6), breachAt = uniform(new THREE.Vector2(0, 0));

/** sRGB 0–255 to a linear colour node. */
const srgb = (r: number, g: number, b: number): V => vec3((r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2);

/** A cell's water at `since` (depthAt's curve, floodGrid.ts). */
function depthOf(c: V4, since: F): F {
  const arrive = c.y, deepest = c.z, dry = c.w;
  const rise = deepest.mul(0.8).clamp(2, 25), up = smoothstep(arrive.sub(0.5), arrive.add(rise), since);
  const fallFrom = arrive.add(rise).add(dry.sub(arrive).sub(rise).mul(0.35));
  return select(arrive.greaterThanEqual(NEVER), float(0), deepest.mul(up).mul(float(1).sub(smoothstep(fallFrom, max(fallFrom.add(1), dry), since))));
}

/** A grid's geometry: a vertex at each corner, its attributes the grid's (one quad, the warm-up's, for an empty grid). */
export function floodGeometry(g: FloodGrid | null): THREE.BufferGeometry {
  const across = g?.across ?? 2, up = g?.up ?? 2, n = across * up, geometry = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), index: number[] = [];
  for (let v = 0; v < n; v++) { pos[v * 3] = g ? g.place[v * 2]! : v & 1; pos[v * 3 + 1] = g ? g.ground[v]! : -1e4; pos[v * 3 + 2] = -(g ? g.place[v * 2 + 1]! : v >> 1); }
  for (let j = 0; j + 1 < up; j++) for (let i = 0; i + 1 < across; i++) { const a = j * across + i, b = a + 1, c = a + across, d = c + 1; index.push(a, b, d, a, d, c); }
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('ground', new THREE.BufferAttribute(g ? g.ground : new Float32Array(n).fill(-1e4), 1));
  for (let q = 0; q < 4; q++) geometry.setAttribute(`cell${q}`, new THREE.BufferAttribute(g ? g.cells[q]! : new Float32Array(n * 4).fill(NEVER), 4));
  geometry.setAttribute('run', new THREE.BufferAttribute(g ? g.run : new Float32Array(n * 2), 2));
  geometry.setAttribute('gap', new THREE.BufferAttribute(g ? g.gap : new Float32Array(n), 1));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** The flood's water material (one for every grid: a new battle's grid swaps the geometry only). */
export function floodMaterial(): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0 });
  const ground = attribute<'float'>('ground', 'float'), run = attribute<'vec2'>('run', 'vec2'), gap = attribute<'float'>('gap', 'float');
  const p = attribute<'vec3'>('position', 'vec3'), east = p.x, north = p.z.negate();
  const since = floodSince;
  // The vertex: its cells' water, the highest wet one; its front and its gap.
  const surface = Fn(() => {
    const level = float(-1e4).toVar(), wet = float(0).toVar(), front = float(0).toVar(), deep = float(0).toVar();
    for (let q = 0; q < 4; q++) {
      const c = attribute<'vec4'>(`cell${q}`, 'vec4'), d = depthOf(c, since), isWet = d.greaterThan(0.05);
      level.assign(select(isWet, max(level, c.x.add(d)), level));
      wet.addAssign(select(isWet, float(0.25), float(0)));
      deep.assign(max(deep, d));
      const age = since.sub(c.y);
      front.assign(max(front, smoothstep(float(-0.6), float(0.2), age).mul(float(1).sub(smoothstep(float(0.8), float(FRONT_S), age))).mul(c.z.mul(SURGE_PER_M).add(SURGE_M).min(SURGE_MOST))));
    }
    // The gap: open from the breach's point outward along the crest; its sheet over the drawn bank.
    const opened = smoothstep(float(0), float(3), since.sub(vec2(east, north).sub(breachAt).length().div(WIDEN))).mul(gap);
    const sheet = ground.add(SHEET_M).mul(opened);
    const top = max(level, select(opened.greaterThan(0.01), sheet, float(-1e4)));
    const isWater = top.greaterThan(-1e3);
    // (The churn: the surface broken by the run's noise, stronger on the front and in the gap.)
    const churn = mx_noise_float(vec3(east.div(9), north.div(9), time.mul(1.3))).mul(front.mul(0.35).add(opened.mul(0.6)).add(0.15));
    const y = select(isWater, top.add(front).add(churn), ground.sub(3));
    return vec3(east, y, north.negate());
  });
  material.positionNode = surface();
  // The fragment's inputs (per vertex, carried across): how wet, the front, the gap, the water's depth there, the run.
  const vFront = varying(Fn(() => {
    let f: F = float(0);
    for (let q = 0; q < 4; q++) { const c = attribute<'vec4'>(`cell${q}`, 'vec4'), age = since.sub(c.y); f = max(f, smoothstep(float(-0.6), float(0.2), age).mul(float(1).sub(smoothstep(float(1), float(FRONT_S), age)))); }
    return f;
  })(), 'vFloodFront');
  const vWet = varying(Fn(() => { let w: F = float(0); for (let q = 0; q < 4; q++) w = w.add(select(depthOf(attribute<'vec4'>(`cell${q}`, 'vec4'), since).greaterThan(0.05), float(0.25), float(0))); return w; })(), 'vFloodWet');
  const vGap = varying(smoothstep(float(0), float(3), since.sub(vec2(east, north).sub(breachAt).length().div(WIDEN))).mul(gap), 'vFloodGap');
  const vDeep = varying(Fn(() => { let d: F = float(0); for (let q = 0; q < 4; q++) d = max(d, depthOf(attribute<'vec4'>(`cell${q}`, 'vec4'), since)); return d; })(), 'vFloodDeep');
  const vRun = varying(run, 'vFloodRun');
  // The fragment: the foam slid down the run (two phases crossfaded, so it never stretches), the body by depth.
  const we = positionWorld.x, wn = positionWorld.z.negate();
  const speed = vRun.length(), phaseA = fract(time.mul(0.25)), phaseB = fract(time.mul(0.25).add(0.5)), blend = phaseA.sub(0.5).abs().mul(2);
  const foamAt = (phase: F, seed: number): F => {
    const e = we.sub(vRun.x.mul(phase).mul(4)), n = wn.sub(vRun.y.mul(phase).mul(4));
    // (Streaks along the run: the noise stretched across it.)
    const along = vec2(vRun.x, vRun.y).div(max(speed, 0.01)), u = e.mul(along.x).add(n.mul(along.y)), v = e.mul(along.y).sub(n.mul(along.x));
    return mx_noise_float(vec3(u.div(16), v.div(4.5), seed)).mul(0.65).add(mx_noise_float(vec3(e.div(6), n.div(6), seed + 3)).mul(0.35)).mul(0.5).add(0.5);
  };
  const flowFoam = mix(foamAt(phaseA, 1), foamAt(phaseB, 9), blend);
  const fast = smoothstep(float(2.5), float(9), speed), shore = float(1).sub(smoothstep(float(0.45), float(0.95), vWet)), thin = float(1).sub(smoothstep(float(0.3), float(2.5), vDeep));
  const want = fast.mul(0.9).add(vFront.mul(1.2)).add(vGap.mul(0.95)).add(shore.mul(0.5)).add(thin.mul(0.2)).clamp(0, 1.3);
  // (The gap's cascade and the front white all over, broken only by the flow's noise.)
  const foam = max(smoothstep(float(0.85).sub(want.mul(0.6)), float(1.05).sub(want.mul(0.6)), flowFoam).mul(want.min(1)), max(vGap, vFront.mul(0.8)).mul(flowFoam.mul(0.5).add(0.5))).clamp(0, 1);
  // The body: a muddy flood's brown olive, darker and greener where deep; the foam a dirty cream.
  const body = mix(mix(srgb(138, 114, 76), srgb(84, 72, 48), smoothstep(float(0.5), float(4), vDeep)), srgb(30, 36, 28), smoothstep(float(4), float(16), vDeep));
  // (The gap's cascade white and grey, streaked down its fall, whatever the body's colour under it.)
  const cascade = mix(srgb(206, 212, 214), srgb(246, 246, 242), flowFoam);
  const color = mix(mix(body, srgb(238, 234, 222), foam), cascade, vGap.mul(0.9));
  material.colorNode = color;
  material.roughnessNode = mix(float(0.12), float(0.9), foam);
  // A normal from the churn: a broad swell and the flow's own streaks (gentle: sharper read as cobbles).
  const bump = mx_noise_float(vec3(we.div(11), wn.div(11), time.mul(0.35))).mul(0.3).add(flowFoam.mul(0.15));
  const n = normalize(vec3(dFdx(bump).mul(-2.5), float(1), dFdy(bump).mul(2.5)));
  material.normalNode = transformNormalToView(n);
  // The sky mirrored where it is calm (the full chain's reflections), and a little of it in the colour everywhere.
  const view = normalize(cameraPosition.sub(positionWorld)), facing = max(dot(n, view), float(0)), fresnel = float(1).sub(facing).pow(5).mul(0.9).add(0.04);
  const sky = mix(srgb(196, 214, 232), srgb(64, 112, 190), reflect(view.negate(), n).y.max(0).pow(0.45));
  material.emissiveNode = sky.mul(fresnel).mul(float(1).sub(foam)).mul(1.1);
  waterMaskOf.set(material, float(1).sub(foam).mul(float(1).sub(vFront)).mul(0.95) as F);
  return material;
}
