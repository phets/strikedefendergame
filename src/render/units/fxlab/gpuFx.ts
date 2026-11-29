/**
 * Stateless GPU particles for the explosion look-dev (a video game's VFX lab): every particle's place, size and life
 * worked out in the vertex shader from its effect's origin and start time and its own index (a hash of it), so the CPU
 * writes one vec4 pair per effect a frame, and one draw draws a layer's particles of every effect. Deterministic: the
 * same time draws the same picture (rendering decides nothing).
 *
 * A layer is a spec: its particles per effect, a `vertex` function (where a particle is, its size, its life share, and
 * four numbers for its pixel) and a `fragment` function (its premultiplied colour and coverage). Every layer blends
 * premultiplied (One, OneMinusSrcAlpha): fire adds light with a coverage of 0, smoke covers, one sprite does both.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, cos, float, Fn, fract, max, mix, positionGeometry, select, sin, uniform, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';

type N<T extends string = 'float'> = THREE.Node<T>;

/** What a layer's vertex function is given: the particle's index (0 … count − 1), its effect's seed (0 to 1) and
 * scale, the effect's age, s, where it went off (three's frame) and a random number per channel `k`. */
export interface Particle { pid: N; seed: N; scale: N; age: N; origin: N<'vec3'>; rnd(k: number): N; time: N }
/** Where a particle is and how it is drawn: its centre (or a streak's head) in three's frame, its width, m, its life
 * share (drawn while 0 ≤ life < 1), a streak's tail (a streak is drawn from it to `at`), its turn on the screen, rad, and
 * four numbers for the fragment. */
export interface Placed { at: N<'vec3'>; size: N; life: N; tail?: N<'vec3'>; turn?: N; data: N<'vec4'>; aspect?: N }
/** What a layer's fragment function is given: the quad's point (−1 … 1, y up), its life share, its data. */
export interface Pixel { q: N<'vec2'>; life: N; data: N<'vec4'> }

/** A layer of GPU particles. */
export interface ParticleSpec {
  count: number;
  vertex(p: Particle): Placed;
  fragment(px: Pixel): { rgb: N<'vec3'>; a: N };
  /** The least width on the screen, px. */
  minPx?: number;
  /** Nudged toward the camera by this share of its size (so a ball sits in front of the ground it stands on). */
  lift?: number;
  order?: number;
}

/** The most effects a layer draws at once. */
const MAX_FX = 96;

/** The shared uniforms: the game time, s, and metres per pixel at 1 m from the camera. */
export const fxTime = uniform(0), fxPerPx = uniform(0.001);
/** The wind, m/s (east, north: smoke.ts WIND). */
export const WIND = [2.2, 1.1] as const;

/** Sets the shared uniforms for this frame. */
export function setFxFrame(time: number, camera: THREE.PerspectiveCamera, viewH: number) {
  fxTime.value = time;
  fxPerPx.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, viewH) / camera.zoom;
}

/** A layer of particles from `spec`, added to `scene`. `place(effects)` puts the effects of this frame. */
export function particleLayer(scene: THREE.Scene, spec: ParticleSpec) {
  const n = spec.count, pos = new Float32Array(n * 4 * 3), pid = new Float32Array(n * 4), idx: number[] = [];
  for (let k = 0; k < n; k++) {
    for (let c = 0; c < 4; c++) { pos.set([c & 1 ? 1 : -1, c & 2 ? 1 : -1, 0], (k * 4 + c) * 3); pid[k * 4 + c] = k; }
    idx.push(k * 4, k * 4 + 1, k * 4 + 3, k * 4, k * 4 + 3, k * 4 + 2);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('pid', new THREE.BufferAttribute(pid, 1));
  geo.setIndex(idx);
  const fxA = new Float32Array(MAX_FX * 4), fxB = new Float32Array(MAX_FX * 4);
  const attrA = new THREE.InstancedBufferAttribute(fxA, 4).setUsage(THREE.DynamicDrawUsage), attrB = new THREE.InstancedBufferAttribute(fxB, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aFx', attrA);
  geo.setAttribute('aFx2', attrB);
  geo.instanceCount = 1;

  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  mat.blending = THREE.CustomBlending;
  mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.blendSrcAlpha = THREE.OneFactor; mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  const vQ = varyingProperty('vec2', 'vFxQ'), vLife = varyingProperty('float', 'vFxLife'), vData = varyingProperty('vec4', 'vFxData');
  mat.vertexNode = Fn(() => {
    const a = attribute<'vec4'>('aFx', 'vec4'), b = attribute<'vec4'>('aFx2', 'vec4'), id = attribute<'float'>('pid', 'float');
    const corner = positionGeometry.xy;
    const seed = b.x, scale = b.y, age = fxTime.sub(a.w);
    const rnd = (k: number) => fract(sin(id.mul(12.9898).add(seed.mul(78.233)).add(k * 37.719)).mul(43758.5453));
    const p = spec.vertex({ pid: id, seed, scale, age, origin: a.xyz, rnd, time: fxTime });
    const alive = p.life.greaterThanEqual(0).and(p.life.lessThan(1)).and(age.greaterThanEqual(0));
    const head = cameraViewMatrix.mul(vec4(p.at, 1)).xyz.toVar();
    const dist = max(1, head.z.negate());
    const w = select(alive, max(p.size, float(spec.minPx ?? 0).mul(fxPerPx).mul(dist)), float(0));
    const out = head.toVar();
    if (p.tail) {
      // A streak: from its tail to its head, its width across the line on the screen.
      const tail = cameraViewMatrix.mul(vec4(p.tail, 1)).xyz;
      const along = corner.y.mul(0.5).add(0.5), d = head.xy.div(dist).sub(tail.xy.div(max(1, tail.z.negate())));
      const across = vec2(d.y.negate(), d.x).normalize();
      out.assign(mix(tail, head, along));
      out.xy.addAssign(across.mul(corner.x).mul(w).mul(0.5));
    } else {
      const t = p.turn ?? float(0), c = cos(t), s = sin(t);
      const off = vec2(corner.x.mul(c).sub(corner.y.mul(s)), corner.x.mul(s).add(corner.y.mul(c))).mul(vec2(w.mul(p.aspect ?? 1), w)).mul(0.5);
      out.xy.addAssign(off);
      out.z.addAssign(w.mul(spec.lift ?? 0));
    }
    vQ.assign(corner);
    vLife.assign(p.life);
    vData.assign(p.data);
    return cameraProjectionMatrix.mul(vec4(out, 1));
  })();
  const shade = spec.fragment({ q: vQ, life: vLife, data: vData });
  mat.colorNode = shade.rgb;
  mat.opacityNode = shade.a;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = spec.order ?? 8;
  scene.add(mesh);
  return {
    mesh,
    /** This frame's effects: where (three's frame), when (game time), a seed and a scale each. */
    place(effects: readonly { x: number; y: number; z: number; t: number; seed: number; scale: number }[]) {
      const m = Math.min(MAX_FX, effects.length);
      for (let k = 0; k < m; k++) { const e = effects[k]!; fxA.set([e.x, e.y, e.z, e.t], k * 4); fxB.set([e.seed, e.scale, 0, 0], k * 4); }
      // (One unseen effect kept while there are none, so the warm-up builds the pipeline.)
      geo.instanceCount = Math.max(1, m);
      if (m === 0) fxA.set([0, -1e5, 0, -1e9], 0);
      attrA.needsUpdate = attrB.needsUpdate = true;
    },
    dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); },
  };
}

/** Ballistic flight with drag: from `o`, thrown at `v` (m/s, three's frame), drag `k` /s, the pull `g` m/s², at `t`. */
export const flight = (o: N<'vec3'>, v: N<'vec3'>, k: number | N, g: number, t: N): N<'vec3'> => {
  const kk = typeof k === 'number' ? float(k) : k;
  const e = float(1).sub(t.mul(kk).negate().exp()).div(kk);
  return o.add(v.mul(e)).add(vec3(0, g * -0.5, 0).mul(t.mul(t))) as N<'vec3'>;
};

/** A colour of fire by its temperature (0 to 1): dark red, orange, white-yellow (linear, over 1 when hot). */
export const fireColour = (T: N): N<'vec3'> => {
  const dark = vec3(0.3, 0.045, 0.0), orange = vec3(1.3, 0.48, 0.05), white = vec3(2.6, 1.9, 0.75);
  return mix(mix(dark, orange, T.smoothstep(0.1, 0.55)), white, T.smoothstep(0.72, 1.0)) as N<'vec3'>;
};

/** A random direction on the upper half of a sphere, lifted by `up` (0: any, 1: straight up), from two randoms. */
export const upDir = (r1: N, r2: N, up: number): N<'vec3'> => {
  const az = r1.mul(Math.PI * 2), el = r2.mul(1 - up).add(up).asin();
  return vec3(cos(az).mul(el.cos()), el.sin(), sin(az).mul(el.cos())) as N<'vec3'>;
};
