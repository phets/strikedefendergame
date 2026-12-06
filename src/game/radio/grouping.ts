/**
 * The radio's grouped lines (a video game; src/game/radioEvents.ts): check-ins, returns and readiness of one type close
 * together speak as one, by the first callsign with the count.
 *
 * @module
 */
import type { RadioEvent, RadioWatch } from './events';

/** Check-ins, returns and readiness of one type within this of the first speak as one group: the first callsign says
 * it with the count ("Hog flight, two in"), the others are silent (the lead's ruling, 2026-11-28), s. */
export const GROUP_S = 3;

/** The kinds said as a group. */
const GROUPED = new Set<RadioEvent['is']>(['checkIn', 'returning', 'ready']);

/** Event `e` held in its group (true) when it is a kind said as one: the first of its kind and type opens the group,
 * the others within GROUP_S only add to its count. */
export function joinGroup(w: RadioWatch, e: RadioEvent): boolean {
  if (!GROUPED.has(e.is) || e.by === 'control') return false;
  const key = `${e.is} ${e.by.template}`, g = w.groups.get(key);
  if (g) g.n++;
  else w.groups.set(key, { e, n: 1, until: e.t + GROUP_S });
  return true;
}

/** The groups whose window closed by `t`, said by their first speaker with their count. */
export function closedGroups(w: RadioWatch, t: number): RadioEvent[] {
  const out: RadioEvent[] = [];
  for (const [key, g] of [...w.groups]) {
    if (t < g.until) continue;
    w.groups.delete(key);
    out.push({ ...g.e, t, n: g.n } as RadioEvent);
  }
  return out;
}
