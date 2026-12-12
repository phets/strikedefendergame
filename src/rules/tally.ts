/**
 * The tally (a video game's rules): what a battle's star conditions need counted (src/rules/stars.ts), gathered by
 * watching the battle from outside its step. `newTally` is taken at the battle's start and `watch` is called after
 * every `stepBattle` (src/rules/step.ts); the tally only reads the battle and never changes it, so a battle watched is the
 * same battle. Ten figures: the hold left, the enemy vehicles that entered the position, the aircraft shot down, the
 * longest an anti-aircraft vehicle lived on the map, the waves beaten before the next entered, the money spent, the
 * strikes by how many vehicles each knocked out, the waves called early (src/rules/earlyCall.ts), the most waves on
 * the map at once, and the empty houses destroyed (src/rules/buildings.ts); and a front mission's (src/rules/front.ts): the
 * battle's time, our tanks hurt by our own calls, and the stretches at the far edge.
 *
 * A strike is read from outside as the knock-outs that fall within STRIKE_WINDOW of the first of them: the battle
 * does not say which strike knocked a vehicle out, so two strikes landing inside one window count as one.
 *
 * Pure; nothing is allocated in a step except a place for each vehicle tested against the position (only while the
 * enemy is inside it) and the lists' growth as vehicles enter.
 *
 * @module
 */
import { positionsOf } from './spec';
import { vehiclePlace } from './vehicles';
import type { Balance } from './spec';
import type { Battle } from './state';
import { STEP } from './clock';
import { stretchesWon } from './front';
import { flattenedOf } from './frontSources';

/** How long after a strike's first knock-out its others still count as the same strike, s. */
const STRIKE_WINDOW = 2;

/** A vehicle the tally has seen inside the position. */
const IN = 1;
/** A vehicle knocked out and counted for the last time. */
const GONE = 2;

/** What the star conditions need of a battle, as counted so far. The figures first; `seen` is the tally's own
 * book-keeping between steps. */
export interface Tally {
  /** The hold left of the position (the weakest, once there are several), percent of its full hold. */
  hold: number;
  /** The enemy vehicles that have ever been inside a position. */
  entered: number;
  /** The aircraft shot down (each aircraft once, however many passes it had in the air). */
  downed: number;
  /** The longest any anti-aircraft vehicle has lived since it came onto the map, s (one still running counts up). */
  aaLongest: number;
  /** The waves beaten before the next one entered (the last wave has no next: beaten, it counts). */
  tempo: number;
  /** The money spent in the shop. */
  spent: number;
  /** The waves called early. */
  early: number;
  /** The most waves on the map at once: waves with a vehicle running past its entry in the same step. */
  overlap: number;
  /** The empty houses destroyed: neither an enemy nest nor our team in them (the battle counts them as they fall). */
  razed: number;
  /** The battle's time, s. */
  time: number;
  /** Our tanks at the front that our own calls have hurt (0 in a battle without a front). */
  ownHurt: number;
  /** A front's sources flattened (src/rules/frontSources.ts; 0 in a battle without them). */
  flattened: number;
  /** A front's stretches at the far edge, ours for good or for now (0 in a battle without a front). */
  ground: number;
  /** The strikes closed so far by the vehicles each knocked out: `strikes[k]` strikes knocked out exactly `k`. */
  strikes: number[];
  /** The strike still open (its window not yet past): the vehicles it has knocked out (0: none open) and when its
   * first fell (game time, s). `strikesOf` counts it too. */
  open: number;
  openAt: number;
  seen: {
    /** How long a strike's window is, s. */
    window: number;
    /** The money at the start and the money earned since. */
    start: number;
    income: number;
    /** How much of the battle's lists and counts the tally has read: sums earned, waves beaten, vehicles knocked
     * out, flights shot down. */
    earned: number;
    beaten: number;
    kills: number;
    lost: number;
    /** By vehicle (the battle's own order): when it came onto the map (game time, s; -1 before), and IN and GONE. */
    onAt: number[];
    flags: number[];
  };
}

/** A tally for battle `s`, taken at its start (before the first step and the first purchase). A strike's window is
 * `window` s. */
export function newTally(s: Battle, window = STRIKE_WINDOW): Tally {
  const t: Tally = { hold: 100, entered: 0, downed: 0, aaLongest: 0, tempo: 0, spent: 0, early: 0, overlap: 0, razed: 0, time: s.time, ownHurt: 0, ground: 0, flattened: 0, strikes: [], open: 0, openAt: 0, seen: { window, start: s.money, income: 0, earned: s.earned.length, beaten: s.beaten.length, kills: s.kills, lost: s.lost, onAt: [], flags: [] } };
  readHold(t, s, s.cfg);
  return t;
}

/** Reads the battle after a step: called once after every `step(s, b)`, with the same table. Purchases made between
 * steps are read at the next. */
export function watch(t: Tally, s: Battle, b: Balance): void {
  readHold(t, s, b);
  readVehicles(t, s, b);
  readAircraft(t, s);
  readWaves(t, s);
  readOverlap(t, s);
  readMoney(t, s);
  readKills(t, s);
  t.razed = s.razed;
  t.time = s.time;
  if (s.front) readFront(t, s);
}

/** A front's figures: our tanks hurt by our own calls, and the stretches at the far edge. */
function readFront(t: Tally, s: Battle): void {
  let hurt = 0;
  for (const q of s.front!.ours) if (q.hurtByOwn) hurt++;
  t.ownHurt = hurt;
  t.ground = stretchesWon(s);
  t.flattened = flattenedOf(s);
}

/** How many strikes knocked out `k` or more vehicles, the one still open among them. */
export function strikesOf(t: Tally, k: number): number {
  let n = t.open >= k && t.open > 0 ? 1 : 0;
  for (let j = Math.max(1, Math.ceil(k)); j < t.strikes.length; j++) n += t.strikes[j] ?? 0;
  return n;
}

/** The hold left of the weakest position, percent. */
function readHold(t: Tally, s: Battle, b: Balance): void {
  t.hold = positionsOf(b).reduce((low, p, k) => Math.min(low, p.hold > 0 ? (100 * Math.max(0, s.holds[k] ?? s.hold)) / p.hold : 0), 100);
}

/** The vehicles: each one's coming onto the map, its entering the position (the battle's own test: on the map and
 * within the position's radius; tested only while the battle counts any inside), and an anti-aircraft vehicle's life
 * so far. A vehicle knocked out is read once more, where it stopped, then left alone. */
function readVehicles(t: Tally, s: Battle, b: Balance): void {
  const { onAt, flags } = t.seen, ps = positionsOf(b);
  for (let i = 0; i < s.vehicles.length; i++) {
    if (i >= flags.length) { flags.push(0); onAt.push(-1); }
    const f = flags[i]!;
    if (f & GONE) continue;
    const v = s.vehicles[i]!;
    if (v.along >= 0) {
      if (onAt[i]! < 0) onAt[i] = s.time;
      if (!(f & IN) && s.inside > 0) {
        const p = vehiclePlace(s, v), pos = ps[s.routes[v.route]!.to ?? 0] ?? b.position;
        if (Math.hypot(p.x - pos.x, p.y - pos.y) <= pos.radius) { flags[i] = f | IN; t.entered++; }
      }
      if (b.types[v.type]?.aa) t.aaLongest = Math.max(t.aaLongest, s.time - onAt[i]!);
    }
    if (v.hp <= 0) flags[i] = flags[i]! | GONE;
  }
}

/** The aircraft shot down: counted again whenever the battle loses one, as the aircraft whose hit points are gone. */
function readAircraft(t: Tally, s: Battle): void {
  if (s.lost === t.seen.lost) return;
  t.seen.lost = s.lost;
  let n = 0;
  for (const id in s.airHp) if (s.airHp[id]! <= 0) n++;
  t.downed = n;
}

/** The waves newly beaten: one beaten while it is still the last sent was beaten before the next entered (a wave
 * sent in the same step as the one before it falls came first: the battle sends before it pays). */
function readWaves(t: Tally, s: Battle): void {
  for (; t.seen.beaten < s.beaten.length; t.seen.beaten++) if (s.beaten[t.seen.beaten] === s.sent - 1) t.tempo++;
  t.early = s.called.length;
}

/** The waves on the map now, kept as the most so far: a wave counts while one of its vehicles runs past its entry.
 * The battle keeps its vehicles in the order sent, a wave's together, so the waves are counted as they change. */
function readOverlap(t: Tally, s: Battle): void {
  let n = 0, last = -1;
  for (const v of s.vehicles) if (v.hp > 0 && v.along >= 0 && v.wave !== last) { n++; last = v.wave; }
  if (n > t.overlap) t.overlap = n;
}

/** The money spent: what the battle started with and has earned since (its `earned` list), less what is in hand. */
function readMoney(t: Tally, s: Battle): void {
  for (; t.seen.earned < s.earned.length; t.seen.earned++) t.seen.income += s.earned[t.seen.earned]!.amount;
  t.spent = t.seen.start + t.seen.income - s.money;
}

/** The knock-outs of this step, gathered into strikes: an open strike whose window is past is closed and filed by
 * its count; this step's knock-outs join the open one or open a new one. */
function readKills(t: Tally, s: Battle): void {
  if (t.open > 0 && s.time - t.openAt > t.seen.window + STEP / 2) {
    while (t.strikes.length <= t.open) t.strikes.push(0);
    t.strikes[t.open]!++;
    t.open = 0;
  }
  const fell = s.kills - t.seen.kills;
  if (fell <= 0) return;
  t.seen.kills = s.kills;
  if (t.open === 0) t.openAt = s.time;
  t.open += fell;
}
