/**
 * The moving front's objective (a video game's rules; src/rules/front.ts, "The objective"; the owner, 2026-12-11: "in
 * all missions, friendly units should move according to the objective"): a front mission says, for the whole front or
 * stretch by stretch, whether our line pushes or holds (`front.objective`).
 *
 * - **Push** (the default): the stretch's line goes forward as the count and the line's shape let it, to its far edge.
 * - **Hold:** the stretch's line never goes past its hold line, m along the strip: a number; `start`, where it starts
 *   (`ours.at`); or `border`, as far on as the line may stand with every point of it, across the whole stretch,
 *   `border` m (frontRules) or more from the area's border (border.json, the line the border fence follows): close
 *   enough that where our zones meet red's (src/render/marks/frontZones.ts) lies more or less on the border (the
 *   owner, 2026-12-12: "the blue/red frontline lies more or less on the border"), while our tanks stay on our side
 *   of it. A holding stretch still falls back when pushed and
 *   comes back up to its hold line, no further. It starts no further on than its hold line.
 * - **Its tanks dig in:** a holding stretch's places lie in a band whose front is the line itself (the band shifted
 *   back by its forward part, src/rules/frontBound.ts), so once the line stands at its hold line they stand still,
 *   facing the enemy, and drift no further; and no way of ours crosses the ground past a hold line (`heldCells`), so
 *   an arriving tank never wanders over it on its way to its place.
 * - **The rest of the front's rules read it:** our platoons take a holding stretch's hold line as its far edge (so they
 *   pass it by once it stands there, while another is open), the enemy's columns feed the pushing stretches while one
 *   is open, the line's straightening never waits for a holding neighbour, and a holding stretch is never the shoulder
 *   a counter-attack column aims at (it is the flank guard of the push, not a weak spot).
 * - **The win:** an advance is won when every pushing stretch stands at its far edge (the holding ones need not); a
 *   hold (src/rules/frontReserve.ts) when the reserve is spent and every stretch stands near its hold line (or its
 *   start, where that lies further back).
 *
 * - **In a mission in acts** each act may name its own objective (src/rules/mission.ts Act `objective`): its own hold
 *   lines and held cells, read once at the start; the act played decides who pushes, and the last act's pushing
 *   stretches win. So a phase changes with no sign: some of our tanks move off, others dig in, and red's columns go
 *   where we now push.
 *
 * The cue is the units and the world: a holding stretch's tanks stop and stand facing the enemy, their zone's edge
 * still; in BORDER the border fence stands where our zones meet red's. No mark of its own. Pure; no dice.
 *
 * @module
 */
import { acrossOf, apartOf, depthOf, frameOf, leftOf, onStretch, pointOf, type FrontPlan, type FrontSpec } from './frontFrame';
import type { FrontGround } from './frontGround';
import type { Battle } from './state';

/** What a stretch of a front is to do: push, or hold a line (m along the strip; `start`, its start; `border`, the
 * area's border less the front's `border` room). */
type Objective = 'push' | { hold: number | 'start' | 'border' };

/** A front's objective in its mission's file: one for every stretch, or one a stretch. */
export type ObjectivePlan = Objective | Objective[];

/** A line of points, m (the area's border.json lines). */
type Line = readonly (readonly [number, number])[];

/** How far apart the border's hold line is read, m: along the strip and across it. */
const STEP_M = 5;

/** Stretch `k`'s objective in front `f` (push when the mission names none). */
function objectiveOf(f: Pick<FrontPlan, 'objective'>, k: number): Objective {
  const o = f.objective;
  return (Array.isArray(o) ? o[k] : o) ?? 'push';
}

/** Each stretch's hold line in front `f`, m along the strip (null: it pushes), read from the area's border's lines
 * `border` where a stretch holds the border (at its start when the ground has no border: a test's table without
 * one); undefined when the mission names no objective. A stretch the border does not cross is a mistake in the data. */
export function holdsOf(f: FrontPlan & Pick<FrontSpec, 'border'>, border: readonly Line[] = []): (number | null)[] | undefined {
  if (f.objective === undefined) return undefined;
  return Array.from({ length: f.stretches }, (_, k) => {
    const o = objectiveOf(f, k);
    if (o === 'push') return null;
    if (typeof o.hold === 'number') return o.hold;
    if (o.hold === 'start' || !border.length) return onStretch(f.ours.at, k);
    const at = borderHold(f, k, border, f.border);
    if (at === null) throw new Error(`the front's stretch ${k} holds the border, which does not cross it`);
    return at;
  });
}

/** How far along the strip stretch `k` of front `f` may stand with every point of its line, side to side, `room` m or
 * more from the border's lines `border`, m (read every STEP_M along the strip from where the border first crosses the
 * stretch, and every STEP_M across it; 0 at the least: our edge); null where the border does not cross it. */
function borderHold(f: FrontPlan, k: number, border: readonly Line[], room: number): number | null {
  const q = frameOf(f), left = leftOf(f, k), near = segmentsNear(f, border, room);
  let crossing = Infinity;
  for (const [x0, y0, x1, y1] of near) {
    // (Where each segment crosses each parallel along the stretch: its depth there.)
    const a0 = acrossOf(f, q, x0, y0), a1 = acrossOf(f, q, x1, y1);
    for (let a = left; a <= left + f.width + 1e-6; a += STEP_M) {
      if ((a0 - a) * (a1 - a) > 0 || a0 === a1) continue;
      const t = (a - a0) / (a1 - a0), d = depthOf(f, q, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
      if (d >= 0 && d <= q.length) crossing = Math.min(crossing, d);
    }
  }
  if (crossing === Infinity) return null;
  for (let d = crossing; d > 0; d -= STEP_M) if (isClear(f, k, d, near, room)) return d;
  return 0;
}

/** Whether every point of stretch `k`'s line `d` m along the strip, side to side (every STEP_M), is `room` m or more
 * from the segments `near`. */
function isClear(f: FrontPlan, k: number, d: number, near: readonly Segment[], room: number): boolean {
  const left = leftOf(f, k);
  for (let a = left; a <= left + f.width + 1e-6; a += STEP_M) {
    const p = pointOf(f, d, a);
    for (const [x0, y0, x1, y1] of near) {
      const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.y - y0) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x0 + dx * t - p.x, y0 + dy * t - p.y) < room) return false;
    }
  }
  return true;
}

/** A segment of a line: its two ends, m. */
type Segment = readonly [number, number, number, number];

/** The segments of the border's lines `border` within `room` m of front `f`'s strip (the rest cannot matter). */
function segmentsNear(f: FrontPlan, border: readonly Line[], room: number): Segment[] {
  const q = frameOf(f), half = q.width / 2 + room, out: Segment[] = [];
  const isNear = (x: number, y: number): boolean => { const d = depthOf(f, q, x, y), a = acrossOf(f, q, x, y); return d > -room && d < q.length + room && a > -half && a < half; };
  for (const l of border) for (let i = 1; i < l.length; i++) {
    const p = l[i - 1]!, r = l[i]!;
    if (isNear(p[0], p[1]) || isNear(r[0], r[1]) || isNear((p[0] + r[0]) / 2, (p[1] + r[1]) / 2)) out.push([p[0], p[1], r[0], r[1]]);
  }
  return out;
}

/** The cells of front `f`'s ground `g` past its stretches' hold lines `holds` (1; a cell beside the strip read as of
 * the stretch nearest it): our tanks' ways never enter them (src/rules/frontGround.ts wayOn), so none drives past its
 * line on its way to its place, nor out of a hold. Undefined where no stretch holds. */
export function heldCells(f: FrontPlan, g: Pick<FrontGround, 'd0' | 'a0' | 'cell' | 'nd' | 'na'>, holds: readonly (number | null)[]): Uint8Array | undefined {
  if (holds.every(h => h === null)) return undefined;
  const out = new Uint8Array(g.nd * g.na), left = leftOf(f, 0);
  for (let j = 0; j < g.na; j++) {
    const k = Math.max(0, Math.min(f.stretches - 1, Math.floor((g.a0 + (j + 0.5) * g.cell - left) / f.width))), hold = holds[k];
    if (hold === null || hold === undefined) continue;
    for (let i = 0; i < g.nd; i++) if (g.d0 + (i + 0.5) * g.cell > hold + g.cell / 2) out[i * g.na + j] = 1;
  }
  return out;
}

/** How far along the strip stretch `k`'s line may go by its objective, m (Infinity: it pushes). */
export const holdOf = (f: Pick<FrontSpec, 'holds'>, k: number): number => f.holds?.[k] ?? Infinity;

/** Whether stretch `k` holds a line (its objective). */
export const isHolding = (f: Pick<FrontSpec, 'holds'>, k: number): boolean => holdOf(f, k) !== Infinity;

/** Where stretch `k`'s line starts, m: the mission's `ours.at`, no further on than its hold line. */
export const startOf = (f: FrontSpec, k: number): number => Math.min(onStretch(f.ours.at, k), holdOf(f, k));

/** How many of front `f`'s stretches push (its mission's objective: the win's figure counts them). */
export function pushingOf(f: Pick<FrontPlan, 'objective' | 'stretches'>): number {
  let n = 0;
  for (let k = 0; k < f.stretches; k++) if (objectiveOf(f, k) === 'push') n++;
  return n;
}

/** Whether the enemy's line stands across the area's border (a front whose mission is lost there, `front.lose`
 * `border`; the owner, 2026-12-12: "red must not cross it"): on a stretch that holds the border, with one of his line
 * tanks running on it, his line (his stand-off beyond ours, src/rules/frontFrame.ts apartOf) stands nearer our edge than the border's nearest
 * point on that stretch (its hold line plus the front's `border` room). The cue is the border's dashed ink with the
 * enemy's zone pushed over it (src/ui/sourceInk.ts). False in a battle without a front or hold lines. */
export function isBorderCrossed(s: Battle): boolean {
  const f = s.cfg.front, front = s.front, holds = f?.holds;
  if (!f || !front || !holds || front.isForming) return false;
  for (let k = 0; k < f.stretches; k++) {
    const hold = holds[k];
    if (hold === null || hold === undefined || front.line[k]! + apartOf(f, front, k) >= hold + f.border) continue;
    for (const v of s.vehicles) if (v.hp > 0 && v.stretch === k && v.at) return true;
  }
  return false;
}
