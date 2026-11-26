/**
 * The moments the HUD answers with a motion (a video game's feedback; the designer's table, pause-README.md): found
 * by comparing the panels' model of one frame with the next (src/game/hudModel.ts), as plain data, so the page only
 * plays them (src/ui/feedback.ts) and the sound can hear the same list. One event, one cue:
 *
 * - `moneyIn`: money came in (its sum);
 * - `ready`: a flight or battery became ready (`isFirst`: for the first time in this mission, so a newcomer's eye is
 *   drawn to it once);
 * - `bought`: something was bought and is on its way;
 * - `hit`: the position lost one of its `HOLD_PIPS` pips of hold;
 * - `waveBeaten`: a wave was beaten;
 * - `waveTick`: a second of the next wave's last ten went by;
 * - `starMet`, `starFailed`: one of the mission's stars became certain, or was lost (its id);
 * - `over`: the battle ended (the model stopped for good).
 *
 * @module
 */
import type { HudModel } from './hudModel';

/** One cue. */
export type Cue =
  | { is: 'moneyIn'; amount: number }
  | { is: 'ready'; id: string; isFirst: boolean }
  | { is: 'bought'; id: string }
  | { is: 'hit' }
  | { is: 'waveBeaten'; wave: number }
  | { is: 'waveTick'; inS: number }
  | { is: 'starMet'; id: string }
  | { is: 'starFailed'; id: string }
  | { is: 'over' };

/** One of the mission's stars as the HUD shows it live (the model's `stars`: three, the win first): its id, its
 * pictogram's name (src/ui/glyphs), its label, its target and its figure now as written, and whether it is still open,
 * met for certain, or failed. */
export interface StarView { id: string; picto: string; label: string; target: string; now: string; state: 'open' | 'met' | 'failed' }

/** The stars of model `m`: none where the battle has none (the endless one), or while the model does not carry them. */
export const starsOf = (m: HudModel | null): readonly StarView[] => (m as (HudModel & { stars?: readonly StarView[] }) | null)?.stars ?? [];

/** The pips the position's hold is shown in: losing one is a hit. */
export const HOLD_PIPS = 5;

/** The seconds before a wave in which each second ticks. */
export const TICK_S = 10;

/** The hold's whole pips left for a share `hold` of it (0 to 1): the first harm takes the first pip. */
const pipsOf = (hold: number) => Math.floor(Math.max(0, Math.min(1, hold)) * HOLD_PIPS + 1e-9);

/** The cues between frame `prev` (null on the first) and frame `next`. `met` holds the assets already seen ready in
 * this mission and is kept up here (the caller keeps it for the mission). */
export function cuesOf(prev: HudModel | null, next: HudModel, met: Set<string>): Cue[] {
  const cues: Cue[] = [];
  const before = new Map((prev?.assets ?? []).map(a => [a.spec.id, a.state.kind]));
  for (const a of next.assets) {
    const was = before.get(a.spec.id);
    if (prev && was === undefined && a.state.kind === 'arriving') cues.push({ is: 'bought', id: a.spec.id });
    if (a.state.kind === 'ready' && was !== 'ready') {
      const isFirst = !met.has(a.spec.id);
      met.add(a.spec.id);
      // (Ready again after a wait is a cue; standing ready on the first frame is one only as a first.)
      if (isFirst || prev) cues.push({ is: 'ready', id: a.spec.id, isFirst });
    }
  }
  if (!prev) return cues;
  if (Math.floor(next.money) > Math.floor(prev.money)) cues.push({ is: 'moneyIn', amount: Math.floor(next.money) - Math.floor(prev.money) });
  if (pipsOf(next.hold) < pipsOf(prev.hold)) cues.push({ is: 'hit' });
  if (next.beaten > prev.beaten) cues.push({ is: 'waveBeaten', wave: next.beaten });
  if (next.next && prev.next && next.next.inS <= TICK_S && next.next.inS > 0 && Math.ceil(next.next.inS) < Math.ceil(prev.next.inS)) cues.push({ is: 'waveTick', inS: Math.ceil(next.next.inS) });
  const stars = new Map(starsOf(prev).map(s => [s.id, s.state]));
  for (const s of starsOf(next)) {
    if (s.state === 'met' && stars.get(s.id) === 'open') cues.push({ is: 'starMet', id: s.id });
    if (s.state === 'failed' && stars.get(s.id) === 'open') cues.push({ is: 'starFailed', id: s.id });
  }
  if (next.isOver && !prev.isOver) cues.push({ is: 'over' });
  return cues;
}

/** The STORES key's lamp, for a newcomer: lit once the money covers an item it has not covered before in this mission
 * (`covered` holds those it has, and is kept up here), until the stores are opened. Returns whether the lamp is lit
 * now, given whether it was (`wasLit`) and whether the stores are open. */
export function storesLamp(covered: Set<string>, shop: readonly { id: string; short: number }[], wasLit: boolean, isOpen: boolean): boolean {
  let isNew = false;
  for (const i of shop) if (i.short <= 0 && !covered.has(i.id)) { covered.add(i.id); isNew = true; }
  return !isOpen && (wasLit || isNew);
}
