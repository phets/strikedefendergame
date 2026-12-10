/**
 * The front's report for the test hook (a video game; `window.__strike.front()`, src/game/strikeHook.ts): what the
 * shot tools (tools/frontShots.mjs) read of a front mission's battle. Pure, so its counts are tested without a page.
 *
 * @module
 */
import type { Battle } from '../rules/state';
import { frontViewOf } from '../rules/front';
import { columnCuesOf } from '../rules/frontArrive';
import { closingCuesOf } from '../rules/frontMeet';
import { frameOf, pointOf } from '../rules/frontFrame';

/** A point on the ground (m). */
interface XY { x: number; y: number }

/** One tank of the two lines in the report: whose, where, its hit points, its stretch, whether it drives, whether it
 * is still on its road, and whether it gave up (the white cloth) rather than being knocked out. */
interface ReportTank { id: string; side: 'ours' | 'theirs'; x: number; y: number; hp: number; stretch: number; isMoving: boolean; isOnRoad: boolean; gaveUp: boolean }

/** The front's report: our tanks and the enemy's line tanks still running, the vehicles that gave up so far (all,
 * and by side), the enemy's vehicles still on their road, the middle of our line, each stretch (its line in m along
 * the front, its middle, the enemy's middle, its flow), every tank of the two lines, each arriving column's cue and
 * the act played (from 0, a mission in acts). `onRoad` counts the enemy's only; our tanks on their road are in `tanks`. */
export interface FrontReport {
  ours: number; theirs: number; gaveUp: number; gaveUpBy: { ours: number; theirs: number }; onRoad: number; mid: XY;
  /** How many stretches the front has (also while a meeting's line has not formed and `stretches` is empty). */
  stretchCount: number;
  stretches: { line: number; mid: XY; ahead?: XY; flow: number }[];
  tanks: ReportTank[];
  cues: { kind: string; from: XY; to: XY }[]; act?: number;
  /** A meeting whose line has not formed yet (no stretch then; `mid` is the strip's middle). */
  isForming?: true;
  /** A meeting before its line forms: the two heads nearest each other on their roads (FrontView `meeting`). */
  meeting?: { ours: XY; theirs: XY };
}

/** The front's report of battle `s` now; null in a battle without a front. */
export function frontReportOf(s: Battle): FrontReport | null {
  const front = s.front, view = frontViewOf(s), f = s.cfg.front;
  if (!front || !view || !f) return null;
  // (A meeting before its line forms has no stretch: the strip's middle then.)
  const mid = view.stretches[Math.floor(view.stretches.length / 2)]?.mid ?? pointOf(f, frameOf(f).length / 2, 0);
  const given = new Set(front.gaveUp.map(g => g.id)), oursGiven = front.gaveUp.filter(g => g.ours).length;
  const tanks: ReportTank[] = [
    ...front.ours.filter(q => q.along === undefined || q.along >= 0).map(q => ({ id: q.id, side: 'ours' as const, x: q.x, y: q.y, hp: q.hp, stretch: q.stretch, isMoving: q.isMoving, isOnRoad: q.along !== undefined, gaveUp: given.has(q.id) })),
    ...s.vehicles.filter(v => v.stretch !== undefined && v.at).map(v => ({ id: v.id, side: 'theirs' as const, x: v.at!.x, y: v.at!.y, hp: v.hp, stretch: v.stretch!, isMoving: !!v.isMoving, isOnRoad: false, gaveUp: given.has(v.id) })),
  ];
  return {
    tanks, gaveUp: front.gaveUp.length, gaveUpBy: { ours: oursGiven, theirs: front.gaveUp.length - oursGiven },
    onRoad: s.vehicles.filter(v => v.hp > 0 && v.along > 0 && !v.at).length, ours: front.ours.filter(q => q.hp > 0).length,
    theirs: s.vehicles.filter(v => v.hp > 0 && v.stretch !== undefined).length, mid,
    stretchCount: f.stretches,
    stretches: view.stretches.map((q, k) => ({ line: front.line[k]!, mid: q.mid, ...(q.ahead ? { ahead: q.ahead } : {}), flow: q.flow })),
    cues: [...columnCuesOf(s), ...closingCuesOf(s, 'theirs')].map(q => ({ kind: q.kind, from: q.from, to: q.to })), ...(view.act ? { act: view.act.n } : {}), ...(front.isForming ? { isForming: true as const } : {}), ...(view.meeting ? { meeting: view.meeting } : {}),
  };
}
