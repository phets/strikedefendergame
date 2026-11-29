/**
 * The explosion look-dev's particle layers (a video game's VFX lab), as GPU particle specs (gpuFx.ts), in three looks:
 *
 * - **soft** (treatment C): many small soft puffs, the classic particle explosion;
 * - **flipbook** (treatment A): few large cards playing the baked sheets (bake.ts);
 * - **impostor** (treatment B): few large cards shaded as noisy lit spheres in the shader, no texture;
 *
 * and the debris every look may use: sparks, chunks with their smoke trails, dirt clods and the dark earth plume, and
 * the ground fires. Sizes scale with the effect's fireball width (`scale`, m, about 46 for the bench's hit).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { float, max, min, mix, mx_noise_float, select, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { fireColour, flight, upDir, WIND, type ParticleSpec, type Pixel } from './gpuFx';

type N<T extends string = 'float'> = THREE.Node<T>;

/** The sun's direction in the camera's frame (for the impostors' light), set each frame. */
export const sunView = uniform(new THREE.Vector3(0.4, 0.8, 0.3));
/** Smoke's colours (linear): the dark column's albedo, the earth's, the sun's light and the sky's. */
const SMOKE = vec3(0.075, 0.068, 0.06), EARTH = vec3(0.2, 0.14, 0.085), SUN = vec3(2.2, 2.0, 1.75), SKY = vec3(0.5, 0.56, 0.66);
/** The wind as a vector of three's frame. */
const wind = vec3(WIND[0], 0, -WIND[1]);
/** How long the column is fed, s, a puff every this many s, each puff's life, s; the ground fires' life, s. */
export const COLUMN = { s: 28, every: 0.7, life: 15 } as const, FIRES_S = 18;

/** A soft round with a ragged edge: 1 inside, 0 outside. */
const softRound = (q: N<'vec2'>, seed: N, life: N, rag = 0.35) => {
  const n = mx_noise_float(vec3(q.mul(1.8), seed.mul(17).add(life.mul(1.5))));
  return float(1).sub(q.length().smoothstep(float(0.3).add(n.mul(rag)), 1));
};

// ------------------------------------------------------------------------------------------------ soft (C)

/** The fireball of many small puffs: thrown out fast, held by drag, rising, cooling from white to smoke. */
export const fireballSoft = (count = 120): ParticleSpec => ({
  count, lift: 0.5, order: 9,
  vertex: ({ origin, age, scale, rnd }) => {
    const t = age.sub(rnd(0).mul(0.06)).max(0), v = upDir(rnd(1), rnd(2), 0).mul(scale.mul(float(1.0).add(rnd(3).mul(1.3))));
    const at = flight(origin.add(vec3(0, scale.mul(0.12), 0)), v, 5.5, -7, t);
    const life = t.div(float(1.3).add(rnd(5).mul(1.4)));
    const size = scale.mul(float(0.3).add(rnd(4).mul(0.25))).mul(float(0.55).add(float(1).sub(t.mul(-4).exp()).mul(1.3)));
    const T = float(1.45).sub(life.mul(2.2)).sub(rnd(6).mul(0.4)).sub(at.sub(origin).length().div(scale).mul(0.9)).clamp(0, 1);
    return { at, size, life, turn: rnd(7).mul(6.28), data: vec4(T, rnd(8), 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const shape = softRound(q, data.y, life);
    const T = data.x, emit = fireColour(T).mul(T.smoothstep(0.04, 0.35)).mul(shape).mul(1.1);
    const cover = shape.mul(float(0.5).add(float(0.5).mul(float(1).sub(T)))).mul(float(1).sub(life.mul(life)));
    const lit = SMOKE.mul(SKY.mul(0.6).add(SUN.mul(q.y.mul(0.35).add(0.45).clamp(0, 1))));
    return { rgb: emit.add(lit.mul(cover)), a: cover };
  },
});

/** The dark column: a puff every COLUMN.every s, rising, swelling, leaning downwind; its foot lit by the fires. */
export const columnSoft = (count = Math.ceil(COLUMN.s / COLUMN.every)): ParticleSpec => ({
  count, lift: 0.3, order: 7,
  vertex: ({ origin, age, scale, rnd, pid }) => {
    const born = pid.mul(COLUMN.every).add(0.35), t = age.sub(born), life = t.div(COLUMN.life * 0.85).add(rnd(4).mul(0.1).mul(t.div(COLUMN.life)));
    const rise = t.mul(11).mul(float(1).sub(life.mul(0.45)));
    const at = origin.add(wind.mul(t.mul(0.9))).add(vec3(rnd(1).sub(0.5).mul(scale.mul(0.25)), scale.mul(0.35).add(rise), rnd(2).sub(0.5).mul(scale.mul(0.25))));
    const size = scale.mul(float(0.5).add(life.sqrt().mul(1.3))).mul(float(0.8).add(rnd(3).mul(0.4)));
    return { at, size, life, turn: rnd(5).mul(6.28), data: vec4(age, rnd(6), 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const shape = softRound(q, data.y, life, 0.45);
    const cover = shape.mul(life.smoothstep(0, 0.05)).mul(float(1).sub(life.smoothstep(0.55, 1))).mul(0.95);
    const foot = float(1).sub(life.smoothstep(0, 0.1)).mul(float(1).sub(data.x.smoothstep(FIRES_S - 4, FIRES_S)));
    const lit = SMOKE.mul(SKY.mul(0.55).add(SUN.mul(q.y.mul(0.4).add(0.4).clamp(0, 1)))).add(vec3(1.2, 0.35, 0.06).mul(foot).mul(0.5));
    return { rgb: lit.mul(cover), a: cover };
  },
});

// ------------------------------------------------------------------------------------------------ debris (C, D)

/** The sparks: hot streaks flung out and up, falling, cooling white to red. Light only. */
export const sparks = (count = 120): ParticleSpec => ({
  count, minPx: 2, order: 10,
  vertex: ({ origin, age, scale, rnd }) => {
    const t = age.sub(rnd(0).mul(0.05)).max(0), v = upDir(rnd(1), rnd(2), 0.1).mul(float(45).add(rnd(3).mul(80)).mul(scale.div(46).sqrt()));
    const o = origin.add(vec3(0, scale.mul(0.15), 0));
    const at = flight(o, v, 1.4, 22, t), tail = flight(o, v, 1.4, 22, t.sub(0.1).max(0));
    const life = t.div(float(0.8).add(rnd(4).mul(1.2)));
    return { at, tail, size: float(0.9), life, data: vec4(rnd(5), 0, 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const across = float(1).sub(q.x.abs().smoothstep(0.2, 1)), along = q.y.mul(0.5).add(0.5);
    const T = float(1).sub(life.mul(0.85)).sub(data.x.mul(0.15));
    return { rgb: fireColour(T).mul(2.2).mul(across).mul(along.pow(1.5)).mul(float(1).sub(life.smoothstep(0.7, 1))), a: float(0) };
  },
});

/** A chunk's flight (shared by the chunk and its trail: the same randoms). */
const chunkAt = (origin: N<'vec3'>, scale: N, rnd: (k: number) => N, t: N) => {
  const v = upDir(rnd(1), rnd(2), 0.35).mul(float(22).add(rnd(3).mul(48)).mul(scale.div(46).sqrt()));
  return flight(origin.add(vec3(0, 2, 0)), v, 0.5, 22, t);
};
/** The chunks: dark tumbling clods and bits on ballistic arcs, glowing hot at first; gone when they land. */
export const chunks = (count = 28): ParticleSpec => ({
  count, minPx: 2.2, order: 9,
  vertex: ({ origin, age, scale, rnd }) => {
    const t = age.max(0), at = chunkAt(origin, scale, rnd, t);
    const landed = at.y.lessThan(origin.y.sub(0.5)).and(t.greaterThan(0.3));
    const life = select(landed, float(2), t.div(4));
    return { at, size: float(1.3).add(rnd(4).mul(1.8)), life, turn: rnd(5).mul(6.28).add(t.mul(rnd(6).sub(0.5).mul(14))), data: vec4(t, rnd(7), 0, 0), aspect: float(0.7).add(rnd(8).mul(0.6)) };
  },
  fragment: ({ q, data }) => {
    const n = mx_noise_float(vec3(q.mul(2.5), data.y.mul(13)));
    const shape = float(1).sub(q.length().add(n.mul(0.45)).smoothstep(0.55, 0.85));
    const hot = float(1).sub(data.x.smoothstep(0.1, 0.9));
    return { rgb: vec3(0.025, 0.021, 0.018).mul(shape).add(fireColour(float(0.55)).mul(hot).mul(shape).mul(0.8)), a: shape };
  },
});
/** The chunks' smoke trails: a grey streak behind each chunk, fading. */
export const chunkTrails = (count = 28): ParticleSpec => ({
  count, minPx: 1.4, order: 8,
  vertex: ({ origin, age, scale, rnd }) => {
    const t = age.max(0), at = chunkAt(origin, scale, rnd, t), tail = chunkAt(origin, scale, rnd, t.sub(0.45).max(0));
    const landed = at.y.lessThan(origin.y.sub(0.5)).and(t.greaterThan(0.3));
    return { at, tail, size: float(2.5).add(t.mul(2)), life: select(landed, float(2), t.div(2.2)), data: vec4(0, 0, 0, 0) };
  },
  fragment: ({ q, life }) => {
    const across = float(1).sub(q.x.abs().smoothstep(0.1, 1)), along = q.y.mul(0.5).add(0.5);
    const a = across.mul(along).mul(float(1).sub(life)).mul(0.65);
    return { rgb: vec3(0.11, 0.1, 0.09).mul(a), a };
  },
});

/** The dirt: clods and spray of earth thrown up in a cone, falling back, thinning. */
export const dirtClods = (count = 70): ParticleSpec => ({
  count, order: 8, lift: 0.3,
  vertex: ({ origin, age, scale, rnd }) => {
    const t = age.sub(rnd(0).mul(0.05)).max(0), v = upDir(rnd(1), rnd(2), 0.5).mul(scale.mul(float(0.45).add(rnd(3).mul(0.9))));
    const at = flight(origin, v, 1.1, 18, t);
    const life = select(at.y.lessThan(origin.y.sub(1)).and(t.greaterThan(0.3)), float(2), t.div(float(2.2).add(rnd(5).mul(1.8))));
    return { at, size: float(3).add(rnd(4).mul(5)).mul(float(1).add(t.mul(1.2))).mul(scale.div(46)), life, turn: rnd(6).mul(6.28), data: vec4(rnd(7), 0, 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const shape = softRound(q, data.x, life, 0.6);
    const a = shape.mul(float(1).sub(life).pow(0.7)).mul(0.9);
    return { rgb: EARTH.mul(SKY.mul(0.5).add(SUN.mul(q.y.mul(0.3).add(0.4)))).mul(0.55).mul(a), a };
  },
});
/** The dark earth plume: a few big brown cards shot up, slowing, hanging, spreading. */
export const dirtPlume = (count = 12): ParticleSpec => ({
  count, order: 8, lift: 0.4,
  vertex: ({ origin, age, scale, rnd }) => {
    const t = age.sub(rnd(0).mul(0.08)).max(0), v = upDir(rnd(1), rnd(2), 0.85).mul(scale.mul(float(1.1).add(rnd(3).mul(0.9))));
    const at = flight(origin, v, 2.2, 3, t).add(wind.mul(t.mul(0.6)));
    const life = t.div(float(4).add(rnd(5).mul(3)));
    return { at, size: scale.mul(float(0.38).add(rnd(4).mul(0.18))).mul(float(0.6).add(float(1).sub(t.mul(-1.5).exp()).mul(1.6))), life, turn: rnd(6).mul(6.28), data: vec4(rnd(7), 0, 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const shape = softRound(q, data.x, life, 0.55);
    const a = shape.mul(float(1).sub(life.smoothstep(0.3, 1))).mul(0.9);
    return { rgb: EARTH.mul(0.45).mul(SKY.mul(0.5).add(SUN.mul(q.y.mul(0.3).add(0.35)))).mul(0.5).mul(a), a };
  },
});

/** The ground fires: SPOTS small fires inside the smoke's foot, flames licking up and dying, for FIRES_S s. */
const SPOTS = 4;
export const flamesSoft = (count = SPOTS * 10): ParticleSpec => ({
  count, order: 9, lift: 0.3,
  vertex: ({ origin, age, scale, rnd, pid, time, seed }) => {
    const spot = pid.div(count / SPOTS).floor(), h1 = spot.mul(3.1).add(seed.mul(9)).sin().mul(43758.5).fract(), h2 = spot.mul(7.7).add(seed.mul(5)).sin().mul(43758.5).fract();
    const base = origin.add(vec3(h1.sub(0.5).mul(scale.mul(0.7)), 0, h2.sub(0.5).mul(scale.mul(0.7))));
    const phase = time.mul(float(1.6).add(rnd(1))).add(rnd(2)).fract();
    const on = age.greaterThan(0.35).and(age.lessThan(FIRES_S));
    const fade = float(1).sub(age.smoothstep(FIRES_S - 3, FIRES_S));
    const at = base.add(vec3(rnd(3).sub(0.5).mul(3), phase.mul(7).add(1), rnd(4).sub(0.5).mul(3)));
    return { at, size: float(5).add(rnd(5).mul(4)).mul(float(1).sub(phase.mul(0.5))), life: select(on, phase, float(2)), turn: rnd(6).mul(0.6).sub(0.3), data: vec4(fade, rnd(7), 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const shape = softRound(q, data.y, life, 0.5);
    return { rgb: fireColour(float(0.62).sub(life.mul(0.5))).mul(shape).mul(float(1).sub(life)).mul(data.x).mul(0.75), a: float(0) };
  },
});

// ------------------------------------------------------------------------------------------------ flipbook (A, D)

/** A sheet of baked frames (bake.ts): its texture, its frames a side. */
export function sheet(url: string) {
  const tex = new THREE.TextureLoader().load(url);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  return tex;
}
/** Frame `f` (0 to 1 over the sheet, blended between frames) of `tex` at the quad's point `q`: R emitted light, G lit
 * smoke, B temperature, A coverage. */
const frame = (tex: THREE.Texture, q: N<'vec2'>, f: N, loop = false) => {
  const T = 8, k = f.clamp(0, 0.9999).mul(T * T - 1), k0 = k.floor(), k1 = loop ? k0.add(1).mod(T * T) : min(k0.add(1), T * T - 1), w = k.fract();
  const at = (kk: N) => { const col = kk.mod(T), row = kk.div(T).floor(); return vec2(col.add(q.x.mul(0.47).add(0.5)).div(T), float(1).sub(row.add(1).sub(q.y.mul(0.47).add(0.5)).div(T))); };
  return mix(texture(tex, at(k0)), texture(tex, at(k1)), w);
};
/** A baked fire-and-smoke texel coloured: the emitted light by its temperature, the smoke lit; premultiplied. */
const bakedColour = (s: N<'vec4'>, albedo: N<'vec3'>, gain: N | number = 1) => {
  const E = s.x.div(max(0.004, float(1).sub(s.x))), T = s.z;
  const emit = fireColour(T).mul(E).mul(gain);
  const lit = albedo.mul(SKY.mul(0.45).mul(s.w).add(SUN.mul(s.y)));
  return emit.add(lit);
};

/** The fireball of a few big cards playing the baked fireball, each its own pace and turn. */
export const fireballFlipbook = (tex: THREE.Texture, count = 7): ParticleSpec => ({
  count, lift: 0.5, order: 9,
  vertex: ({ origin, age, scale, rnd, pid }) => {
    const t = age.sub(pid.mul(0.035)).max(0), life = t.div(float(2.4).add(rnd(1).mul(1.2)));
    const main = pid.lessThan(1);
    const off = vec3(rnd(2).sub(0.5), rnd(3).mul(0.4), rnd(4).sub(0.5)).mul(scale.mul(0.45));
    const at = origin.add(select(main, vec3(0, 0, 0), off)).add(vec3(0, scale.mul(0.35).add(scale.mul(0.5).mul(life)), 0)).add(wind.mul(t.mul(0.5)));
    const size = scale.mul(select(main, float(1.9), float(1.1).add(rnd(5).mul(0.5))));
    return { at, size, life, turn: rnd(6).mul(6.28), data: vec4(rnd(7), 0, 0, 0) };
  },
  fragment: ({ q, life }) => {
    const s = frame(tex, q, life.mul(0.95)), fade = float(1).sub(life.smoothstep(0.8, 1));
    return { rgb: bakedColour(s, SMOKE, 1.5).mul(fade), a: s.w.mul(fade) };
  },
});
/** The column of baked smoke puffs; its foot lit by the fires. */
export const columnFlipbook = (tex: THREE.Texture, count = Math.ceil(COLUMN.s / COLUMN.every)): ParticleSpec => ({
  ...columnSoft(count),
  fragment: ({ q, life, data }) => {
    const s = frame(tex, q, life.mul(0.92).add(0.04)), fade = life.smoothstep(0, 0.05).mul(0.95);
    const foot = float(1).sub(life.smoothstep(0, 0.1)).mul(float(1).sub(data.x.smoothstep(FIRES_S - 4, FIRES_S)));
    const rgb = bakedColour(s, SMOKE).add(vec3(1.2, 0.35, 0.06).mul(foot).mul(s.w).mul(0.6));
    return { rgb: rgb.mul(fade), a: s.w.mul(fade) };
  },
});
/** The earth plume played from the smoke sheet in the earth's colour, faster. */
export const dirtFlipbook = (tex: THREE.Texture, count = 12): ParticleSpec => ({
  ...dirtPlume(count),
  fragment: ({ q, life }) => {
    const s = frame(tex, q, life.mul(0.9)), fade = float(1).sub(life.smoothstep(0.6, 1));
    return { rgb: bakedColour(s, EARTH.mul(0.45)).mul(fade), a: s.w.mul(fade).mul(0.95) };
  },
});
/** The ground fires: a looping baked flame per spot, flickering in size. */
export const flamesFlipbook = (tex: THREE.Texture, count = SPOTS): ParticleSpec => ({
  count, order: 9,
  vertex: ({ origin, age, scale, rnd, time }) => {
    const base = origin.add(vec3(rnd(1).sub(0.5).mul(scale.mul(0.7)), 0, rnd(2).sub(0.5).mul(scale.mul(0.7))));
    const on = age.greaterThan(0.35).and(age.lessThan(FIRES_S));
    const h = float(7).add(rnd(3).mul(5)).mul(float(0.85).add(time.mul(float(9).add(rnd(4).mul(4))).sin().mul(0.15)));
    return { at: base.add(vec3(0, h.mul(0.45), 0)), size: h.mul(0.75), aspect: float(1), life: select(on, time.mul(float(0.9).add(rnd(5).mul(0.3))).add(rnd(6)).fract(), float(2)), data: vec4(float(1).sub(age.smoothstep(FIRES_S - 3, FIRES_S)), 0, 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const s = frame(tex, q, life, true);
    return { rgb: bakedColour(s, SMOKE, 0.8).mul(data.x), a: s.w.mul(data.x).mul(0.4) };
  },
});

// ------------------------------------------------------------------------------------------------ impostor (B)

/** A noisy sphere lit in the shader: its edge ragged by noise, its normal from the quad's point, the sun's light on
 * it; hot (data.x the temperature) veins of fire glowing through cracks. */
const impostor = ({ q, life, data }: Pixel, albedo: N<'vec3'>, tempGain = 1) => {
  const r2 = q.dot(q), nz = float(1).sub(r2).max(0).sqrt(), nrm = vec3(q, nz);
  const p = nrm.mul(1.7).add(vec3(data.y.mul(11), life.mul(-1.2), life.mul(0.6)));
  const n1 = mx_noise_float(p), n2 = mx_noise_float(p.mul(2.7).add(3.1)), n = n1.mul(0.65).add(n2.mul(0.35));
  const shape = float(1).sub(r2.sqrt().sub(n.mul(0.35)).smoothstep(0.62, 0.95));
  const bump = nrm.add(vec3(n1, n2, 0).mul(0.6)).normalize();
  const lam = bump.dot(sunView).mul(0.5).add(0.5).clamp(0, 1), cav = n.mul(0.45).add(0.75);
  const T = data.x.mul(float(0.5).add(nz.mul(0.6))).add(n1.sub(0.5).mul(0.5).mul(data.x)).clamp(0, 1);
  const emit = fireColour(T).mul(T.smoothstep(0.08, 0.45)).mul(1.0 * tempGain);
  const cover = shape.mul(data.z);
  return { rgb: emit.mul(shape).add(albedo.mul(SKY.mul(0.45).add(SUN.mul(lam.pow(1.5)))).mul(cav).mul(cover)), a: cover };
};
/** The fireball of noisy lit spheres: a few big ones swelling and rising, cooling to black-brown smoke. */
export const fireballImpostor = (count = 9): ParticleSpec => ({
  count, lift: 0.5, order: 9,
  vertex: ({ origin, age, scale, rnd, pid }) => {
    const t = age.sub(pid.mul(0.03)).max(0), life = t.div(float(2.2).add(rnd(1).mul(1.2)));
    const g = float(1).sub(t.mul(-5).exp());
    const off = vec3(rnd(2).sub(0.5), rnd(3).mul(0.6), rnd(4).sub(0.5)).mul(scale.mul(0.55)).mul(g);
    const at = origin.add(off).add(vec3(0, scale.mul(0.25).add(scale.mul(0.55).mul(life)), 0)).add(wind.mul(t.mul(0.5)));
    const size = scale.mul(float(0.55).add(rnd(5).mul(0.35))).mul(float(0.45).add(g.mul(0.75)).add(life.mul(0.4)));
    const T = float(1.35).sub(life.mul(2.9)).sub(rnd(6).mul(0.25)).clamp(0, 1);
    return { at, size, life, turn: rnd(7).mul(6.28), data: vec4(T, rnd(8), float(1).sub(life.smoothstep(0.75, 1)), 0) };
  },
  fragment: px => impostor(px, SMOKE),
});
/** The column of lit noisy spheres. */
export const columnImpostor = (count = Math.ceil(COLUMN.s / COLUMN.every)): ParticleSpec => ({
  ...columnSoft(count),
  vertex: p => { const v = columnSoft(count).vertex(p); return { ...v, data: vec4(float(0), p.rnd(6), v.life.smoothstep(0, 0.05).mul(float(1).sub(v.life.smoothstep(0.55, 1))).mul(0.9), p.age) }; },
  fragment: px => { const o = impostor(px, SMOKE); const foot = float(1).sub(px.life.smoothstep(0, 0.1)).mul(float(1).sub(px.data.w.smoothstep(FIRES_S - 4, FIRES_S))); return { rgb: o.rgb.add(vec3(1.2, 0.35, 0.06).mul(foot).mul(o.a).mul(0.5)), a: o.a }; },
});
/** The earth plume of lit noisy spheres. */
export const dirtImpostor = (count = 12): ParticleSpec => ({
  ...dirtPlume(count),
  vertex: p => { const v = dirtPlume(count).vertex(p); return { ...v, data: vec4(float(0), p.rnd(7), float(1).sub(v.life.smoothstep(0.3, 1)).mul(0.85), 0) }; },
  fragment: px => impostor(px, EARTH.mul(0.45)),
});
/** The ground fires as noise flames: a flame-shaped card, its noise scrolling up. */
export const flamesNoise = (count = SPOTS): ParticleSpec => ({
  ...flamesFlipbook(null as unknown as THREE.Texture, count),
  fragment: ({ q, life, data }) => {
    const y = q.y.mul(0.5).add(0.5), w = float(0.55).mul(float(1).sub(y).pow(0.9)).add(0.03);
    const n = mx_noise_float(vec3(q.x.mul(3), q.y.mul(2).sub(life.mul(6)), data.y.add(life))).mul(0.5).add(0.5);
    const shape = float(1).sub(q.x.abs().div(w).sub(n.sub(0.5).mul(1.4)).smoothstep(0.5, 1)).mul(y.smoothstep(0, 0.1)).mul(float(1).sub(y.add(n.sub(0.5).mul(0.6)).smoothstep(0.5, 0.95)));
    const T = float(1.1).sub(y.mul(1.1)).add(n.sub(0.5).mul(0.4)).clamp(0, 1);
    return { rgb: fireColour(T.mul(0.75)).mul(shape).mul(data.x).mul(0.9), a: float(0) };
  },
});
