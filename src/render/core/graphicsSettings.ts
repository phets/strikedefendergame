/**
 * The picture's settings as the player chooses them (in the strike video game; the owner, 2026-12-04): every field of a
 * rung (quality.ts) its own setting, the rungs the presets that set them all at once, the choice kept in this browser
 * (localStorage) and restored on load, with the stats.js overlay's toggle beside it. Pure but for the storage, which a
 * caller may hand in.
 *
 * @module
 */
import { RUNGS, type Rung } from './quality';

/** The settings that are levers (a number between `min` and `max` by `step`), as against caps (on or off). */
type LeverKey = 'scale' | 'trees' | 'fireLights';
/** The settings that are caps (on or off). */
type CapKey = Exclude<keyof Rung, LeverKey | 'name'>;

/** One setting: its rung field, its panel group and its label (one or two words, the owner's exception to the no-words
 * rule for this panel), and for a lever its range and step. */
export type Setting = { key: CapKey; kind: 'cap'; group: Group; label: string } | { key: LeverKey; kind: 'lever'; group: Group; label: string; min: number; max: number; step: number };

/** The panel's groups, in its order. */
type Group = 'picture' | 'light' | 'world';

/** Every setting, in the panel's order: one per field of Rung. */
export const SETTINGS: readonly Setting[] = [
  { key: 'scale', kind: 'lever', group: 'picture', label: 'RESOLUTION', min: 0.38, max: 1, step: 0.01 },
  { key: 'hiDpi', kind: 'cap', group: 'picture', label: 'HI-DPI' },
  { key: 'sharpen', kind: 'cap', group: 'picture', label: 'SHARPEN' },
  { key: 'traa', kind: 'cap', group: 'picture', label: 'TRAA' },
  { key: 'fxaa', kind: 'cap', group: 'picture', label: 'FXAA' },
  { key: 'bloom', kind: 'cap', group: 'picture', label: 'BLOOM' },
  { key: 'shadows', kind: 'cap', group: 'light', label: 'SHADOWS' },
  { key: 'staticShadows', kind: 'cap', group: 'light', label: 'SHADOWS ONCE' },
  { key: 'ao', kind: 'cap', group: 'light', label: 'AO' },
  { key: 'reflections', kind: 'cap', group: 'light', label: 'REFLECTIONS' },
  { key: 'standInShadows', kind: 'cap', group: 'light', label: 'TREE SHADOWS' },
  { key: 'smokeShadows', kind: 'cap', group: 'light', label: 'SMOKE SHADOWS' },
  { key: 'fireLights', kind: 'lever', group: 'light', label: 'FIRE LIGHTS', min: 0, max: 2, step: 1 },
  { key: 'trees', kind: 'lever', group: 'world', label: 'TREES', min: 0, max: 1, step: 0.05 },
  { key: 'pieces', kind: 'cap', group: 'world', label: 'SMALL PIECES' },
  { key: 'standInsOnly', kind: 'cap', group: 'world', label: 'FLAT TREES' },
  { key: 'grass', kind: 'cap', group: 'world', label: 'GRASS' },
  { key: 'liteGround', kind: 'cap', group: 'world', label: 'PLAIN GROUND' },
  { key: 'bakedFar', kind: 'cap', group: 'world', label: 'BAKED FAR' },
  { key: 'liteHouses', kind: 'cap', group: 'world', label: 'PLAIN HOUSES' },
  { key: 'rooms', kind: 'cap', group: 'world', label: 'ROOMS' },
  { key: 'showOff', kind: 'cap', group: 'world', label: 'AIRCRAFT' },
];

/** What is kept: the settings (a rung's fields) and whether the stats.js overlay shows. */
export interface Graphics { rung: Rung; stats: boolean }

/** Where the choice is kept in this browser. */
const GRAPHICS_KEY = 'strike.graphics.v1';

/** The preset rung `k`'s settings (its name left out: the settings are the player's from then on). */
export function presetOf(k: number): Rung {
  const r: Rung = { ...RUNGS[Math.max(0, Math.min(RUNGS.length - 1, k))]! };
  delete r.name;
  return r;
}

/** The preset whose every setting `r` has, or -1 when none (a setting changed by hand). */
export function presetMatching(r: Rung): number {
  return RUNGS.findIndex(p => SETTINGS.every(s => p[s.key] === r[s.key]));
}

/** `r` with setting `s` set to `value`, kept to its range and step (a lever) or made a boolean (a cap). */
export function withSetting(r: Rung, s: Setting, value: number | boolean): Rung {
  if (s.kind === 'cap') return { ...r, [s.key]: !!value };
  const steps = Math.round((Math.min(s.max, Math.max(s.min, Number(value))) - s.min) / s.step);
  return { ...r, [s.key]: +(s.min + steps * s.step).toFixed(4) };
}

/** The choice read from `json` (as kept), each setting checked and the full look's put where one is missing or wrong: a
 * fresh install, or a store from an older game, starts at the full look. */
export function graphicsOf(json: string | null): Graphics {
  const full = presetOf(0);
  let kept: Partial<Graphics> & { rung?: Partial<Rung> } = {};
  try { kept = JSON.parse(json ?? '{}') as typeof kept; } catch { kept = {}; }
  const rung = { ...full } as Rung;
  for (const s of SETTINGS) {
    const v = kept.rung?.[s.key];
    if (s.kind === 'cap' && typeof v === 'boolean') (rung as unknown as Record<string, unknown>)[s.key] = v;
    if (s.kind === 'lever' && typeof v === 'number' && Number.isFinite(v)) Object.assign(rung, withSetting(rung, s, v));
  }
  return { rung, stats: kept.stats === true };
}

/** The choice as this browser keeps it (the full look where none is kept, or the store cannot be read). */
export function loadGraphics(store: Pick<Storage, 'getItem'> | null = globalThis.localStorage ?? null): Graphics {
  try { return graphicsOf(store?.getItem(GRAPHICS_KEY) ?? null); } catch { return graphicsOf(null); }
}

/** `g` kept in this browser (nothing where the store cannot be written). */
export function saveGraphics(g: Graphics, store: Pick<Storage, 'setItem'> | null = globalThis.localStorage ?? null): void {
  try { store?.setItem(GRAPHICS_KEY, JSON.stringify(g)); } catch { /* A private window: the choice lasts the page. */ }
}

/** A setting's post chain, as the picture's chain is keyed by it (postChain.ts configure): occlusion, TRAA, sharpen, FXAA. */
export const postKey = (r: Rung): string => `${r.ao} ${r.traa} ${r.sharpen} ${r.fxaa}`;

/** The post chains one press of the panel away from `r` (occlusion turned, TRAA off, FXAA on without TRAA, both off,
 * sharpened), each as `r` with only that changed, none twice nor `r`'s own: what the table warms behind it, so a press
 * in the battle finds its pipelines built. */
export function postVariants(r: Rung): Rung[] {
  const seen = new Set([postKey(r)]), out: Rung[] = [];
  for (const v of [{ ao: !r.ao }, { traa: false }, { traa: false, fxaa: true }, { ao: false, traa: false }, { ao: false, traa: false, sharpen: true }, { traa: !r.traa, fxaa: false }]) {
    const next = { ...r, ...v }, key = postKey(next);
    if (!seen.has(key)) { seen.add(key); out.push(next); }
  }
  return out;
}
