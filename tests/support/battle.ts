/**
 * The battle tests' shared set-up (a video game's rules under test): running a battle for a span of game time at the
 * rules' own step, and the straight road most tests drive their column along.
 *
 * @module
 */
import { stepBattle } from '../../src/rules/step';
import type { Balance } from '../../src/rules/spec';
import type { Battle } from '../../src/rules/state';
import { STEP } from '../../src/rules/clock';
import { routeOf, type Route } from '../../src/rules/road';

/** How many steps of the rules make one second of game time (src/rules/clock.ts STEP: 50). */
export const STEPS_PER_SECOND = Math.round(1 / STEP);

/** Runs the battle `seconds` s of game time on the table: every step of it, a part step counting whole. */
export function runFor(battle: Battle, table: Balance, seconds: number): void {
  for (let k = 0; k < seconds * STEPS_PER_SECOND; k++) stepBattle(battle, table);
}

/** A straight road `lengthM` m long, run from east to the origin along the x axis. */
export const straightRoute = (lengthM: number): Route => routeOf([[lengthM, 0], [0, 0]]);
