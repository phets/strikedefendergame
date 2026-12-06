/**
 * Checking a data file as it is read (a video game's rules): the balance table, the chapters, the missions and the
 * trees are JSON, and a typo or a missing field there would otherwise fail silently mid-battle. A loader walks its
 * file with these helpers, collects every problem with its path ("assets[2].weapon.damage: a number from 0"), and
 * throws them all at once (src/rules/spec.ts loadBalance and its kin). Pure; nothing here changes the data.
 *
 * @module
 */

/** The problems found so far in one file, each "path: what is wrong". */
export type Problems = string[];

/** A JSON value's fields, when it is an object (not an array, not null). */
export const fieldsOf = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Whether `v` is a number at least `min` (and at most `max`); notes a problem at `path` if not. Absent passes when
 * `isOptional`. */
export function checkNumber(out: Problems, path: string, v: unknown, min = -Infinity, max = Infinity, isOptional = false): boolean {
  if (v === undefined && isOptional) return true;
  if (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max) return true;
  out.push(`${path}: a number${min > -Infinity ? ` from ${min}` : ''}${max < Infinity ? ` to ${max}` : ''}, not ${JSON.stringify(v)}`);
  return false;
}

/** Whether `v` is a non-empty string (one of `allowed`, when given); notes a problem at `path` if not. Absent passes
 * when `isOptional`. */
export function checkString(out: Problems, path: string, v: unknown, allowed?: readonly string[], isOptional = false): boolean {
  if (v === undefined && isOptional) return true;
  if (typeof v === 'string' && v.length > 0 && (!allowed || allowed.includes(v))) return true;
  out.push(`${path}: ${allowed ? `one of ${allowed.join(', ')}` : 'a word'}, not ${JSON.stringify(v)}`);
  return false;
}

/** Whether `v` is true or false; notes a problem at `path` if not. Absent passes when `isOptional`. */
export function checkBoolean(out: Problems, path: string, v: unknown, isOptional = false): boolean {
  if ((v === undefined && isOptional) || typeof v === 'boolean') return true;
  out.push(`${path}: true or false, not ${JSON.stringify(v)}`);
  return false;
}

/** `v`'s fields when it is an object; notes a problem at `path` and gives null if not (and null without a problem
 * when it is absent and `isOptional`). */
export function checkObject(out: Problems, path: string, v: unknown, isOptional = false): Record<string, unknown> | null {
  const f = fieldsOf(v);
  if (!f && !(v === undefined && isOptional)) out.push(`${path}: an object, not ${JSON.stringify(v)}`);
  return f;
}

/** `v` when it is an array; notes a problem at `path` and gives an empty list if not (without a problem when it is
 * absent and `isOptional`). */
export function checkArray(out: Problems, path: string, v: unknown, isOptional = false): unknown[] {
  if (Array.isArray(v)) return v;
  if (!(v === undefined && isOptional)) out.push(`${path}: a list, not ${JSON.stringify(v)}`);
  return [];
}

/** Whether `v` is a point, two numbers (m, the area's frame); notes a problem at `path` if not. */
export function checkPoint(out: Problems, path: string, v: unknown): boolean {
  if (Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number' && Number.isFinite(n))) return true;
  out.push(`${path}: a point [x, y], not ${JSON.stringify(v)}`);
  return false;
}

/** Notes every word of `v` that `known` lacks, at `path` (an id naming a row that does not exist). */
export function checkIds(out: Problems, path: string, v: unknown, known: ReadonlySet<string>, isOptional = false): void {
  checkArray(out, path, v, isOptional).forEach((id, k) => { if (typeof id !== 'string' || !known.has(id)) out.push(`${path}[${k}]: no row ${JSON.stringify(id)}`); });
}

/** Throws every problem of file `what` at once, or does nothing when there is none. */
export function throwProblems(what: string, out: Problems): void {
  if (out.length) throw new Error(`${what} has ${out.length} problem${out.length > 1 ? 's' : ''}:\n  ${out.join('\n  ')}`);
}
