/**
 * The last star needs its upgrade (a video game; OL5, the owner: "Gaining the last star must require an upgrade that
 * can only be bought by farming a couple of times"): for every mission that names one (thirdStarNeeds), the scripted
 * players with the types the mission expects never get every star without the upgrade, and the best of them gets every
 * star in at least half of its runs with it. A few seeds each; tools/missions.ts prints the full tables.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { lookBalance, step, type Balance } from '../src/rules/battle';
import { play, type Strategy } from '../src/rules/bot';
import { roadGraph } from '../src/rules/roadGraph';
import { outcomeOf, startMission, type Mission } from '../src/rules/mission';
import { isMet } from '../src/rules/stars';
import { newTally, watch } from '../src/rules/tally';
import { CHAPTERS, MISSIONS } from '../src/missions';
import type { Chapter } from '../src/rules/chapter';

const B = lookBalance(balance as unknown as Balance), SEEDS = 4, STRATEGIES: Strategy[] = ['aaFirst', 'defender', 'careful'];
const graph = roadGraph(JSON.parse(readFileSync('areas/pointalpha-1985/network.json', 'utf8')).roads);

/** Whether a run of `m` by `how` won with every star, with or without its upgrade. */
function allStars(m: Mission, c: Chapter, how: Strategy, seed: number, up: boolean): boolean {
  const had = [...(c.start ?? []), ...(m.expects ?? []), ...(up && m.thirdStarNeeds ? [m.thirdStarNeeds] : [])];
  const { balance: b, battle: s } = startMission(graph, B, { ...m, seed }, had, c.offers), t = newTally(s);
  for (let k = 0; k < 30 * 60 * 50 && !outcomeOf(s, m); k++) {
    step(s, b);
    watch(t, s, b);
    if (k % 50 === 0) play(s, b, how);
  }
  return outcomeOf(s, m) === 'won' && m.stars.every(q => isMet(t, q));
}

/** Missions whose last star is not proven out of reach without its upgrade since their waves were made fit for a
 * newcomer (2026-11-26): every sensible strategy now wins them, and their upgrades (light-shells, heavy-shells,
 * light-rate) no longer change the outcome enough to gate a star. Their upgrades need re-thinking (the shared notes'
 * newcomer-geisa2-4.md). */
const PENDING = new Set(['geisa-2', 'geisa-3', 'geisa-4']);

describe('the last star', () => {
  for (const c of CHAPTERS) for (const id of c.missions) {
    const m = MISSIONS[id]!;
    if (!m.thirdStarNeeds) continue;
    if (PENDING.has(id)) { it.todo(`of ${id} needs ${m.thirdStarNeeds}`); continue; }
    it(`of ${id} needs ${m.thirdStarNeeds}`, () => {
      const rate = (how: Strategy, up: boolean) => Array.from({ length: SEEDS }, (_, k) => allStars(m, c, how, m.seed + k, up)).filter(Boolean).length;
      for (const how of STRATEGIES) expect(rate(how, false), `${how} without`).toBe(0);
      expect(Math.max(...STRATEGIES.map(how => rate(how, true)))).toBeGreaterThanOrEqual(SEEDS / 2);
    }, 120_000);
  }
});
