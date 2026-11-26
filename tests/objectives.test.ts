import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { cuesOf, starsOf, type StarView } from '../src/game/cues';
import { hudModel } from '../src/game/hudModel';
import { newBattle, type Balance } from '../src/rules/battle';
import { routeOf } from '../src/rules/road';
import { isNear, isPlain } from '../src/ui/objectives';

// A video game's HUD: the mission's three stars shown live, and the moments one is met or lost.
const B = balance as unknown as Balance;
const base = hudModel(newBattle([routeOf([[3000, 0], [0, 0]])], B, 1), B, { picked: 0, isDrawing: false, forecastLoss: null }, { speed: 1, isPaused: false });
const star = (id: string, state: StarView['state']): StarView => ({ id, picto: 'cond-time', label: 'AA DOWN', target: '≤ 45 s', now: '32', state });
const withStars = (...stars: StarView[]) => ({ ...base, stars });

describe('the objectives', () => {
  it('has no stars where the model carries none (the endless battle shows no unit)', () => {
    expect(starsOf({ ...base, stars: undefined } as never)).toEqual([]);
    expect(starsOf(null)).toEqual([]);
  });
  it('says once that a star was met, or lost, when it leaves the open state', () => {
    const met = new Set(base.assets.map(a => a.spec.id)), open = withStars(star('win', 'open'), star('aa', 'open'));
    expect(cuesOf(open, withStars(star('win', 'open'), star('aa', 'met')), met)).toEqual([{ is: 'starMet', id: 'aa' }]);
    expect(cuesOf(open, withStars(star('win', 'failed'), star('aa', 'open')), met)).toEqual([{ is: 'starFailed', id: 'win' }]);
    expect(cuesOf(withStars(star('aa', 'met')), withStars(star('aa', 'met')), met)).toEqual([]);
    expect(cuesOf(base, withStars(star('aa', 'met')), met)).toEqual([]);
  });
  it('sets a figure in the seven-segment face only where it is a plain number', () => {
    expect(['32', '1:05', '100', '-3'].every(isPlain)).toBe(true);
    expect(['100 %', '$300', '32 s', 'TO END', ''].some(isPlain)).toBe(false);
  });
  it('shrinks only while the pointer is near it', () => {
    const box = { left: 10, top: 100, right: 220, bottom: 200 };
    expect(isNear(box, { x: 300, y: 150 }, 100)).toBe(true);
    expect(isNear(box, { x: 400, y: 150 }, 100)).toBe(false);
    expect(isNear(box, { x: 100, y: 320 }, 100)).toBe(false);
  });
});
