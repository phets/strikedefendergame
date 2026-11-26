/**
 * The explosions (the owner, playing, 2026-11-27: "Explosions need to be MUCH MORE EPIC!"; spectacle and weight over
 * realism, held on integrated graphics), from the hits that landed (Snapshot.marks: where, when, the weapon's radius):
 * the rules burst a strike's hits all in one step, and the picture ripples each strike down its line (a gun's hits
 * walking along the strafe, a stick's bombs one after the other), each blast lighting the smoke of the last.
 *
 * By size (from the weapon's radius and how many hits came together): a gun run, a missile, a medium blast (the stick's
 * and the light guns' shells), a big one (the heavy bomber's and heavy guns'). Each one:
 *
 * 1. **a flash**, white-hot, for a few frames, and its light on the ground round it (an additive disc, no real light);
 * 2. **a fireball**, layered sprites growing fast, rolling up and darkening from white through orange to smoke, an
 *    orange core and a black edge, a bomb's about 36 m across (at the game's 1.5), drawn over the trees;
 * 3. **a shockwave**, a bright ring racing out on the ground, then a dust ring that hangs;
 * 4. **debris and sparks** on ballistic arcs with short glowing trails (flightFx.ts's hot streaks), dirt fountains for
 *    a gun's hits;
 * 5. **a smoke column**, dark, rising and leaning downwind, for 25 s (smoke.ts's loose puffs); the scorch stays
 *    (groundMarks.ts); a vehicle knocked out pops again a moment later (its burning wreck is smoke.ts's);
 * 6. **a camera shake**, by size and distance, none while paused (`shake`).
 *
 * Levels (the quality ladder, lookView.ts): `full` everything; `lite` (the laptop's rungs) fewer layers, pieces and
 * puffs; `least` (the lowest rung) the flash, the fireball and the shake only. Everything pooled, nothing made in play.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, smoothstep, uv, vec3 } from 'three/tsl';
import type { BurstPose, UnitPose, Xyz } from '../view';
import type { FxExtra } from './flightFx';
import { WIND, type LoosePuff } from './smoke';
import { uploadUsed } from '../uploadUsed';

/** A blast's size class: a gun's hit, a missile, a medium blast, a big one. */
type Kind = 'gun' | 'missile' | 'medium' | 'big';
/** The detail drawn: everything, the laptop's share, or the flash, fireball and shake only. */
export type BoomLevel = 'full' | 'lite' | 'least';

/** Each size's look: the fireball's width, m; its life, s; its layers; the flash's life, s; the debris pieces and their
 * speed, m/s; the shake on the screen, px; the gap between two blasts of one strike, s; whether it leaves a column. */
const SIZE: Readonly<Record<Kind, { d: number; life: number; layers: number; flash: number; debris: number; speed: number; shake: number; gap: number; column: boolean }>> = {
  gun: { d: 6, life: 0.45, layers: 2, flash: 0.06, debris: 3, speed: 14, shake: 0.6, gap: 0.035, column: false },
  missile: { d: 20, life: 1.2, layers: 5, flash: 0.08, debris: 10, speed: 22, shake: 3, gap: 0.1, column: true },
  medium: { d: 30, life: 1.6, layers: 6, flash: 0.09, debris: 14, speed: 26, shake: 4, gap: 0.11, column: true },
  big: { d: 40, life: 2.1, layers: 8, flash: 0.1, debris: 18, speed: 30, shake: 6, gap: 0.08, column: true },
};
/** The ground light's reach over the fireball's width, and its life, s; the shockwave's reach over the width, its
 * race out, s, and the dust ring's life, s; the column's life, s, a puff every this many s, each puff's life, s. */
const LIGHT = { reach: 1.8, s: 0.16 } as const, SHOCK = { reach: 2.2, s: 0.4, dust: 2.5 } as const, COLUMN = { s: 25, every: 0.7, life: 14 } as const;
/** How long the picture keeps a blast, s (its column's life and its last puff's); how long after a vehicle is seen
 * knocked out it pops again, s; the most shake, px. */
const KEEP_S = COLUMN.s + COLUMN.life, POP_S = 0.7, MOST_SHAKE = 10;
/** The most sprites of each layer. */
const MAX = { fire: 900, glow: 300, disc: 300, ring: 300 } as const;
/** The fireball's colours (linear, over 1 for the hot ones): white-hot, orange, deep red, smoke. */
const HEAT = { white: [2.4, 1.4, 0.35], orange: [1.9, 0.34, 0.02], red: [0.55, 0.05, 0.0], smoke: [0.04, 0.035, 0.03] } as const;

/** A seeded number in 0 … 1. */
const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

/** One blast as the picture keeps it: where, when it goes off (its strike's ripple added), its size, its seed. */
interface Boom { x: number; y: number; z: number; t: number; kind: Kind; seed: number }

/** A layer of instanced quads with a colour (rgb) and a strength or heat (a) each. */
function layer(scene: THREE.Scene, max: number, mat: THREE.MeshBasicNodeMaterial, flat: boolean) {
  const geo = new THREE.PlaneGeometry(1, 1);
  if (flat) geo.rotateX(-Math.PI / 2);
  const tint = new Float32Array(max * 4);
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 4).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  return { mesh, tint, attr: geo.getAttribute('aTint') as THREE.InstancedBufferAttribute, n: 0, max };
}

/** The explosions' layer, added to `scene`; `heightAt` the drawn ground. */
export function booms(scene: THREE.Scene, heightAt: (x: number, y: number) => number) {
  const t = attribute<'vec4'>('aTint', 'vec4'), d = uv().sub(0.5).mul(2), r = d.length();
  // The fireball: a ragged soft round, its colour by its heat (white, orange, red, smoke), darker at its edge.
  const fireMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  const n = mx_noise_float(vec3(uv().mul(3.2).add(t.z.mul(17)), t.x.mul(2.5))).add(mx_noise_float(vec3(uv().mul(7.5).add(t.z.mul(5)), t.x.mul(4))).mul(0.5));
  // (Hotter at its core than at its edge, broken by the noise: an orange core, a black edge.)
  const heat = t.x.sub(r.mul(0.45)).add(n.mul(0.18)).clamp(0, 1);
  const hot = mix(mix(mix(vec3(...HEAT.smoke), vec3(...HEAT.red), smoothstep(0.08, 0.3, heat)), vec3(...HEAT.orange), smoothstep(0.3, 0.6, heat)), vec3(...HEAT.white), smoothstep(0.7, 0.95, heat));
  fireMat.colorNode = hot.mul(float(1).sub(smoothstep(0.35, 0.95, r.add(n.mul(0.2))).mul(0.85)));
  fireMat.opacityNode = float(1).sub(smoothstep(float(0.42).add(n.mul(0.35)), 1, r)).mul(t.w);
  const fire = layer(scene, MAX.fire, fireMat, false);
  fire.mesh.renderOrder = 8;
  // The flash: additive, soft round.
  const glowMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.AdditiveBlending });
  glowMat.colorNode = vec3(t.x, t.y, t.z);
  glowMat.opacityNode = float(1).sub(smoothstep(0, 1, r)).pow(2).mul(t.w);
  const glows = layer(scene, MAX.glow, glowMat, false);
  glows.mesh.renderOrder = 9;
  // The flash's light on the ground: an additive disc lying on it.
  const discMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 });
  discMat.colorNode = vec3(t.x, t.y, t.z);
  discMat.opacityNode = float(1).sub(smoothstep(0, 1, r)).pow(1.5).mul(t.w);
  const discs = layer(scene, MAX.disc, discMat, true);
  // The shockwave and its dust: a ring lying on the ground, thin and bright racing out, then broad and dusty.
  const ringMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4 });
  ringMat.colorNode = vec3(t.x, t.y, t.z);
  ringMat.opacityNode = float(1).sub(smoothstep(0, 0.14, r.sub(0.84).abs())).mul(t.w).mul(float(1).sub(smoothstep(0.98, 1, r)));
  const rings = layer(scene, MAX.ring, ringMat, true);

  const kept = new Map<string, Boom>(), seenDead = new Set<string>(), pops: Boom[] = [];
  const rounds: { from: Xyz; to: Xyz; alpha: number; px?: number }[] = [], sparks: { at: Xyz }[] = [], flashes: { at: Xyz; age: number; px?: number }[] = [];
  const puffs: LoosePuff[] = [];
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s3 = new THREE.Vector3(), q = new THREE.Quaternion(), toCam = new THREE.Vector3();
  let level: BoomLevel = 'full', shakePx = 0;

  /** A new strike's hits (all burst in one step): sized, and rippled down their line. */
  const add = (group: BurstPose[]) => {
    const r0 = group[0]!.radius, kind: Kind = r0 <= 12 ? (group.length >= 8 ? 'gun' : 'missile') : r0 <= 30 ? 'medium' : 'big';
    // Down their line: from one end (the hit farthest from their middle) to the other.
    const mx = group.reduce((a, b) => a + b.x, 0) / group.length, my = group.reduce((a, b) => a + b.y, 0) / group.length;
    const end = group.reduce((a, b) => (Math.hypot(b.x - mx, b.y - my) > Math.hypot(a.x - mx, a.y - my) ? b : a));
    const order = [...group].sort((a, b) => Math.hypot(a.x - end.x, a.y - end.y) - Math.hypot(b.x - end.x, b.y - end.y));
    order.forEach((h, k) => {
      const seed = hash(h.x, h.y), key = `${h.t}:${h.x}:${h.y}`;
      kept.set(key, { x: h.x, y: h.y, z: h.z, t: h.t + k * SIZE[kind].gap * (0.8 + 0.4 * seed), kind, seed });
    });
  };

  /** Sprite `L` turned to the camera at `at` (three's frame), `size` m across, its tint. */
  const sprite = (L: ReturnType<typeof layer>, at: THREE.Vector3, size: number, a: number, b: number, c: number, w: number, camera: THREE.Camera) => {
    if (L.n >= L.max || w <= 0.003) return;
    m.compose(at, camera.quaternion, s3.set(size, size, 1));
    L.mesh.setMatrixAt(L.n, m);
    L.tint.set([a, b, c, w], L.n * 4);
    L.n++;
  };
  /** Flat quad `L` lying on the ground at (x, y), `rad` m in radius, its tint. */
  const flat = (L: ReturnType<typeof layer>, x: number, y: number, rad: number, a: number, b: number, c: number, w: number) => {
    if (L.n >= L.max || w <= 0.003) return;
    m.compose(p.set(x, heightAt(x, y) + 0.4, -y), q.identity(), s3.set(2 * rad, 1, 2 * rad));
    L.mesh.setMatrixAt(L.n, m);
    L.tint.set([a, b, c, w], L.n * 4);
    L.n++;
  };

  /** One blast `b`, `age` s after it went off. */
  const draw = (b: Boom, age: number, camera: THREE.Camera) => {
    const S = SIZE[b.kind], g = heightAt(b.x, b.y), D = S.d, isLeast = level === 'least', share = level === 'lite' ? 0.5 : 1;
    // 1. The flash, and its light on the ground.
    if (age < S.flash) {
      const f = 1 - age / S.flash;
      sprite(glows, p.set(b.x, g + D * 0.3, -b.y), D * 2.6, 1.6, 1.4, 1.1, f, camera);
    }
    if (age < LIGHT.s) flat(discs, b.x, b.y, D * LIGHT.reach, 1.4, 0.75, 0.3, (1 - age / LIGHT.s) ** 2);
    // 2. The fireball: its layers grow fast, roll up and darken; nudged toward the camera so the trees do not hide it.
    const layers = isLeast ? Math.min(2, S.layers) : Math.max(1, Math.round(S.layers * share));
    toCam.set(camera.position.x - b.x, camera.position.y - g, camera.position.z + b.y).normalize();
    for (let j = 0; j < layers; j++) {
      const h1 = hash(b.seed * 31 + j, 1.7), h2 = hash(b.seed * 17 + j, 4.1), a = age - j * 0.035;
      if (a < 0 || a > S.life) continue;
      const f = a / S.life, grow = 1 - (1 - Math.min(1, f * 3)) ** 3, size = D * (0.45 + 0.75 * grow) * (0.75 + 0.5 * h1);
      const rise = D * (0.3 + 0.5 * f + 0.25 * h2) + D * 0.6 * f * f;
      p.set(b.x + (h1 - 0.5) * D * 0.5 + WIND[0] * a * 0.5, g + rise, -(b.y + (h2 - 0.5) * D * 0.5 + WIND[1] * a * 0.5)).addScaledVector(toCam, D * 0.5);
      // (The outer layers turn to smoke sooner than the core.)
      const heatNow = Math.max(0, 1.15 - f * (1.2 + 0.4 * h2) - (j / layers) * 0.35), alpha = f < 0.7 ? 1 : (1 - f) / 0.3;
      sprite(fire, p, size, heatNow, 0, (h1 * 7) % 1, alpha, camera);
    }
    if (isLeast) return;
    // 3. The shockwave racing out, then its dust ring hanging.
    if (age < SHOCK.s) { const f = age / SHOCK.s; flat(rings, b.x, b.y, D * (0.3 + SHOCK.reach * (1 - (1 - f) ** 2)), 1.5, 1.2, 0.85, 0.8 * (1 - f)); }
    if (age > SHOCK.s * 0.6 && age < SHOCK.dust && b.kind !== 'gun') { const f = (age - SHOCK.s * 0.6) / SHOCK.dust; flat(rings, b.x, b.y, D * (SHOCK.reach + 0.4 * f), 0.42, 0.36, 0.28, 0.3 * (1 - f)); }
    // 4. Debris on ballistic arcs, glowing streaks with a spark at their head; a gun's hit throws a dirt fountain.
    const pieces = Math.round(S.debris * share);
    for (let k = 0; k < pieces; k++) {
      const h1 = hash(b.seed * 13 + k, 2.3), h2 = hash(b.seed * 7 + k, 5.9), az = h1 * 2 * Math.PI, el = 0.8 + 0.6 * h2, v = S.speed * (0.5 + 0.7 * hash(k, b.seed));
      const at = (a: number): Xyz => ({ x: b.x + Math.cos(az) * Math.cos(el) * v * a, y: b.y + Math.sin(az) * Math.cos(el) * v * a, z: g + 1 + Math.sin(el) * v * a - 0.5 * 14 * a * a });
      const head = at(age);
      if (age > 2.4 || head.z < g) continue;
      const alpha = Math.max(0, 1 - age / 2.4);
      rounds.push({ from: at(Math.max(0, age - 0.08)), to: head, alpha, px: 2.5 });
      if (age < 1) sparks.push({ at: head });
    }
    if (b.kind === 'gun' && age < 1.6) {
      const f = age / 1.6;
      for (let k = 0; k < 3; k++) puffs.push({ x: b.x + (hash(b.seed, k) - 0.5) * 2, y: b.y + (hash(k, b.seed) - 0.5) * 2, z: g + 1 + 9 * Math.sqrt(f) * (0.6 + 0.4 * hash(b.seed * 3, k)), size: 2 + 6 * Math.sqrt(f), f, colour: [0.38, 0.31, 0.23], density: 0.75, seed: (b.seed + k * 0.31) % 1 });
    }
    // 5. The smoke column: a dark puff every COLUMN.every s for COLUMN.s s, rising, swelling, leaning downwind, its
    // foot lit by the next blast's fire.
    if (!S.column) return;
    const every = COLUMN.every / share;
    for (let born = 0.4; born <= Math.min(age, COLUMN.s); born += every) {
      const a = age - born;
      if (a > COLUMN.life) continue;
      const f = a / COLUMN.life, k = born / every;
      puffs.push({ x: b.x + WIND[0] * a * 0.9 + (hash(b.seed, k) - 0.5) * 3, y: b.y + WIND[1] * a * 0.9 + (hash(k, b.seed) - 0.5) * 3, z: g + D * 0.5 + 6 * a * (1 - 0.35 * f), size: D * (0.6 + 1.4 * Math.sqrt(f)), f, colour: [0.08, 0.075, 0.07], density: 0.8, seed: (b.seed + k * 0.137) % 1 });
    }
  };

  return {
    /** The debris' streaks and sparks this frame (flightFx.ts's `extra`). */
    extra: { rounds, sparks, trails: [], flashes } as FxExtra,
    /** The dirt and the columns' puffs this frame (smoke.ts's loose puffs). */
    puffs: puffs as readonly LoosePuff[],
    /** The camera's shake this frame, px on the screen (0 while paused). */
    shake: () => shakePx,
    /** The detail drawn (the quality ladder's). */
    setLevel(l: BoomLevel) { level = l; },
    /** The blasts of the hits `landed` and of the vehicles knocked out in `units`, at game time `time`, seen from
     * `camera` (`isPaused`: no shake). */
    update(landed: readonly BurstPose[], units: readonly UnitPose[], time: number, camera: THREE.Camera, isPaused: boolean) {
      rounds.length = sparks.length = flashes.length = puffs.length = 0;
      fire.n = glows.n = discs.n = rings.n = 0;
      // New hits, by their strike (all that burst in the same step).
      const fresh = landed.filter(h => time - h.t < KEEP_S && !kept.has(`${h.t}:${h.x}:${h.y}`));
      const byStep = new Map<number, BurstPose[]>();
      for (const h of fresh) byStep.set(h.t, [...(byStep.get(h.t) ?? []), h]);
      for (const g of byStep.values()) add(g);
      // A vehicle knocked out pops again a moment later.
      for (const u of units) if (u.health <= 0 && !seenDead.has(u.id)) { seenDead.add(u.id); pops.push({ x: u.x, y: u.y, z: u.z, t: time + POP_S, kind: 'missile', seed: hash(u.x, u.y) }); }
      for (const b of pops.splice(0)) kept.set(`pop:${b.x}:${b.y}:${b.t}`, b);
      let shake = 0;
      for (const [key, b] of kept) {
        const age = time - b.t;
        if (age > KEEP_S || age < -5) { kept.delete(key); continue; }
        if (age < 0) continue;
        draw(b, age, camera);
        // The shake: by size, fading over 0.35 s, less with the distance.
        if (age < 0.35) shake += SIZE[b.kind].shake * (1 - age / 0.35) ** 2 * Math.min(1.5, 900 / Math.max(200, camera.position.distanceTo(p.set(b.x, b.z, -b.y))));
      }
      shakePx = isPaused ? 0 : Math.min(MOST_SHAKE, shake);
      for (const L of [fire, glows, discs, rings]) { L.mesh.count = L.n; uploadUsed(L.mesh.instanceMatrix, L.n); uploadUsed(L.attr, L.n); }
    },
    dispose() { for (const L of [fire, glows, discs, rings]) { scene.remove(L.mesh); L.mesh.geometry.dispose(); (L.mesh.material as THREE.Material).dispose(); } },
  };
}
