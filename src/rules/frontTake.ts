/**
 * A bridge to take and hold (a video game's rules; the owner, 2026-12-13, of the Geisa campaign's mission 2, ULSTER:
 * "conquer the northern bridge over the ulster", "Yes, take the bridge"): a front mission may name one of its
 * bridge (`front.take`, its line bank to bank: a bridge of the area's network, ULSTER's the B278's over the Ulster
 * south-west of Borsch, the owner's of 2026-12-14, or one of its `front.crossings`) as the objective.
 *
 * - **Taken:** our line on the crossing's stretch stands on the river's far bank (src/rules/frontRiver.ts Bank `far`):
 *   the bridge is behind our line, a foothold beyond it.
 * - **Won:** the advance reached (every pushing stretch at its far edge, src/rules/front.ts) with the bridge taken, and
 *   both so for `hold.stand` s on end (`FrontState.takenAt`): taken and held. Lose the bridge or an edge and the
 *   count starts again.
 *
 * The cue is on the projector's sheet (src/ui/objectiveInk.ts): the bridgehead outlined in our blue felt tip, tagged
 * OBJ BRIDGE / TAKE, TAKEN with a tick once our line stands across it (the mission's `objectives`, done by `taken`).
 * No dice. Pure.
 *
 * @module
 */
import type { Battle } from './state';
import type { FrontState } from './front';
import type { XY } from './pattern';
import { acrossOf, frameOf, leftOf, type FrontPlan, type FrontSpec } from './frontFrame';

/** The bridge a front mission is to take: its two ends (m), its middle, and the stretch it lies on; null when the
 * mission names none. */
export function takeOf(f: FrontPlan): { a: XY; b: XY; mid: XY; stretch: number } | null {
  const line = f.take;
  if (!line || line.length < 2) return null;
  const [ax, ay] = line[0]!, [bx, by] = line[line.length - 1]!, mid = { x: (ax + bx) / 2, y: (ay + by) / 2 };
  const across = acrossOf(f, frameOf(f), mid.x, mid.y), k = Math.floor((across - leftOf(f, 0)) / f.width);
  return { a: { x: ax, y: ay }, b: { x: bx, y: by }, mid, stretch: Math.max(0, Math.min(f.stretches - 1, k)) };
}

/** Whether battle `s`'s bridge to take is ours: our line on its stretch on the river's far bank. False in a battle
 * whose front names none, or where the river does not cross that stretch. */
export function isTaken(s: Battle): boolean {
  const f = s.cfg.front, front = s.front, t = f && takeOf(f);
  if (!f || !front || !t || front.isForming) return false;
  const bank = f.banks?.[t.stretch];
  return !!bank && front.line[t.stretch]! >= bank.far - 1e-6;
}

/** Watched each step (the module's note): `takenAt`, since when the advance has stood reached (`isReached`, from
 * src/rules/front.ts) with the bridge taken; none while it is not. Nothing in a front that names no bridge. */
export function watchTake(s: Battle, f: FrontSpec, front: FrontState, isReached: boolean): void {
  if (f.take === undefined) return;
  if (!isReached || !isTaken(s)) delete front.takenAt;
  else front.takenAt ??= s.time;
}

/** Whether battle `s`'s bridge has been taken and held, with the advance reached, for `hold.stand` s on end. */
export function isTakeHeld(s: Battle): boolean {
  const f = s.cfg.front, at = s.front?.takenAt;
  return !!f && at !== undefined && s.time - at >= f.hold.stand;
}

