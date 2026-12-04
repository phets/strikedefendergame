/**
 * The explosions (the owner, playing, 2026-11-27: "Explosions need to be MUCH MORE EPIC!"; spectacle and weight over
 * realism, held on integrated graphics; the lead's second round the same day: light, not paint; size and count by
 * aircraft, exaggerated; the place looking hit afterwards), from the hits that landed (Snapshot.marks: where, when, the
 * weapon's radius). The rules burst a strike's hits all in one step; the picture ripples each strike down its line.
 *
 * By what struck (the weapon's radius and how many hits came together): a gun run (a line of dirt fountains, sparks
 * and ricochets), a guided missile (one sharp, bright, tall burst), light artillery, a bomb, heavy artillery, and the
 * heavy bomber's carpet (a wall: at least CARPET.blasts overlapping blasts rolling down CARPET.m of its line, their
 * smoke one long black curtain). Every blast but a gun's is the GPU explosion of blast/blasts.ts, at BLAST_SCALE of
 * its kind's fireball width (the owner's review, 2026-11-29: the four references, AAA):
 *
 * 1. **a flash** and a **white-hot core** with its **glare** (only the effects' fire blooms: look/glare.ts), the rest
 *    of the picture dipping darker for a moment (`dip`), and its light on the ground (the splat: the ground's own
 *    colour lit warm);
 * 2. **a fireball** of baked flipbook cards (assets/fx, packed KTX2) with hot puffs inside it, white, then yellow,
 *    orange and dark red (given its colour back after AgX), rolling up into black-brown smoke;
 * 3. **sparks**, long radial streaks through it, **chunks** on high arcs with short trails, a **crown** of dark earth
 *    jets, clods and an earth cloud;
 * 4. **afterwards**: a tall column (the baked smoke sheet) leaning downwind with embers in it for some 20 s, fires
 *    flickering on the ground, the scorch glowing at first (and groundMarks.ts's mark after), a dust ring;
 * 5. **a wreck**: a vehicle knocked out pops again (a blast) and burns under a tall thin black column (smoke.ts's
 *    loose puffs) with fires at its foot;
 * 6. **the camera**: a shake by size and distance (`shake`) and a zoom punch (`punch`), none while paused.
 *
 * A gun's hits keep their own sprites here (a fountain, a spark burst, a small fireball, ricochets, a low dust plume).
 * Levels (the picture's settings, lookView.ts): `full` everything; `lite` (the laptop's rungs: no glare, the plain chain)
 * the blasts' thinning layers at half their particles, no debris streaks, no embers or ground fires of a gun's or a
 * wreck's, half the smoke; `least` (the lowest rung) the blasts' core, fireball, sparks, crown and column only, a
 * gun's flash, core, halo and few layers, the dip and the camera. Everything pooled; the blasts' particles worked out
 * on the GPU (blast/gpuFx.ts).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, smoothstep, uv, vec3 } from 'three/tsl';
import type { BurstPose, UnitPose, Xyz } from '../view';
import type { FxExtra } from './flightFx';
import { WIND, type LoosePuff } from './smoke';
import type { FirePoint } from './houseFlames';
import { set4, uploadUsed } from '../uploadUsed';
import { BLAST_S, blasts, type BlastSheets } from './blast/blasts';
import { drawSlick, slickAt, SLICK, type Slick, type SlickPaint } from './petrolSlick';

/** What struck. */
type Kind = 'gun' | 'missile' | 'light' | 'bomb' | 'heavy' | 'carpet';
/** The detail drawn: everything, the laptop's share, or the least. */
export type BoomLevel = 'full' | 'lite' | 'least';

/** Each kind's look: the fireball's width, m; its life, s; its layers; how tall it climbs (over its width); the flash's
 * life, s; the debris pieces and their speed, m/s; the shake at 720 p, px; the zoom punch (0 to 1); the exposure dip's
 * depth (0 to 1); the gap between two blasts of one strike, s; the column's puff size over the width and its rise, m/s
 * (0: none); the ground fires. */
const SIZE: Readonly<Record<Kind, { d: number; life: number; layers: number; climb: number; flash: number; debris: number; speed: number; shake: number; punch: number; dip: number; gap: number; column: number; rise: number; fires: number }>> = {
  gun: { d: 7, life: 0.45, layers: 2, climb: 0.6, flash: 0.06, debris: 2, speed: 45, shake: 2.5, punch: 0, dip: 0.15, gap: 0.03, column: 0, rise: 0, fires: 0 },
  missile: { d: 26, life: 1.1, layers: 5, climb: 1.8, flash: 0.1, debris: 10, speed: 32, shake: 4, punch: 0.4, dip: 0.7, gap: 0.1, column: 0.45, rise: 7, fires: 1 },
  light: { d: 32, life: 1.4, layers: 5, climb: 0.9, flash: 0.09, debris: 10, speed: 28, shake: 4, punch: 0.4, dip: 0.6, gap: 0.22, column: 0.8, rise: 5, fires: 2 },
  bomb: { d: 60, life: 2.3, layers: 8, climb: 1, flash: 0.1, debris: 16, speed: 36, shake: 8, punch: 0.8, dip: 1, gap: 0.12, column: 1, rise: 7.5, fires: 4 },
  heavy: { d: 45, life: 1.9, layers: 7, climb: 0.9, flash: 0.1, debris: 14, speed: 32, shake: 6, punch: 0.7, dip: 0.9, gap: 0.2, column: 0.9, rise: 6, fires: 3 },
  carpet: { d: 62, life: 2.5, layers: 7, climb: 1, flash: 0.1, debris: 10, speed: 36, shake: 10, punch: 1, dip: 1, gap: 0.085, column: 1.1, rise: 6.5, fires: 3 },
};
/** The heavy bomber's carpet: the fewest blasts drawn and the least length of its line, m, their spread across it, m. */
const CARPET = { blasts: 24, m: 500, across: 80 } as const;
/** The A-10's gun run (the lead, 2026-11-27: "the first thing every new player fires ... a signature moment"): the
 * fewest hits drawn and the least length of their line, m, their spread across it, m; a dirt fountain's height (m,
 * least and its spread), width, m, and life, s; its spark burst's sparks; the dust plume's puffs a hit and their life,
 * s; how near a vehicle stands to a hit to be struck by it, m; the camera's reach for the shake, m. */
const GUN = { hits: 30, m: 170, across: 4, high: 13, spread: 6, wide: 5, life: 1.6, sparks: 6, plume: 2, plumeS: 10, struck: 7, nearM: 500 } as const;
/** The ground light's reach over the fireball's width and its life, s; the halo's size over the ball's and its life
 * over the ball's; the shockwave's reach over the width, its race out, s, and the dust ring's life, s. */
const LIGHT = { reach: 3, s: 0.5 } as const, HALO = { size: 2.5, life: 0.55 } as const, SHOCK = { reach: 2, s: 0.4, dust: 2.5 } as const;
/** The column: how long it is fed, s, a puff every this many s, each puff's life, s; the ground fires' life, s, and the
 * embers' fall, s. */
// (Fed half as long and thinner than it was: the owner, 2026-11-30, "the smoke is too big, dense and lasts too long".)
const COLUMN = { s: 14, every: 0.7, life: 10 } as const, FIRE_S = 18, EMBERS = { s: 6, n: 10 } as const;
/** How long the picture keeps a blast, s; how long after a vehicle is seen knocked out it pops again, s; the most
 * shake, px at 720 p; how long a shake and a punch last, s. */
const KEEP_S = Math.max(COLUMN.s + COLUMN.life, BLAST_S), POP_S = 0.7, MOST_SHAKE = 12, SHAKE_S = 0.4, PUNCH_S = 0.3;
/** A wreck's fires: how far from its middle, m, and how high over the ground under it, m: on its hull, not dotted round
 * it (the lead, 2026-12-01, on the water rule: "a wreck's fire belongs on the wreck"; only a slick spreads fire). */
const WRECK_FIRE = { spread: 2.4, lift: 1.2 } as const;
/** The most sprites of each layer. */
const MAX = { fire: 1200, glow: 1600, top: 200, disc: 300, ring: 400, dirt: 400 } as const;
/** The fireball's colours (linear, over 1 for the hot ones): white-hot, orange, dark red, black-brown smoke. */
const HEAT = { white: [2.4, 1.4, 0.35], orange: [1.9, 0.34, 0.02], red: [0.5, 0.05, 0.0], smoke: [0.035, 0.028, 0.022] } as const;

/** A seeded number in 0 … 1. */
const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

/** One blast as the picture keeps it: where, when it goes off (its strike's ripple added), what struck, its seed. */
interface Boom { x: number; y: number; z: number; t: number; kind: Kind; seed: number; isWreck?: boolean; isStruck?: boolean; isWet?: boolean; keepsColumn?: boolean }

/** A layer of instanced quads with a colour (rgb) and a strength or heat (a) each. */
function layer(scene: THREE.Scene, max: number, mat: THREE.MeshBasicNodeMaterial, flat: boolean, order: number) {
  const geo = new THREE.PlaneGeometry(1, 1);
  if (flat) geo.rotateX(-Math.PI / 2);
  const tint = new Float32Array(max * 4);
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 4).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false;
  // (One instance, unseen (its strength 0), until the first update: so the loading's warm-up builds its shader, and
  // the first explosion does not stall on it.)
  mesh.count = 1;
  mesh.renderOrder = order;
  scene.add(mesh);
  return { mesh, tint, attr: geo.getAttribute('aTint') as THREE.InstancedBufferAttribute, n: 0, max };
}

/** What struck a strike's hits: from their weapon's radius and how many came together. */
function kindOf(radius: number, count: number): Kind {
  if (radius <= 12) return count >= 8 ? 'gun' : 'missile';
  if (radius <= 30) return count > 4 ? 'bomb' : 'light';
  return count >= 15 ? 'carpet' : 'heavy';
}

/** A blast's VFX (blast/blasts.ts) over its fireball's width here (the owner's review, 2026-11-29: "about 1.5–2× its
 * current size at the play camera, so it reads as an event"). */
const BLAST_SCALE = 1.6;

/** The explosions' layer, added to `scene`; `heightAt` the drawn ground; `sheets` the blasts' baked sheets. */
/** `isWater(x, y)`: whether the area's land there is water (its land classes, the rules' own grid): a blast there
 * makes spray, not fire, scorch, earth or smoke; a vehicle knocked out at the water now and then leaves a burning petrol
 * slick (petrolSlick.ts), one time in `1 / slickChance`. */
export function booms(scene: THREE.Scene, heightAt: (x: number, y: number) => number, sheets: BlastSheets, isWater: (x: number, y: number) => boolean = () => false, slickChance: number = SLICK.chance) {
  // Every blast but a gun's and a wreck's fire: the GPU explosion (blast/blasts.ts).
  const fx = blasts(scene, heightAt, sheets);
  const t = attribute<'vec4'>('aTint', 'vec4'), d = uv().sub(0.5).mul(2), r = d.length();
  // The fireball: a ragged soft round, its colour by its heat (hotter at its core, broken by noise), darker at its edge.
  const fireMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  const n = mx_noise_float(vec3(uv().mul(3.2).add(t.z.mul(17)), t.x.mul(2.5))).add(mx_noise_float(vec3(uv().mul(7.5).add(t.z.mul(5)), t.x.mul(4))).mul(0.5));
  const heat = t.x.sub(r.mul(0.45)).add(n.mul(0.18)).clamp(0, 1);
  const hot = mix(mix(mix(vec3(...HEAT.smoke), vec3(...HEAT.red), smoothstep(0.08, 0.3, heat)), vec3(...HEAT.orange), smoothstep(0.3, 0.6, heat)), vec3(...HEAT.white), smoothstep(0.7, 0.95, heat));
  fireMat.colorNode = hot.mul(float(1).sub(smoothstep(0.35, 0.95, r.add(n.mul(0.2))).mul(0.85)));
  fireMat.opacityNode = float(1).sub(smoothstep(float(0.42).add(n.mul(0.35)), 1, r)).mul(t.w);
  const fire = layer(scene, MAX.fire, fireMat, false, 8);
  // The light: additive soft rounds (the core, the halo, the ground fires, the embers), hidden behind hills; and the
  // flash over everything.
  const glowOf = (depthTest: boolean) => {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest, fog: false, blending: THREE.AdditiveBlending });
    m.colorNode = vec3(t.x, t.y, t.z);
    m.opacityNode = float(1).sub(smoothstep(0, 1, r)).pow(2).mul(t.w);
    return m;
  };
  const glows = layer(scene, MAX.glow, glowOf(true), false, 9), top = layer(scene, MAX.top, glowOf(false), false, 10);
  // The light on the ground: an additive disc lying on it.
  const discMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 });
  discMat.colorNode = vec3(t.x, t.y, t.z);
  discMat.opacityNode = float(1).sub(smoothstep(0, 1, r)).pow(1.5).mul(t.w);
  const discs = layer(scene, MAX.disc, discMat, true, 7);
  // The shockwave and its dust: a ring lying on the ground.
  const ringMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4 });
  ringMat.colorNode = vec3(t.x, t.y, t.z);
  ringMat.opacityNode = float(1).sub(smoothstep(0, 0.14, r.sub(0.84).abs())).mul(t.w).mul(float(1).sub(smoothstep(0.98, 1, r)));
  const rings = layer(scene, MAX.ring, ringMat, true, 7);
  // The gun's dirt: a soft upright plume of earth, ragged by noise, its colour the tint's.
  const dirtMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const dn = mx_noise_float(vec3(uv().x.mul(2.5), uv().y.mul(5), t.w.mul(3)));
  dirtMat.colorNode = vec3(t.x, t.y, t.z).mul(dn.mul(0.35).add(0.85));
  dirtMat.opacityNode = float(1).sub(smoothstep(float(0.45).add(dn.mul(0.3)), 1, r)).mul(t.w);
  const dirt = layer(scene, MAX.dirt, dirtMat, false, 6);
  const layers = [fire, glows, top, discs, rings, dirt];

  const kept = new Map<string, Boom>(), seenDead = new Set<string>(), slicks = new Map<string, { slick: Slick; t: number }>();
  let lastTime = -Infinity;
  let lastUnits: readonly UnitPose[] = [];
  const rounds: { from: Xyz; to: Xyz; alpha: number; px?: number }[] = [], sparks: { at: Xyz }[] = [];
  const puffs: LoosePuff[] = [];
  /** The ground fires this frame, drawn as flames (houseFlames.ts), not glowing rounds (the lead, 2026-12-02: nothing
   * in a strike reads as a glowing ball). */
  const groundFires: FirePoint[] = [];
  const spot = { x: 0, y: 0, z: 0, t: 0, seed: 0, width: 0, sparks: 1, wet: false, keepsColumn: false };
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s3 = new THREE.Vector3(), q = new THREE.Quaternion(), toCam = new THREE.Vector3();
  let level: BoomLevel = 'full', shakePx = 0, punch = 0, dip = 0;

  /** A new strike's hits (all burst in one step): what struck, rippled down their line; a carpet drawn as a wall. */
  const add = (group: BurstPose[], starts: readonly { x: number; y: number }[]) => {
    const kind = kindOf(group[0]!.radius, group.length);
    const mx = group.reduce((a, b) => a + b.x, 0) / group.length, my = group.reduce((a, b) => a + b.y, 0) / group.length;
    // (A gun's hits walk away from the aircraft: from the end nearest its line's start, gunFire.ts's, when one is near.)
    const start = kind === 'gun' ? starts.find(q => Math.hypot(q.x - mx, q.y - my) < 600) : undefined;
    const end = start ? group.reduce((a, b) => (Math.hypot(b.x - start.x, b.y - start.y) < Math.hypot(a.x - start.x, a.y - start.y) ? b : a))
      : group.reduce((a, b) => (Math.hypot(b.x - mx, b.y - my) > Math.hypot(a.x - mx, a.y - my) ? b : a));
    let hits: { x: number; y: number }[] = [...group].sort((a, b) => Math.hypot(a.x - end.x, a.y - end.y) - Math.hypot(b.x - end.x, b.y - end.y));
    if (kind === 'gun') {
      // A long line down the strafe: from its first hit through its last, stretched to GUN.m, GUN.hits at least.
      const last = hits[hits.length - 1]!, len = Math.max(1, Math.hypot(last.x - end.x, last.y - end.y)), ux = (last.x - end.x) / len, uy = (last.y - end.y) / len, span = Math.max(GUN.m, len);
      const n0 = Math.max(GUN.hits, group.length), sx = mx - (ux * span) / 2, sy = my - (uy * span) / 2;
      hits = Array.from({ length: n0 }, (_, k) => { const a = (k + 0.5) / n0, side = (hash(k, my) - 0.5) * GUN.across; return { x: sx + ux * span * a - uy * side, y: sy + uy * span * a + ux * side }; });
    }
    if (kind === 'carpet') {
      // A wall down its line: from its first hit through its last, stretched to CARPET.m, CARPET.blasts at least.
      const last = hits[hits.length - 1]!, len = Math.max(1, Math.hypot(last.x - end.x, last.y - end.y)), ux = (last.x - end.x) / len, uy = (last.y - end.y) / len, span = Math.max(CARPET.m, len);
      const n0 = Math.max(CARPET.blasts, group.length), sx = mx - (ux * span) / 2, sy = my - (uy * span) / 2;
      hits = Array.from({ length: n0 }, (_, k) => { const a = (k + 0.5) / n0, side = (hash(k, mx) - 0.5) * CARPET.across; return { x: sx + ux * span * a - uy * side, y: sy + uy * span * a + ux * side }; });
    }
    const t0 = group[0]!.t, key0 = `${t0}:${group[0]!.x}:${group[0]!.y}`;
    hits.forEach((h, k) => {
      const seed = hash(h.x, h.y);
      // (A gun's hit on a vehicle: sparks and smoke off it at once.)
      const isStruck = kind === 'gun' && lastUnits.some(u => u.health > 0 && Math.hypot(u.x - h.x, u.y - h.y) < GUN.struck);
      kept.set(k === 0 ? key0 : `${key0}:${k}`, { x: h.x, y: h.y, z: heightAt(h.x, h.y), t: t0 + k * SIZE[kind].gap * (0.8 + 0.4 * seed), kind, seed, isStruck, isWet: isWater(h.x, h.y) });
    });
  };
  // How many of the landed hits have been taken (they only ever grow at their end; a restart starts them again).
  let taken = 0;

  /** A sprite of layer `L` turned to the camera at `at` (three's frame), `size` m across, its tint. */
  const sprite = (L: ReturnType<typeof layer>, at: THREE.Vector3, size: number, a: number, b: number, c: number, w: number, camera: THREE.Camera) => {
    if (L.n >= L.max || w <= 0.003) return;
    m.compose(at, camera.quaternion, s3.set(size, size, 1));
    L.mesh.setMatrixAt(L.n, m);
    set4(L.tint, L.n * 4, a, b, c, w);
    L.n++;
  };
  /** A flat quad of layer `L` lying on the ground at (x, y), `rad` m in radius, its tint. */
  const flat = (L: ReturnType<typeof layer>, x: number, y: number, rad: number, a: number, b: number, c: number, w: number) => {
    if (L.n >= L.max || w <= 0.003) return;
    m.compose(p.set(x, heightAt(x, y) + 0.4, -y), q.identity(), s3.set(2 * rad, 1, 2 * rad));
    L.mesh.setMatrixAt(L.n, m);
    set4(L.tint, L.n * 4, a, b, c, w);
    L.n++;
  };

  /** An upright sprite of layer `L` turned to the camera, its foot at `foot` (three's frame), `w` by `h` m, its tint. */
  const upright = (L: ReturnType<typeof layer>, foot: THREE.Vector3, w: number, h: number, a: number, b: number, c: number, wt: number, camera: THREE.Camera) => {
    if (L.n >= L.max || wt <= 0.003 || h <= 0.05) return;
    m.compose(foot.setY(foot.y + h / 2), camera.quaternion, s3.set(w, h, 1));
    L.mesh.setMatrixAt(L.n, m);
    set4(L.tint, L.n * 4, a, b, c, wt);
    L.n++;
  };
  /** A gun's hit `b`, `age` s after it struck: its dirt fountain shooting up and falling back, its spark burst, its low
   * dust joining the run's long plume; on a vehicle, sparks and smoke off it at once. Drawn at every level. */
  const gunHit = (b: Boom, age: number, camera: THREE.Camera) => {
    const g = b.z, H = GUN.high + GUN.spread * b.seed;
    if (age < GUN.life) {
      const f = age / GUN.life, up = 1 - (1 - Math.min(1, f * 4)) ** 3, fall = Math.max(0, (f - 0.35) / 0.65), alpha = 1 - fall ** 1.5;
      // The fountain: a narrow column of earth and a wider spray at its head, the spray falling back as it fades.
      // (On water the gun's hits throw spray, white, not earth.)
      const [r0, g0, b0] = b.isWet ? [0.85, 0.88, 0.9] : [0.62, 0.5, 0.36], [r1, g1, b1] = b.isWet ? [0.9, 0.92, 0.94] : [0.7, 0.58, 0.42];
      upright(dirt, p.set(b.x, g, -b.y), GUN.wide, H * up * (1 - 0.3 * fall), r0, g0, b0, alpha * 0.95, camera);
      upright(dirt, p.set(b.x, g + H * up * 0.55 * (1 - 0.5 * fall), -b.y), GUN.wide * (1.6 + 0.8 * fall), H * 0.5, r1, g1, b1, alpha * 0.75, camera);
    }
    // The spark burst: bright sparks thrown out of the hit for a quarter of a second (more off a vehicle).
    const spk = b.isStruck ? GUN.sparks * 2 : GUN.sparks;
    if (age < 0.25) for (let k = 0; k < spk; k++) {
      const h1 = hash(b.seed * 3 + k, 9.1), h2 = hash(k, b.seed * 5), rr = (2 + 6 * h2) * (age / 0.25), az = h1 * 2 * Math.PI;
      sprite(glows, p.set(b.x + Math.cos(az) * rr, g + 1 + (3 + 5 * h1) * (age / 0.25), -(b.y + Math.sin(az) * rr)), 1.6, 2.6, 1.8, 0.7, 1 - age / 0.25, camera);
    }
    // The low dust, a few puffs a hit drifting downwind, joining into one long plume.
    if (age < GUN.plumeS) {
      const f = age / GUN.plumeS;
      for (let k = 0; k < GUN.plume; k++) puffs.push({ x: b.x + WIND[0] * age * 0.7 + (hash(b.seed, k + 7) - 0.5) * 4, y: b.y + WIND[1] * age * 0.7 + (hash(k + 7, b.seed) - 0.5) * 4, z: g + 2 + 1.2 * age, size: 5 + 12 * Math.sqrt(f), f, colour: b.isWet ? [0.78, 0.81, 0.83] : [0.42, 0.36, 0.28], density: 0.45, seed: (b.seed + k * 0.29) % 1 });
    }
    // On a vehicle: its smoke at once, dark, rising.
    if (b.isStruck && age < 4) for (let k = 0; k < 3; k++) { const f = age / 4; puffs.push({ x: b.x + WIND[0] * age * 0.5, y: b.y + WIND[1] * age * 0.5, z: g + 2 + 4 * age + k * 2, size: 3 + 6 * Math.sqrt(f), f, colour: [0.08, 0.075, 0.07], density: 0.8, seed: (b.seed + k * 0.41) % 1 }); }
  };

  /** The slicks' paint (petrolSlick.ts): their pools on the discs, their tongues of flame on the glows (a wreck's fires' tint), seen from
   * `seen` (this frame's camera). */
  let seen: THREE.Camera | null = null;
  const slickPaint: SlickPaint = {
    pool: (x, y, rad, r, g, b, w) => flat(discs, x, y, rad, r, g, b, w),
    tongue: (x, y, w, h, heat, a) => upright(glows, p.set(x, heightAt(x, y) + 0.1, -y), w, h, 1.9, 0.3 + 0.3 * heat, 0.05, a, seen!),
    puffs,
  };

  /** One blast `b`, `age` s after it went off, at game time `time`. */
  const draw = (b: Boom, age: number, time: number, camera: THREE.Camera) => {
    // (Each blast its own size, so a wall of them is not one smooth tube.)
    const S = SIZE[b.kind], g = b.z, D = S.d * (0.7 + 0.6 * b.seed), isFull = level === 'full', isLeast = level === 'least', share = isFull ? 1 : 0.5;
    toCam.set(camera.position.x - b.x, camera.position.y - g, camera.position.z + b.y).normalize();
    if (b.kind === 'gun') gunHit(b, age, camera);
    if (!b.isWreck && b.kind !== 'gun') {
      // The GPU explosion (blast/blasts.ts): flash, white-hot core, fireball, sparks, chunks, the crown of earth, the
      // tall column with its embers, the ground fires, the scorch and the light on the ground.
      // (A carpet's two dozen blasts a quarter of the sparks each, a bomb stick's half: all of them read as fireworks.)
      Object.assign(spot, { x: b.x, y: b.y, z: g, t: b.t, seed: b.seed, width: D * BLAST_SCALE, sparks: b.kind === 'carpet' ? 0.25 : b.kind === 'bomb' ? 0.5 : 1, wet: !!b.isWet, keepsColumn: !!b.keepsColumn });
      fx.add(spot, camera);
      // The dust ring the blast leaves on the ground, hanging.
      if (!isLeast && age > SHOCK.s * 0.6 && age < SHOCK.dust) { const f = (age - SHOCK.s * 0.6) / SHOCK.dust; flat(rings, b.x, b.y, D * BLAST_SCALE * (SHOCK.reach + 0.4 * f), 0.36, 0.3, 0.22, (b.kind === 'carpet' ? 0.15 : 0.3) * (1 - f)); }
      return;
    }
    if (!b.isWreck) {
      // 1. The flash over everything, and its light on the ground and the walls round it.
      if (age < S.flash) sprite(top, p.set(b.x, g + D * 0.35, -b.y).addScaledVector(toCam, D), D * 3, 1.8, 1.6, 1.25, 1 - age / S.flash, camera);
      if (age < LIGHT.s) flat(discs, b.x, b.y, D * LIGHT.reach, 1.7, 0.6, 0.12, 0.9 * (1 - age / LIGHT.s) ** 1.5);
      // 2. The fireball: its layers grow fast, roll up and darken; its hot core and its halo are light.
      const count = isLeast ? Math.min(3, S.layers) : S.layers;
      for (let j = 0; j < count; j++) {
        const h1 = hash(b.seed * 31 + j, 1.7), h2 = hash(b.seed * 17 + j, 4.1), a = age - j * 0.035;
        if (a < 0 || a > S.life) continue;
        const f = a / S.life, grow = 1 - (1 - Math.min(1, f * 3)) ** 3, size = D * (0.45 + 0.75 * grow) * (0.75 + 0.5 * h1);
        const rise = D * S.climb * (0.3 + 0.5 * f + 0.25 * h2) + D * 0.6 * S.climb * f * f;
        p.set(b.x + (h1 - 0.5) * D * 0.5 + WIND[0] * a * 0.5, g + rise, -(b.y + (h2 - 0.5) * D * 0.5 + WIND[1] * a * 0.5)).addScaledVector(toCam, D * 0.5);
        const heatNow = Math.max(0, 1.15 - f * (1.2 + 0.4 * h2) - (j / count) * 0.35), alpha = f < 0.7 ? 1 : (1 - f) / 0.3;
        sprite(fire, p, size, heatNow, 0, (h1 * 7) % 1, alpha, camera);
        // Its core, white-yellow light while it is hot, nudged a little nearer than its ball.
        if (heatNow > 0.35) sprite(glows, p.addScaledVector(toCam, size * 0.3), size * 0.85, 2.2, 1.5, 0.55, Math.min(1, (heatNow - 0.35) * 2.2) * 0.8, camera);
      }
      // The halo, two and a half times the ball, orange, fading as it cools.
      const fh = age / (S.life * HALO.life);
      if (fh < 1) sprite(glows, p.set(b.x, g + D * S.climb * 0.45, -b.y).addScaledVector(toCam, D * 0.8), D * HALO.size, 1.6, 0.55, 0.12, 0.55 * (1 - fh) ** 1.4, camera);
      if (isLeast) return;
      // 3. The shockwave racing out, then its dust ring hanging.
      // (A carpet's rings fainter: two dozen overlapping drew a tangle.)
      const ringAlpha = b.kind === 'carpet' ? 0.35 : 0.75;
      if (age < SHOCK.s && b.kind !== 'gun') { const f = age / SHOCK.s; flat(rings, b.x, b.y, D * (0.3 + SHOCK.reach * (1 - (1 - f) ** 2)), 1.5, 1.1, 0.7, ringAlpha * (1 - f)); }
      if (age > SHOCK.s * 0.6 && age < SHOCK.dust && b.kind !== 'gun') { const f = (age - SHOCK.s * 0.6) / SHOCK.dust; flat(rings, b.x, b.y, D * (SHOCK.reach + 0.4 * f), 0.36, 0.3, 0.22, 0.3 * (1 - f)); }
    }
    // 4. Debris on ballistic arcs (a gun's: ricochets, low and fast) and the dirt a gun's hit throws up.
    if (isFull && !b.isWreck) {
      for (let k = 0; k < S.debris; k++) {
        const h1 = hash(b.seed * 13 + k, 2.3), h2 = hash(b.seed * 7 + k, 5.9), az = h1 * 2 * Math.PI, el = b.kind === 'gun' ? 0.15 + 0.35 * h2 : 0.8 + 0.6 * h2, v = S.speed * (0.5 + 0.7 * hash(k, b.seed));
        const at = (a: number): Xyz => ({ x: b.x + Math.cos(az) * Math.cos(el) * v * a, y: b.y + Math.sin(az) * Math.cos(el) * v * a, z: g + 1 + Math.sin(el) * v * a - 0.5 * 14 * a * a });
        const head = at(age);
        if (age > (b.kind === 'gun' ? 0.9 : 2.4) || head.z < g) continue;
        rounds.push({ from: at(Math.max(0, age - 0.08)), to: head, alpha: Math.max(0, 1 - age / 2.4), px: 2.5 });
        if (age < 1) sparks.push({ at: head });
      }
    }
    // 5. The column: a dark puff every COLUMN.every s, rising, swelling, leaning downwind (a wreck's tall and thin).
    if (S.column > 0) {
      const every = COLUMN.every / share, width = b.isWreck ? 0.35 : S.column, rise = b.isWreck ? 8 : S.rise;
      for (let born = 0.4; born <= Math.min(age, COLUMN.s); born += every) {
        const a = age - born;
        if (a > COLUMN.life) continue;
        const f = a / COLUMN.life, k = born / every;
        puffs.push({ x: b.x + WIND[0] * a * 0.9 + (hash(b.seed, k) - 0.5) * 4, y: b.y + WIND[1] * a * 0.9 + (hash(k, b.seed) - 0.5) * 4, z: g + D * 0.4 + rise * a * (1 - 0.3 * f), size: D * width * (0.6 + 1.4 * Math.sqrt(f)), f, colour: [0.06, 0.055, 0.05], density: 0.6, seed: (b.seed + k * 0.137) % 1 });
      }
    }
    if (!isFull) return;
    // Fires burning on the ground inside the smoke, flickering; embers falling.
    // (None on water but a wreck's, still afloat: the owner's rule of 2026-11-30.)
    const fires = b.isWreck ? 2 : b.isWet ? 0 : S.fires;
    for (let k = 0; k < fires && age > 0.3 && age < FIRE_S; k++) {
      const h1 = hash(b.seed * 5 + k, 3.3), h2 = hash(b.seed * 9 + k, 7.7), reach = b.isWreck ? WRECK_FIRE.spread * 2 : D * 0.7, fade = Math.min(1, (FIRE_S - age) / 3);
      const fx = b.x + (h1 - 0.5) * reach, fy = b.y + (h2 - 0.5) * reach, foot = heightAt(fx, fy) + (b.isWreck ? WRECK_FIRE.lift : 0);
      const flick = 0.75 + 0.25 * Math.sin(time * 13 + k * 2.1) * Math.sin(time * 7.3 + h1 * 9), size = (5 + 5 * h2) * flick;
      groundFires.push({ x: fx, y: foot, z: -fy, size: size * 1.6, heat: 0.85 * fade });
    }
    if (!b.isWreck && !b.isWet && b.kind !== 'gun' && age > 0.8 && age < EMBERS.s) {
      for (let k = 0; k < EMBERS.n; k++) {
        const h1 = hash(b.seed * 23 + k, 1.1), a = age - 0.8, top0 = D * (0.6 + 0.8 * h1);
        const ez = g + top0 - a * (3 + 4 * h1);
        if (ez < g) continue;
        sprite(glows, p.set(b.x + (h1 - 0.5) * D + WIND[0] * a, ez, -(b.y + (hash(k, b.seed) - 0.5) * D + WIND[1] * a)), 1.6, 2, 0.7, 0.15, 0.9 * (1 - a / (EMBERS.s - 0.8)), camera);
      }
    }
  };

  return {
    /** The debris' streaks and sparks this frame (flightFx.ts's `extra`). */
    extra: { rounds, sparks, trails: [], flashes: [] } as FxExtra,
    /** The dirt and the columns' puffs this frame (smoke.ts's loose puffs). */
    puffs: puffs as readonly LoosePuff[],
    /** The ground fires burning this frame (houseFlames.ts). */
    fires: groundFires as readonly FirePoint[],
    /** The camera's shake this frame, px at 720 p (0 while paused). */
    shake: () => shakePx,
    /** The camera's zoom punch this frame, 0 to 1 (0 while paused). */
    punch: () => punch,
    /** How deep the picture dips darker for the flashes this frame, 0 to 1. */
    dip: () => dip,
    /** The detail drawn (the picture settings'). */
    setLevel(l: BoomLevel) { level = l; fx.setLevel(l); },
    /** The blasts of the hits `landed` and of the vehicles knocked out in `units`, at game time `time`, seen from
     * `camera` (`isPaused`: no shake nor punch); `gunStarts` where the gun lines being fired start (gunFire.ts). */
    update(landed: readonly BurstPose[], units: readonly UnitPose[], time: number, camera: THREE.Camera, isPaused: boolean, gunStarts: readonly { x: number; y: number }[] = []) {
      rounds.length = sparks.length = puffs.length = groundFires.length = 0;
      for (const L of layers) L.n = 0;
      lastUnits = units;
      // (Game time gone back, a restart: what was seen is forgotten, so the new run's kills and hits are drawn.)
      if (time < lastTime - 0.5 || landed.length < taken) { taken = 0; seenDead.clear(); kept.clear(); slicks.clear(); }
      lastTime = time;
      // New hits since the last frame (the landed hits' end: no key built nor kept for each hit every frame, which was
      // most of the garbage left in a busy minute's old space, tools/busyMinute.mjs), by their strike.
      if (landed.length > taken) {
        const byStep = new Map<number, BurstPose[]>();
        for (let k = taken; k < landed.length; k++) { const h = landed[k]!; if (time - h.t < KEEP_S) byStep.set(h.t, [...(byStep.get(h.t) ?? []), h]); }
        taken = landed.length;
        for (const g of byStep.values()) add(g, gunStarts);
      }
      // A vehicle knocked out pops again a moment later, then burns under a tall thin column.
      for (const u of units) if (u.health <= 0 && !seenDead.has(u.id)) {
        seenDead.add(u.id);
        // (Its pop on the water a water blast too: drawn as a land one, it scattered ground fires over the water round
        // the wreck and threw a crown of dark earth jets, the "hair" round it, 2026-12-01. Its smoke column kept: the
        // wreck burns afloat as on land, the lead the same day.)
        kept.set(`pop:${u.id}`, { x: u.x, y: u.y, z: u.z, t: time + POP_S, kind: 'missile', seed: hash(u.x, u.y), isWet: isWater(u.x, u.y), keepsColumn: true });
        kept.set(`wreck:${u.id}`, { x: u.x, y: u.y, z: u.z, t: time + POP_S, kind: 'missile', seed: hash(u.y, u.x), isWreck: true, isWet: isWater(u.x, u.y) });
        // (Now and then, at the water, its fuel spilt and burning on the water as it pops.)
        const slick = slickAt(u.x, u.y, isWater, heightAt, slickChance);
        if (slick) slicks.set(u.id, { slick, t: time + POP_S + 0.3 });
      }
      let shake = 0;
      punch = dip = 0;
      fx.begin(time, camera as THREE.PerspectiveCamera, innerHeight);
      for (const [key, b] of kept) {
        const age = time - b.t;
        if (age > KEEP_S || age < -10) { kept.delete(key); continue; }
        if (age < 0) continue;
        draw(b, age, time, camera);
        if (b.isWreck) continue;
        const S = SIZE[b.kind], near = Math.min(1, (b.kind === 'gun' ? GUN.nearM : 600) / Math.max(150, camera.position.distanceTo(p.set(b.x, b.z, -b.y))));
        if (age < SHAKE_S) shake = Math.max(shake, S.shake * (1 - age / SHAKE_S) ** 2 * near);
        if (age < PUNCH_S) punch = Math.max(punch, S.punch * Math.sin(Math.PI * (age / PUNCH_S)) * near);
        if (age < 0.08) dip = Math.max(dip, S.dip * (1 - age / 0.08));
      }
      seen = camera;
      for (const [id, k] of slicks) { if (time - k.t > SLICK.burn) slicks.delete(id); else drawSlick(k.slick, time - k.t, time, level, slickPaint); }
      shakePx = isPaused ? 0 : Math.min(MOST_SHAKE, shake);
      if (isPaused) punch = 0;
      for (const L of layers) { L.mesh.count = L.n; uploadUsed(L.mesh.instanceMatrix, L.n); uploadUsed(L.attr, L.n); }
      fx.end();
    },
    dispose() {
      fx.dispose();
      for (const L of layers) { scene.remove(L.mesh); L.mesh.geometry.dispose(); (L.mesh.material as THREE.Material).dispose(); } },
  };
}
