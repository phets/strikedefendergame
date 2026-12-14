/**
 * Stateless GPU particles for the video game's explosion VFX (booms.ts's blasts): every particle's place, size and life
 * worked out in the vertex shader from its effect's origin and start time and its own index (a hash of it), so the CPU
 * writes one vec4 pair per effect a frame, and one draw draws a layer's particles of every effect. Deterministic: the
 * same time draws the same picture (rendering decides nothing).
 *
 * A layer is a spec: its particles per effect, a `vertex` function (where a particle is, its size, its life share, and
 * four numbers for its pixel) and a `fragment` function (its premultiplied colour and coverage, and the light it gives
 * the glare). Every layer blends premultiplied (One, OneMinusSrcAlpha): fire adds light with a coverage of 0, smoke
 * covers, one sprite does both. A layer's light is written to the scene pass's `glow` attachment too (postChain.ts), the
 * only thing the glare blooms.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, cameraFar, cameraNear, cameraProjectionMatrix, cameraViewMatrix, cos, float, Fn, fract, max, mix, positionGeometry, select, sin, smoothstep, uniform, varyingProperty, vec2, vec3, vec4, viewportLinearDepth } from 'three/tsl';

type N<T extends string = 'float'> = THREE.Node<T>;

/** What a layer's vertex function is given: the particle's index (0 … count − 1), its effect's seed (0 to 1) and
 * scale (the fireball's width, m), the effect's age, s, where it went off (three's frame), a random number per channel
 * `k`, the game time, s, and the share of its sparks drawn (`busy`: fewer in a carpet's many blasts). */
interface Particle { pid: N; seed: N; scale: N; age: N; origin: N<'vec3'>; random(k: number): N; time: N; busy: N; wet: N }
/** Where a particle is and how it is drawn: its centre (or a streak's head) in three's frame, its width, m, its life
 * share (drawn while 0 ≤ life < 1), a streak's tail (a streak is drawn from it to `at`), its turn on the screen, rad, and
 * four numbers for the fragment. */
interface Placed { at: N<'vec3'>; size: N; life: N; tail?: N<'vec3'>; turn?: N; data: N<'vec4'>; aspect?: N }
/** What a layer's fragment function is given: the quad's point (−1 … 1, y up), its life share, its data, and whether
 * its effect went off on water (`wet`: 0 on land, 1 on water, 2 on water keeping its column). */
interface Pixel { q: N<'vec2'>; life: N; data: N<'vec4'>; wet: N }
/** A fragment's premultiplied colour, its coverage, and the light it gives the glare (none: no glare). */
interface Shade { rgb: N<'vec3'>; a: N; glow?: N<'vec3'> }

/** A layer of GPU particles. */
export interface ParticleSpec {
  count: number;
  /** How long an effect feeds this layer, s (older effects are not given to it). */
  lifeS: number;
  vertex(p: Particle): Placed;
  fragment(px: Pixel): Shade;
  /** The least width on the screen, px. */
  minPx?: number;
  /** Nudged toward the camera by this share of its size (so a ball sits in front of the ground it stands on). */
  lift?: number;
  order?: number;
  /** Thinned on the laptop's rungs (only `fxShare` of its particles drawn). */
  thins?: boolean;
  /** false: not faded where it meets the scene behind it (softAgainstScene; on by default). */
  soft?: boolean;
  /** Its particles are streaks (its vertex gives a `tail`): they may face either way on the screen, so the layer is
   * drawn in three's two passes (back faces, then front). Without, every particle is a quad turned to the camera, all
   * wound the same way, and drawn in one pass, the same pixels in the same order (singlePass). */
  streaks?: boolean;
}

/** The most effects a layer draws at once. */
export const MAX_FX = 128;

/** The shared uniforms: the game time, s; metres per pixel at 1 m from the camera; the share of a thinning layer's
 * particles drawn (the picture settings'). */
export const fxShare = uniform(1);
const fxTime = uniform(0), fxPerPx = uniform(0.001);
/** The turn on the screen, rad, that brings a baked sheet's light (tools/fxBench.mjs bake: lit from the card's upper left,
 * (-0.55, 0.75)) round to where the scene's sun is on the screen this frame. A card turned by it (and a small jitter of
 * its own) is lit from the real sun and turns with the world as the camera goes round it: turned by a fixed angle on the
 * screen, its baked light and its rolling stood still while the ground turned, and the eye read the smoke turning the
 * other way. */
export const fxSunTurn = uniform(0);
/** The bake's light on the card, as an angle (atan2 of its up and right shares). */
const BAKED_LIGHT = Math.atan2(0.75, -0.55);
/** The sun's angle on the screen this frame, rad (from the screen's right, counter-clockwise): a card turned by `turn`
 * sees it at this less `turn` in its own frame (the dirt atlas's cards, lit in the shader). */
export const fxSunAngle = fxSunTurn.add(BAKED_LIGHT);
/** The scene's sun, toward it (three's frame): setFxSun. */
const sunDir = new THREE.Vector3(-0.5, 0.75, 0.3).normalize(), right = new THREE.Vector3(), up = new THREE.Vector3();

/** The sun the cards are turned to (the look's sun light, or a direction toward it). */
export function setFxSun(sun: THREE.DirectionalLight | THREE.Vector3): void {
  if ((sun as THREE.DirectionalLight).isDirectionalLight) { const l = sun as THREE.DirectionalLight; sunDir.subVectors(l.position, l.target.position).normalize(); } else sunDir.copy(sun as THREE.Vector3).normalize();
}

/** The angle on the screen of the sun seen from `camera` (by its right and up), rad. */
function sunAngleOn(camera: THREE.Camera): number {
  right.setFromMatrixColumn(camera.matrixWorld, 0);
  up.setFromMatrixColumn(camera.matrixWorld, 1);
  return Math.atan2(sunDir.dot(up), sunDir.dot(right));
}
/** The wind, m/s (east, north: smoke.ts WIND). */
export const WIND = [2.2, 1.1] as const;

/** Sets the shared uniforms for this frame: game time `time`, `camera` seen on a view `viewH` px tall. */
export function setFxFrame(time: number, camera: THREE.PerspectiveCamera, viewH: number) {
  fxTime.value = time;
  fxPerPx.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, viewH) / camera.zoom;
  fxSunTurn.value = sunAngleOn(camera) - BAKED_LIGHT;
}

/** How much of a card is left where it meets what stands behind it: 0 where the scene's depth is at the card's, 1 a
 * quarter of its width `w` (m) in front, so a card cut by a wood or a roof fades into it instead of a hard, stepped
 * edge. `depth`: the card's own distance from the camera, m. */
export function softAgainstScene(depth: N, w: N): N {
  const behind = viewportLinearDepth.mul(cameraFar.sub(cameraNear)).add(cameraNear);
  // (And faded out as it comes within about one and a half of its widths of the camera: a low camera behind a column
  // looked up through its nearest cards, each a disc wider than the screen's top, their round edges showing.)
  return smoothstep(float(0), max(w.mul(0.25), 0.5), behind.sub(depth)).mul(smoothstep(w.mul(0.6), w.mul(1.6), depth));
}

/** An effect as the layers take it: where (three's frame), when (game time, s), a seed (0 to 1), its scale (m), the
 * share of its sparks drawn. */
export interface FxSpot { x: number; y: number; z: number; t: number; seed: number; scale: number; sparks: number; wet?: number }

/** Premultiplied blending (One, OneMinusSrcAlpha) on `material`: light adds with a coverage of 0, soot covers. */
export function premultiplied<T extends THREE.Material>(material: T): T {
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.OneFactor; material.blendDst = THREE.OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = THREE.OneFactor; material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return material;
}

/** The effect materials' glare light: what postChain.ts's scene pass writes to its `glow` attachment for each (vec4:
 * the light, premultiplied, and the coverage). */
export const glowOf = new WeakMap<THREE.Material, THREE.Node<'vec4'>>();

/** Quads, one per particle, `n` particles, each knowing its index (`pid`). */
function quadGeometry(n: number): THREE.InstancedBufferGeometry {
  const pos = new Float32Array(n * 4 * 3), pid = new Float32Array(n * 4), index: number[] = [];
  for (let k = 0; k < n; k++) {
    for (let c = 0; c < 4; c++) { pos[(k * 4 + c) * 3] = c & 1 ? 1 : -1; pos[(k * 4 + c) * 3 + 1] = c & 2 ? 1 : -1; pid[k * 4 + c] = k; }
    index.push(k * 4, k * 4 + 1, k * 4 + 3, k * 4, k * 4 + 3, k * 4 + 2);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('pid', new THREE.BufferAttribute(pid, 1));
  geometry.setIndex(index);
  return geometry;
}

/** The vertex stage of `spec`: each particle placed from its effect (instance attributes aFx, aFx2) and its index. */
function vertexOf(spec: ParticleSpec, vQ: N<'vec2'>, vLife: N, vData: N<'vec4'>, vSoft: N<'vec2'>, vWet: N) {
  return Fn(() => {
    const a = attribute<'vec4'>('aFx', 'vec4'), b = attribute<'vec4'>('aFx2', 'vec4'), id = attribute<'float'>('pid', 'float');
    const corner = positionGeometry.xy;
    const seed = b.x, scale = b.y, busy = b.z, age = fxTime.sub(a.w);
    const random = (k: number) => fract(sin(id.mul(12.9898).add(seed.mul(78.233)).add(k * 37.719)).mul(43758.5453));
    const p = spec.vertex({ pid: id, seed, scale, age, origin: a.xyz, random, time: fxTime, busy, wet: b.w });
    if (!!p.tail !== !!spec.streaks) throw new Error(`gpuFx: a layer's streaks flag (${!!spec.streaks}) must say whether its vertex gives a tail (${!!p.tail})`);
    vWet.assign(b.w);
    let alive = p.life.greaterThanEqual(0).and(p.life.lessThan(1)).and(age.greaterThanEqual(0));
    if (spec.thins) alive = alive.and(id.lessThan(fxShare.mul(spec.count)));
    const head = cameraViewMatrix.mul(vec4(p.at, 1)).xyz.toVar();
    const dist = max(1, head.z.negate());
    const w = select(alive, max(p.size, float(spec.minPx ?? 0).mul(fxPerPx).mul(dist)), float(0));
    const out = head.toVar();
    if (p.tail) {
      // A streak: from its tail to its head, its width across the line on the screen.
      const tail = cameraViewMatrix.mul(vec4(p.tail, 1)).xyz;
      const along = corner.y.mul(0.5).add(0.5), d = head.xy.div(dist).sub(tail.xy.div(max(1, tail.z.negate())));
      const across = vec2(d.y.negate(), d.x.add(1e-6)).normalize();
      out.assign(mix(tail, head, along));
      out.xy.addAssign(across.mul(corner.x).mul(w).mul(0.5));
    } else {
      const t = p.turn ?? float(0), c = cos(t), s = sin(t);
      // (Stretched along the card's own x, then turned: a card stretched along its blast's throw stays so at any turn.)
      const k = corner.mul(vec2(w.mul(p.aspect ?? 1), w)).mul(0.5);
      const off = vec2(k.x.mul(c).sub(k.y.mul(s)), k.x.mul(s).add(k.y.mul(c)));
      out.xy.addAssign(off);
      out.z.addAssign(w.mul(spec.lift ?? 0));
    }
    vQ.assign(corner);
    vLife.assign(p.life);
    vData.assign(p.data);
    vSoft.assign(vec2(out.z.negate(), p.tail ? float(0) : w));
    return cameraProjectionMatrix.mul(vec4(out, 1));
  })();
}

/** Whether `spec`'s layer is drawn in one pass (forceSinglePass), not three's two for a transparent two-sided material:
 * its particles quads turned to the camera (no streaks), every one wound the same way (a turn, a positive size and
 * aspect), so one of the two passes drew nothing, and the other the same pixels in the same order. One draw a frame
 * saved a layer (the main thread's per-draw work, 2026-12-13). */
export const isSinglePass = (spec: ParticleSpec): boolean => !spec.streaks;

/** A layer of particles from `spec`, added to `scene`. `place(effects, time)` puts the effects of this frame. */
export function createParticleLayer(scene: THREE.Scene, spec: ParticleSpec) {
  const geometry = quadGeometry(spec.count);
  const fxA = new Float32Array(MAX_FX * 4), fxB = new Float32Array(MAX_FX * 4);
  const attrA = new THREE.InstancedBufferAttribute(fxA, 4).setUsage(THREE.DynamicDrawUsage), attrB = new THREE.InstancedBufferAttribute(fxB, 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aFx', attrA);
  geometry.setAttribute('aFx2', attrB);
  geometry.instanceCount = 1;
  fxA[1] = -1e5; fxA[3] = -1e9;

  const material = premultiplied(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  const vQ = varyingProperty('vec2', 'vFxQ'), vLife = varyingProperty('float', 'vFxLife'), vData = varyingProperty('vec4', 'vFxData'), vSoft = varyingProperty('vec2', 'vFxSoft'), vWet = varyingProperty('float', 'vFxWet');
  material.vertexNode = vertexOf(spec, vQ, vLife, vData, vSoft, vWet);
  const shade = spec.fragment({ q: vQ, life: vLife, data: vData, wet: vWet });
  // (A streak, its width 0 here, is not faded: a spark is thin, its edge never a cut.)
  const fade = select(vSoft.y.greaterThan(0), softAgainstScene(vSoft.x, vSoft.y), float(1));
  const soft = <T extends N<'float'> | N<'vec3'>>(v: T): T => (spec.soft === false ? v : (v.mul(fade) as T));
  material.colorNode = soft(shade.rgb);
  material.opacityNode = soft(shade.a);
  glowOf.set(material, vec4(soft(shade.glow ?? vec3(0)), soft(shade.a)));
  material.forceSinglePass = isSinglePass(spec);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = spec.order ?? 8;
  scene.add(mesh);
  return {
    mesh,
    /** This frame's effects (the first `count` of `effects`) at game time `time` (those older than the layer's life
     * left out). */
    place(effects: readonly FxSpot[], time: number, count = effects.length) {
      let m = 0;
      for (let j = 0; j < count; j++) {
        const e = effects[j]!;
        if (m >= MAX_FX) break;
        if (time - e.t > spec.lifeS) continue;
        const k = m * 4;
        fxA[k] = e.x; fxA[k + 1] = e.y; fxA[k + 2] = e.z; fxA[k + 3] = e.t;
        fxB[k] = e.seed; fxB[k + 1] = e.scale; fxB[k + 2] = e.sparks; fxB[k + 3] = e.wet ?? 0;
        m++;
      }
      // (One unseen effect kept while there are none, so the warm-up builds the pipeline and nothing is drawn.)
      if (m === 0) { fxA[1] = -1e5; fxA[3] = -1e9; }
      geometry.instanceCount = Math.max(1, m);
      attrA.needsUpdate = attrB.needsUpdate = true;
    },
    dispose() { scene.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}

/** Ballistic flight with drag: from `o`, thrown at `v` (m/s, three's frame), drag `k` /s, the pull `g` m/s², at `t`. */
export const flight = (o: N<'vec3'>, v: N<'vec3'>, k: number | N, g: number, t: N): N<'vec3'> => {
  const kk = typeof k === 'number' ? float(k) : k;
  const e = float(1).sub(t.mul(kk).negate().exp()).div(kk);
  return o.add(v.mul(e)).add(vec3(0, g * -0.5, 0).mul(t.mul(t))) as N<'vec3'>;
};

/**
 * A colour of fire by its temperature (0 to 1), linear, authored through AgX at the game's exposure (white-hot far
 * over 1, so AgX leaves it white; then yellow, orange, dark red). AgX alone greys the middle two toward peach;
 * postChain.ts's last pass gives the glowing pixels their colour back (by the `glow` attachment).
 */
export const fireColour = (T: N): N<'vec3'> => {
  const red = vec3(0.16, 0.014, 0.0), orange = vec3(0.62, 0.095, 0.0), yellow = vec3(1.5, 0.55, 0.03), white = vec3(9, 6.2, 1.4);
  return mix(mix(mix(red, orange, T.smoothstep(0.08, 0.4)), yellow, T.smoothstep(0.4, 0.7)), white, T.smoothstep(0.78, 1.0)) as N<'vec3'>;
};

/** A random direction on the upper half of a sphere, lifted by `up` (0: any, 1: straight up), from two randoms. */
export const upDir = (r1: N, r2: N, up: number): N<'vec3'> => {
  const az = r1.mul(Math.PI * 2), el = r2.mul(1 - up).add(up).asin();
  return vec3(cos(az).mul(el.cos()), el.sin(), sin(az).mul(el.cos())) as N<'vec3'>;
};
