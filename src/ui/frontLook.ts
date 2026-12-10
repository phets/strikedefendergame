/**
 * The moving front's line as the mock-up looks read it (in the strike video game; `?frontlook=a..e`, the owner's
 * pick of a look to come; src/render/marks/frontField.ts draws it): each frame, the line's profile across the strip.
 *
 * - **Between the two rows** (the owner: "I would expect it to sit between our tanks and the enemy's"): on each
 *   stretch half the gap ahead of our row; where no enemy faces it, `LOOK.alone` m ahead.
 * - **Organic** (the owner: "a perfectly straight line. It should feel more organic"): one smooth curve through the
 *   stretches' places, eased in time as they move, with a slow wander tied to the ground (the same place always
 *   wanders the same way; gentle in the battle, where the line must stay between the rows, wider on the run beyond
 *   it), and out there bent off woods and built-up ground toward the open.
 * - **The run beyond the battle:** the same curve, swung back onto the standing line as src/ui/frontRuns.ts does.
 * - **The flow:** each stretch's, eased in time and across the stretches' joins, none beyond the battle.
 * - **The wake:** the profile kept every second of the battle's time, so the looks can read where it stood.
 *
 * A mock-up: a strip whose line is hooked back on itself is not handled (the profile is one depth for each place
 * across). It draws the rules' state and decides nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import { LAND } from '../area/area';
import { frameOf, leftOf, onStretch, type FrontPlan } from '../rules/frontFrame';
import type { XY } from '../rules/pattern';
import { FRONT, FRONT_LOOKS, FRONT_MASK, FRONT_N } from '../render/marks/frontField';

/** The look's numbers: how far ahead of our row the line stands with no enemy facing it, m; the times the line's
 * place and the flow ease over, s; the wander's size in the battle and beyond it, m; how far out the wander and the
 * calm grow, m; the run's swing back onto the standing line, m, and its least metres a metre; how far a run is
 * pushed off woods and houses at the most, m, the step it is tried at and the length it is smoothed over, m; and the
 * ages of the wake's three ghosts, s. */
const LOOK = { alone: 45, ease: 1.4, flowEase: 0.9, wander: 14, wanderFine: 6, wanderFar: 60, wanderFarFine: 22, grow: 450, blend: 320, slope: 3, dodge: 140, dodgeStep: 20, dodgeSmooth: 260, ages: [10, 20, 30] } as const;

/** The front as this reads it (src/rules/front.ts frontViewOf). */
interface View { stretches: readonly { mid: XY; ahead?: XY; flow: 1 | 0 | -1 }[] }

/** A rectangle of the area's frame, m. */
interface Box { x0: number; y0: number; x1: number; y1: number }

/** What the mock-up's page hook holds (window.__frontLook, the shot tool's): the look's letter, the looks' clock
 * (s; the wall clock when absent), and the battle's clock held (`freeze`) but for `steps` steps of the rules. */
interface FrontLookHook { look?: string; clock?: number; freeze?: boolean; steps?: number;
  /** The enemy columns' arrow cues left out (the looks' pictures: nothing chevron-shaped in them). */
  noCues?: boolean;
  /** The zones' fill's strength (look u; 1 when absent, 0 none). */
  fill?: number;
  /** The movement's cue on the zones (look u): pulse, pressure, wake or creep; none when absent. */
  cue?: string }

/** The page's hook (made on first use), its look the address's `?frontlook=`. */
export function frontLookHook(): FrontLookHook {
  const g = globalThis as { __frontLook?: FrontLookHook; location?: { search: string } };
  const ask = new URLSearchParams(g.location?.search ?? '');
  g.__frontLook ??= { look: ask.get('frontlook') ?? undefined, cue: ask.get('cue') ?? undefined };
  return g.__frontLook;
}

/** Whether the address asks for a mock-up look. */
export const wantsFrontLook = (): boolean => (frontLookHook().look ?? '') in FRONT_LOOKS;

/** A smooth noise along a line, -1 to 1, the same for the same `x` and `seed` always. */
function noise1(x: number, seed: number): number {
  const at = (i: number): number => { let h = Math.imul(i, 374761393) + Math.imul(seed, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483647.5 - 1; };
  const i = Math.floor(x), t = x - i, s = t * t * t * (t * (6 * t - 15) + 10);
  return at(i) * (1 - s) + at(i + 1) * s;
}

/** 0 to 1 as `t` goes 0 to 1, flat and unbent at both ends. */
const eased = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10));

/** The curve through `values` at the places `at` (rising), read at `c`: each span a cubic with Catmull-Rom's
 * slopes, flat at both ends and past them. */
function curveAt(at: readonly number[], values: readonly number[], c: number): number {
  const n = at.length;
  if (c <= at[0]!) return values[0]!;
  if (c >= at[n - 1]!) return values[n - 1]!;
  let k = 0;
  while (c > at[k + 1]!) k++;
  const slope = (j: number): number => (j <= 0 || j >= n - 1 ? 0 : (values[j + 1]! - values[j - 1]!) / (at[j + 1]! - at[j - 1]!));
  const h = at[k + 1]! - at[k]!, t = (c - at[k]!) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * values[k]! + (t3 - 2 * t2 + t) * h * slope(k) + (-2 * t3 + 3 * t2) * values[k + 1]! + (t3 - t2) * h * slope(k + 1);
}

/** The mock-up's line keeper for front `f` on the ground `classAt` reads, the map `extent`, the marks' `box`:
 * `(view, time)` writes the frame's profile for the shader (`time` the battle's, s); `off()` draws none. */
export function frontLooker(f: FrontPlan, classAt: (x: number, y: number) => number | null, extent: Box, box: { x0: number; y0: number; size: number }) {
  const q = frameOf(f), n = f.stretches, half = q.width / 2, u = FRONT.u;
  // The profile's reach across the strip: the marks' box's corners.
  const cs = [[box.x0, box.y0], [box.x0 + box.size, box.y0], [box.x0, box.y0 + box.size], [box.x0 + box.size, box.y0 + box.size]].map(([x, y]) => (x! - f.from[0]) * q.rx + (y! - f.from[1]) * q.ry);
  const c0 = Math.min(...cs), step = (Math.max(...cs) - c0) / (FRONT_N - 1), cOf = (i: number): number => c0 + i * step;
  u.origin.value.set(f.from[0], f.from[1]); u.toward.value.set(q.ux, q.uy); u.right.value.set(q.rx, q.ry); u.c0.value = c0; u.cStep.value = step;
  const pointAt = (c: number, depth: number): XY => ({ x: f.from[0] + q.ux * depth + q.rx * c, y: f.from[1] + q.uy * depth + q.ry * c });
  // The land's mask over the marks' box: land of the map 1, open water and off the map 0 (softened by the filter).
  const mask = FRONT.mask.image.data as Uint8Array, cell = box.size / FRONT_MASK;
  for (let j = 0; j < FRONT_MASK; j++) for (let i = 0; i < FRONT_MASK; i++) {
    const x = box.x0 + (i + 0.5) * cell, y = box.y0 + (j + 0.5) * cell, land = x < extent.x0 || x > extent.x1 || y < extent.y0 || y > extent.y1 ? null : classAt(x, y);
    mask[j * FRONT_MASK + i] = land === null || land === LAND.sea || land === LAND.lake || land === LAND.pond ? 0 : 255;
  }
  FRONT.mask.needsUpdate = true;
  // Each stretch's standing place (half the gap ahead of our row at the start), and the standing line past each end.
  const standing = Array.from({ length: n }, (_, k) => onStretch(f.ours.at, k) + f.theirs.gap / 2);
  const centres = Array.from({ length: n }, (_, k) => leftOf(f, k) + f.width / 2), knots = [-half, ...centres, half];
  /** How far outside the battle's sector the place `c` is, m (0 inside). */
  const outside = (c: number): number => Math.max(0, Math.abs(c) - half);
  // The wander (the same for a place always) and, beyond the battle, the push off woods and houses toward the open.
  const seed = Math.round(f.from[0] * 7 + f.from[1] * 13), wander = new Float32Array(FRONT_N), sector = new Float32Array(FRONT_N);
  for (let i = 0; i < FRONT_N; i++) {
    const c = cOf(i), far = eased(outside(c) / LOOK.grow);
    wander[i] = LOOK.wander * noise1(c / 150, seed) + LOOK.wanderFine * noise1(c / 58, seed + 1) + far * (LOOK.wanderFar * noise1(c / 950, seed + 2) + LOOK.wanderFarFine * noise1(c / 340, seed + 3));
    sector[i] = 1 - eased(outside(c) / LOOK.grow);
  }
  const isCover = (c: number, depth: number): boolean => { const p = pointAt(c, depth), land = classAt(p.x, p.y); return land === LAND.forest || land === LAND.urban; };
  const dodge = new Float32Array(FRONT_N);
  for (let i = 0; i < FRONT_N; i++) {
    const c = cOf(i), far = eased(outside(c) / 200);
    if (far <= 0) continue;
    const base = (c < 0 ? standing[0]! : standing[n - 1]!) + wander[i]!;
    // (The nearest way off the cover, either side; none when it is cover all the way.)
    let best = 0;
    for (let o = 0; o <= LOOK.dodge; o += LOOK.dodgeStep) { if (!isCover(c, base + o)) { best = o; break; } if (!isCover(c, base - o)) { best = -o; break; } }
    dodge[i] = best * far;
  }
  // (Smoothed twice over a long way: the line swings round a wood, never steps round it.)
  const reach = Math.max(1, Math.round(LOOK.dodgeSmooth / step / 2));
  for (let pass = 0; pass < 3; pass++) {
    const was = dodge.slice();
    let sum = 0;
    for (let i = -reach; i <= reach; i++) sum += was[Math.min(FRONT_N - 1, Math.max(0, i))]!;
    for (let i = 0; i < FRONT_N; i++) { dodge[i] = sum / (2 * reach + 1); sum += was[Math.min(FRONT_N - 1, i + reach + 1)]! - was[Math.max(0, i - reach)]!; }
  }
  /** Each stretch's place and flow as shown (eased toward the rules'), the battle's time they were eased at, and
   * the profiles kept, one a second of the battle's time, the newest last. */
  const shown: number[] = [], flows: number[] = [], kept: { t: number; line: Float32Array }[] = [];
  let easedAt = -1;
  const data = FRONT.profile.image.data as Float32Array, line = new Float32Array(FRONT_N);
  return {
    off(): void { u.on.value = 0; },
    draw(view: View, time: number): void {
      const hook = frontLookHook(), look = FRONT_LOOKS[(hook.look ?? 'a') as keyof typeof FRONT_LOOKS] ?? FRONT_LOOKS.a;
      u.look.value = look; u.time.value = hook.clock ?? performance.now() / 1000;
      if (view.stretches.length !== n) { u.on.value = 0; return; }
      u.on.value = 1;
      // Each stretch's place: half the gap ahead of our row where the enemy faces it, else a stand-off ahead.
      const dt = easedAt < 0 ? Infinity : Math.max(0, time - easedAt), near = 1 - Math.exp(-dt / LOOK.ease), nearFlow = 1 - Math.exp(-dt / LOOK.flowEase);
      easedAt = time;
      view.stretches.forEach((s, k) => {
        const depth = (s.mid.x - f.from[0]) * q.ux + (s.mid.y - f.from[1]) * q.uy, want = depth + (s.ahead ? f.theirs.gap / 2 : LOOK.alone);
        shown[k] = shown[k] === undefined ? want : shown[k]! + (want - shown[k]!) * near;
        flows[k] = flows[k] === undefined ? s.flow : flows[k]! + (s.flow - flows[k]!) * nearFlow;
      });
      const values = [shown[0]!, ...shown, shown[n - 1]!], flowValues = [flows[0]!, ...flows, flows[n - 1]!];
      for (let i = 0; i < FRONT_N; i++) {
        const c = cOf(i), out = outside(c);
        let depth = curveAt(knots, values, c);
        if (out > 0) {
          // (Beyond the battle: swung back onto the standing line, longer for a long way.)
          const end = c < 0 ? 0 : n - 1, past = shown[end]! - standing[end]!;
          depth = standing[end]! + past * (1 - eased(out / Math.max(LOOK.blend, Math.abs(past) * LOOK.slope)));
        }
        line[i] = depth + wander[i]! + dodge[i]!;
      }
      // (Kept every second of the battle's time, 31 of them: the wake.)
      if (!kept.length || time - kept[kept.length - 1]!.t >= 1) { kept.push({ t: time, line: line.slice() }); if (kept.length > 32) kept.shift(); }
      const then = LOOK.ages.map(age => { let best = kept[0]!; for (const k of kept) if (k.t <= time - age) best = k; return best.line; });
      let along = 0;
      for (let i = 0; i < FRONT_N; i++) {
        const slope = (line[Math.min(FRONT_N - 1, i + 1)]! - line[Math.max(0, i - 1)]!) / (step * (i === 0 || i === FRONT_N - 1 ? 1 : 2));
        if (i) along += Math.hypot(step, line[i]! - line[i - 1]!);
        const c = cOf(i);
        data[i * 4] = line[i]!; data[i * 4 + 1] = slope; data[i * 4 + 2] = Math.max(-1, Math.min(1, curveAt(knots, flowValues, c))) * (1 - eased(outside(c) / 120)); data[i * 4 + 3] = sector[i]!;
        const row = (FRONT_N + i) * 4;
        data[row] = along; data[row + 1] = then[0]![i]!; data[row + 2] = then[1]![i]!; data[row + 3] = then[2]![i]!;
      }
      FRONT.profile.needsUpdate = true;
    },
  };
}
