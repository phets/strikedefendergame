/**
 * The radio's events and the watcher's memory (a video game; src/game/radioEvents.ts): what one event says, who speaks
 * it, and what the watcher last saw of the battle, shared by the flights' lines (flight.ts), the controller's
 * (controller.ts) and their grouping (grouping.ts).
 *
 * @module
 */

/** A fleet asset as the radio names it: its id, its template's ('hog', 'light'…) and its voice, the callsign's clip
 * key (voiceOf: 'hog11', a second A-10 'hog12'; 'light', a second battery 'light2'). */
export type RadioAsset = { asset: string; template: string; voice: string };

/** Who speaks: a fleet asset or the ground controller. */
type RadioSpeaker = RadioAsset | 'control';

/** One radio event: when (s of battle time), who, how urgent (1 first … 4), and what (the module comment). */
export type RadioEvent = { t: number; by: RadioSpeaker; priority: 1 | 2 | 3 | 4 } & (
  | { is: 'checkIn'; n: number } | { is: 'rollingIn' } | { is: 'weaponsAway'; missed?: true }
  | { is: 'kills'; n: number }
  | { is: 'takingFire' } | { is: 'returning'; n: number } | { is: 'ready'; n: number }
  | ({ is: 'down' } & RadioAsset)
  | { is: 'waveIn'; wave: number; who: 'column' | 'amphibians'; from: string; mix: Record<string, number>; at: string; inS: number }
  | { is: 'columnJoins'; entry: string; from: string }
  | { is: 'frontHeld' } | { is: 'frontEdge' } | { is: 'actBegins'; act: number }
  | { is: 'aaSpotted'; kind: string; from: string }
  | { is: 'landed'; from: string }
  | { is: 'underAttack'; at: string } | { is: 'positionLost'; at: string }
  | { is: 'starAtRisk'; star: 'keepOut'; at: string } | ({ is: 'starAtRisk'; star: 'noLoss' } & RadioAsset)
  | { is: 'starAtRisk'; star: 'tempo' | 'thrift' });

/** What the watcher last saw. */
export interface RadioWatch {
  templates: Record<string, string>; voices: Record<string, string>; flights: Map<string, string>; checkedAt: Map<string, number>; rolled: Set<string>; released: Set<string>;
  held: Map<string, RadioEvent>; fired: Set<string>; groups: Map<string, { e: RadioEvent; n: number; until: number }>;
  strikes: Set<string>; pending: Map<string, { asset: string; at: number; n: number }>; kills: number;
  hp: Record<string, number>; falls: number; ready: Record<string, boolean>; waves: Set<number>; landed: Set<number>;
  insides: number[]; isLost: boolean; risks: Set<string>;
  /** A front's news already said: its hold standing (`held`), half its line on its far edge (`edge`), the act played. */
  front: { held: boolean; edge: boolean; act: number };
}

/** Fleet asset `id` as the radio names it, by what watcher `w` saw of it. */
export const speaker = (w: RadioWatch, id: string): RadioAsset => ({ asset: id, template: w.templates[id] ?? id, voice: w.voices[id] ?? w.templates[id] ?? id });

/** One event at battle time `t`. */
export const ev = (t: number, by: RadioSpeaker, priority: 1 | 2 | 3 | 4, what: RadioEvent extends infer E ? E extends { is: string } ? Omit<E, 't' | 'by' | 'priority'> : never : never): RadioEvent => ({ t, by, priority, ...what } as RadioEvent);
