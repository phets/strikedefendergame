/**
 * The video game's tests: the mission's clock (src/ui/missionClock.ts), the battle watch's time of day: the wave the
 * briefing times comes at the briefed time.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { clockAt, clockStartOf, clockStartS } from '../src/ui/missionClock';
import hold from '../src/missions/geisa/m1.json';
import nw from '../src/missions/geisa/m2.json';
import south from '../src/missions/geisa/m3.json';
import town from '../src/missions/geisa/m4.json';
import type { Mission } from '../src/rules/mission';

/** The watch's time at the battle's start for mission `m`. */
const startOf = (m: unknown) => clockAt(clockStartS(m as Mission), 0).text;

describe('the mission’s clock', () => {
  it('starts each Geisa battle so the briefed wave comes at the briefed hour, Zulu', () => {
    // geisa-hold: the push's first column (wave 5, at 120 s) at 08:00.
    expect(startOf(hold)).toBe('07:58:00');
    // geisa-nw: no push named: its first wave (20 s) at 08:00.
    expect(startOf(nw)).toBe('07:59:40');
    // geisa-south: the counter-attack (wave 6, 40 + 5 × 60 = 340 s) at 08:00.
    expect(startOf(south)).toBe('07:54:20');
    // geisa-town: its counter-attack is an act's, timed by the player's advance: its first wave (60 s) at 07:00.
    expect(startOf(town)).toBe('06:59:00');
  });
  it('counts a wave sent with the one before as due with it, and a missing gap as the mission’s every', () => {
    const m = { look: { hour: 10 }, waves: { first: 30, every: 45, list: [{ entry: 'a', mix: [] }, { entry: 'a', mix: [], with: true }, { entry: 'a', mix: [], counter: true }] } } as unknown as Mission;
    expect(clockAt(clockStartS(m), 0).text).toBe('07:58:45');
  });
  it('reads the briefed wave at the briefed time on the 12-hour dial, and keeps a battle with no mission at 08:00', () => {
    const c = clockAt(clockStartS(south as unknown as Mission), 340);
    expect(c).toMatchObject({ text: '08:00:00', h: 8, m: 0, s: 0 });
    expect(clockAt(clockStartOf(undefined), 0).text).toBe('08:00:00');
  });
});
