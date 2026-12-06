/**
 * The video game's tests: the mission's stars on the HUD (src/game/hudCues.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { cuesOf, starsOf, type StarView } from '../src/game/hudCues';
import { hudModel } from '../src/game/hudModel';
import { newBattle } from '../src/rules/battle';
import type { Balance } from '../src/rules/spec';
import { straightRoute } from './support/battle';

// A video game's HUD: the mission's three stars shown live, and the moments one is met or lost.
const B = balance as unknown as Balance;
const base = hudModel(newBattle([straightRoute(3000)], B, 1), B, { picked: 0, isDrawing: false, forecastLoss: null }, { speed: 1, isPaused: false });
const star = (id: string, state: StarView['state']): StarView => ({ id, picto: 'cond-time', label: 'AA DOWN', target: '≤ 45 s', now: '32', state });
const withStars = (...stars: StarView[]) => ({ ...base, stars });

describe('the mission’s stars', () => {
  it('has no stars where the model carries none (the endless battle shows no unit)', () => {
    expect(starsOf(base)).toEqual([]);
    expect(starsOf(null)).toEqual([]);
  });
  it('says once that a star was met, or lost, when it leaves the open state', () => {
    const met = new Set(base.assets.map(a => a.spec.id)), open = withStars(star('win', 'open'), star('aa', 'open'));
    expect(cuesOf(open, withStars(star('win', 'open'), star('aa', 'met')), met)).toEqual([{ is: 'starMet', id: 'aa' }]);
    expect(cuesOf(open, withStars(star('win', 'failed'), star('aa', 'open')), met)).toEqual([{ is: 'starFailed', id: 'win' }]);
    expect(cuesOf(withStars(star('aa', 'met')), withStars(star('aa', 'met')), met)).toEqual([]);
    expect(cuesOf(base, withStars(star('aa', 'met')), met)).toEqual([]);
  });
});
