/**
 * The explosion's particle layers (the video game's blast VFX, drawn by blasts.ts for booms.ts), as GPU particle specs
 * (gpuFx.ts). Sizes scale with the effect's `scale`, the fireball's width, m. In the order they show:
 *
 * - **core**: a white-hot ball for the first third of a second, the brightest thing on screen (the glare's source);
 * - **fireball**: a few big cards playing the baked fireball sheet (assets/fx/fire.png), with hot puffs inside it
 *   cooling from white through yellow and orange to dark red and black-brown smoke;
 * - **sparks**: long hot streaks flung out radially through the fireball, falling, cooling;
 * - **chunks**: dark tumbling bits on high arcs, glowing at first, each with a short smoke trail;
 * - **dirt**: a crown of dark earth jets thrown up and outward, clods, and big earth cards hanging and falling;
 * - **column**: the baked smoke sheet (assets/fx/smoke.png) puffed up a tall column leaning downwind, its foot lit by
 *   the ground fires, embers rising in it;
 * - **ground fires**: a looping baked flame (assets/fx/flame.png) on a few spots.
 *
 * Fire gives the glare its light (`glow`); smoke and earth cover it.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { float, max, min, mix, mx_noise_float, select, texture, vec2, vec3, vec4 } from 'three/tsl';
import { fireColour, flight, fxSunTurn, upDir, WIND, type ParticleSpec } from './gpuFx';

type N<T extends string = 'float'> = THREE.Node<T>;

/** Smoke's colours (linear): the dark column's albedo, the earth's, the sun's light and the sky's. */
const SMOKE = vec3(0.035, 0.032, 0.03), EARTH = vec3(0.11, 0.08, 0.05), SPRAY = vec3(0.62, 0.66, 0.68), SUN = vec3(2.2, 2.0, 1.75), SKY = vec3(0.5, 0.56, 0.66);
/** The wind as a vector of three's frame. */
const wind = vec3(WIND[0], 0, -WIND[1]);
/** The column: how long it is fed, s, a puff every this many s, each puff's life, s, its rise over the scale, /s; the
 * ground fires' life, s. */
export const COLUMN = { s: 5, every: 0.55, life: 8, rise: 0.36 } as const, FIRES_S = 12;
/** A baked card's turn on the screen: the sun's (gpuFx.ts fxSunTurn: lit from the real sun, turning with the world as
 * the camera goes round) and a jitter of its own of at most `spread` rad either way, from its random number `r`. */
const sunTurned = (r: N, spread = 0.45) => fxSunTurn.add(r.sub(0.5).mul(spread * 2));
/** The longest any layer lives after its blast, s (booms.ts keeps a blast this long). */
export const BLAST_S = COLUMN.s + COLUMN.life + 1;

/** A life share kept on land and ended at once (2: not drawn) where the effect went off on water (`wet`): the fires,
 * the embers, the smoke and the earth that a blast on water does not make (the owner, 2026-11-30: "the only possible
 * fires on the water can be from a wreck that hasn't sunk yet, or petrol spills that catch fire"). */
// (`wet`: 0 on land, 1 on water, 2 on water still feeding its smoke column, a wreck's pop afloat; -1 on land with no
// ground fires, a vehicle's pop, its fires its wreck's on the hull; blasts.ts. Mixed toward the spray clamped 0 to 1.)
const dry = (life: N, wet: N): N => select(wet.greaterThan(0.5), float(2), life);
/** What is left of the fire's light and smoke at life share `life` where the blast went off on water (`wet`): its first
 * share only, a brief flash, faded out by FLASH_WET of its life (the lead, 2026-12-01: "keep only a brief flash"); 1 on
 * land. */
const flashOnly = (life: N, wet: N): N => select(wet.greaterThan(0.5), float(1).sub(life.smoothstep(FLASH_WET[0], FLASH_WET[1])), float(1));
/** The fire's life shares on water over which it fades: about half a second of the fireball's, a third of the puffs'. */
const FLASH_WET = [0.06, 0.18] as const;

/** A soft round with a ragged edge: 1 inside, 0 outside. */
const softRound = (q: N<'vec2'>, seed: N, life: N, rag = 0.35) => {
  const n = mx_noise_float(vec3(q.mul(1.8), seed.mul(17).add(life.mul(1.5))));
  return float(1).sub(q.length().smoothstep(float(0.3).add(n.mul(rag)), 1));
};

// ------------------------------------------------------------------------------------------------ the fire

/** The white-hot core: a few bright balls swelling for a third of a second, the glare's source. */
export const core = (): ParticleSpec => ({
  count: 4, lifeS: 0.6, lift: 0.8, order: 11,
  vertex: ({ origin, age, scale, random, pid }) => {
    const life = age.div(float(0.22).add(random(1).mul(0.16)));
    const off = vec3(random(2).sub(0.5), random(3).mul(0.5), random(4).sub(0.5)).mul(scale.mul(0.3)).mul(select(pid.lessThan(1), float(0), float(1)));
    const at = origin.add(vec3(0, scale.mul(0.3), 0)).add(off);
    const size = scale.mul(float(0.35).add(random(5).mul(0.22))).mul(float(0.6).add(age.mul(-14).exp().oneMinus().mul(0.6)));
    return { at, size, life, turn: random(6).mul(6.28), data: vec4(random(7), 0, 0, 0) };
  },
  fragment: ({ q, life }) => {
    const r = q.length(), fall = float(1).sub(r.smoothstep(0, 1)).pow(1.6), heart = float(1).sub(r.smoothstep(0, 0.45));
    const T = float(1).sub(life.mul(0.55)), light = fireColour(T).mul(fall.mul(0.9).add(heart.mul(1.6))).mul(float(1).sub(life.smoothstep(0.5, 1)));
    return { rgb: light, a: float(0), glow: light };
  },
});

/** The hot puffs inside the fireball: thrown out fast, held by drag, rising, cooling from white to smoke. */
export const hotPuffs = (count = 36): ParticleSpec => ({
  count, lifeS: 3, lift: 0.5, order: 10, thins: true,
  vertex: ({ origin, age, scale, random }) => {
    const t = age.sub(random(0).mul(0.05)).max(0), v = upDir(random(1), random(2), 0.15).mul(scale.mul(float(1.1).add(random(3).mul(1.3))));
    const at = flight(origin.add(vec3(0, scale.mul(0.15), 0)), v, 6, -9, t);
    const life = t.div(float(0.9).add(random(5).mul(1.0)));
    const size = scale.mul(float(0.28).add(random(4).mul(0.22))).mul(float(0.5).add(float(1).sub(t.mul(-5).exp()).mul(1.2)));
    const T = float(1.05).sub(life.mul(1.5)).sub(random(6).mul(0.3)).sub(at.sub(origin).length().div(scale).mul(0.5)).clamp(0, 1);
    return { at, size, life, turn: random(7).mul(6.28), data: vec4(T, random(8), 0, 0) };
  },
  fragment: ({ q, life, data, wet }) => {
    const shape = softRound(q, data.y, life).mul(flashOnly(life, wet));
    const T = data.x, emit = fireColour(T).mul(T.smoothstep(0.05, 0.3)).mul(shape).mul(1.2);
    const cover = shape.mul(float(0.25).add(float(0.6).mul(float(1).sub(T)))).mul(float(1).sub(life.mul(life)));
    const lit = SMOKE.mul(SKY.mul(0.6).add(SUN.mul(q.y.mul(0.35).add(0.45).clamp(0, 1))));
    return { rgb: emit.add(lit.mul(cover)), a: cover, glow: emit };
  },
});

/** A sheet of baked frames (tools/fxBench.mjs bake, packed to KTX2), its frames 8 a side. `isFlipped`: the texture
 * flipped on upload (a PNG; a KTX2 is not). Frame `f` (0 to 1 over the sheet, blended between frames) at the quad's
 * point `q`: R emitted light E / (1 + E), G lit smoke, B temperature, A coverage. */
export const frame = (tex: THREE.Texture, q: N<'vec2'>, f: N, loop = false) => {
  const T = 8, k = f.clamp(0, 0.9999).mul(T * T - 1), k0 = k.floor(), k1 = loop ? k0.add(1).mod(T * T) : min(k0.add(1), T * T - 1), w = k.fract();
  const at = (kk: N) => {
    const column = kk.mod(T), row = kk.div(T).floor(), down = row.add(1).sub(q.y.mul(0.47).add(0.5)).div(T);
    return vec2(column.add(q.x.mul(0.47).add(0.5)).div(T), tex.flipY ? float(1).sub(down) : down);
  };
  // (Faded out toward the card's edge: a late frame's smoke reaching its tile's border drew a square edge.)
  const s = mix(texture(tex, at(k0)), texture(tex, at(k1)), w), edge = float(1).sub(q.length().smoothstep(0.72, 1));
  return vec4(s.xyw.mul(edge), s.z).xywz as unknown as N<'vec4'>;
};
/** A baked fire-and-smoke texel's light (by its temperature) and its lit smoke, premultiplied. */
export const baked = (s: N<'vec4'>, albedo: N<'vec3'>, gain: N | number = 1) => {
  const E = s.x.div(max(0.004, float(1).sub(s.x))), T = s.z;
  return { emit: fireColour(T.mul(1.08)).mul(E).mul(gain), lit: albedo.mul(SKY.mul(0.45).mul(s.w).add(SUN.mul(s.y))) };
};

/** The fireball: a few big cards playing the baked fireball, each its own pace and turn, rolling up and downwind. */
export const fireball = (tex: THREE.Texture, count = 6): ParticleSpec => ({
  count, lifeS: 4, lift: 0.5, order: 9,
  vertex: ({ origin, age, scale, random, pid }) => {
    const t = age.sub(pid.mul(0.03)).max(0), life = t.div(float(2.6).add(random(1).mul(1.2)));
    const main = pid.lessThan(1);
    const off = vec3(random(2).sub(0.5), random(3).mul(0.5), random(4).sub(0.5)).mul(scale.mul(0.5));
    const at = origin.add(select(main, vec3(0, 0, 0), off)).add(vec3(0, scale.mul(0.35).add(scale.mul(0.7).mul(life)), 0)).add(wind.mul(t.mul(0.6)));
    const size = scale.mul(select(main, float(1.9), float(1.1).add(random(5).mul(0.5)))).mul(float(0.4).add(t.mul(-7).exp().oneMinus().mul(0.6)));
    return { at, size, life, turn: sunTurned(random(6)), data: vec4(random(7), 0, 0, 0) };
  },
  fragment: ({ q, life, wet }) => {
    const s = frame(tex, q, life.mul(0.95)), fade = float(1).sub(life.smoothstep(0.8, 1)).mul(flashOnly(life, wet)), c = baked(s, SMOKE, 1.3);
    return { rgb: c.emit.add(c.lit).mul(fade), a: s.w.mul(fade), glow: c.emit.mul(fade) };
  },
});

// ------------------------------------------------------------------------------------------------ the debris

/** The sparks: long hot streaks flung out radially and up, falling, cooling white to red. Light only. */
export const sparks = (count = 150): ParticleSpec => ({
  streaks: true,
  count, lifeS: 3.2, minPx: 2.6, order: 12, thins: true,
  vertex: ({ origin, age, scale, random, busy, wet }) => {
    const t = age.sub(random(0).mul(0.06)).max(0), v = upDir(random(1), random(2), 0.05).mul(float(60).add(random(3).mul(110)).mul(scale.div(46).sqrt()));
    const o = origin.add(vec3(0, scale.mul(0.2), 0));
    const at = flight(o, v, 1.2, 20, t), tail = flight(o, v, 1.2, 20, t.sub(float(0.12).add(random(9).mul(0.1))).max(0));
    // (None on water: no hot metal and stone thrown out of the sea.)
    const life = dry(select(random(11).lessThan(busy), t.div(float(0.9).add(random(4).mul(1.6))), float(2)), wet);
    return { at, tail, size: float(1.1).add(random(6).mul(0.8)), life, data: vec4(random(5), 0, 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const across = float(1).sub(q.x.abs().smoothstep(0.15, 1)), along = q.y.mul(0.5).add(0.5);
    const T = float(1).sub(life.mul(0.7)).sub(data.x.mul(0.15));
    const light = fireColour(T).mul(3).mul(across).mul(along.pow(1.2)).mul(float(1).sub(life.smoothstep(0.75, 1)));
    return { rgb: light, a: float(0), glow: light };
  },
});

/** A chunk's flight (shared by the chunk and its trail: the same randoms). */
const chunkAt = (origin: N<'vec3'>, scale: N, random: (k: number) => N, t: N) => {
  const v = upDir(random(1), random(2), 0.4).mul(float(30).add(random(3).mul(55)).mul(scale.div(46).sqrt()));
  return flight(origin.add(vec3(0, 2, 0)), v, 0.4, 22, t);
};
/** The chunks: dark tumbling bits on high arcs, glowing hot at first; gone when they land. */
export const chunks = (count = 30): ParticleSpec => ({
  count, lifeS: 6, minPx: 4, order: 11,
  vertex: ({ origin, age, scale, random, wet }) => {
    const t = age.max(0), at = chunkAt(origin, scale, random, t);
    const landed = at.y.lessThan(origin.y.sub(0.5)).and(t.greaterThan(0.3));
    return { at, size: float(3).add(random(4).mul(4)).mul(scale.div(46).sqrt()), life: dry(select(landed, float(2), t.div(5)), wet), turn: random(5).mul(6.28).add(t.mul(random(6).sub(0.5).mul(14))), data: vec4(t, random(7), 0, 0), aspect: float(0.6).add(random(8).mul(0.7)) };
  },
  fragment: ({ q, data }) => {
    const n = mx_noise_float(vec3(q.mul(2.5), data.y.mul(13)));
    const shape = float(1).sub(q.length().add(n.mul(0.45)).smoothstep(0.55, 0.85));
    const hot = float(1).sub(data.x.smoothstep(0.05, 0.45)).mul(float(1).sub(q.length().smoothstep(0, 0.5))), light = fireColour(float(0.65)).mul(hot).mul(shape).mul(1.2);
    return { rgb: vec3(0.02, 0.017, 0.015).mul(shape).add(light), a: shape, glow: light };
  },
});
/** The chunks' trails: a smoke streak behind each chunk, hot at first. */
export const chunkTrails = (count = 30): ParticleSpec => ({
  streaks: true,
  count, lifeS: 6, minPx: 3, order: 10,
  vertex: ({ origin, age, scale, random, wet }) => {
    const t = age.max(0), at = chunkAt(origin, scale, random, t), tail = chunkAt(origin, scale, random, t.sub(0.7).max(0));
    const landed = at.y.lessThan(origin.y.sub(0.5)).and(t.greaterThan(0.3));
    return { at, tail, size: float(3).add(t.mul(2.5)).mul(scale.div(46).sqrt()), life: dry(select(landed, float(2), t.div(3.5)), wet), data: vec4(t, 0, 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const across = float(1).sub(q.x.abs().smoothstep(0.1, 1)), along = q.y.mul(0.5).add(0.5);
    const a = across.mul(along.pow(0.8)).mul(float(1).sub(life)).mul(0.75);
    const hot = float(1).sub(data.x.smoothstep(0.05, 0.5)).mul(along.pow(3)), light = fireColour(float(0.5)).mul(hot).mul(across).mul(0.6);
    return { rgb: vec3(0.09, 0.085, 0.08).mul(a).add(light), a, glow: light };
  },
});

/** The crown: dark earth jets thrown up and outward round the blast, slowing, hanging, falling apart; on water, white
 * spray. */
export const dirtCrown = (count = 26): ParticleSpec => ({
  streaks: true,
  count, lifeS: 4, minPx: 3, order: 10, thins: true,
  vertex: ({ origin, age, scale, random, pid }) => {
    const t = age.sub(random(0).mul(0.04)).max(0), az = pid.add(random(1).mul(0.7)).div(count).mul(Math.PI * 2), el = float(0.6).add(random(2).mul(0.45));
    const v = vec3(az.cos().mul(el.cos()), el.sin(), az.sin().mul(el.cos())).mul(scale.mul(float(2.0).add(random(3).mul(1.2))));
    const o = origin.add(vec3(0, 1, 0)), at = flight(o, v, 1.0, 9, t), tail = flight(o, v, 1.0, 9, t.mul(0.45));
    return { at, tail, size: scale.mul(float(0.16).add(random(4).mul(0.1))).mul(float(1).add(t.mul(1.2))), life: t.div(float(2.2).add(random(5).mul(1.2))), data: vec4(random(6), 0, 0, 0) };
  },
  fragment: ({ q, life, data, wet }) => {
    const n = mx_noise_float(vec3(q.x.mul(3), q.y.mul(6), data.x.mul(9).add(life))).mul(0.5).add(0.5);
    const along = q.y.mul(0.5).add(0.5), taper = along.mul(0.6).add(0.4);
    const across = float(1).sub(q.x.abs().div(taper).add(n.mul(0.45)).smoothstep(0.3, 1));
    const ends = along.smoothstep(0, 0.4).mul(float(1).sub(along.add(n.mul(0.2)).smoothstep(0.7, 1)));
    const a = across.mul(ends).mul(float(1).sub(life.smoothstep(0.35, 1))).mul(0.95);
    return { rgb: mix(EARTH.mul(0.4), SPRAY, wet.clamp(0, 1)).mul(SKY.mul(0.55).add(SUN.mul(0.35))).mul(a), a };
  },
});

/** The clods: earth thrown up in a cone, falling back, thinning; on water, the spray's droplets, pale, falling back. */
export const dirtClods = (count = 50): ParticleSpec => ({
  count, lifeS: 5, order: 8, lift: 0.3, thins: true, minPx: 1.5,
  vertex: ({ origin, age, scale, random }) => {
    const t = age.sub(random(0).mul(0.05)).max(0), v = upDir(random(1), random(2), 0.45).mul(scale.mul(float(0.6).add(random(3).mul(1.1))));
    const at = flight(origin, v, 1.1, 18, t);
    const life = select(at.y.lessThan(origin.y.sub(1)).and(t.greaterThan(0.3)), float(2), t.div(float(2.5).add(random(5).mul(1.8))));
    return { at, size: float(2.5).add(random(4).mul(4.5)).mul(float(1).add(t.mul(0.8))).mul(scale.div(46)), life, turn: random(6).mul(6.28), data: vec4(random(7), 0, 0, 0) };
  },
  fragment: ({ q, life, data, wet }) => {
    const shape = softRound(q, data.x, life, 0.6);
    const a = shape.mul(float(1).sub(life).pow(0.7)).mul(mix(float(0.95), float(0.7), wet.clamp(0, 1)));
    return { rgb: mix(EARTH.mul(0.45), SPRAY, wet.clamp(0, 1)).mul(SKY.mul(0.5).add(SUN.mul(q.y.mul(0.3).add(0.35)))).mul(a), a };
  },
});

/** The earth cloud: big brown cards of the smoke sheet shot up and out, slowing, hanging, spreading; on water, the
 * spray's white mist. */
export const dirtCloud = (tex: THREE.Texture, count = 12): ParticleSpec => ({
  count, lifeS: 8, order: 8, lift: 0.4,
  vertex: ({ origin, age, scale, random }) => {
    const t = age.sub(float(0.1).add(random(0).mul(0.1))).max(0), v = upDir(random(1), random(2), 0.45).mul(scale.mul(float(1.0).add(random(3).mul(0.9))));
    const at = flight(origin, v, 2.4, 4, t).add(wind.mul(t.mul(0.6)));
    const life = t.div(float(3).add(random(5).mul(2)));
    return { at, size: scale.mul(float(0.3).add(random(4).mul(0.15))).mul(float(0.5).add(float(1).sub(t.mul(-1.5).exp()).mul(1.7))), life, turn: sunTurned(random(6)), data: vec4(random(7), 0, 0, 0) };
  },
  fragment: ({ q, life, wet }) => {
    const s = frame(tex, q, life.mul(0.9)), fade = float(1).sub(life.smoothstep(0.55, 1)), c = baked(s, mix(EARTH.mul(0.32), SPRAY, wet.clamp(0, 1)));
    return { rgb: c.lit.mul(fade), a: s.w.mul(fade).mul(0.97) };
  },
});

// ------------------------------------------------------------------------------------------------ afterwards

/** The column: a baked smoke puff every COLUMN.every s, rising tall and slowing, swelling, leaning downwind; its
 * foot lit by the fires. */
export const column = (tex: THREE.Texture, count = Math.ceil(COLUMN.s / COLUMN.every)): ParticleSpec => ({
  count, lifeS: BLAST_S, lift: 0.3, order: 7, thins: true,
  vertex: ({ origin, age, scale, random, pid, busy, wet }) => {
    // (A carpet's or a stick's many blasts feed fewer puffs each, by the share their sparks are thinned to (`busy`): two
    // dozen full columns side by side stood as one wall.)
    const born = pid.mul(COLUMN.every).add(0.3), t = age.sub(born), fed = random(9).lessThan(busy.mul(0.7).add(0.3)).and(wet.lessThan(0.5).or(wet.greaterThan(1.5)));
    const life = select(fed, t.div(COLUMN.life).mul(float(0.9).add(random(4).mul(0.2))), float(2));
    const rise = scale.mul(COLUMN.rise).mul(t).mul(float(1).sub(life.mul(0.4)));
    const at = origin.add(wind.mul(t.mul(1.2))).add(vec3(random(1).sub(0.5).mul(scale.mul(0.3)), scale.mul(0.45).add(rise), random(2).sub(0.5).mul(scale.mul(0.3))));
    const size = scale.mul(float(0.35).add(life.sqrt().mul(0.55))).mul(float(0.8).add(random(3).mul(0.4)));
    // (A slow roll of its own, a tenth of a turn over its life at most, so the light stays the sun's.)
    return { at, size, life, turn: sunTurned(random(5)).add(t.mul(random(7).sub(0.5).mul(0.08))), data: vec4(age, random(6), 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    // (Thinner than it was: a carpet's columns in a town stood as one black wall over half of it and its ring, the owner's
    // shots of 2026-11-30; the play under it stays readable through it.)
    const s = frame(tex, q, life.mul(0.92).add(0.04)), fade = life.smoothstep(0, 0.04).mul(float(1).sub(life.smoothstep(0.55, 1))).mul(0.5);
    const foot = float(1).sub(life.smoothstep(0, 0.06)).mul(float(1).sub(data.x.smoothstep(FIRES_S - 4, FIRES_S))).mul(float(1).sub(s.y.mul(4)).max(0));
    // (A wider falloff to the card's edge than the sheet's own: thin, big cards showed their round rims.)
    const rim = float(1).sub(q.length().smoothstep(0.35, 1)), c = baked(s, SMOKE), glow = vec3(0.62, 0.095, 0.0).mul(foot).mul(s.w).mul(0.35);
    return { rgb: c.lit.add(glow).mul(fade).mul(rim), a: s.w.mul(fade).mul(rim), glow: glow.mul(fade).mul(rim) };
  },
});

/** The embers: hot points carried up the column and downwind, flickering, dimming. Light only. */
export const embers = (count = 50): ParticleSpec => ({
  count, lifeS: 10, minPx: 1.8, order: 12, thins: true,
  vertex: ({ origin, age, scale, random, time, wet }) => {
    const t = age.sub(float(0.4).add(random(0).mul(3))), life = dry(t.div(float(3).add(random(1).mul(4))), wet);
    const up = scale.mul(COLUMN.rise).mul(float(0.5).add(random(2).mul(0.6)));
    const swirl = vec3(time.mul(float(1.5).add(random(3))).add(random(4).mul(6.28)).sin(), 0, time.mul(float(1.3).add(random(5))).cos()).mul(scale.mul(0.08));
    const at = origin.add(vec3(random(6).sub(0.5).mul(scale.mul(0.5)), scale.mul(0.3).add(up.mul(t)), random(7).sub(0.5).mul(scale.mul(0.5)))).add(wind.mul(t.mul(1.2))).add(swirl);
    return { at, size: float(0.5).add(random(8).mul(0.6)), life, data: vec4(random(9), time.mul(float(9).add(random(10).mul(9))).sin(), 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const dot = float(1).sub(q.length().smoothstep(0, 1)).pow(2), flick = data.y.mul(0.35).add(0.75);
    const light = fireColour(float(0.62).sub(life.mul(0.35)).sub(data.x.mul(0.1))).mul(dot).mul(flick).mul(2.5).mul(float(1).sub(life.smoothstep(0.6, 1)));
    return { rgb: light, a: float(0), glow: light };
  },
});

/** The ground fires: a looping baked flame on SPOTS spots inside the smoke's foot, flickering in size, dying out; none
 * of a vehicle's pop (`wet` -1: scattered round its wreck they stood on the grass like candles at a square's corners). */
const SPOTS = 4;
export const groundFires = (tex: THREE.Texture, count = SPOTS): ParticleSpec => ({
  count, lifeS: FIRES_S, order: 9,
  vertex: ({ origin, age, scale, random, time, wet }) => {
    const base = origin.add(vec3(random(1).sub(0.5).mul(scale.mul(0.7)), 0, random(2).sub(0.5).mul(scale.mul(0.7))));
    const on = age.greaterThan(0.35).and(age.lessThan(FIRES_S));
    const h = float(11).add(random(3).mul(8)).mul(scale.div(46).sqrt()).mul(float(0.85).add(time.mul(float(9).add(random(4).mul(4))).sin().mul(0.15)));
    return { at: base.add(vec3(0, h.mul(0.45), 0)), size: h.mul(0.8), life: select(wet.lessThan(-0.5), float(2), dry(select(on, time.mul(float(0.9).add(random(5).mul(0.3))).add(random(6)).fract(), float(2)), wet)), data: vec4(float(1).sub(age.smoothstep(FIRES_S - 3, FIRES_S)), 0, 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const s = frame(tex, q, life, true), c = baked(s, SMOKE, 0.55), light = c.emit.mul(data.x);
    return { rgb: light.add(c.lit.mul(data.x).mul(0.4)), a: s.w.mul(data.x).mul(0.4), glow: light };
  },
});
