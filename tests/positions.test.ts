/**
 * Several positions (a video game; OL4): each wave drives to its own position, wears only that one's hold, and the
 * mission is lost when any falls (the owner's choice); the tally reads the weakest.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { isLost } from '../src/rules/refusal';
import { positionsOf } from '../src/rules/spec';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission, outcomeOf } from '../src/rules/mission';
import { newTally, watch } from '../src/rules/tally';
import { MISSIONS } from '../src/missions';
import { STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, m = MISSIONS['harz-4']!;
const g = () => roadGraph(JSON.parse(readFileSync('areas/harz-1985/network.json', 'utf8')).roads);

describe('two positions', () => {
  it('sends each wave to its own position’s road', () => {
    const { balance: b, battle: s } = startMission(g(), B, m), ps = positionsOf(b);
    expect(ps.map(p => p.id ?? 'main')).toEqual(['main', 'wurmberg']);
    m.waves.list.forEach((w, n) => {
      const r = s.routes[n]!, end = r.pts[r.pts.length - 1]!, p = ps[w.to ? 1 : 0]!;
      expect(Math.hypot(end[0] - p.x, end[1] - p.y), `wave ${n}`).toBeLessThan(p.radius);
      expect(r.to ?? 0).toBe(w.to ? 1 : 0);
    });
  });

  it('wears each hold by its own enemy only, and is lost when the first one falls; the tally reads the weakest', () => {
    const { balance: b, battle: s } = startMission(g(), B, m), t = newTally(s);
    let eastFirst = -1;
    for (let k = 0; k < 20 * 60 * STEPS_PER_SECOND && !isLost(s); k++) {
      stepBattle(s, b); watch(t, s, b);
      if (eastFirst < 0 && s.holds[1]! < b.positions![0]!.hold) eastFirst = s.time;
    }
    // The second wave (the first to the Wurmberg) comes in at first + every; the Wurmberg is untouched before.
    expect(eastFirst).toBeGreaterThan(m.waves.first + m.waves.every);
    expect(outcomeOf(s, m)).toBe('lost');
    expect(s.holds.some(h => h <= 0)).toBe(true);
    expect(s.holds.some(h => h > 0)).toBe(true);
    expect(t.hold).toBe(0);
    expect(s.hold).toBe(s.holds[0]);
  });
});
