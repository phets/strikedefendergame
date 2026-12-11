/**
 * The outer loop's first step (a video game; OL1): the mission files laid over the table, the waves on their own
 * entries, the win, and the data's consistency.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { shopOf } from '../src/rules/shop';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import { play, type Strategy } from './support/bot';
import { PLACE_REACH } from '../src/rules/ground';
import { roadGraph } from '../src/rules/roadGraph';
import { missionBalance, outcomeOf, startMission, type Mission } from '../src/rules/mission';
import { CONDITIONS } from '../src/rules/stars';
import { CHAPTER_OF, CHAPTERS, MISSIONS, OUTER, TREES } from '../src/missions';
import { owning } from '../src/rules/trees';
import { runFor, STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance;
const graph = (area = 'pointalpha-1985') => roadGraph(JSON.parse(readFileSync(`areas/${area}/network.json`, 'utf8')).roads);

/** Mission `m` played by strategy `how` to its end (or 30 minutes): its outcome. */
function playOut(m: Mission, how: Strategy) {
  const { balance: b, battle: s } = startMission(graph(CHAPTER_OF[m.id]!.area), B, m);
  for (let k = 0; k < 30 * 60 * STEPS_PER_SECOND && !outcomeOf(s, m); k++) {
    stepBattle(s, b);
    if (k % STEPS_PER_SECOND === 0) play(s, b, how);
  }
  return { outcome: outcomeOf(s, m), s };
}

describe('a mission laid over the table', () => {
  // (DAM: three entries, one wave with its own before.)
  const m = MISSIONS['harz-2']!, area = CHAPTER_OF['harz-2']!.area;

  it('lists one entry a wave, each wave’s own, and leaves the table untouched', () => {
    const before = JSON.stringify(B), b = missionBalance(B, m);
    expect(b.entries).toEqual(m.waves.list.map(w => m.entries[w.entry]));
    expect(b.waves!.mixes).toEqual(m.waves.list.map(w => w.mix));
    expect(JSON.stringify(B)).toBe(before);
  });

  it('sells only what the player has unlocked', () => {
    expect(shopOf(missionBalance(B, m, ['hog', 'light'])).map(i => i.asset)).toEqual(['hog', 'light']);
  });

  it('refuses an entry it does not name', () => {
    const bad = { ...m, waves: { ...m.waves, list: [{ entry: 'nowhere', mix: ['t72'] }] } };
    expect(() => missionBalance(B, bad)).toThrow(/nowhere/);
  });

  it('sends each wave in at its own entry, on the real roads', () => {
    const { battle: s } = startMission(graph(area), B, m);
    m.waves.list.forEach((w, n) => {
      const [x, y] = m.entries[w.entry]!, start = s.routes[n]!.pts[0]!;
      expect(Math.hypot(start[0] - x, start[1] - y)).toBeLessThan(250);
    });
  });
});

describe('a wave’s own time', () => {
  it('comes after the wave before by its own before, else every', () => {
    // A position that never falls, so every wave comes.
    const m = { ...MISSIONS['harz-3']!, position: { hold: 1e9 } }, { balance: b, battle: s } = startMission(graph('harz-1985'), B, m), at: number[] = [];
    for (let k = 0; k < 10 * 60 * STEPS_PER_SECOND && at.length < m.waves.list.length; k++) { stepBattle(s, b); if (s.sent > at.length) at.push(s.time); }
    let due = m.waves.first;
    m.waves.list.forEach((w, n) => {
      if (n) due += w.before ?? m.waves.every;
      expect(at[n], `wave ${n}`).toBeCloseTo(due, 1);
    });
  });
  it('stops at the last wave of the list: no endless tail for a slow player, and no next wave shown', () => {
    const m = { ...MISSIONS['luebeck-3']!, position: { hold: 1e9 } }, c = CHAPTER_OF['luebeck-3']!;
    const { balance: b, battle: s } = startMission(graph(c.area), B, m);
    runFor(s, b, 30 * 60);
    expect(s.sent).toBe(m.waves.list.length);
    expect(s.nextColumn).toBe(Infinity);
  });
});

describe('the win', () => {
  it('is lost when nobody fights, won by a player who strikes the anti-aircraft first', () => {
    const m = MISSIONS['luebeck-1']!;
    expect(playOut(m, 'idle').outcome).toBe('lost');
    const won = playOut(m, 'aaFirst');
    expect(won.outcome).toBe('won');
    expect(won.s.beaten.length).toBeGreaterThanOrEqual(m.waves.list.length);
  });

  it('is not given before the last wave is beaten', () => {
    const m = MISSIONS['luebeck-1']!, { balance: b, battle: s } = startMission(graph('luebeck-1985'), B, m);
    let first: number | undefined;
    for (let k = 0; k < 30 * 60 * STEPS_PER_SECOND && !outcomeOf(s, m); k++) {
      stepBattle(s, b);
      if (k % STEPS_PER_SECOND === 0) play(s, b, 'aaFirst');
      if (first === undefined && s.beaten.length) first = s.time;
    }
    expect(outcomeOf(s, m)).toBe('won');
    expect(s.time).toBeGreaterThan((first ?? 0) + m.waves.every);
  });
});

describe('the data', () => {
  it('names only chapters, missions, offers and conditions that exist', () => {
    const types = new Set(B.assets.map(a => a.id));
    expect(CHAPTERS.map(c => c.id)).toEqual(OUTER.chapters);
    // The tables sell unit types only (the owner, 2026-11-30: "Upgrades ONLY UPGRADE VEHICLES"), each once.
    const roster = [...OUTER.roster.start, ...OUTER.roster.offers.map(o => o.id)];
    for (const id of roster) expect(types.has(id), id).toBe(true);
    expect(new Set(roster).size).toBe(roster.length);
    for (const c of CHAPTERS) {
      for (const id of c.missions) expect(MISSIONS[id], id).toBeDefined();
      // Each mission's third star is balanced against a node of the units' trees.
      for (const id of c.missions) {
        const up = MISSIONS[id]?.thirdStarNeeds;
        if (up) expect(owning(TREES, up), `${id} ${up}`).not.toBeNull();
      }
    }
    for (const m of Object.values(MISSIONS)) {
      // (One or two beside the win; the early-call stars were dropped with the wave sign, the owner, 2026-12-10.)
      expect(m.stars.length, m.id).toBeGreaterThanOrEqual(1);
      expect(m.stars.length, m.id).toBeLessThanOrEqual(OUTER.stars === 'winIsFirst' ? 2 : 3);
      expect(m.stars.some(c => c.is === 'early'), m.id).toBe(false);
      for (const c of m.stars) expect(CONDITIONS as readonly string[]).toContain(c.is);
      for (const w of m.waves.list) for (const t of w.mix) expect(B.types[t], `${m.id} ${t}`).toBeDefined();
      for (const id of m.fleet?.start ?? []) expect(types.has(id), id).toBe(true);
    }
  });

  it('takes its building places for paratroopers from its table, near its own routes (the owner, 2026-11-28)', () => {
    for (const m of Object.values(MISSIONS)) {
      // (A table baked on its own has its own places; every other shares its area's list: tools/bake/houses.ts.)
      const c = CHAPTER_OF[m.id], area = c?.area ?? 'pointalpha-1985', file = JSON.parse(readFileSync(`areas/${area}/houses.json`, 'utf8')) as { places: [number, number, number][]; tables?: Record<string, { places: [number, number, number][] }> };
      const places = file.tables?.[m.patch ?? c?.patch ?? '']?.places ?? file.places;
      const { balance: b, battle: s } = startMission(graph(area), B, m, undefined, places);
      // Enough houses near its roads to drop on (more than 20, or the mission's own least, with its reason), every one
      // a building of the area within reach of a route.
      expect(b.spots!.length, m.id).toBeGreaterThanOrEqual(m.roofs?.least ?? 21);
      for (const q of b.spots!) {
        expect(q.kind).toBe('building');
        // Its place and its building (the picture draws that building's outline).
        expect(places[Number(q.id.slice(1))]).toEqual([q.x, q.y, q.building]);
        expect(Math.min(...s.routes.flatMap(r => r.pts.map(([x, y]) => Math.hypot(x - q.x, y - q.y)))), `${m.id} ${q.id}`).toBeLessThan(PLACE_REACH + 200);
      }
    }
  });

  it('names every entry and every position for the radio (spoken, spokenAt)', () => {
    for (const m of Object.values(MISSIONS)) {
      expect(Object.keys(m.spoken ?? {}).sort(), m.id).toEqual(Object.keys(m.entries).sort());
      expect(Object.keys(m.spokenAt ?? {}).sort(), m.id).toEqual(['main', ...(m.positions ?? []).map(p => p.id)].sort());
    }
  });

  it('every mission’s entries reach its position by road', () => {
    for (const m of Object.values(MISSIONS)) expect(() => startMission(graph(CHAPTER_OF[m.id]?.area), B, m), m.id).not.toThrow();
  });
});
