/**
 * The outer loop's screens' data (a video game; OL7): the chapter's tiles and the result's lines.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { chapterModel, onScreen, pinOf, resultModel, showScreen, type Screen } from '../src/game/outerModel';
import { CHAPTERS, MISSIONS, OUTER, TREES } from '../src/missions';
import { buyOffer, newProgress, recordPlay } from '../src/rules/progress';
import type { Tally } from '../src/rules/tally';

const c = CHAPTERS[0]!, m1 = MISSIONS[c.missions[0]!]!;

describe('the chapter screen', () => {
  it('opens the first mission only, its pips hollow, the offers out of reach', () => {
    const v = chapterModel(newProgress(OUTER.roster.start), OUTER, CHAPTERS, MISSIONS, 0);
    expect(v.missions.map(t => t.isOpen)).toEqual(c.missions.map((_, k) => k === 0));
    expect(v.missions[0]).toMatchObject({ isNext: true, stars: [false, ...m1.stars.map(() => false)] });
    expect(v.offers.every(o => !o.canBuy)).toBe(true);
  });

  it('after a win: its stars kept, the next open, an offer bought with the pay', () => {
    let g = recordPlay(newProgress(OUTER.roster.start), OUTER, c, m1.id, { won: true, stars: [true, true, false], kills: 0, unspent: 0 }, m1.pay);
    g = { ...g, currency: g.currency + 1000 };
    const v = chapterModel(g, OUTER, CHAPTERS, MISSIONS, 0);
    // (A pip for the win and one a condition the mission has now: a record with more, an older save's, shows no more.)
    expect(v.missions[0]!.stars).toEqual([true, true, false].slice(0, 1 + m1.stars.length));
    expect(m1.stars).toHaveLength(2);
    expect(v.missions[1]).toMatchObject({ isOpen: true, isNext: true });
    const offer = v.offers.find(o => o.canBuy)!;
    expect(chapterModel(buyOffer(g, OUTER.roster, offer.id), OUTER, CHAPTERS, MISSIONS, 0).offers.find(o => o.id === offer.id)!.isHad).toBe(true);
    // The tally: the stars got of all the chapter has to give.
    expect([v.stars, v.slots]).toEqual([2, c.missions.reduce((n, id) => n + 1 + MISSIONS[id]!.stars.length, 0)]);
  });

  it('pins each mission at its own place on the map: its file’s, else its turn’s, always on the sheet', () => {
    const v = chapterModel(newProgress(OUTER.roster.start), OUTER, CHAPTERS, MISSIONS, 0);
    expect(v.missions.map(t => t.pin)).toEqual(c.missions.map(id => (MISSIONS[id] as { pin?: [number, number] }).pin));
    expect(new Set(v.missions.map(t => t.pin.join())).size).toBe(c.missions.length);
    const turns = [0, 1, 2, 3].map(j => pinOf(undefined, j));
    expect(new Set(turns.map(p => p.join())).size).toBe(4);
    for (const [x, y] of [...turns, pinOf({ pin: [1.4, -0.2] }, 0)]) expect(x >= 0.04 && x <= 0.96 && y >= 0.06 && y <= 0.86).toBe(true);
  });

  it('gives each mission its own place on the ground, the entry it adds, and the chapter its gate', () => {
    const v = chapterModel(newProgress(OUTER.roster.start), OUTER, CHAPTERS, MISSIONS, 0), places = v.missions.map(t => t.entry?.join());
    expect(places.every(Boolean)).toBe(true);
    expect(new Set(places).size).toBe(c.missions.length);
    expect(v.missions[0]!.entry).toEqual(Object.values(m1.entries)[0]);
    expect(v.gate).toBe(OUTER.nextChapterStars);
  });
});

describe('the result screen', () => {
  it('shows each condition against its target, the win as the first star, the pay and the next mission', () => {
    const t = { hold: 100, entered: 0, downed: 1, aaLongest: 0, tempo: 5, spent: 0, strikes: [], open: 0 } as unknown as Tally;
    const before = newProgress([]), p = { won: true, stars: [true, false, true], kills: 0, unspent: 0 };
    // Mission 1 with two conditions set here, so the test does not follow its tuning.
    const m = { ...m1, stars: [{ is: 'noLoss' as const, n: 0 }, { is: 'tempo' as const, n: 5 }] };
    const after = recordPlay(before, OUTER, c, m.id, p, m.pay), r = resultModel(OUTER, c, m, t, p, before, after);
    expect(r.conditions.map(q => [q.is, q.figure, q.isMet, q.isStar])).toEqual([['noLoss', 1, false, false], ['tempo', 5, true, true]]);
    // Lost: a condition met earns nothing.
    const lost = resultModel(OUTER, c, m, t, { ...p, won: false }, before, before);
    expect(lost.conditions.map(q => q.isStar)).toEqual([false, false]);
    expect(lost.pay).toBe(0);
    expect(r.stars).toEqual([true, false, true]);
    expect(r.pay).toBe(m1.pay!.win + 2 * m1.pay!.star);
    expect(r.next).toBe(c.missions[1]);
    expect([r.chapter, r.n]).toEqual([c.id, 1]);
  });
});

describe('the screen followed (the sound’s hook)', () => {
  it('tells a follower the screen now at once, then each change, until it stops', () => {
    showScreen({ is: 'chapter' });
    const seen: Screen[] = [], stop = onScreen(s => seen.push(s));
    showScreen({ is: 'result', id: 'geisa-hold', won: true, stars: [true, true, false] });
    stop();
    showScreen({ is: 'chapter' });
    expect(seen.map(s => s.is)).toEqual(['chapter', 'result']);
  });
});

describe('what the dressed screens read', () => {
  it('a short name per mission, the chapter’s year, its stands (the game’s start, then its shop), the run’s time', () => {
    const v = chapterModel(newProgress(OUTER.roster.start), OUTER, CHAPTERS, MISSIONS, 0);
    for (const t of v.missions) expect(t.name, t.id).toMatch(/^[A-Z]+( [A-Z]+)?$/);
    expect(v.year).toBe(1985);
    // (One stand per type: the game's start, owned, then the types it sells (the owner, 2026-11-30).)
    expect(v.offers.map(o => o.id)).toEqual([...OUTER.roster.start, ...OUTER.roster.offers.map(o => o.id)]);
    expect(v.offers.filter(o => o.kind === 'start').every(o => o.isHad)).toBe(true);
    const t = { hold: 100, entered: 0, downed: 0, aaLongest: 0, tempo: 5, spent: 0, strikes: [], open: 0 } as unknown as Tally;
    const p = { won: true, stars: [true, true, true], kills: 0, unspent: 0, time: 412.3 }, g = newProgress([]);
    expect(resultModel(OUTER, c, m1, t, p, g, recordPlay(g, OUTER, c, m1.id, p, m1.pay))).toMatchObject({ name: m1.name, time: 412 });
  });
});

describe('every chapter’s table', () => {
  it('shows the eight unit types’ stands, the game’s roster, owned by the progress alike on every table (the owner, 2026-11-30: "available on all tables")', () => {
    const g = { ...newProgress(OUTER.roster.start), currency: 1e6, unlocked: [...OUTER.roster.start, 'viper'] };
    const tables = OUTER.chapters.map((_, k) => chapterModel(g, OUTER, CHAPTERS, MISSIONS, k, TREES));
    for (const [k, v] of tables.entries()) {
      expect(v.offers, OUTER.chapters[k]).toHaveLength(8);
      expect(v.offers.map(o => [o.id, o.isHad, o.canBuy]), OUTER.chapters[k]).toEqual(tables[0]!.offers.map(o => [o.id, o.isHad, o.canBuy]));
      expect(v.trees.map(t => t.asset).sort(), OUTER.chapters[k]).toEqual(v.offers.map(o => o.id).sort());
    }
    expect(tables[0]!.offers.filter(o => o.isHad).map(o => o.id)).toEqual([...OUTER.roster.start, 'viper']);
  });
});

describe('the stars as words and figures on the screens', () => {
  it('the chapter’s tiles carry each mission’s, the result its run’s', () => {
    const v = chapterModel(newProgress(OUTER.roster.start), OUTER, CHAPTERS, MISSIONS, 0);
    // (The first mission is a hold, BORDER: the line held, no figure on a card.)
    expect(v.missions[0]!.starViews.map(s => s.target)[0]).toBe('THE LINE');
    expect(v.missions[0]!.starViews).toHaveLength(1 + m1.stars.length);
    const t = { hold: 100, entered: 0, downed: 0, aaLongest: 0, tempo: 5, spent: 0, strikes: [], open: 0 } as unknown as Tally;
    const p = { won: true, stars: [true, true, true], kills: 0, unspent: 0, beaten: m1.waves.list.length }, g = newProgress([]);
    const r = resultModel(OUTER, c, m1, t, p, g, recordPlay(g, OUTER, c, m1.id, p, m1.pay));
    expect(r.starViews[0]).toMatchObject({ id: 'win', state: 'met', now: '' });
  });
});
