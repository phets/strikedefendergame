/**
 * What a star needs, said on screen (a video game; the owner: "The three objectives are unclear, I don't understand
 * what I have to do"): each of a mission's stars, the win first, as a short name, its target and its figure now, with
 * whether it is still open, certain or lost. Shown before (the chapter screen), during (the battle's HUD, live) and
 * after (the result). No sentences: a name of one or two words (src/missions/stars.json, one a condition kind),
 * figures with their sign and unit. Pure.
 *
 * @module
 */
import names from '../missions/stars.json';
import type { Mission } from '../rules/mission';
import { figureOf, isMet, type Condition } from '../rules/stars';
import { strikesOf, type Tally } from '../rules/tally';
import { pushingOf } from '../rules/frontObjective';

/** A star as the screens show it: its id (`win`, or the condition's kind), its pictogram's id, its name, its target,
 * its figure now (the best so far on the chapter screen, or empty), and whether it can still be got (`open`), is got
 * for certain (`met`) or can no longer be (`failed`). */
export interface StarView { id: string; picto: string; label: string; target: string; now: string; state: 'open' | 'met' | 'failed' }

/** The name and pictogram of the win and of each condition kind (src/missions/stars.json). */
const NAMES = names as Record<'win' | 'ground' | Condition['is'], { label: string; picto: string }>;

/** How a mission stands for its stars: going on, won or lost. */
type Standing = 'on' | 'won' | 'lost';

/** Condition `c`'s target as shown: its threshold with its sign and unit. */
export function targetText(c: Condition): string {
  switch (c.is) {
    case 'hold': return `≥ ${c.x} %`;
    case 'keepOut': return c.n === 0 ? '0 IN' : `≤ ${c.n} IN`;
    case 'noLoss': return c.n === 0 ? '0 LOST' : `≤ ${c.n} LOST`;
    case 'aaQuick': return `≤ ${c.t} s`;
    case 'tempo': return `≥ ${c.n} WAVES`;
    case 'thrift': return `≤ $${c.x}`;
    case 'multiKill': return `${c.n} × ${c.k}+`;
    case 'early': return `≥ ${c.n} EARLY`;
    case 'overlap': return `≥ ${c.n} AT ONCE`;
    case 'spareTown': return '0 HOUSES';
    case 'within': return `≤ ${c.t} s`;
    case 'cleanHands': return '0 OURS HIT';
    case 'flatten': return `${c.n} ZONES`;
  }
}

/** Condition `c`'s figure now, from tally `t`, in its target's unit. */
export function nowText(c: Condition, t: Tally): string {
  const f = Math.round(figureOf(t, c));
  switch (c.is) {
    case 'hold': return `${f} %`;
    case 'keepOut': return `${f} IN`;
    case 'noLoss': return `${f} LOST`;
    case 'aaQuick': return `${f} s`;
    case 'tempo': return `${f} WAVES`;
    case 'thrift': return `$${f}`;
    case 'multiKill': return `${strikesOf(t, c.k)} × ${c.k}+`;
    case 'early': return `${f} EARLY`;
    case 'overlap': return `${f} AT ONCE`;
    case 'spareTown': return `${f} HOUSES`;
    case 'within': return `${f} s`;
    case 'cleanHands': return `${f} OURS HIT`;
    case 'flatten': return `${f} ZONES`;
  }
}

/** Whether condition `c` is open, met or failed, from tally `t` and the mission's standing. At the end, won or lost,
 * its own figure decides: met if its target held to the end, failed if not (on a loss no star is granted, the win's
 * view is failed and the pips stay empty, but a condition kept is shown kept). While the mission goes on: a figure that only grows fails a "at most" the moment it passes it
 * (money spent, vehicles in, aircraft lost, an anti-air vehicle's life) and meets an "at least" the moment it reaches
 * it (waves on time, multi-kills, early calls, waves at once); the hold only falls, so it fails once under its target. */
export function stateOf(c: Condition, t: Tally, standing: Standing): StarView['state'] {
  const met = isMet(t, c);
  if (standing !== 'on') return met ? 'met' : 'failed';
  if (c.is === 'tempo' || c.is === 'multiKill' || c.is === 'early' || c.is === 'overlap' || c.is === 'flatten') return met ? 'met' : 'open';
  return met ? 'open' : 'failed';
}

/** The win's star: hold to the end; its figure the waves beaten of the mission's. A front mission's: all the ground
 * ours; its figure the stretches at the far edge of the front's pushing ones (`ground`, src/rules/frontObjective.ts), never a count of its columns, which have
 * no end. A hold's (a front with the enemy's reserve or push and no acts, src/rules/frontReserve.ts): the line held, with no figure
 * (the reserve is counted in the world, never on a card). */
function winView(m: Mission, beaten: number | null, standing: Standing, ground: number | null = null): StarView {
  const total = m.waves.list.length, state = standing === 'won' ? 'met' : standing === 'lost' ? 'failed' : 'open';
  if ((m.front?.reserve || m.waves.list.some(w => w.push)) && !m.acts) return { id: 'win', ...NAMES.win, target: 'THE LINE', now: '', state };
  if (m.front) return { id: 'win', ...NAMES.ground, target: 'FAR EDGE', now: ground === null ? '' : `${ground}/${pushingOf(m.front)}`, state };
  return { id: 'win', ...NAMES.win, target: 'TO END', now: beaten === null ? '' : `${Math.min(beaten, total)}/${total}`, state };
}

/** A mission's stars as shown during and after it, from its tally `t`, the waves beaten and its standing. */
export function liveStars(m: Mission, t: Tally, beaten: number, standing: Standing): StarView[] {
  return [winView(m, beaten, standing, t.ground), ...m.stars.map(c => ({ id: c.is, ...NAMES[c.is], target: targetText(c), now: nowText(c, t), state: stateOf(c, t, standing) }))];
}

/** A mission's stars as shown before it (the chapter screen): the targets, each star got so far `got` (the win first)
 * met, the others open; no figure (the progress keeps no best figure a condition). */
export function plannedStars(m: Mission, got: readonly boolean[] = []): StarView[] {
  return [winView(m, null, 'on'), ...m.stars.map(c => ({ id: c.is, ...NAMES[c.is], target: targetText(c), now: '', state: 'open' as const }))]
    .map((v, k) => (got[k] ? { ...v, state: 'met' as const } : v));
}
