/**
 * The outer loop's choices and the player's progress (a video game; OL1): each of the owner's choices is one value,
 * and each value does what it says; the progress pays, opens and saves.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { isFallen, slotsOf, starsEarned, type Chapter, type OuterRules, type Roster } from '../src/rules/chapter';
import { buyOffer, chapterAt, chapterStars, isChapterOpen, isMissionOpen, newProgress, parseProgress, payOf, recordPlay } from '../src/rules/progress';
import { BAD_KEY, loadProgress, SAVE_KEY, saveProgress } from '../src/game/save';
import { OUTER } from '../src/missions';

const R: OuterRules = { ...OUTER, stars: 'each', lostWhen: 'any', nextChapterStars: 8, pay: 'AB', order: 'inTurn', slots: 'everywhere' };
const C: Chapter = { id: 'c', area: 'a', patch: 'p', missions: ['m1', 'm2', 'm3', 'm4'], pay: { win: 100, star: 50, killShare: 0.1, unspentShare: 0.5 } };
const ROSTER: Roster = { start: ['hog'], offers: [{ id: 'viper', kind: 'aircraft', price: 300 }] };

describe('the owner’s choices, one value each', () => {
  it('1, stars: each condition, the win as the first, or a ladder; none for a loss', () => {
    expect(starsEarned(R, true, [false, true, true])).toEqual([false, true, true]);
    expect(starsEarned(R, false, [true, true, true])).toEqual([false, false, false]);
    expect(starsEarned({ ...R, stars: 'winIsFirst' }, true, [false, true])).toEqual([true, false, true]);
    expect(starsEarned({ ...R, stars: 'ladder' }, true, [true, false, true])).toEqual([true, false, false]);
  });

  it('2, several positions: lost when any, all or the main one falls', () => {
    expect(isFallen(R, [100, 0])).toBe(true);
    expect(isFallen({ ...R, lostWhen: 'all' }, [100, 0])).toBe(false);
    expect(isFallen({ ...R, lostWhen: 'main' }, [100, 0])).toBe(false);
    expect(isFallen({ ...R, lostWhen: 'main' }, [0, 100])).toBe(true);
  });

  it('3 and 6, opening: the next chapter at its stars; missions in turn or all at once', () => {
    let g = newProgress([]);
    expect(isMissionOpen(g, R, C, 1)).toBe(false);
    expect(isMissionOpen(g, { ...R, order: 'allOpen' }, C, 3)).toBe(true);
    for (const id of ['m1', 'm2', 'm3']) g = recordPlay(g, R, C, id, { won: true, stars: [true, true, true], kills: 0, unspent: 0 });
    expect(isMissionOpen(g, R, C, 3)).toBe(true);
    expect(chapterStars(g, C)).toBe(9);
    expect(isChapterOpen(g, R, [C, C], 1)).toBe(true);
    expect(isChapterOpen(g, { ...R, nextChapterStars: 10 }, [C, C], 1)).toBe(false);
  });

  it('4, pay: a first win and first stars; a share of better kills; or a share of the money unspent', () => {
    const first = { won: true, stars: [true, false, true], kills: 1000, unspent: 400 };
    expect(payOf({ ...R, pay: 'A' }, C, undefined, first)).toBe(100 + 2 * 50);
    expect(payOf(R, C, undefined, first)).toBe(100 + 2 * 50 + 100);
    expect(payOf({ ...R, pay: 'C' }, C, undefined, first)).toBe(200);
    // Replayed the same way: nothing more; only better kills and new stars pay.
    const g = recordPlay(newProgress([]), R, C, 'm1', first);
    expect(payOf(R, C, g.missions.m1, first)).toBe(0);
    expect(payOf(R, C, g.missions.m1, { ...first, stars: [true, true, true], kills: 1500 })).toBe(50 + 50);
  });

  it('4, the owner’s pay: every run won pays its win and each star, replays too; a loss nothing', () => {
    const e = { ...R, pay: 'everyRun' as const }, run = { won: true, stars: [true, true, false], kills: 0, unspent: 0 };
    let g = recordPlay(newProgress([]), e, C, 'm1', run, { win: 100, star: 40 });
    g = recordPlay(g, e, C, 'm1', run, { win: 100, star: 40 });
    expect(g.currency).toBe(2 * (100 + 2 * 40));
    expect(payOf(e, C, g.missions.m1, { ...run, won: false, stars: [false, false, false] })).toBe(0);
    expect(payOf(e, C, undefined, run)).toBe(100 + 2 * 50);
  });

  it('7, slots: the table’s everywhere, the mission’s, or the chapter’s', () => {
    expect(slotsOf(R, 6, 1, 4)).toBe(6);
    expect(slotsOf({ ...R, slots: 'perMission' }, 6, 1, 4)).toBe(4);
    expect(slotsOf({ ...R, slots: 'byChapter', slotsByChapter: [4, 5, 6] }, 6, 1)).toBe(5);
  });
});

describe('the progress', () => {
  it('keeps a star once got, and the best kills', () => {
    let g = recordPlay(newProgress([]), R, C, 'm1', { won: true, stars: [true, false, false], kills: 900, unspent: 0 });
    g = recordPlay(g, R, C, 'm1', { won: false, stars: [false, false, false], kills: 300, unspent: 0 });
    expect(g.missions.m1).toEqual({ won: true, stars: [true, false, false], bestKills: 900 });
  });

  it('keeps a mission\'s fastest win (the briefing\'s BEST): a first win, a faster one, not a slower one or a loss; none in an old save', () => {
    const play = (won: boolean, time: number) => ({ won, stars: [won, false, false], kills: 0, unspent: 0, time });
    let g = recordPlay(newProgress([]), R, C, 'm1', play(true, 700));
    expect(g.missions.m1!.bestS).toBe(700);
    g = recordPlay(g, R, C, 'm1', play(true, 640));
    expect(g.missions.m1!.bestS).toBe(640);
    g = recordPlay(g, R, C, 'm1', play(true, 800));
    expect(g.missions.m1!.bestS).toBe(640);
    g = recordPlay(g, R, C, 'm1', play(false, 300));
    expect(g.missions.m1!.bestS).toBe(640);
    expect(recordPlay(newProgress([]), R, C, 'm2', play(false, 300)).missions.m2!.bestS).toBeUndefined();
    // (A save from before the field: read as it is, no best; its next win records one.)
    const old = parseProgress(JSON.stringify({ version: 1, currency: 0, unlocked: [], missions: { m1: { won: true, stars: [true, false, false], bestKills: 0 } } }))!;
    expect(old.missions.m1!.bestS).toBeUndefined();
    expect(recordPlay(old, R, C, 'm1', play(true, 900)).missions.m1!.bestS).toBe(900);
  });

  it('buys an offer once, and only with the currency for it', () => {
    const poor = newProgress(['hog']);
    expect(buyOffer(poor, ROSTER, 'viper')).toBe(poor);
    const rich = buyOffer({ ...poor, currency: 350 }, ROSTER, 'viper');
    expect(rich.unlocked).toEqual(['hog', 'viper']);
    expect(rich.currency).toBe(50);
    expect(buyOffer({ ...rich, currency: 999 }, ROSTER, 'viper').currency).toBe(999);
  });

  it('saves and reads back; a save it cannot read starts a new game and is kept aside', () => {
    const map = new Map<string, string>(), store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    const g = recordPlay(newProgress(['hog']), R, C, 'm1', { won: true, stars: [true, true, false], kills: 500, unspent: 0 });
    saveProgress(store, g);
    expect(loadProgress(store, ['hog'])).toEqual(g);
    map.set(SAVE_KEY, '{"version":2}');
    expect(loadProgress(store, ['hog'])).toEqual(newProgress(['hog']));
    expect(map.get(BAD_KEY)).toBe('{"version":2}');
    expect(parseProgress('not json')).toBeUndefined();
  });
});

describe('the chapter the player is at', () => {
  it('is the newest open one', () => {
    const c2: Chapter = { ...C, id: 'c2', missions: ['n1', 'n2', 'n3', 'n4'] };
    let g = newProgress([]);
    expect(chapterAt(g, R, [C, c2])).toBe(0);
    for (const id of ['m1', 'm2', 'm3']) g = recordPlay(g, R, C, id, { won: true, stars: [true, true, true], kills: 0, unspent: 0 });
    expect(chapterAt(g, R, [C, c2])).toBe(1);
    expect(chapterAt(g, R, [C])).toBe(0);
  });
});
