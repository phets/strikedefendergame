/**
 * The explosion's particle layers (the video game's blast VFX, drawn by blasts.ts for booms.ts), as GPU particle specs
 * (gpuFx.ts). Sizes scale with the effect's `scale`, the fireball's width, m. Modelled on real bomb impacts seen from
 * far and from above (the owner's six photos, 2026-12-13: "too many particles ... too much like fireworks"): a short,
 * dense fireball close to the ground that dies fast, thick dark smoke that rolls up out of it and soon dominates, a
 * tan dust skirt round its foot, a few dark chunks and the small pale puffs where they land. No sparks, no streaks,
 * no embers. In the order they show:
 *
 * - **core**: a hot ball for a fifth of a second, the glare's source;
 * - **fireball**: a few cards playing the baked fireball sheet (assets/fx/fire.png), compact and short, with hot puffs
 *   inside it cooling from yellow through orange to dark smoke within a second;
 * - **billows**: dense, dark cards of the baked smoke sheet (assets/fx/smoke.png) rolling up through the fireball (drawn
 *   over it, the fire showing between them), lit orange from below while it burns, swelling, drifting downwind;
 * - **skirt**: the earth kicked out low along the ground round the foot, clumps of the dirt atlas (dirtAtlas.ts), most
 *   along a few spokes of the blast's own, bursting out and settling within about two seconds (DIRT_LIFE);
 * - **chunks**: a few big dark-brown pieces on low arcs along the same spokes, shown once clear of the fireball, and a
 *   pale clump of earth where each lands;
 * - **column**: the smoke sheet puffed up a thinner column leaning downwind afterwards.
 *
 * No ground fires: at the play camera their flames read as glowing points, embers (the art director, 2026-12-13).
 * Fire gives the glare its light (`glow`); smoke and dust cover it. Its colour runs from a deep orange-red in its
 * crevices and at its edges through saturated orange to yellow in small hot cores, never white (FIRE_HOT), its light
 * soft-capped (FIRE_SOFT), its lobes broken by darker crevices (`lobes`): white-hot, a bomb's fireball washed the close
 * frames out; capped flat, it was a smooth peach blob (the art director, 2026-12-13). Its glare light is held at
 * GLOW_LUM: enough for postChain.ts to give the fire its saturation back after AgX (look/glare.ts, full at 0.45),
 * under the bloom's threshold (0.5), so it does not bloom a halo.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { atan, cameraViewMatrix, cos, float, fract, max, min, mix, mx_noise_float, select, sin, texture, vec2, vec3, vec4 } from 'three/tsl';
import { fireColour, flight, fxSunAngle, fxSunTurn, upDir, WIND, type ParticleSpec } from './gpuFx';
import { DIRT, dirtTexel } from './dirtAtlas';

type N<T extends string = 'float'> = THREE.Node<T>;

/** Smoke's colours (linear): the dark smoke's albedo, the chunks', the kicked-up dust's, the landing puffs', the spray's,
 * the sun's light and the sky's. */
const SMOKE = vec3(0.035, 0.032, 0.03), CHUNK = vec3(0.07, 0.05, 0.035), PALE = vec3(0.5, 0.46, 0.4), SPRAY = vec3(0.62, 0.66, 0.68), SUN = vec3(2.2, 2.0, 1.75), SKY = vec3(0.5, 0.56, 0.66);
/** The wind as a vector of three's frame. */
const wind = vec3(WIND[0], 0, -WIND[1]);
/** The column: how long it is fed, s, a puff every this many s, each puff's life, s, its rise over the scale, /s. */
export const COLUMN = { s: 5, every: 0.55, life: 8, rise: 0.36 } as const;
/** A baked card's turn on the screen: the sun's (gpuFx.ts fxSunTurn: lit from the real sun, turning with the world as
 * the camera goes round) and a jitter of its own of at most `spread` rad either way, from its random number `r`. */
const sunTurned = (r: N, spread = 0.45) => fxSunTurn.add(r.sub(0.5).mul(spread * 2));
/** The longest any layer lives after its blast, s (booms.ts keeps a blast this long). */
export const BLAST_S = COLUMN.s + COLUMN.life + 1;

/** A life share kept on land and ended at once (2: not drawn) where the effect went off on water (`wet`): the smoke
 * and the earth that a blast on water does not make (the owner, 2026-11-30: "the only possible fires on the
 * water can be from a wreck that hasn't sunk yet, or petrol spills that catch fire"). */
// (`wet`: 0 on land, 1 on water, 2 on water still feeding its smoke column, a wreck's pop afloat; -1 on land with no
// ground fires, a vehicle's pop, its fires its wreck's on the hull; blasts.ts. Mixed toward the spray clamped 0 to 1.)
const dry = (life: N, wet: N): N => select(wet.greaterThan(0.5), float(2), life);
/** What is left of the fire's light and smoke at life share `life` where the blast went off on water (`wet`): its first
 * share only, a brief flash, faded out by FLASH_WET of its life (the lead, 2026-12-01: "keep only a brief flash"); 1 on
 * land. */
const flashOnly = (life: N, wet: N): N => select(wet.greaterThan(0.5), float(1).sub(life.smoothstep(FLASH_WET[0], FLASH_WET[1])), float(1));
/** The fire's life shares on water over which it fades: about half a second of the fireball's, a third of the puffs'. */
const FLASH_WET = [0.12, 0.3] as const;

/** The hottest the blasts' fire is drawn (fireColour's temperature: deep yellow-orange, short of its white), the most
 * light a texel of the baked fireball gives (its E), and the share of its light sent to the glare. */
const FIRE_HOT = 0.74, FIRE_SOFT = 0.4, GLOW_LUM = 0.48;
/** A fire's light as the glare gets it: its colour, its luminance held at GLOW_LUM at most. */
const toGlare = (emit: N<'vec3'>): N<'vec3'> => emit.mul(min(1, float(GLOW_LUM).div(max(0.001, emit.dot(vec3(0.2126, 0.7152, 0.0722)))))) as N<'vec3'>;
/** The fire's lobes at the quad's point `q`: 1 on a lobe, 0 down a crevice between them (noise, rolling with `life`). */
const lobes = (q: N<'vec2'>, seed: N, life: N): N => mx_noise_float(vec3(q.mul(2.4), seed.mul(11).add(life.mul(0.8)))).add(mx_noise_float(vec3(q.mul(5.2), seed.mul(5).add(life))).mul(0.4)).smoothstep(-0.35, 0.35);
/** The baked fireball's light and lit smoke (as `baked`) at the quad's point `q`: its temperature scaled to stop short
 * of white (yellow only where the sheet is hottest), cooler and darker down its crevices; its light soft-capped. */
const bakedFire = (s: N<'vec4'>, albedo: N<'vec3'>, q: N<'vec2'>, seed: N, life: N) => {
  const E = s.x.div(max(0.004, float(1).sub(s.x))), k = lobes(q, seed, life);
  const T = min(s.z.mul(0.8).sub(float(1).sub(k).mul(0.22)), FIRE_HOT).max(0.12);
  const light = E.div(E.mul(FIRE_SOFT).add(1)).mul(mix(float(0.35), float(1), k));
  return { emit: fireColour(T).mul(light), lit: albedo.mul(SKY.mul(0.45).mul(s.w).add(SUN.mul(s.y))).mul(mix(float(0.6), float(1), k)) };
};

/** A soft round with a ragged edge: 1 inside, 0 outside. */
const softRound = (q: N<'vec2'>, seed: N, life: N, rag = 0.35) => {
  const n = mx_noise_float(vec3(q.mul(1.8), seed.mul(17).add(life.mul(1.5))));
  return float(1).sub(q.length().smoothstep(float(0.3).add(n.mul(rag)), 1));
};

// ------------------------------------------------------------------------------------------------ the fire

/** The core: a couple of hot balls swelling for a fifth of a second inside the fireball, the glare's source. */
export const core = (): ParticleSpec => ({
  count: 2, lifeS: 0.4, lift: 0.8, order: 12,
  vertex: ({ origin, age, scale, random, pid }) => {
    const life = age.div(float(0.16).add(random(1).mul(0.1)));
    const off = vec3(random(2).sub(0.5), random(3).mul(0.4), random(4).sub(0.5)).mul(scale.mul(0.2)).mul(select(pid.lessThan(1), float(0), float(1)));
    const at = origin.add(vec3(0, scale.mul(0.2), 0)).add(off);
    const size = scale.mul(float(0.22).add(random(5).mul(0.1))).mul(float(0.6).add(age.mul(-18).exp().oneMinus().mul(0.5)));
    return { at, size, life, turn: random(6).mul(6.28), data: vec4(random(7), 0, 0, 0) };
  },
  fragment: ({ q, life }) => {
    const r = q.length(), fall = float(1).sub(r.smoothstep(0, 1)).pow(1.6), heart = float(1).sub(r.smoothstep(0, 0.45));
    const T = float(FIRE_HOT).sub(life.mul(0.3)).sub(r.mul(0.25)), light = fireColour(T).mul(fall.mul(0.5).add(heart.mul(0.5))).mul(float(1).sub(life.smoothstep(0.5, 1)));
    return { rgb: light, a: float(0), glow: toGlare(light) };
  },
});

/** The hot puffs inside the fireball: thrown out a little, held by drag, cooling from white to dark smoke within a
 * second, then rolling up with the billows. */
export const hotPuffs = (count = 14): ParticleSpec => ({
  count, lifeS: 3, lift: 0.5, order: 11, thins: true,
  vertex: ({ origin, age, scale, random }) => {
    const t = age.sub(random(0).mul(0.05)).max(0), v = upDir(random(1), random(2), 0.2).mul(scale.mul(float(0.7).add(random(3).mul(0.8))));
    const at = flight(origin.add(vec3(0, scale.mul(0.12), 0)), v, 6, -6, t);
    const life = t.div(float(1.6).add(random(5).mul(1.0)));
    const size = scale.mul(float(0.26).add(random(4).mul(0.18))).mul(float(0.5).add(float(1).sub(t.mul(-4).exp()).mul(1.1)));
    // (Cooled by its age, s, not its life share: the fire is gone within a second, the smoke stays.)
    const T = float(1.05).sub(t.mul(1.25)).sub(random(6).mul(0.25)).sub(at.sub(origin).length().div(scale).mul(0.4)).clamp(0, 1);
    return { at, size, life, turn: random(7).mul(6.28), data: vec4(T, random(8), 0, 0) };
  },
  fragment: ({ q, life, data, wet }) => {
    const shape = softRound(q, data.y, life).mul(flashOnly(life, wet));
    // (Cooler and darker at its edge and down the noise's crevices: a lobe of the fireball, not a smooth ball.)
    const k = lobes(q, data.y, life), T = min(data.x.mul(0.85).sub(q.length().mul(0.2)).sub(float(1).sub(k).mul(0.2)), FIRE_HOT).max(0);
    const emit = fireColour(T).mul(data.x.smoothstep(0.05, 0.3)).mul(shape).mul(mix(float(0.35), float(0.9), k));
    const cover = shape.mul(float(0.45).add(float(0.5).mul(float(1).sub(T)))).mul(float(1).sub(life.smoothstep(0.5, 1)));
    const lit = SMOKE.mul(SKY.mul(0.6).add(SUN.mul(q.y.mul(0.35).add(0.45).clamp(0, 1))));
    return { rgb: emit.add(lit.mul(cover)), a: cover, glow: toGlare(emit) };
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

/** The fireball: a few cards playing the baked fireball, compact and low, each its own pace and turn, gone within two
 * seconds into the billows. */
export const fireball = (tex: THREE.Texture, count = 5): ParticleSpec => ({
  count, lifeS: 2.4, lift: 0.5, order: 9,
  vertex: ({ origin, age, scale, random, pid }) => {
    const t = age.sub(pid.mul(0.04)).max(0), life = t.div(float(1.3).add(random(1).mul(0.6)));
    const main = pid.lessThan(1);
    const off = vec3(random(2).sub(0.5), random(3).mul(0.45), random(4).sub(0.5)).mul(scale.mul(0.6));
    const at = origin.add(select(main, vec3(0, 0, 0), off)).add(vec3(0, scale.mul(0.25).add(scale.mul(0.3).mul(life)), 0)).add(wind.mul(t.mul(0.4)));
    const size = scale.mul(select(main, float(0.95), float(0.5).add(random(5).mul(0.3)))).mul(float(0.45).add(t.mul(-9).exp().oneMinus().mul(0.55)));
    return { at, size, life, turn: sunTurned(random(6)), data: vec4(random(7), 0, 0, 0) };
  },
  fragment: ({ q, life, data, wet }) => {
    const s = frame(tex, q, life.mul(0.8)), fade = float(1).sub(life.smoothstep(0.55, 1)).mul(flashOnly(life, wet)), c = bakedFire(s, SMOKE, q, data.x, life);
    return { rgb: c.emit.add(c.lit).mul(fade), a: s.w.mul(fade), glow: toGlare(c.emit.mul(fade)) };
  },
});

// ------------------------------------------------------------------------------------------------ the smoke

/** The billows: dense dark smoke rolling up through the fireball within its first half second (drawn over it: the
 * fire shows between them, as in the photos), lit orange from below while the fire burns, swelling, rising slowly and drifting downwind: what a real impact is mostly made of after its
 * first second. Fewer in a carpet's or a stick's many blasts (`busy`), so a line of them is not one black wall. */
export const billows = (tex: THREE.Texture, count = 7): ParticleSpec => ({
  count, lifeS: 10, lift: 0.3, order: 10,
  vertex: ({ origin, age, scale, random, pid, busy, wet }) => {
    const born = pid.mul(0.06).add(0.05), t = age.sub(born), fed = random(9).lessThan(busy.mul(0.5).add(0.5)).or(pid.lessThan(3));
    const life = dry(select(fed, t.div(float(6.5).add(random(4).mul(2.5))), float(2)), wet);
    const az = random(1).mul(6.28), r = random(2).sqrt().mul(scale.mul(0.35));
    const up = scale.mul(float(0.2).add(random(3).mul(0.2))).add(scale.mul(0.55).mul(float(1).sub(t.max(0).mul(-0.7).exp()))).add(scale.mul(0.03).mul(t));
    const at = origin.add(vec3(az.cos().mul(r), up, az.sin().mul(r))).add(wind.mul(t.max(0).mul(0.8)));
    const size = scale.mul(float(0.5).add(random(5).mul(0.3))).mul(float(0.45).add(float(1).sub(t.max(0).mul(-1.1).exp()).mul(0.85)));
    return { at, size, life, turn: sunTurned(random(6)).add(t.mul(random(7).sub(0.5).mul(0.1))), data: vec4(t, random(8), 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const s = frame(tex, q, life.mul(0.7).add(0.12)), fade = life.smoothstep(0, 0.02).mul(float(1).sub(life.smoothstep(0.45, 1))).mul(0.95);
    // (The fire under it shows through its lower side for its first second, as in the photos.)
    const under = float(1).sub(data.x.smoothstep(0.3, 1.4)).mul(float(1).sub(q.y.mul(0.5).add(0.5)).pow(1.5)).mul(s.w);
    const c = baked(s, SMOKE), glow = vec3(0.62, 0.095, 0.0).mul(under).mul(0.9);
    return { rgb: c.lit.add(glow).mul(fade), a: s.w.mul(fade), glow: glow.mul(fade) };
  },
});

/** The earth thrown up, drier and lighter or darker and wetter (a puff's tint mixes the two). */
const DRY = vec3(0.32, 0.245, 0.15), WET_SOIL = vec3(0.13, 0.1, 0.065);
/** A blast's own random number `k` (0 to 1): the same for all its particles (its seed's). */
const blastRandom = (seed: N, k: N | number): N => fract(sin(seed.mul(91.71).add((typeof k === 'number' ? float(k) : k).mul(12.345)).add(3.3)).mul(43758.5453));
/** The spokes a blast throws its earth along most (real dirt sprays in a few rays and clumps, never an even ring). */
const SPOKES = 3;
/** The way particle (`random`) of a blast (`seed`) is thrown, rad round the up axis, and whether along one of its
 * spokes (a share `onShare` of them, within ±`jitter` rad of it): the spokes each blast's own, unevenly spaced. */
const throwOf = (seed: N, random: (k: number) => N, onShare: number, jitter: number) => {
  const spoke = random(20).mul(SPOKES).floor(), isOn = random(21).lessThan(onShare);
  const along = blastRandom(seed, 0).mul(Math.PI * 2).add(spoke.mul((Math.PI * 2) / SPOKES)).add(blastRandom(seed, spoke.add(1)).sub(0.5).mul(1.4));
  return { az: select(isOn, along.add(random(22).sub(0.5).mul(jitter * 2)), random(22).mul(Math.PI * 2)), isOn };
};
/** The screen's turn of the ground's way `az` (rad round the up axis, three's x toward z), and how much of a length along
 * it the screen shows (1 seen from straight above, less from the side). */
const onScreen = (az: N) => {
  const d = cameraViewMatrix.mul(vec4(cos(az), 0, sin(az), 0)).xy;
  return { turn: atan(d.y, d.x), shown: d.length().min(1) };
};
/** The dirt's lives, s, least and most (each puff its own between them): the skirt's from its birth, a landing puff's
 * from its landing. A quick burst of earth that settles (the owner, 2026-12-15: lasting 3.5 to 7.5 s, then 1.8 to 3.4 s,
 * the clumps showed as sprites growing and drifting); its feed (`lifeS`) the skirt's longest birth past it. */
export const DIRT_LIFE = { skirt: [1.2, 2.2], landing: [0.9, 1.6], skirtFeedS: 2.6 } as const;
/** How fast a skirt's puff swells to its size, /s: most of it in its first half second (a burst, not a slow bloom). */
const SKIRT_SWELL = 3;
/** A dirt puff's four numbers: its shape (the atlas's), its soil (0 dry … 1 wet), the sun's angle on its card, its
 * opacity; `turn` its turn on the screen. */
const dirtData = (random: (k: number) => N, turn: N, opacity: N) => vec4(random(23).mul(DIRT.n).floor().min(DIRT.n - 1), random(24), fxSunAngle.sub(turn), opacity);
/** A dirt puff's colour and coverage at the quad's point `q` (data: dirtData), its life share `life` faded by `fade`;
 * thinning from its thinnest grain as it settles; on water (`wet`) the spray's colour. */
const dirtShade = (tex: THREE.Texture, q: N<'vec2'>, life: N, data: N<'vec4'>, wet: N, fade: N, soil: N<'vec3'>) => {
  const s = dirtTexel(tex, q, data.x), n = s.xy.mul(2).sub(1), sun = n.dot(vec2(cos(data.z), sin(data.z)));
  const cut = life.pow(1.5).mul(0.8).sub(0.35), a = s.w.mul(s.z.smoothstep(cut, cut.add(0.35))).mul(fade).mul(data.w);
  const albedo = mix(mix(soil, WET_SOIL, data.y), SPRAY, wet.clamp(0, 1)).mul(s.z.mul(0.45).add(0.78));
  return { rgb: albedo.mul(SKY.mul(0.5).add(SUN.mul(sun.mul(0.35).add(0.62).max(0.1)))).mul(a), a };
};

/** The skirt: earth kicked out low along the ground round the foot, bursting out and settling; each puff a clump of
 * the dirt atlas, most thrown along the blast's few spokes, stretched along its throw, further out, the rest clustered
 * round the foot; each its own shape, size, soil, opacity, birth and life (the owner, 2026-12-14: the puffs "too
 * obviously repetitions of the same sprite"); some of a blast's left out, so blasts differ in count too. On water, the
 * spray's white mist. */
export const skirt = (tex: THREE.Texture, count = 8): ParticleSpec => ({
  count, lifeS: DIRT_LIFE.skirtFeedS, order: 7, lift: 0.2,
  vertex: ({ origin, age, scale, random, seed }) => {
    const { az, isOn } = throwOf(seed, random, 0.65, 0.22), t = age.sub(random(0).mul(0.3)).max(0);
    const speed = scale.mul(select(isOn, float(1.8).add(random(3).mul(1.8)), float(0.9).add(random(3).mul(1))));
    const v = vec3(cos(az), float(0.04).add(random(2).mul(0.1)), sin(az)).mul(speed);
    // (Heavy earth: only a little of the wind's drift, and no rise; it settles where it was thrown.)
    const at = flight(origin.add(vec3(0, scale.mul(0.06), 0)), v, 2.2, 0, t).add(wind.mul(t.mul(0.25)));
    // (Up to a quarter of a blast's left out, by its own number: an uneven count round each.)
    const life = select(random(25).lessThan(blastRandom(seed, 7).mul(0.26)), float(2), t.div(float(DIRT_LIFE.skirt[0]).add(random(5).mul(DIRT_LIFE.skirt[1] - DIRT_LIFE.skirt[0]))));
    const size = scale.mul(float(0.2).add(random(4).pow(1.5).mul(0.45))).mul(float(0.45).add(float(1).sub(t.mul(-SKIRT_SWELL).exp()).mul(1.3)));
    const way = onScreen(az), turn = way.turn.add(random(6).sub(0.5).mul(select(isOn, float(0.5), float(1.6))));
    const stretch = select(isOn, float(1.3).add(random(8).mul(0.6)), float(1).add(random(8).mul(0.4)));
    return { at, size, life, turn, data: dirtData(random, turn, float(0.7).add(random(7).mul(0.3))), aspect: float(1).add(stretch.sub(1).mul(way.shown)) };
  },
  fragment: ({ q, life, data, wet }) => dirtShade(tex, q, life, data, wet, life.smoothstep(0, 0.05).mul(float(1).sub(life.smoothstep(0.3, 1))), DRY),
});

// ------------------------------------------------------------------------------------------------ the debris

/** The chunks each blast throws at most, and as many landing puffs (the art director, 2026-12-13: "5–8 larger chunks
 * thrown in a low arc, not a spray"); a stick's or a carpet's many blasts throw fewer each (`busy`). */
const CHUNKS = 6;
/** Whether chunk `pid` is thrown: all of a lone blast's, a couple of each of a stick's (`busy` 0.5), one of each of a
 * carpet's (a Mk 82 stick's ten blasts threw some fifty: a spray). */
const isThrown = (pid: N, busy: N) => pid.lessThan(max(1, busy.mul(busy).mul(CHUNKS)));
/** A chunk's launch (shared by the chunk and its landing puff: the same randoms): from `o`, its velocity, m/s, low (20°
 * to 45° up), and the pull, m/s², without drag, so where it lands is known. */
const chunkLaunch = (origin: N<'vec3'>, scale: N, seed: N, random: (k: number) => N) => {
  // (Most along the blast's spokes, as its skirt: the earth and its landing puffs thrown the same few ways.)
  const az = throwOf(seed, random, 0.7, 0.3).az, el = random(2).mul(0.36).add(0.34).asin();
  const v = vec3(az.cos().mul(el.cos()), el.sin(), az.sin().mul(el.cos())).mul(float(24).add(random(3).mul(18)).mul(scale.div(46).sqrt()));
  return { o: origin.add(vec3(0, 2, 0)), v, g: float(20), az };
};
/** When a chunk thrown at `v` from 2 m up comes down to its blast's ground, s. */
const landingS = (v: N<'vec3'>, g: N) => v.y.add(v.y.mul(v.y).add(g.mul(4)).sqrt()).div(g);

/** The fireball's reach round its blast, over the scale: a chunk inside it is not drawn while the fire burns (FIRE_OUT_S). */
const FIRE_REACH = 0.62, FIRE_OUT_S = 1.8;
/** The chunks: a few big dark-brown pieces tumbling on low arcs, lit warm by the fire near it; drawn only once outside
 * the fireball while it burns (black dots and squares in front of the bright fire were what the owner hates, the art
 * director, 2026-12-13); gone when they land. */
export const chunks = (count = CHUNKS): ParticleSpec => ({
  count, lifeS: 6, minPx: 3, order: 12,
  vertex: ({ origin, age, scale, random, wet, pid, busy, seed }) => {
    const t = age.max(0), { o, v, g } = chunkLaunch(origin, scale, seed, random), at = o.add(v.mul(t)).sub(vec3(0, g.mul(0.5).mul(t).mul(t), 0));
    // (How far out of the fireball, 0 inside to 1 well clear, or 1 once it has burnt out; its warm light by its age.)
    const from = at.sub(origin.add(vec3(0, scale.mul(0.3), 0))).length().div(scale), out = from.smoothstep(FIRE_REACH, FIRE_REACH + 0.15).max(t.smoothstep(FIRE_OUT_S - 0.3, FIRE_OUT_S));
    const warm = float(1).sub(t.smoothstep(0.6, FIRE_OUT_S)).mul(float(1).sub(from.smoothstep(FIRE_REACH, 1.6)));
    const life = dry(select(isThrown(pid, busy).and(out.greaterThan(0.01)), t.div(landingS(v, g)), float(2)), wet);
    return { at, size: float(3.5).add(random(4).mul(3)).mul(scale.div(46).sqrt()), life, turn: random(5).mul(6.28).add(t.mul(random(6).sub(0.5).mul(14))), data: vec4(random(7), out, warm, 0), aspect: float(0.6).add(random(8).mul(0.7)) };
  },
  fragment: ({ q, data }) => {
    const n = mx_noise_float(vec3(q.mul(2.5), data.x.mul(13)));
    const shape = float(1).sub(q.length().add(n.mul(0.45)).smoothstep(0.55, 0.85)).mul(data.y);
    // (Dark brown earth and metal lit by the sky and sun, and warm orange-brown by the fire near it: never black.)
    const lit = CHUNK.mul(SKY.mul(0.5).add(SUN.mul(q.y.mul(0.3).add(0.3)))).add(vec3(0.3, 0.1, 0.02).mul(data.z));
    return { rgb: lit.mul(shape), a: shape };
  },
});
/** The landing puffs: a small clump of earth splashed up where each chunk comes down, stretched along its flight,
 * swelling and fading; each its own shape of the dirt atlas, soil, size and opacity. */
export const landingPuffs = (tex: THREE.Texture, count = CHUNKS): ParticleSpec => ({
  count, lifeS: 7, order: 7, lift: 0.3, thins: true,
  vertex: ({ origin, age, scale, random, wet, pid, busy, seed }) => {
    const { o, v, g, az } = chunkLaunch(origin, scale, seed, random), land = landingS(v, g), t = age.sub(land);
    const at = vec3(o.x.add(v.x.mul(land)), origin.y, o.z.add(v.z.mul(land))).add(wind.mul(t.max(0).mul(0.5)));
    const life = dry(select(isThrown(pid, busy), t.div(float(DIRT_LIFE.landing[0]).add(random(9).mul(DIRT_LIFE.landing[1] - DIRT_LIFE.landing[0]))), float(2)), wet);
    const size = scale.mul(float(0.1).add(random(12).mul(0.09))).mul(float(0.4).add(float(1).sub(t.max(0).mul(-2.5).exp()).mul(1.1)));
    const way = onScreen(az), turn = way.turn.add(random(10).sub(0.5).mul(0.6));
    return { at: at.add(vec3(0, size.mul(0.35), 0)), size, life, turn, data: dirtData(random, turn, float(0.6).add(random(11).mul(0.3))), aspect: float(1).add(random(13).mul(0.8).mul(way.shown)) };
  },
  fragment: ({ q, life, data, wet }) => dirtShade(tex, q, life, data, wet, float(1).sub(life).pow(1.3), PALE.mul(0.62)),
});

// ------------------------------------------------------------------------------------------------ afterwards

/** The column: a baked smoke puff every COLUMN.every s, rising tall and slowing, swelling, leaning downwind. */
export const column = (tex: THREE.Texture, count = Math.ceil(COLUMN.s / COLUMN.every)): ParticleSpec => ({
  count, lifeS: BLAST_S, lift: 0.3, order: 7, thins: true,
  vertex: ({ origin, age, scale, random, pid, busy, wet }) => {
    // (A carpet's or a stick's many blasts feed fewer puffs each, by the share their busy number is thinned to (`busy`):
    // two dozen full columns side by side stood as one wall.)
    const born = pid.mul(COLUMN.every).add(0.3), t = age.sub(born), fed = random(9).lessThan(busy.mul(0.7).add(0.3)).and(wet.lessThan(0.5).or(wet.greaterThan(1.5)));
    const life = select(fed, t.div(COLUMN.life).mul(float(0.9).add(random(4).mul(0.2))), float(2));
    const rise = scale.mul(COLUMN.rise).mul(t).mul(float(1).sub(life.mul(0.4)));
    const at = origin.add(wind.mul(t.mul(1.2))).add(vec3(random(1).sub(0.5).mul(scale.mul(0.3)), scale.mul(0.45).add(rise), random(2).sub(0.5).mul(scale.mul(0.3))));
    const size = scale.mul(float(0.35).add(life.sqrt().mul(0.55))).mul(float(0.8).add(random(3).mul(0.4)));
    // (A slow roll of its own, a tenth of a turn over its life at most, so the light stays the sun's.)
    return { at, size, life, turn: sunTurned(random(5)).add(t.mul(random(7).sub(0.5).mul(0.08))), data: vec4(age, random(6), 0, 0) };
  },
  fragment: ({ q, life }) => {
    // (Thinner than it was: a carpet's columns in a town stood as one black wall over half of it and its ring, the owner's
    // shots of 2026-11-30; the play under it stays readable through it.)
    const s = frame(tex, q, life.mul(0.92).add(0.04)), fade = life.smoothstep(0, 0.04).mul(float(1).sub(life.smoothstep(0.55, 1))).mul(0.5);
    // (A wider falloff to the card's edge than the sheet's own: thin, big cards showed their round rims.)
    const rim = float(1).sub(q.length().smoothstep(0.35, 1)), c = baked(s, SMOKE);
    return { rgb: c.lit.mul(fade).mul(rim), a: s.w.mul(fade).mul(rim), glow: vec3(0) };
  },
});
