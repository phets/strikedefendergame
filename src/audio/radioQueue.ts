/**
 * The radio's queue (a video game's audio): one voice at a time, the most urgent first. A line still waiting after its
 * life is dropped as old news, the same event from the same speaker is spaced out, and only a priority 1 line cuts one
 * that is speaking (docs: the shared notes' radio-events.md). Lives, spacings and the gap are in real (listening)
 * seconds, so at x4 a burst is still heard: the queue keeps its own real clock, advanced by battle time over the
 * time speed. Pure: it is told the battle time, the speed and whether a line is still speaking, and answers what to
 * say next.
 *
 * @module
 */

/** A line waiting to be said: its event's kind, speaker, priority (1 first) and battle time. */
export interface RadioLine<E = unknown> { is: string; speaker: string; priority: 1 | 2 | 3 | 4; t: number; event: E }

/** Each event kind's life in the queue, real s (radio-events.md). */
const LIFE_S: Readonly<Record<string, number>> = {
  checkIn: 4, rollingIn: 3, weaponsAway: 2, kills: 5, takingFire: 3, down: 6, returning: 4, ready: 6,
  // How long a line may wait to start; once started it plays whole (BRIDGE's longest wave lines run 9.1 s).
  waveIn: 8, aaSpotted: 6, underAttack: 4, positionLost: 6, starAtRisk: 5, landed: 4,
  // A front's: its columns joining the enemy's line, its hold's attack spent, its next act, its far edge reached.
  columnJoins: 8, frontHeld: 8, actBegins: 6, frontEdge: 8,
};

/** Each event kind's spacing for one speaker, real s (radio-events.md; 0 none). */
const SPACING_S: Readonly<Record<string, number>> = {
  kills: 8, takingFire: 6, returning: 20, aaSpotted: 15, underAttack: 20, starAtRisk: 30, landed: 15, columnJoins: 20,
};

/** The least time between two lines, real s, so the net never chatters. */
const GAP_S = 0.4;

/** The queue: pushed events, asked what to say next. */
export class RadioQueue<E = unknown> {
  private waiting: RadioLine<E>[] = [];
  private readonly lastSaid = new Map<string, number>();
  private speaking: RadioLine<E> | null = null;
  private endedAt = -Infinity;
  // The real clock: real s at battle time `battleT`, and the time speed since.
  private real = 0;
  private battleT = 0;
  private speed = 1;

  /** Battle time `t` on the real clock. */
  private realOf(t: number): number { return this.real + (t - this.battleT) / this.speed; }

  /** Queues `line`, unless its speaker said the same within its spacing (keyed by `key`, the speaker and kind by
   * default: a star's own key keeps each star apart). */
  push(line: RadioLine<E>, key = `${line.speaker}/${line.is}`): void {
    const last = this.lastSaid.get(key), gap = SPACING_S[line.is] ?? 0, at = this.realOf(line.t);
    if (last !== undefined && at - last < gap) return;
    this.lastSaid.set(key, at);
    this.waiting.push({ ...line, real: at } as RadioLine<E>);
  }

  /** The line to start now at battle time `t` and time speed `speed` (`isSpeaking` whether the last is still heard),
   * or null; `cut` true when it must cut the one speaking. */
  next(t: number, isSpeaking: boolean, speed = 1): { line: RadioLine<E>; cut: boolean } | null {
    this.real = this.realOf(t); this.battleT = t; this.speed = Math.max(0.1, speed);
    const now = this.real, realOfLine = (l: RadioLine<E>) => (l as RadioLine<E> & { real: number }).real;
    this.waiting = this.waiting.filter(l => now - realOfLine(l) <= (LIFE_S[l.is] ?? 4));
    if (this.waiting.length === 0) return null;
    this.waiting.sort((a, b) => a.priority - b.priority || a.t - b.t);
    const first = this.waiting[0]!;
    if (isSpeaking) {
      if (first.priority !== 1 || this.speaking?.priority === 1) return null;
    } else if (now - this.endedAt < GAP_S) return null;
    this.waiting.shift();
    const cut = isSpeaking;
    this.speaking = first;
    return { line: first, cut };
  }

  /** Marks the line speaking as ended at battle time `t`. */
  ended(t: number): void { this.speaking = null; this.endedAt = this.realOf(t); }

  /** Empties it (a new battle). */
  clear(): void { this.waiting = []; this.lastSaid.clear(); this.speaking = null; this.endedAt = -Infinity; this.real = 0; this.battleT = 0; this.speed = 1; }
}
