/**
 * The explosion bench (the video game's VFX lab; dev only: the battle's layers, src/render/look/view/battleLayers.ts,
 * load it under `import.meta.env.DEV`, so no build carries it): `?fxbench=1` on the game's page plays the game's own explosion (units/explosions/: booms.ts and the blasts, with
 * smoke.ts, groundMarks.ts and debris.ts) fed the bench's hits, on the real terrain, at the game's strategy camera,
 * through the game's own post chain and grade.
 *
 * Driven from a tool (tools/fxBench.mjs) through `window.__fx`:
 * - `at(age)`: one effect at the spot, played up to `age` s after it went off (a 60th of a second a frame) and held
 *   there (the contact sheets);
 * - `busy(n, every)`: `n` effects at once round the spot, again every `every` s, time running (the frame cost);
 * - `spot(x, y)`, `camera()`: where it plays, and the camera it is seen from.
 *
 * @module
 */

import type { BurstPose, Snapshot } from '../../render/view';
import { sineHash } from '../../render/hash';
import type { HeightFn } from '../../render/types';

/** The game time the bench's clock starts from, s (clear of the battle's own start). */
const BASE = 100;
/** The hits' radius, m (booms.ts reads a lone hit of this radius as 'heavy': a 45 m fireball). */
const RADIUS = 40;

declare global {
  interface Window {
    __fx?: {
      name: string;
      at(age: number): void;
      clear(): void;
      busy(n: number, every: number, spread?: number): void;
      spot(x: number, y: number): void;
      camera(c: Partial<Snapshot['camera']>): void;
      state(): unknown;
      gpuMs(): number | null;
    };
  }
}

/** The bench, or null when the page does not ask for one; `heightAt` the drawn ground, `gpuMs` the view's last frame
 * GPU time. */
export function createFxBench(heightAt: HeightFn, gpuMs: () => number | null) {
  const name = new URLSearchParams(location.search).get('fxbench');
  if (!name) return null;
  const spot = { x: 0, y: 0, isSet: false };
  let camera: Snapshot['camera'] | null = null;
  let mode: 'at' | 'busy' = 'at', age = 0, target = 0, blank = 0, hits: BurstPose[] = [];
  const busy = { n: 20, every: 4, spread: 260, startedAt: 0, next: 0, k: 0 };
  const one = () => [{ x: spot.x, y: spot.y, z: heightAt(spot.x, spot.y), t: BASE, radius: RADIUS }];
  const now = () => (mode === 'at' ? BASE + age : BASE + (performance.now() - busy.startedAt) / 1000);

  window.__fx = {
    name,
    at(a) { if (mode !== 'at' || a < age) { age = 0; blank = 2; } mode = 'at'; target = a; hits = one(); },
    clear() { mode = 'at'; age = target = 0; hits = []; },
    busy(n, every, spread = 260) { Object.assign(busy, { n, every, spread, startedAt: performance.now(), next: BASE, k: 0 }); mode = 'busy'; hits = []; },
    spot(x, y) { Object.assign(spot, { x, y, isSet: true }); hits = mode === 'at' ? one() : hits; blank = 2; },
    camera(c) { if (camera) Object.assign(camera, c); },
    state: () => ({ name, mode, age, target, hits: hits.length, spot, camera, time: now() }),
    gpuMs,
  };

  return {
    /** The snapshot the battle's layers see: the bench's hits as the landed ones, its clock,
     * its camera. */
    snapshot(s: Snapshot): Snapshot {
      if (!spot.isSet) { spot.x = s.camera.at.x; spot.y = s.camera.at.y; spot.isSet = true; hits = one(); }
      camera ??= { ...s.camera, at: { ...s.camera.at } };
      camera.at.x = spot.x; camera.at.y = spot.y;
      // (Played up to the age asked for a 60th of a second a frame, so effects that keep state step as in play.)
      if (mode === 'at' && age < target) age = Math.min(target, age + 1 / 60);
      const time = now();
      if (mode === 'busy') while (busy.next <= time) {
        // A busy minute's worth: n blasts round the spot, rippled a tenth of a second apart.
        for (let k = 0; k < busy.n; k++, busy.k++) {
          const a = sineHash(busy.k, 1.3) * Math.PI * 2, r = Math.sqrt(sineHash(busy.k, 7.9)) * busy.spread, x = spot.x + Math.cos(a) * r, y = spot.y + Math.sin(a) * r;
          hits.push({ x, y, z: heightAt(x, y), t: busy.next + k * 0.1, radius: RADIUS });
        }
        busy.next += busy.every;
      }
      // (A frame or two with no hits after the hits change: the game's layers, which take each hit once, start again.)
      const shown = blank > 0 ? (blank--, []) : hits.filter(h => h.t <= time);
      return { ...s, camera, marks: shown, bursts: [], clock: { ...s.clock, time, isPaused: false } };
    },
  };
}
