/**
 * The radio's grouped lines (src/game/radio/grouping.ts) in the strike video game: check-ins of one type within
 * GROUP_S speak as one, by the first callsign with the count; the controller's lines are never grouped.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import type { RadioEvent, RadioWatch } from '../src/game/radio/events';
import { closedGroups, GROUP_S, joinGroup } from '../src/game/radio/grouping';

const watch = () => ({ groups: new Map() }) as unknown as RadioWatch;
const hog = (voice: string) => ({ asset: voice, template: 'hog', voice });
const checkIn = (t: number, voice: string): RadioEvent => ({ t, by: hog(voice), priority: 3, is: 'checkIn', n: 1 });

describe('joinGroup and closedGroups', () => {
  it('says two check-ins of one type as one line, by the first, once its window has closed', () => {
    const w = watch();
    expect(joinGroup(w, checkIn(10, 'hog11'))).toBe(true);
    expect(joinGroup(w, checkIn(11, 'hog12'))).toBe(true);
    expect(closedGroups(w, 10 + GROUP_S - 0.1)).toEqual([]);
    expect(closedGroups(w, 10 + GROUP_S)).toEqual([{ ...checkIn(10, 'hog11'), t: 10 + GROUP_S, n: 2 }]);
    expect(w.groups.size).toBe(0);
  });
  it('never groups the controller\'s lines, nor a kind said alone', () => {
    const w = watch();
    expect(joinGroup(w, { t: 1, by: 'control', priority: 1, is: 'underAttack', at: 'the position' })).toBe(false);
    expect(joinGroup(w, { t: 1, by: hog('hog11'), priority: 3, is: 'rollingIn' })).toBe(false);
    expect(w.groups.size).toBe(0);
  });
});
