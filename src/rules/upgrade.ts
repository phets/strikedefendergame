/**
 * Setting one figure of an asset's row (a video game's rules): what a tree node does (src/rules/trees.ts), by the
 * figure's path in the row (`weapon.rounds`, `weapon.radius`, `rearm`...), on a copy: the table itself is never
 * edited. Pure.
 *
 * @module
 */
import type { AssetSpec } from './battle';

/** A figure a node sets: a number, a word (a guided weapon's `only`), or a whole part of the row replaced (a weapon's
 * `pattern`: the HEAVY's barrage). */
export type Figure = number | string | { readonly [key: string]: number | string };

/** Row `a` with figure `path` (dotted, inside the row) set to `value`, a copy along the path (a tree node's,
 * src/rules/trees.ts). The figure must be on the row already, of the same kind (a part replaced by a part). */
export function setIn(a: AssetSpec, path: string, value: Figure): AssetSpec {
  const keys = path.split('.'), top = { ...a } as Record<string, unknown>;
  let at = top;
  keys.slice(0, -1).forEach(k => { at[k] = { ...(at[k] as Record<string, unknown>) }; at = at[k] as Record<string, unknown>; });
  if (typeof at[keys[keys.length - 1]!] !== typeof value) throw new Error(`upgrade: ${a.id} has no figure ${path}`);
  at[keys[keys.length - 1]!] = typeof value === 'object' ? { ...value } : value;
  return top as unknown as AssetSpec;
}
