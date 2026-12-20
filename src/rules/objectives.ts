/**
 * A mission's objectives as the battle map marks them (in the strike video game; the owner's pick of 2026-12-20,
 * round 2 at the regular line: hollow felt-tip arrows, outlines that follow the ground, stencil tags HOLD / DESTROY /
 * REACH / TAKE): what a mission's file says of them (`objectives`, src/rules/mission.ts), and how each stands now, read
 * from the rules' own state (the owner's "rules must show"): never decided here, only read.
 *
 * - **Done** (`done`): `won`, the mission is won (src/rules/front.ts isFrontWon: a hold held, the ground taken);
 *   `reached`, every pushing stretch stands at its far edge (isAdvanceReached); `taken`, the bridge to take is ours
 *   (src/rules/frontTake.ts isTaken); `flattened`, the source `source` is flattened (src/rules/frontSources.ts);
 *   `held`, our line holds the ground the outline rounds (`isAreaHeld`: a running tank of ours stands inside it, off its
 *   road, and none of the enemy's running vehicles is inside it, on the road or off it). A done
 *   objective's verb turns HELD, REACHED, TAKEN or DESTROYED; it may turn back if the battle takes it back.
 * - **Threatened** (`threat`, the first and the last stretch it watches): each holding stretch among them whose line
 *   has been pushed back more than the front's `hold.slack` from its hold line (or its start), the same test the hold's
 *   win reads (src/rules/frontReserve.ts watchHold): those stretches are scored over in red until our line is back.
 *
 * Pure; no dice. The picture is src/ui/objectiveInk.ts.
 *
 * @module
 */
import { isAdvanceReached, isFrontWon } from './front';
import { isHolding, startOf } from './frontObjective';
import { isFlattened } from './frontSources';
import { isTaken } from './frontTake';
import { isInside } from './frontLimit';
import { placeAlong } from './road';
import type { Battle } from './state';

/** A point, m (the area's frame). */
type Point = [number, number];

/** What an objective is to be done: hold, destroy, reach or take (its tag's verb). */
type Verb = 'hold' | 'destroy' | 'reach' | 'take';

/** How an objective is done (the module's note). */
type DoneBy = 'won' | 'reached' | 'taken' | 'flattened' | 'held';

/** One objective on the map: its name (stencil capitals, words only: the stencil has no digits), its verb, how it is
 * done (and the source flattened, for `flattened`), its outline (the points a hand-rounded closed line runs through,
 * m), where its tag's middle stands and where its tick is drawn once done (m), its tag's capitals' height (m, 120 when
 * absent), its ink (`ours`, our blue; `black`, a target's), and the stretches it watches for a threat. */
export interface ObjectiveMark {
  name: string; verb: Verb; done: DoneBy; source?: string; ring: Point[]; tag: Point; tick: Point; size?: number; ink?: 'ours' | 'black'; threat?: [number, number];
}

/** A broad hollow arrow on the map: whose (`ours`, our intended advance; `theirs`, the enemy's push the briefing
 * expects), the path its middle runs along (m), its half width, its head's length and half width (m), and the
 * objective (its index in `marks`) whose being done takes it away. */
export interface ObjectiveArrow { side: 'ours' | 'theirs'; path: Point[]; half: number; head: [number, number]; until?: number }

/** A mission's objectives on the map (its file's `objectives`). */
export interface ObjectivesPlan { marks: ObjectiveMark[]; arrows: ObjectiveArrow[] }

/** The verb a tag reads, done or not. */
export const VERB_TEXT: Readonly<Record<Verb, readonly [string, string]>> = { hold: ['HOLD', 'HELD'], destroy: ['DESTROY', 'DESTROYED'], reach: ['REACH', 'REACHED'], take: ['TAKE', 'TAKEN'] };

/** Whether objective `o` of battle `s` is done (the module's note). */
export function isObjectiveDone(s: Battle, o: Pick<ObjectiveMark, 'done' | 'source' | 'ring'>): boolean {
  if (o.done === 'won') return isFrontWon(s);
  if (o.done === 'held') return isAreaHeld(s, o.ring);
  if (o.done === 'reached') return isAdvanceReached(s);
  if (o.done === 'taken') return isTaken(s);
  const z = s.cfg.front?.sources?.find(q => q.id === o.source);
  return !!z && isFlattened(s, z);
}

/** Whether our line holds the ground outlined by `ring` in battle `s` (an objective done `held`): a running tank of
 * ours stands inside the outline, off its road, and none of the enemy's running vehicles is inside it, on its road or
 * off it. The outline is read as the straight lines between its points. False in a battle without a front. */
export function isAreaHeld(s: Battle, ring: readonly Point[]): boolean {
  const front = s.front;
  if (!front || !front.ours.some(t => t.hp > 0 && t.along === undefined && isInside(ring, t.x, t.y))) return false;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || (!v.at && v.along < 0)) continue;
    const p = v.at ?? placeAlong(s.routes[v.route]!, v.along);
    if (isInside(ring, p.x, p.y)) return false;
  }
  return true;
}

/** Whether stretch `k` of battle `s`'s front is threatened: it holds, and its line stands more than `hold.slack` back of
 * its hold line (or its start, where that lies further back). False in a battle without a front, or one still forming. */
export function isStretchThreatened(s: Battle, k: number): boolean {
  const f = s.cfg.front, front = s.front;
  if (!f || !front || front.isForming || !isHolding(f, k)) return false;
  return front.line[k]! < startOf(f, k) - f.hold.slack;
}

/** The stretches of objective `o`'s watch threatened now in battle `s`, into `out` (emptied first; none while it is
 * done or watches none). */
export function threatenedOf(s: Battle, o: Pick<ObjectiveMark, 'threat'>, isDone: boolean, out: number[]): number[] {
  out.length = 0;
  if (isDone || !o.threat) return out;
  for (let k = o.threat[0]; k <= o.threat[1]; k++) if (isStretchThreatened(s, k)) out.push(k);
  return out;
}
