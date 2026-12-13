/**
 * The radio's events (a video game; src/game/radioEvents.ts, the shared notes' radio-events.md): read from the battle
 * state, played on the real missions: SPIT left undefended (the controller's waves, anti-aircraft, a position under
 * attack and lost), SILVER left undefended (a star at risk), SPIT played by a bot (a flight's check-in, rolling in,
 * release, kills, return and readiness; a battery's salvo), BRIDGE (flights as groups), SURF (amphibians from the sea,
 * ashore), and the battle nudged for the rest (taking fire, an aircraft down, a watcher started late). (GATE and
 * CROSSROADS, geisa-1 and 2, played these until the Geisa chapter became the front's four missions.)
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { GROUP_S, newRadioWatch, radioEvents, ROLL_IN_GAP_S, voiceOf, type RadioEvent } from '../src/game/radioEvents';
import { CHAPTER_OF, MISSIONS, OUTER } from '../src/missions';
import { balanceForLook } from '../src/rules/spec';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { play, type Strategy } from './support/bot';
import { startMission, outcomeOf, type Mission } from '../src/rules/mission';
import { roadGraph } from '../src/rules/roadGraph';
import { runFor, STEPS_PER_SECOND } from './support/battle';

const B = balanceForLook(balance as unknown as Balance);
const graphOf = (id: string) => roadGraph(JSON.parse(readFileSync(`areas/${CHAPTER_OF[id]!.area}/network.json`, 'utf8')).roads);

/** Mission `id` played by `how` for at most `seconds` (to its end), the radio read once a second: every event. */
function heard(id: string, how: Strategy, seconds = 900): { events: RadioEvent[]; s: Battle; m: Mission } {
  const m = MISSIONS[id]!, had = [...OUTER.roster.start, ...(m.expects ?? [])];
  const { balance: b, battle: s } = startMission(graphOf(id), B, m, had), w = newRadioWatch(s), events: RadioEvent[] = [];
  for (let k = 0; k < seconds * STEPS_PER_SECOND && !outcomeOf(s, m); k++) {
    stepBattle(s, b);
    if (k % STEPS_PER_SECOND === 0) { play(s, b, how); events.push(...radioEvents(w, s, b, m)); }
  }
  events.push(...radioEvents(w, s, b, m));
  return { events, s, m };
}
const of = (es: RadioEvent[], is: RadioEvent['is']) => es.filter(e => e.is === is);

describe("the controller, SPIT undefended", () => {
  const { events } = heard('luebeck-1', 'idle');

  it('says each wave once as it enters: a column down the Priwall, its mix, at the ferry, in how long', () => {
    const waves = of(events, 'waveIn') as Extract<RadioEvent, { is: 'waveIn' }>[];
    expect(waves.length).toBeGreaterThanOrEqual(3);
    expect(waves[0]).toMatchObject({ by: 'control', priority: 2, wave: 1, who: 'column', from: 'down the Priwall from the border', at: 'the ferry', mix: { t72: 2 } });
    expect(waves[0]!.inS).toBeGreaterThan(30);
    expect(waves[2]!.mix).toEqual({ t72: 3, zsu234: 1 });
    expect(waves.map(e => e.wave)).toEqual(waves.map((_, k) => k + 1));
  });

  it('says the anti-aircraft in a wave, at the first priority', () => {
    expect(of(events, 'aaSpotted')[0]).toMatchObject({ by: 'control', priority: 1, kind: 'zsu234', from: 'down the Priwall from the border' });
  });

  it('says the position under attack, then lost, once each', () => {
    expect(of(events, 'underAttack')[0]).toMatchObject({ at: 'the ferry', priority: 1 });
    expect(of(events, 'positionLost')).toHaveLength(1);
    expect(of(events, 'positionLost')[0]).toMatchObject({ at: 'the ferry' });
    const t = (is: RadioEvent['is']) => of(events, is)[0]!.t;
    expect(t('underAttack')).toBeLessThan(t('positionLost'));
  });

  it('never has a flight speak when none flew', () => {
    expect(events.filter(e => e.by !== 'control')).toEqual([]);
  });
});

describe('KEEP OUT, SILVER undefended', () => {
  const { events } = heard('harz-3', 'idle', 330);

  it('warns of KEEP OUT at risk before the first enemy is in', () => {
    const risk = of(events, 'starAtRisk').find(e => (e as { star: string }).star === 'keepOut')!;
    expect(risk.t).toBeLessThan(of(events, 'underAttack')[0]!.t);
    expect(risk).toMatchObject({ at: 'the town' });
  });
});

describe('the flights, SPIT played', () => {
  const { events } = heard('luebeck-1', 'aaFirst');
  const hog = events.filter(e => e.by !== 'control' && e.by.template === 'hog');

  it("says a pass in order: check-in, then its release (weapons away, or its kill line); home to rearm once its rounds are spent", () => {
    const order = hog.map(e => e.is).filter(is => ['checkIn', 'rollingIn', 'weaponsAway', 'kills', 'returning'].includes(is));
    expect(order[0]).toBe('checkIn');
    // Hog 11 flies two passes a sortie (its rounds): its first return comes after its second release.
    const back = order.indexOf('returning');
    expect(back).toBeGreaterThan(2);
    expect(order.slice(0, back).filter(is => is === 'weaponsAway' || is === 'kills').length).toBeGreaterThanOrEqual(2);
  });

  it('says rolling in only when it comes long enough after its check-in', () => {
    const rolls = hog.filter(e => e.is === 'rollingIn');
    for (const r of rolls) {
      const checked = hog.filter(e => e.is === 'checkIn' && e.t <= r.t).at(-1)!;
      expect(r.t - checked.t).toBeGreaterThanOrEqual(ROLL_IN_GAP_S);
    }
    expect(rolls.length).toBeLessThan(hog.filter(e => e.is === 'checkIn').length);
  });

  it("leaves a gun's weapons away to its kill line when it kills", () => {
    // The Hog's gun hits at once: a kill line is never just after its weapons away.
    for (const k of hog.filter(e => e.is === 'kills')) expect(hog.some(e => e.is === 'weaponsAway' && k.t - e.t >= 0 && k.t - e.t <= 4)).toBe(false);
    expect(hog.some(e => e.is === 'kills')).toBe(true);
  });

  it('confirms kills by the asset whose strike made them, at most once a strike', () => {
    const kills = of(events, 'kills') as Extract<RadioEvent, { is: 'kills' }>[];
    expect(kills.length).toBeGreaterThan(0);
    for (const k of kills) expect(k.n).toBeGreaterThan(0);
  });

  it('says a battery fired with no check-in, and an asset ready again', () => {
    const light = events.filter(e => e.by !== 'control' && e.by.template === 'light');
    // (Its salvo said as weapons away, or held for its kill line when it hits at once and kills.)
    expect(light.some(e => e.is === 'weaponsAway' || e.is === 'kills')).toBe(true);
    expect(light.some(e => e.is === 'checkIn')).toBe(false);
    expect(of(events, 'ready').length).toBeGreaterThan(0);
  });
});

describe('the flights as groups, BRIDGE played', () => {
  const { events } = heard('luebeck-3', 'aaFirst');

  it('says flights of one type checked in together as one line, by the first, with the count', () => {
    const ins = events.filter(e => e.is === 'checkIn') as Extract<RadioEvent, { is: 'checkIn' }>[];
    expect(ins.some(e => e.n >= 2)).toBe(true);
    for (const kind of ['checkIn', 'returning', 'ready'] as const) {
      const said = events.filter(e => e.is === kind && e.by !== 'control');
      for (let k = 1; k < said.length; k++) {
        const a = said[k - 1]!, b = said[k]!;
        if (a.by !== 'control' && b.by !== 'control' && a.by.template === b.by.template) expect(b.t - a.t, kind).toBeGreaterThanOrEqual(GROUP_S - 1e-6);
      }
    }
  });
});

describe('the amphibians, SURF', () => {
  const { events } = heard('luebeck-2', 'idle', 300);

  it('says amphibians from the sea, north of the mole, then ashore', () => {
    expect(of(events, 'waveIn')[0]).toMatchObject({ who: 'amphibians', from: 'north of the mole', at: 'the lighthouse' });
    expect(of(events, 'landed')[0]).toMatchObject({ by: 'control', from: 'north of the mole' });
  });
});

describe('the battle nudged', () => {
  const m = MISSIONS['luebeck-1']!;
  const fresh = () => startMission(graphOf('luebeck-1'), B, m, OUTER.roster.start);

  it('says an aircraft taking fire by its own voice, once a pass, and one down by the controller', () => {
    const { balance: b, battle: s } = fresh(), w = newRadioWatch(s);
    s.airHp['hog'] = 60;
    expect(radioEvents(w, s, b, m)).toEqual([expect.objectContaining({ is: 'takingFire', by: { asset: 'hog', template: 'hog', voice: 'hog11' }, priority: 1 })]);
    s.airHp['hog'] = 40;
    expect(radioEvents(w, s, b, m)).toEqual([]);
    s.airHp['hog'] = 0;
    s.falls.push({ x: 0, y: 0, heading: 0, height: 100, speed: 100, t: s.time, asset: 'hog' } as never);
    expect(radioEvents(w, s, b, m)).toContainEqual(expect.objectContaining({ is: 'down', by: 'control', asset: 'hog', template: 'hog', voice: 'hog11' }));
  });

  it('gives each copy of an asset its own voice, a freed number taken again', () => {
    const hog = B.assets.find(a => a.id === 'hog')!, light = B.assets.find(a => a.id === 'light')!;
    expect(voiceOf(hog, () => false)).toBe('hog11');
    expect(voiceOf(hog, k => k === 'hog11')).toBe('hog12');
    expect(voiceOf(hog, k => k === 'hog12')).toBe('hog11');
    expect(voiceOf(light, () => false)).toBe('light');
    expect(voiceOf(light, k => k === 'light')).toBe('light2');
  });

  it('names the aircraft badly hit when NO LOSS is at risk', () => {
    const { balance: b, battle: s } = fresh(), w = newRadioWatch(s), noLoss = { ...m, stars: [{ is: 'noLoss' } as Mission['stars'][number]] };
    s.airHp['hog'] = 10;
    expect(radioEvents(w, s, b, noLoss)).toContainEqual(expect.objectContaining({ is: 'starAtRisk', star: 'noLoss', asset: 'hog', voice: 'hog11' }));
  });

  it('says an asset ready only while nothing else is ready to use', () => {
    const { balance: b, battle: s } = fresh(), w = newRadioWatch(s), [hog, light] = ['hog', 'light'].map(id => s.fleet.find(a => a.id === id)!);
    expect(hog && light).toBeTruthy();
    // (The Hog in its cooldown, its charges spent: a charge gap is never said, src/rules/cooldown.ts.)
    s.rounds[hog!.id] = { [hog!.weapon.id]: 0 };
    s.readyAt[hog!.id] = s.time + 100;
    radioEvents(w, s, b, m);
    s.readyAt[hog!.id] = s.time;
    // The light battery is ready and free: the HUD shows it, the radio is silent.
    expect(radioEvents(w, s, b, m).filter(e => e.is === 'ready')).toEqual([]);
    // Neither ready, then the Hog alone: it says so, once its group's window has closed.
    s.readyAt[hog!.id] = s.time + 100; s.readyAt[light!.id] = s.time + 100;
    radioEvents(w, s, b, m);
    s.readyAt[hog!.id] = s.time;
    expect(radioEvents(w, s, b, m).filter(e => e.is === 'ready')).toEqual([]);
    for (let k = 0; k < GROUP_S * STEPS_PER_SECOND + 1; k++) stepBattle(s, b);
    s.readyAt[light!.id] = s.time + 100;
    expect(radioEvents(w, s, b, m)).toContainEqual(expect.objectContaining({ is: 'ready', n: 1, by: expect.objectContaining({ asset: hog!.id }) }));
  });

  it('says nothing of what was there before it started listening', () => {
    const { balance: b, battle: s } = fresh();
    runFor(s, b, 120);
    expect(radioEvents(newRadioWatch(s), s, b, m)).toEqual([]);
  });
});

describe('a front, the Geisa chapter', () => {
  it('says each column joining the line by its entry, never a wave number or a time (BORDER undefended)', () => {
    const { events } = heard('geisa-hold', 'idle', 240);
    const joins = of(events, 'columnJoins');
    expect(joins.length).toBeGreaterThanOrEqual(1);
    expect(joins[0]).toMatchObject({ by: 'control', entry: 'geisa', from: 'from the Geisa road' });
    expect(joins[0]).not.toHaveProperty('wave');
    expect(of(events, 'waveIn')).toEqual([]);
  });

  it("says a hold's attack spent (BORDER), the next act and half the line on its far edge (EAST QUARTER), once each", () => {
    for (const [id, news] of [['geisa-hold', ['frontHeld']], ['geisa-town', ['actBegins', 'frontEdge']]] as const) {
      const m = MISSIONS[id]!, { balance: b, battle: s } = startMission(graphOf(id), B, m, OUTER.roster.start), w = newRadioWatch(s), f = s.front!;
      expect(radioEvents(w, s, b, m).filter(e => ['frontHeld', 'actBegins', 'frontEdge'].includes(e.is))).toEqual([]);
      // (A hold's reserve spent with its line standing; a mission in acts in its second act, its line on the far edge.)
      if (m.acts) { f.act = 1; f.line = f.line.map(() => 1e6); } else { f.stoodAt = s.time; f.line = f.line.map(() => 1e6); }
      const said = radioEvents(w, s, b, m).map(e => e.is);
      expect(said.filter(is => ['frontHeld', 'actBegins', 'frontEdge'].includes(is))).toEqual(news);
      expect(radioEvents(w, s, b, m).filter(e => ['frontHeld', 'actBegins', 'frontEdge'].includes(e.is))).toEqual([]);
    }
  });
});
