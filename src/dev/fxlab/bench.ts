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
/** The strikes the bench plays (`?fxkind=`, booms.ts kindOf reads each by its radius and count, balance.json's
 * weapons): `heavy` one 203 mm shell (the default), `bomb` the PIG's Mk 82 stick (10 bombs 15 m apart), `light` a
 * 105 mm salvo (4 shells within 30 m), `gun` the HOG's 30 mm burst (30 hits down 150 m). Offsets along and across the
 * strike's line, m, and the weapon's radius, m. */
const STRIKES: Record<string, { radius: number; at: (k: number) => [number, number]; n: number }> = {
  heavy: { radius: 40, n: 1, at: () => [0, 0] },
  bomb: { radius: 30, n: 10, at: k => [(k - 4.5) * 15, (sineHash(k, 3.1) - 0.5) * 6] },
  light: { radius: 30, n: 4, at: k => { const a = sineHash(k, 5.7) * Math.PI * 2, r = 30 * Math.sqrt(sineHash(k, 2.3)); return [Math.cos(a) * r, Math.sin(a) * r]; } },
  gun: { radius: 12, n: 30, at: k => [(k - 14.5) * 5, (sineHash(k, 1.9) - 0.5) * 8] },
};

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
  const query = new URLSearchParams(location.search), name = query.get('fxbench');
  if (!name) return null;
  const strike = STRIKES[query.get('fxkind') ?? 'heavy'] ?? STRIKES.heavy!;
  const spot = { x: 0, y: 0, isSet: false };
  let camera: Snapshot['camera'] | null = null;
  let mode: 'at' | 'busy' = 'at', age = 0, target = 0, blank = 0, hits: BurstPose[] = [];
  const busy = { n: 20, every: 4, spread: 260, startedAt: 0, next: 0, k: 0 };
  /** One strike of the bench's kind centred on (x, y) at game time `t`. */
  const strikeAt = (x0: number, y0: number, t: number): BurstPose[] => Array.from({ length: strike.n }, (_, k) => {
    const [dx, dy] = strike.at(k), x = x0 + dx, y = y0 + dy;
    return { x, y, z: heightAt(x, y), t, radius: strike.radius };
  });
  const one = () => strikeAt(spot.x, spot.y, BASE);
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
        // A busy minute's worth: n strikes round the spot, a tenth of a second apart.
        for (let k = 0; k < busy.n; k++, busy.k++) {
          const a = sineHash(busy.k, 1.3) * Math.PI * 2, r = Math.sqrt(sineHash(busy.k, 7.9)) * busy.spread;
          hits.push(...strikeAt(spot.x + Math.cos(a) * r, spot.y + Math.sin(a) * r, busy.next + k * 0.1));
        }
        busy.next += busy.every;
      }
      // (A frame or two with no hits after the hits change: the game's layers, which take each hit once, start again.)
      const shown = blank > 0 ? (blank--, []) : hits.filter(h => h.t <= time);
      return { ...s, camera, marks: shown, bursts: [], clock: { ...s.clock, time, isPaused: false } };
    },
  };
}
