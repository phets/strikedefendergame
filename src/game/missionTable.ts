/**
 * A mission's table as the page plays it (a video game): the unit trees bought, then the mission's own figures, over a
 * fresh table. The page's battle reads it (src/game/outerLoop.ts), and a battle laid ahead of its start
 * (src/game/layAhead.ts) is laid over the same.
 *
 * @module
 */
import { MISSIONS, TREES } from '../missions';
import { missionBalance, type Mission } from '../rules/mission';
import type { Progress } from '../rules/progress';
import type { Balance } from '../rules/spec';
import { withTrees } from '../rules/trees';
import { pageFlags } from './pageFlags';
import { chapterOf } from './places';

/** Mission `id` laid over `table` (changed in place) at progress `g`, as the page plays it: the mission, as played;
 * undefined when there is no such mission. */
export function missionTable(table: Balance, g: Progress, id: string): Mission | undefined {
  const m0 = MISSIONS[id];
  if (!m0 || !chapterOf(id)) return undefined;
  // (The checks' and pictures' ?swap=<type>: each wave's first T-72 that type (btr80, bmp2), as tools/missions.ts
  // --btr80 and --bmp2; until a mission sends them of its own. ?bmp2 the same as ?swap=bmp2.)
  const swap = pageFlags().swap;
  const m = swap
    ? { ...m0, waves: { ...m0.waves, list: m0.waves.list.map(w => { const k = w.mix.indexOf('t72'); return k < 0 ? w : { ...w, mix: w.mix.map((t, j) => (j === k ? swap : t)) }; }) } }
    : m0;
  // The unit trees the player has bought first, then the chapter's upgrades over them.
  Object.assign(table, missionBalance(withTrees(table, TREES, g), m, g.unlocked));
  return m;
}
