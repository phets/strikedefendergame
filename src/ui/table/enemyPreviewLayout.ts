/**
 * The enemy preview's layout on the sand table (in the strike video game; the chapter table's redesign, part 3, the
 * owner's preview A): what the picked mission's columns are, worked out from its balance alone, with no drawing. One
 * arrow an entry point, from the entry to the town along its road, as wide as the entry's vehicles are many; across it
 * a band a column (wave), placed along it by when the column comes, with its time and its anti-aircraft (each SAM, each
 * AAA gun); at its tail the entry's total. (Before, every column was tiny tanks creeping along yarn; the owner: "many
 * overlapped models... like worms squirming around".) Drawn by enemyPreview.ts.
 *
 * @module
 */
import type { Balance } from '../../rules/spec';

/** A column's band on its entry's arrow. */
interface PreviewBand {
  /** The wave's number (from 0, as the battle sends them). */
  wave: number;
  /** When it comes in, s of the battle's clock, and the same as m:ss. */
  time: number;
  label: string;
  /** Its vehicles, and of them its SAMs (an anti-aircraft missile) and its AAA guns. */
  count: number;
  sams: number;
  guns: number;
  /** Where it lies along its arrow, 0 (the entry) to 1 (the town). */
  at: number;
}

/** An entry point's arrow. */
export interface PreviewArrow {
  /** The waves that come in by it, in the order they come; the first one's road is the arrow's. */
  waves: number[];
  /** Its vehicles, every column's together, and its width, m on the table. */
  total: number;
  width: number;
  bands: PreviewBand[];
}

/** The arrow's width, m on the table: the narrowest for one vehicle, growing by `PER_VEHICLE` a vehicle, never past
 * the widest (SILVER's busiest entries). */
export const WIDTH = { least: 0.01, perVehicle: 0.0005, most: 0.032 } as const;
/** The stretch of an arrow its bands lie along (the tail left for the total, the head for the arrowhead), and the least
 * room between two bands on one arrow. */
export const BANDS = { from: 0.22, to: 0.78, gap: 0.09 } as const;

/** The width of an arrow carrying `total` vehicles, m on the table. */
export const widthFor = (total: number): number => Math.min(WIDTH.most, WIDTH.least + WIDTH.perVehicle * Math.max(0, total));

/** `t` s as m:ss. */
export function clockOf(t: number): string {
  const s = Math.max(0, Math.round(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** When each of `b`'s waves comes in, s: the first at `waves.first`, each after it its own gap before it
 * (`waves.before[n]`, the mission's) or `waves.every` later, as the battle sends them (src/rules/step.ts). Without
 * waves, the one column at `column.firstAt`. */
export function waveTimes(b: Balance): number[] {
  const w = b.waves;
  if (!w) return [b.column.firstAt];
  const n = w.last ?? w.mixes.length, times: number[] = [];
  for (let k = 0; k < n; k++) times.push(k === 0 ? w.first : times[k - 1]! + (w.before?.[k] ?? w.every));
  return times;
}

/** The vehicles of wave `n`: its mix (the last again past the list's end, as the battle's growth adds none here). */
const mixOf = (b: Balance, n: number): string[] => (b.waves ? (b.waves.mixes[n] ?? b.waves.mixes[b.waves.mixes.length - 1] ?? []) : b.column.types);

/** The picked mission's arrows, from its balance `b` (a mission's: one entry a wave, src/rules/mission.ts
 * missionBalance). Waves coming in at one point and driving to one position share an arrow. */
export function previewOf(b: Balance): PreviewArrow[] {
  const times = waveTimes(b), first = Math.min(...times), last = Math.max(...times), span = last - first;
  const byEntry = new Map<string, PreviewArrow>();
  times.forEach((time, wave) => {
    const at = b.entries[wave % b.entries.length];
    if (!at) return;
    const key = `${at[0]},${at[1]}>${b.entryTo?.[wave % b.entries.length] ?? 0}`;
    const arrow = byEntry.get(key) ?? byEntry.set(key, { waves: [], total: 0, width: 0, bands: [] }).get(key)!;
    const mix = mixOf(b, wave);
    let sams = 0, guns = 0;
    for (const type of mix) { const aa = b.types[type]?.aa; if (aa?.kind === 'missile') sams++; else if (aa?.kind === 'gun') guns++; }
    // (The mission's whole timeline on every arrow: the first column nearest the town, the last nearest the entry, so
    // the bands of two arrows read against each other.)
    const share = span > 0 ? (time - first) / span : 0.5;
    arrow.waves.push(wave);
    arrow.total += mix.length;
    arrow.bands.push({ wave, time, label: clockOf(time), count: mix.length, sams, guns, at: BANDS.to - share * (BANDS.to - BANDS.from) });
  });
  const arrows = [...byEntry.values()];
  for (const a of arrows) {
    a.width = widthFor(a.total);
    spread(a.bands);
  }
  return arrows;
}

/** `bands` kept `BANDS.gap` apart along their arrow, in the order they lie, pushed back toward the entry where two are
 * closer, then the lot moved back toward the town if the last went past the stretch's start (it never needs more room
 * than the stretch: a busy arrow's gap shrinks to fit). */
function spread(bands: PreviewBand[]): void {
  if (bands.length < 2) return;
  bands.sort((p, q) => q.at - p.at || p.time - q.time);
  const gap = Math.min(BANDS.gap, (BANDS.to - BANDS.from) / (bands.length - 1));
  for (let k = 1; k < bands.length; k++) bands[k]!.at = Math.min(bands[k]!.at, bands[k - 1]!.at - gap);
  const under = BANDS.from - bands[bands.length - 1]!.at;
  if (under > 0) for (const band of bands) band.at = Math.min(BANDS.to, band.at + under);
  for (let k = bands.length - 2; k >= 0; k--) bands[k]!.at = Math.max(bands[k]!.at, bands[k + 1]!.at + gap);
  bands.sort((p, q) => p.time - q.time || p.wave - q.wave);
}
