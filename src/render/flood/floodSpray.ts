/**
 * The flood's spray (in the strike video game; the owner's approval of 2026-12-02): stateless GPU particles
 * (gpuFx.ts), every one placed by the time, so a scrub or a replay draws the same.
 *
 * - **The gap's mist:** big cards of the baked smoke sheet, white, boiling up from the breach and rolling downstream,
 *   a few emitters along the gap as it opens, for minutes, thinning as the lake's head falls.
 * - **The gap's spray:** white droplets flung downstream off the broken crest in arcs, looping.
 * - **The masonry:** the crest's blocks thrown out at the breach, falling into the torrent.
 * - **The front's spray:** a burst of brown spray at each cell (a share of them) where the water front reaches it, as the
 *   rules' table says it does.
 *
 * Each emitter (FxSpot) is its place and start; `sparks` carries the way downstream (rad, clockwise from north).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, max, mix, mx_noise_float, select, sin, cos, vec3, vec4 } from 'three/tsl';
import { createParticleLayer, flight, type FxSpot, type ParticleSpec } from '../units/explosions/gpuFx';
import { frame, baked } from '../units/explosions/blastLayers';

type N<T extends string = 'float'> = THREE.Node<T>;

/** The light on the spray: the sun's and the sky's (blastLayers.ts's), and its colours. */
const SUN = vec3(2.2, 2.0, 1.75), SKY = vec3(0.5, 0.56, 0.66), WHITE = vec3(0.66, 0.68, 0.68), MUD = vec3(0.3, 0.25, 0.17), STONE = vec3(0.2, 0.19, 0.17);
/** How long the gap pours at full strength, then how long it takes to thin to a quarter, s. */
const POUR = { full: 45, thin: 240 } as const;

/** The way downstream at an emitter (its `sparks`, rad clockwise from north), three's frame. */
const downstream = (heading: N): N<'vec3'> => vec3(sin(heading), float(0), cos(heading).negate());
/** The gap's strength `age` s after it opened there: 1, then thinning to a quarter. */
const strength = (age: N): N => float(1).sub(age.sub(POUR.full).div(POUR.thin).clamp(0, 1).mul(0.75));
/** A soft round with a ragged edge (blastLayers.ts's). */
const softRound = (q: N<'vec2'>, seed: N, life: N, rag = 0.35): N => {
  const n = mx_noise_float(vec3(q.mul(1.8), seed.mul(17).add(life.mul(1.5))));
  return float(1).sub(q.length().smoothstep(float(0.3).add(n.mul(rag)), 1));
};

/** The gap's mist: cards looping every PERIOD s, each up and downstream, swelling. */
const mist = (tex: THREE.Texture, count = 16): ParticleSpec => {
  const PERIOD = 7;
  return {
    count, lifeS: POUR.full + POUR.thin + 60, order: 9, lift: 0.3,
    vertex: ({ origin, age, random, busy }) => {
      const cycle = age.div(PERIOD).add(random(0)), life = cycle.fract(), t = life.mul(PERIOD), down = downstream(busy.add(random(1).sub(0.5).mul(0.9)));
      const at = origin.add(down.mul(t.mul(float(5).add(random(2).mul(6))))).add(vec3(0, 1, 0).mul(t.mul(float(2.2).add(random(3).mul(2.5))))).add(vec3(random(4).sub(0.5), 0, random(5).sub(0.5)).mul(18));
      const size = float(10).add(random(6).mul(14)).mul(float(0.4).add(life.mul(1.5))).mul(strength(age).mul(0.7).add(0.3));
      // (Not before the gap opens, and none left once it has thinned past its time.)
      return { at, size, life: select(age.greaterThan(t), life, float(2)), turn: random(7).mul(6.28), data: vec4(strength(age), random(8), 0, 0) };
    },
    fragment: ({ q, life, data }) => {
      const s = frame(tex, q, life.mul(0.55).add(0.2)), c = baked(s, WHITE), fade = life.smoothstep(0, 0.15).mul(float(1).sub(life.smoothstep(0.55, 1))).mul(data.x);
      return { rgb: c.lit.mul(fade).mul(0.8), a: s.w.mul(fade).mul(0.6) };
    },
  };
};

/** The gap's spray: droplets flung downstream off the crest, falling, looping every 2.4 s. */
const spray = (count = 140): ParticleSpec => ({
  streaks: true,
  count, lifeS: POUR.full + POUR.thin + 60, order: 10, minPx: 2, thins: true,
  vertex: ({ origin, age, random, busy }) => {
    const PERIOD = 2.4, life = age.div(PERIOD).add(random(0)).fract(), t = life.mul(PERIOD), k = strength(age);
    const v = downstream(busy.add(random(1).sub(0.5).mul(0.8))).mul(float(9).add(random(2).mul(12)).mul(k.mul(0.5).add(0.5))).add(vec3(0, 1, 0).mul(float(3).add(random(3).mul(9))));
    const o = origin.add(vec3(random(4).sub(0.5).mul(22), random(5).mul(4), random(6).sub(0.5).mul(22)));
    const at = flight(o, v, 0.6, 9.8, t), tail = flight(o, v, 0.6, 9.8, t.sub(0.12).max(0));
    return { at, tail, size: float(1.2).add(random(7).mul(2.2)).mul(float(1).add(t)), life: select(age.greaterThan(t), life, float(2)), data: vec4(random(8), k, 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const shape = softRound(q, data.x, life, 0.5), a = shape.mul(float(1).sub(life.smoothstep(0.5, 1))).mul(data.y).mul(0.85);
    return { rgb: WHITE.mul(SKY.mul(0.55).add(SUN.mul(0.4))).mul(a), a };
  },
});

/** The crest's masonry thrown out at the breach: blocks tumbling downstream, gone into the torrent. */
const masonry = (count = 70): ParticleSpec => ({
  count, lifeS: 7, order: 8, lift: 0.2, minPx: 1.5,
  vertex: ({ origin, age, random, busy }) => {
    const t = age.sub(random(0).mul(1.5)).max(0), v = downstream(busy.add(random(1).sub(0.5).mul(1.1))).mul(float(4).add(random(2).mul(14))).add(vec3(0, 1, 0).mul(float(2).add(random(3).mul(10))));
    const o = origin.add(vec3(random(4).sub(0.5).mul(16), random(5).mul(3), random(6).sub(0.5).mul(16))), at = flight(o, v, 0.25, 9.8, t);
    // (Gone where it falls into the water below the crest.)
    const life = select(at.y.lessThan(origin.y.sub(float(18).add(random(7).mul(20)))), float(2), t.div(6));
    return { at, size: float(1.2).add(random(8).mul(2.6)), life: select(age.greaterThan(random(0).mul(1.5)), life, float(2)), turn: random(9).mul(6.28).add(t.mul(random(10).sub(0.5).mul(8))), data: vec4(random(11), 0, 0, 0) };
  },
  fragment: ({ q, data }) => {
    // (A rough block: a square with its corners knocked off.)
    const box = max(q.x.abs(), q.y.abs()), chip = mx_noise_float(vec3(q.mul(2.2), data.x.mul(13))).mul(0.25);
    const a = float(1).sub(box.add(chip).smoothstep(0.75, 0.85));
    const lit = STONE.mul(mix(float(0.7), float(1.3), data.x)).mul(SKY.mul(0.5).add(SUN.mul(q.y.mul(0.25).add(0.3))));
    return { rgb: lit.mul(a), a };
  },
});

/** The front's spray: a burst of brown water thrown up where the front reaches a cell, falling back, for 3.5 s. */
const frontSpray = (count = 36): ParticleSpec => ({
  count, lifeS: 4, order: 10, lift: 0.2, minPx: 1.5, thins: true,
  vertex: ({ origin, age, random, busy, scale }) => {
    const t = age.sub(random(0).mul(0.6)).max(0), v = downstream(busy.add(random(1).sub(0.5).mul(2.2))).mul(float(2).add(random(2).mul(5))).add(vec3(0, 1, 0).mul(float(2).add(random(3).mul(7)).mul(scale)));
    const o = origin.add(vec3(random(4).sub(0.5).mul(8), 0, random(5).sub(0.5).mul(8))), at = flight(o, v, 0.9, 9.8, t);
    const life = select(at.y.lessThan(origin.y.sub(0.5)).and(t.greaterThan(0.3)), float(2), t.div(float(2.2).add(random(6).mul(1.3))));
    return { at, size: float(2).add(random(7).mul(4)).mul(float(1).add(t.mul(1.1))).mul(scale), life, turn: random(8).mul(6.28), data: vec4(random(9), 0, 0, 0) };
  },
  fragment: ({ q, life, data }) => {
    const shape = softRound(q, data.x, life, 0.55), a = shape.mul(float(1).sub(life).pow(0.8)).mul(0.8);
    return { rgb: mix(MUD, WHITE, data.x.mul(0.6).add(life.mul(0.3))).mul(SKY.mul(0.5).add(SUN.mul(q.y.mul(0.25).add(0.35)))).mul(a), a };
  },
});

/** The spray's layers over `scene` (the baked smoke sheet `smoke` for the mist). */
export function createFloodSpray(scene: THREE.Scene, smoke: THREE.Texture) {
  const layers = { mist: createParticleLayer(scene, mist(smoke)), spray: createParticleLayer(scene, spray()), masonry: createParticleLayer(scene, masonry()), front: createParticleLayer(scene, frontSpray()) };
  return {
    /** This frame's emitters: the gap's along the crest (each from when the gap reaches it; the mist's those round the
     * breach), the breach's for the masonry, the first `fronts` of `front` (the front's cells). */
    place(gap: readonly FxSpot[], mist: readonly FxSpot[], breach: readonly FxSpot[], front: readonly FxSpot[], time: number, fronts: number): void {
      layers.mist.place(mist, time); layers.spray.place(gap, time); layers.masonry.place(breach, time); layers.front.place(front, time, fronts);
    },
    dispose(): void { for (const l of Object.values(layers)) l.dispose(); },
  };
}
