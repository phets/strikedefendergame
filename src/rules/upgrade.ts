/**
 * The upgrades bought between missions (a video game's rules; OL3): an upgrade offer (src/missions/<chapter>/
 * chapter.json, kind `upgrade`) names an asset row and the figures it sets on it, by their path in the row
 * (`weapon.rounds`, `weapon.radius`, `rearm`...). Every upgrade the player has is laid over the table for a mission,
 * on a copy: the table itself is never edited. An upgrade may instead put another of an asset on the flight line from
 * every mission's start (`adds`). Pure.
 *
 * @module
 */
import type { AssetSpec, Balance } from './battle';
import type { Offer } from './chapter';

/** Row `a` with figure `path` (dotted, inside the row) set to `value`, a copy along the path. */
function setIn(a: AssetSpec, path: string, value: number): AssetSpec {
  const keys = path.split('.'), top = { ...a } as Record<string, unknown>;
  let at = top;
  keys.slice(0, -1).forEach(k => { at[k] = { ...(at[k] as Record<string, unknown>) }; at = at[k] as Record<string, unknown>; });
  if (typeof at[keys[keys.length - 1]!] !== 'number') throw new Error(`upgrade: ${a.id} has no figure ${path}`);
  at[keys[keys.length - 1]!] = value;
  return top as unknown as AssetSpec;
}

/** Table `b` with each upgrade of `offers` that the player has (`had`) laid over its asset's row (a copy). */
export function withUpgrades(b: Balance, offers: readonly Offer[], had: readonly string[]): Balance {
  const ups = offers.filter(o => o.kind === 'upgrade' && had.includes(o.id) && o.asset && o.set);
  if (!ups.length) return b;
  const assets = b.assets.map(a => ups.filter(o => o.asset === a.id).reduce((row, o) => Object.entries(o.set!).reduce((r, [p, v]) => setIn(r, p, v), row), a));
  return { ...b, assets };
}

/** The assets the upgrades the player has (`had`) put on the flight line at every mission's start, beyond the
 * mission's own (an upgrade's `adds`: another A-10, another battery). */
export const startAdds = (offers: readonly Offer[], had: readonly string[]): string[] =>
  offers.flatMap(o => (o.kind === 'upgrade' && o.adds && had.includes(o.id) ? [o.adds] : []));
