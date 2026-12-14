/**
 * The video game's tests: the enemy's stand-off at the front (src/rules/front.ts "The stand-off"; the owner,
 * 2026-12-14: "The enemies should engage from further out, not drive into enemy fire", and "it needs to go in range of
 * its own weapons"). On front-1, three of his tanks a stretch against one of ours: his group holds where it stands, in
 * reach of ours, and fires; it does not close in while ours give ground under its fire; it comes on once ours there
 * are knocked out.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission, type Mission } from '../src/rules/mission';
import { apartOf, depthOf, frameOf, standOffOf } from '../src/rules/frontFrame';
import { makeArea, type AreaFile } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import { runFor, STEPS_PER_SECOND } from './support/battle';
import { stepBattle } from '../src/rules/step';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const graph = roadGraph(JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads);
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
const m = MISSIONS['front-1']!;
/** front-1 with one of ours against three of his on every stretch, and no arrivals. */
const outnumbered: Mission = { ...m, front: { ...m.front!, ours: { ...m.front!.ours, each: 1 }, theirs: { ...m.front!.theirs, each: 3 } } };

/** Battle `s` with no arrivals: no column sent and no platoon of ours. */
function alone(s: Battle): Battle {
  s.nextColumn = Infinity;
  s.front!.nextPlatoon = Infinity;
  return s;
}

describe('the enemy’s stand-off', () => {
  it('holds a group facing ours inside its reach where it stands, fires from there, and does not close in', () => {
    const { battle: s, balance: b } = startMission(graph, B, outnumbered, undefined, [], area), f = b.front!, q = frameOf(f);
    alone(s);
    // (His line starts at his stand-off from ours: the reach's, from the table, further than the mission's gap.)
    expect(standOffOf(f)).toBeGreaterThan(f.theirs.gap);
    expect(standOffOf(f)).toBeLessThan(f.fire.range);
    const k = 1, fwd = Math.min(f.spots.fwd, f.theirs.gap / 4);
    let nearest = Infinity, least = Infinity, ahead = 0;
    for (let n = 0; n < 50 * STEPS_PER_SECOND; n++) {
      stepBattle(s, b);
      const ours = s.front!.ours.find(t => t.stretch === k && t.hp > 0);
      if (!ours) break;
      const his = s.front!.line[k]! + apartOf(f, s.front!, k);
      least = Math.min(least, apartOf(f, s.front!, k));
      for (const v of s.vehicles) {
        if (v.hp <= 0 || v.stretch !== k || !v.at) continue;
        nearest = Math.min(nearest, Math.hypot(v.at.x - ours.x, v.at.y - ours.y));
        // (Never ahead of his own place's band: his ways keep behind his line's front.)
        if (depthOf(f, q, v.at.x, v.at.y) < his - fwd - f.spots.cell) ahead++;
      }
    }
    // Ours, outnumbered, gave ground; his line never came nearer ours than his stand-off, and his tanks kept to it.
    expect(s.front!.line[k]!).toBeLessThan(m.front!.ours.at as number);
    expect(least).toBeCloseTo(standOffOf(f), 6);
    expect(ahead).toBe(0);
    // In his reach all the while, and firing.
    expect(nearest).toBeLessThanOrEqual(f.fire.range);
    expect(s.unitShots.some(h => h.side === 'theirs' && /^f1-/.test(h.unit))).toBe(true);
  });

  it('comes on once ours facing it are knocked out: the fight in front of it won', () => {
    const { battle: s, balance: b } = startMission(graph, B, outnumbered, undefined, [], area), f = b.front!;
    alone(s);
    runFor(s, b, 5);
    const k = 1, his = () => s.front!.line[k]! + apartOf(f, s.front!, k), was = his();
    for (const t of s.front!.ours) if (t.stretch === k) t.hp = 0;
    runFor(s, b, 20);
    expect(his()).toBeLessThan(was - 10);
  });
});
