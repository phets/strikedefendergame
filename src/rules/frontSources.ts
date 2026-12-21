/**
 * The enemy's sources and his push (a video game's rules; the owner's mission 1 drawing and answers of 2026-12-12,
 * BORDER): a front mission may name zones of big buildings its columns roll out of (`front.sources`), and the
 * columns that make up its big push (a wave's `push`).
 *
 * - **A source** is a box of the area (m) and the least reach of a building that counts in it, m (its big buildings:
 *   the works' halls, not the sheds). A wave marked `from` a source comes in by the road beside its buildings.
 * - **No buildings zone** (no box, only where its letter stands): its columns come in by its entry all mission (BORDER's
 *   B: its letter inside the detailed patch's east edge, its entry just past it); it is never flattened.
 * - **Flattened:** once every big building of a source is destroyed (src/rules/buildings.ts), its waves are not sent
 *   any more: each one's turn passes with no column, so the other sources' timings stand. A source with no building
 *   in its box is a mistake in the data (`zoneOf` throws).
 * - **The push** (a wave's `push`): the columns of the enemy's one big blow. A front with a push is won by breaking it
 *   (src/rules/frontReserve.ts, as the hold): every column of the push sent (or cut, its source flattened), none of
 *   it left on a road, and every stretch of ours standing for `hold.stand` s since.
 * - **The cue** is the world: the zone's buildings stand or lie in rubble, its letter and outline in black ink on the
 *   table (src/ui/sourceInk.ts), and the columns rolling out of it stop once it is flattened. The push is seen only by
 *   sight (the owner: no warning ink); once it is broken the enemy calls his attack off, in sight and on the radio
 *   (src/rules/frontCallOff.ts).
 *
 * Pure; no dice.
 *
 * @module
 */
import type { Balance, WavesSpec } from './spec';
import type { Battle } from './state';
import { isStanding, type Structure } from './buildings';
import { waveRow } from './state';

/** A zone the enemy's columns roll out of (a mission's `front.sources`): its id (its letter on the table), its box
 * (x0, y0, x1, y1, m, the area's frame) and the least reach of a building that counts, m; where its letter is written
 * (`at`, the letter's middle, m); and, for one with no buildings zone that can never be flattened (no box), an arrow drawn in
 * along the road its columns come in on (`arrow`, from its tail to its head, m). */
export interface SourcePlan { id: string; box?: [number, number, number, number]; reach?: number; at?: [number, number]; arrow?: [[number, number], [number, number]] }

/** Each table's zones' big buildings, by source (made once a table's buildings: they never change in a battle). */
const ZONES = new WeakMap<readonly Structure[], Map<string, Structure[]>>();

/** The big buildings of source `z` among table `b`'s buildings: those whose middle lies in its box with at least its
 * reach. Throws where there are none (a source that can never be flattened is a mistake in the data). */
export function zoneOf(b: Pick<Balance, 'structures'>, z: SourcePlan): Structure[] {
  const list = b.structures ?? [];
  let byId = ZONES.get(list);
  if (!byId) ZONES.set(list, (byId = new Map()));
  let out = byId.get(z.id);
  if (!out) {
    if (!z.box) { byId.set(z.id, (out = [])); return out; }
    const [x0, y0, x1, y1] = z.box, least = z.reach ?? 0;
    out = list.filter(st => st.reach >= least && st.x >= Math.min(x0, x1) && st.x <= Math.max(x0, x1) && st.y >= Math.min(y0, y1) && st.y <= Math.max(y0, y1));
    if (!out.length && list.length) throw new Error(`source ${z.id}: no building of reach ${z.reach} m in its box`);
    byId.set(z.id, out);
  }
  return out;
}

/** Whether source `z` of battle `s` is flattened: every one of its big buildings destroyed (false while the table has
 * no buildings: nothing to flatten). */
export function isFlattened(s: Battle, z: SourcePlan): boolean {
  const zone = zoneOf(s.cfg, z);
  if (!zone.length) return false;
  for (const st of zone) if (isStanding(s.cfg.structures, s.wrecks, st.index)) return false;
  return true;
}

/** How many of battle `s`'s sources are flattened (0 in a battle without sources). */
export function flattenedOf(s: Battle): number {
  let n = 0;
  for (const z of s.cfg.front?.sources ?? []) if (isFlattened(s, z)) n++;
  return n;
}

/** The source wave `n` (from 0) rolls out of (a mission's `from`, by its row as src/rules/state.ts isCounter), or
 * none. */
export const sourceOfWave = (w: WavesSpec, n: number): string | null => w.sources?.[w.last === undefined ? waveRow(w, n, w.sources.length) : n] ?? null;

/** Whether wave `n` of battle `s` is cut: it rolls out of a source that is flattened (its turn passes with no column). */
export function isWaveCut(s: Battle, n: number): boolean {
  const w = s.cfg.waves, id = w ? sourceOfWave(w, n) : null, z = id ? s.cfg.front?.sources?.find(q => q.id === id) : undefined;
  return !!z && isFlattened(s, z);
}

/** Whether wave `n` (from 0) is one of the push's columns (a mission's `push`, by its row as isCounter). */
export const isPush = (w: WavesSpec, n: number): boolean => !!w.push?.[w.last === undefined ? waveRow(w, n, w.push.length) : n];

/** The last wave of the push, by its row in the list (-1: the waves have no push). Past it the list never brings
 * the push again (the data check keeps the repeated rows after it, src/rules/dataFiles.ts). */
export const lastPushOf = (w: WavesSpec | undefined): number => (w?.push ? w.push.lastIndexOf(true) : -1);

/** Whether battle `s`'s push is spent: every one of its columns sent or cut, and none of its vehicles left on a road
 * (each knocked out, or in the line). False in a battle without a push. */
export function isPushSpent(s: Battle): boolean {
  const w = s.cfg.waves, last = lastPushOf(w);
  if (!w || last < 0 || s.sent <= last) return false;
  for (const v of s.vehicles) if (v.hp > 0 && v.wave >= 0 && v.stretch === undefined && isPush(w, v.wave)) return false;
  return true;
}
