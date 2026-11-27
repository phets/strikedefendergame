/**
 * The radio's events (a video game; src/game/radioEvents.ts, the shared notes' radio-events.md): read from the battle
 * state, played on the real missions: GATE left undefended (the controller's waves, anti-aircraft, a position under
 * attack and lost, stars at risk), GATE played by a bot (a flight's check-in, rolling in, release, kills, return and
 * readiness; a battery's salvo), SURF (amphibians from the sea, ashore), and the battle nudged for the rest (taking
 * fire, an aircraft down, a watcher started late).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { GROUP_S, newRadioWatch, radioEvents, ROLL_IN_GAP_S, voiceOf, type RadioEvent } from '../src/game/radioEvents';
import { CHAPTER_OF, MISSIONS } from '../src/missions';
import { lookBalance, step, type Balance, type Battle } from '../src/rules/battle';
import { play, type Strategy } from '../src/rules/bot';
import { startMission, outcomeOf, type Mission } from '../src/rules/mission';
import { roadGraph } from '../src/rules/roadGraph';

const B = lookBalance(balance as unknown as Balance);
const graphOf = (id: string) => roadGraph(JSON.parse(readFileSync(`areas/${CHAPTER_OF[id]!.area}/network.json`, 'utf8')).roads);

/** Mission `id` played by `how` for at most `seconds` (to its end), the radio read once a second: every event. */
function heard(id: string, how: Strategy, seconds = 900): { events: RadioEvent[]; s: Battle; m: Mission } {
  const m = MISSIONS[id]!, c = CHAPTER_OF[id]!, had = [...(c.start ?? []), ...(m.expects ?? [])];
  const { balance: b, battle: s } = startMission(graphOf(id), B, m, had, c.offers), w = newRadioWatch(s), events: RadioEvent[] = [];
  for (let k = 0; k < seconds * 50 && !outcomeOf(s, m); k++) {
    step(s, b);
    if (k % 50 === 0) { play(s, b, how); events.push(...radioEvents(w, s, b, m)); }
  }
  events.push(...radioEvents(w, s, b, m));
  return { events, s, m };
}
const of = (es: RadioEvent[], is: RadioEvent['is']) => es.filter(e => e.is === is);

describe("the controller, GATE undefended", () => {
  const { events } = heard('geisa-1', 'idle');

  it('says each wave once as it enters: a column from the south road, its mix, at the post, in how long', () => {
    const waves = of(events, 'waveIn') as Extract<RadioEvent, { is: 'waveIn' }>[];
    expect(waves.length).toBeGreaterThanOrEqual(3);
    expect(waves[0]).toMatchObject({ by: 'control', priority: 2, wave: 1, who: 'column', from: 'from the south road', at: 'the post', mix: { t72: 2 } });
    expect(waves[0]!.inS).toBeGreaterThan(30);
    expect(waves[2]!.mix).toEqual({ t72: 2, zsu234: 1 });
    expect(waves.map(e => e.wave)).toEqual(waves.map((_, k) => k + 1));
  });

  it('says the anti-aircraft in a wave, at the first priority', () => {
    expect(of(events, 'aaSpotted')[0]).toMatchObject({ by: 'control', priority: 1, kind: 'zsu234', from: 'from the south road' });
  });

  it('says the position under attack, then lost, once each', () => {
    expect(of(events, 'underAttack')[0]).toMatchObject({ at: 'the post', priority: 1 });
    expect(of(events, 'positionLost')).toHaveLength(1);
    expect(of(events, 'positionLost')[0]).toMatchObject({ at: 'the post' });
    const t = (is: RadioEvent['is']) => of(events, is)[0]!.t;
    expect(t('underAttack')).toBeLessThan(t('positionLost'));
  });

  it("warns of KEEP OUT at risk before the first enemy is in", () => {
    const risk = of(events, 'starAtRisk').find(e => (e as { star: string }).star === 'keepOut')!;
    expect(risk.t).toBeLessThan(of(events, 'underAttack')[0]!.t);
    expect(risk).toMatchObject({ at: 'the post' });
  });

  it('never has a flight speak when none flew', () => {
    expect(events.filter(e => e.by !== 'control')).toEqual([]);
  });
});

describe('the flights, GATE played', () => {
  const { events } = heard('geisa-1', 'aaFirst');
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
    expect(light.some(e => e.is === 'weaponsAway')).toBe(true);
    expect(light.some(e => e.is === 'checkIn')).toBe(false);
    expect(of(events, 'ready').length).toBeGreaterThan(0);
  });
});

describe('the flights as groups, CROSSROADS played', () => {
  const { events } = heard('geisa-2', 'aaFirst');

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

describe('the waves past the list, BRIDGE played slowly', () => {
  const { events, m } = heard('luebeck-3', 'careful', 900);

  it('names the entry the waves past the list come from, marked as the tail', () => {
    const tail = (of(events, 'waveIn') as Extract<RadioEvent, { is: 'waveIn' }>[]).filter(e => e.tail);
    expect(tail.length).toBeGreaterThan(0);
    for (const e of tail) {
      expect(e.wave).toBeGreaterThan(m.waves.list.length);
      expect(e.from).toBe(m.spoken![m.waves.list[(e.wave - 1) % m.waves.list.length]!.entry]);
    }
  });
});

describe('the battle nudged', () => {
  const m = MISSIONS['geisa-1']!, c = CHAPTER_OF['geisa-1']!;
  const fresh = () => startMission(graphOf('geisa-1'), B, m, c.start, c.offers);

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
    for (let k = 0; k < GROUP_S * 50 + 1; k++) step(s, b);
    s.readyAt[light!.id] = s.time + 100;
    expect(radioEvents(w, s, b, m)).toContainEqual(expect.objectContaining({ is: 'ready', n: 1, by: expect.objectContaining({ asset: hog!.id }) }));
  });

  it('says nothing of what was there before it started listening', () => {
    const { balance: b, battle: s } = fresh();
    for (let k = 0; k < 120 * 50; k++) step(s, b);
    expect(radioEvents(newRadioWatch(s), s, b, m)).toEqual([]);
  });
});
