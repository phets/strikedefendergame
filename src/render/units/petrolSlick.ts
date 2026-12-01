/**
 * A burning petrol slick (a video game; the owner's water rule of 2026-11-30, its last piece, the lead of 2026-12-01):
 * now and then a vehicle knocked out on the water or at its edge spills its fuel, and the fuel burns on the water: a
 * flat, low fire spreading over the surface, short-lived, under a thin dark smoke; nothing like a wreck's tall column.
 * Water is the rules' own (the area's land classes, as booms.ts's blasts read it); the slick lies only where the land
 * is water. Drawn by booms.ts's layers (`SlickPaint`): no draw of its own.
 *
 * @module
 */

import { WIND, type LoosePuff } from './smoke';

/** The slick: how often a vehicle knocked out at the water spills a burning one (0 to 1: rare); how far from the water
 * a wreck may be, m; its widest radius, m, how long it takes to spread, s, and how long it burns, s (its last FADE_S
 * fading); its pools of flame and their low tongues; its smoke, a puff every `every` s from `vents` places, each puff's
 * life, s. */
export const SLICK = { chance: 0.25, edge: 18, radius: 16, spread: 4, burn: 16, pools: 8, tongues: 18, smoke: { every: 0.45, vents: 3, life: 7 } } as const;
const FADE_S = 5;

/** A seeded number in 0 … 1 (booms.ts's). */
const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

/** A slick as the picture keeps it: its middle on the water and its pools (each's place on the water and its share of
 * the widest radius), its seed; the water's height there, m. */
export interface Slick { x: number; y: number; z: number; seed: number; pools: readonly { x: number; y: number; r: number }[] }

/** The water nearest (x, y) within SLICK.edge m (rings of 12 bearings), or null: the wreck's own place first. */
function waterNear(x: number, y: number, isWater: (x: number, y: number) => boolean): { x: number; y: number } | null {
  if (isWater(x, y)) return { x, y };
  for (let d = SLICK.edge / 3; d <= SLICK.edge + 1e-6; d += SLICK.edge / 3) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * 2 * Math.PI, wx = x + Math.cos(a) * d, wy = y + Math.sin(a) * d;
      if (isWater(wx, wy)) return { x: wx, y: wy };
    }
  }
  return null;
}

/** The slick a vehicle knocked out at (x, y) spills, or null: none away from the water, none but one time in
 * `1 / chance` (by the place: the same wreck spills the same way every run); `heightAt` the drawn ground (the water's
 * surface on the water). */
export function slickAt(x: number, y: number, isWater: (x: number, y: number) => boolean, heightAt: (x: number, y: number) => number, chance: number = SLICK.chance): Slick | null {
  const seed = hash(x * 0.71 + 3.1, y * 0.29 + 1.7);
  if (seed >= chance) return null;
  const at = waterNear(x, y, isWater);
  if (!at) return null;
  // (Its pools spread round the middle, a little downwind; only those on the water kept.)
  const pools: { x: number; y: number; r: number }[] = [];
  for (let k = 0; k < SLICK.pools; k++) {
    const h1 = hash(seed * 41 + k, 2.9), h2 = hash(k, seed * 19 + 4.3), a = h1 * 2 * Math.PI, d = k === 0 ? 0 : SLICK.radius * (0.25 + 0.55 * h2);
    const px = at.x + Math.cos(a) * d + WIND[0] * 0.6 * h2, py = at.y + Math.sin(a) * d + WIND[1] * 0.6 * h2;
    if (isWater(px, py)) pools.push({ x: px, y: py, r: 0.35 + 0.35 * hash(seed + k, 7.7) });
  }
  return pools.length ? { x: at.x, y: at.y, z: heightAt(at.x, at.y), seed, pools } : null;
}

/** How the slick is drawn (booms.ts's layers): a pool of light lying on the water (its tint linear), a low tongue of
 * flame standing on it (its foot at (x, y), `w` by `h` m; its heat, 0 to 1, yellower the hotter), a puff of smoke. */
export interface SlickPaint {
  pool(x: number, y: number, rad: number, r: number, g: number, b: number, w: number): void;
  tongue(x: number, y: number, w: number, h: number, heat: number, a: number): void;
  puffs: LoosePuff[];
}

/** Slick `s`, `age` s after it caught, at game time `time`, at detail `level` ('least': its pools only; 'lite': half its
 * tongues and smoke). */
export function drawSlick(s: Slick, age: number, time: number, level: 'full' | 'lite' | 'least', paint: SlickPaint): void {
  if (age < 0 || age > SLICK.burn) return;
  const grow = 1 - (1 - Math.min(1, age / SLICK.spread)) ** 2, fade = Math.min(1, (SLICK.burn - age) / FADE_S), R = SLICK.radius * grow;
  // The pools: a broad orange light on the water, a hotter heart; flickering a little, each its own way. (Kept under 1
  // and yellow-orange: brighter or redder, the battle's grade drew them pink-white, 2026-12-01.)
  s.pools.forEach((p, k) => {
    const flick = 0.8 + 0.2 * Math.sin(time * 9 + k * 1.9) * Math.sin(time * 5.3 + s.seed * 7 + k);
    const px = s.x + (p.x - s.x) * grow, py = s.y + (p.y - s.y) * grow, rad = Math.max(1.5, R * p.r);
    paint.pool(px, py, rad * 1.5, 0.8, 0.36, 0.05, 0.4 * fade * flick);
    paint.pool(px, py, rad * 0.8, 1, 0.55, 0.12, 0.35 * fade * flick);
  });
  if (level === 'least') return;
  // The tongues: low flames all over the slick (as a wreck's fires are drawn, narrow light), each living a second or
  // so and rising again elsewhere. (Wide, drawn as the fireball, they read as flat pink spots, 2026-12-01.)
  const tongues = level === 'full' ? SLICK.tongues : SLICK.tongues / 2;
  for (let k = 0; k < tongues; k++) {
    const life = 0.9 + 0.6 * hash(k, s.seed), round = Math.floor((time + k * 0.37) / life), f = ((time + k * 0.37) / life) % 1;
    const p = s.pools[(k + round) % s.pools.length]!, h1 = hash(s.seed * 3 + k, round), h2 = hash(round, s.seed * 5 + k);
    const rad = Math.max(1.5, R * p.r), a = h1 * 2 * Math.PI, d = rad * Math.sqrt(h2);
    const x = s.x + (p.x - s.x) * grow + Math.cos(a) * d, y = s.y + (p.y - s.y) * grow + Math.sin(a) * d;
    const up = Math.sin(Math.PI * f), h = (1.6 + 2.6 * h2) * up * (0.6 + 0.4 * grow);
    paint.tongue(x, y, 1 + 0.9 * h1, h, 1 - f, 0.75 * fade * Math.min(1, up * 2));
  }
  // The smoke: thin and dark, from a few places on the slick, rising slowly and leaning downwind.
  const vents = level === 'full' ? SLICK.smoke.vents : 1, every = SLICK.smoke.every;
  for (let v = 0; v < vents; v++) {
    const p = s.pools[v % s.pools.length]!;
    for (let born = 0.3 + v * 0.13; born <= Math.min(age, SLICK.burn - 2); born += every) {
      const a = age - born;
      if (a > SLICK.smoke.life) continue;
      const f = a / SLICK.smoke.life, k = born / every;
      paint.puffs.push({ x: p.x + WIND[0] * a * 1.1 + (hash(s.seed + v, k) - 0.5) * 3, y: p.y + WIND[1] * a * 1.1 + (hash(k, s.seed + v) - 0.5) * 3, z: s.z + 1.5 + 2.2 * a, size: 3 + 7 * Math.sqrt(f), f, colour: [0.1, 0.092, 0.085], density: 0.3, seed: (s.seed + v * 0.31 + k * 0.137) % 1 });
    }
  }
}
