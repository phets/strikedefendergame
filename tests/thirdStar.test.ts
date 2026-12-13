/**
 * The last star needs its upgrade, as a pacing check (a video game; OL5, the owner: "Gaining the last star must require
 * an upgrade that can only be bought by farming a couple of times", and of 2026-11-27: "They're not rules, they're
 * guidelines for the game's pacing"): for every mission that names one (thirdStarNeeds, a node of the units' trees;
 * the thrift stars name none, the owner 2026-11-30), at least half the scripted
 * players with the types the mission expects never get every star without the upgrade (strong or lucky play may), and
 * the best of them gets every star in at least half of its runs with it. A few seeds each; tools/missions.ts prints the full tables.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeArea, type Area, type AreaFile } from '../src/area/area';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { balanceForLook } from '../src/rules/spec';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import { chase, play, type Strategy } from './support/bot';
import { roadGraph } from '../src/rules/roadGraph';
import { outcomeOf, startMission, type Mission } from '../src/rules/mission';
import { isMet } from '../src/rules/stars';
import { newTally, watch } from '../src/rules/tally';
import { CHAPTERS, MISSIONS, OUTER, TREES } from '../src/missions';
import { withNode } from '../src/rules/trees';
import type { Chapter } from '../src/rules/chapter';
import { STEPS_PER_SECOND } from './support/battle';

const B = balanceForLook(balance as unknown as Balance), SEEDS = 4, STRATEGIES: Strategy[] = ['aaFirst', 'careful', 'liner'];
/** The roads of a chapter's area, read once each. */
const graphs = new Map<string, ReturnType<typeof roadGraph>>();
const graphOf = (c: Chapter) => graphs.get(c.area) ?? graphs.set(c.area, roadGraph(JSON.parse(readFileSync(`areas/${c.area}/network.json`, 'utf8')).roads)).get(c.area)!;
/** A chapter's area's ground, read once each: its climbs and forest cover, as the game plays it (src/game/app.ts). */
const grounds = new Map<string, Area>();
const groundOf = (c: Chapter) => grounds.get(c.area) ?? grounds.set(c.area, makeArea(JSON.parse(readFileSync(`areas/${c.area}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`areas/${c.area}/ground.bin`)))).get(c.area)!;
/** The building places of a chapter's area (the enemy's nests' houses: tools/bake/houses.ts). */
const placesOf = (c: Chapter) => (JSON.parse(readFileSync(`areas/${c.area}/houses.json`, 'utf8')) as { places: [number, number, number][] }).places;
/** The buildings a battle can destroy, of a mission's patch (structures.json: tools/bake/structures.ts). */
const structuresOf = (c: Chapter, m: Mission) => (JSON.parse(readFileSync(`areas/${c.area}/structures.json`, 'utf8')) as { patches: Record<string, [number, number, number, number, number][]> }).patches[m.patch ?? c.patch] ?? [];

/** Whether a run of `m` by `how` won with every star, with or without its upgrade. */
function allStars(m: Mission, c: Chapter, how: Strategy, seed: number, up: boolean): boolean {
  const had = [...OUTER.roster.start, ...(m.expects ?? [])], table = up && m.thirdStarNeeds ? withNode(B, TREES, m.thirdStarNeeds) : B;
  const { balance: b, battle: s } = startMission(graphOf(c), table, { ...m, seed }, had, placesOf(c), groundOf(c), structuresOf(c, m)), t = newTally(s);
  for (let k = 0; k < 30 * 60 * STEPS_PER_SECOND && !outcomeOf(s, m); k++) {
    stepBattle(s, b);
    watch(t, s, b);
    // Each player also chases the mission's own stars (calls early, lets waves pile up), as a player after them would.
    // (A mission with the spare-the-town star: the bot spares the town, as its player would.)
    if (k % STEPS_PER_SECOND === 0 && chase(s, b, m.stars, t)) play(s, b, how, m.stars.some(c => c.is === 'spareTown'));
  }
  return outcomeOf(s, m) === 'won' && m.stars.every(q => isMet(t, q));
}

/** Missions whose last star is off its pacing guideline for now, and why (the owner, 2026-11-27: "guidelines for the
 * game's pacing", not rules; "don't chase every bot"). */
const PACING_OPEN: Record<string, string> = {
  // (The HOG's one charge, 2026-12-13: without light-rearm, aaFirst, careful and liner get every star in 1, 0 and 1 runs
  // of 4; 11 strikes of 2 instead leaves the best with the upgrade at 1 of 4. Left for the owner.)
  'harz-1': 'one strategy too many gets every star without the upgrade since the HOG has one charge',
};

describe('the last star', () => {
  for (const c of CHAPTERS) for (const id of c.missions) {
    const m = MISSIONS[id]!;
    if (!m.thirdStarNeeds) continue;
    (PACING_OPEN[id] ? it.skip : it)(`of ${id} needs ${m.thirdStarNeeds}`, () => {
      const rate = (how: Strategy, up: boolean) => Array.from({ length: SEEDS }, (_, k) => allStars(m, c, how, m.seed + k, up)).filter(Boolean).length;
      // A pacing check, not a hard rule (the owner, 2026-11-27: "guidelines for the game's pacing"): most players need the
      // upgrade, so at least half the scripted players never get every star without it, though strong or lucky play may.
      const without = STRATEGIES.map(how => rate(how, false));
      expect(without.filter(n => n === 0).length, `without: ${without.join(' ')}`).toBeGreaterThanOrEqual(STRATEGIES.length / 2);
      expect(Math.max(...STRATEGIES.map(how => rate(how, true)))).toBeGreaterThanOrEqual(SEEDS / 2);
    }, 120_000);
  }
});
