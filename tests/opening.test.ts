/**
 * The battle's opening camera (a video game; src/game/opening.ts): by default on the first wave's entry; `frame`
 * centred among every position held and the first wave's way in, standing further out the wider they spread; or the
 * mission's own point; always north up.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { positionsOf } from '../src/rules/spec';
import type { Balance } from '../src/rules/spec';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission } from '../src/rules/mission';
import { openingCamera } from '../src/game/opening';
import { CHAPTER_OF, MISSIONS } from '../src/missions';

const B = balance as unknown as Balance;
const g = roadGraph(JSON.parse(readFileSync('areas/harz-1985/network.json', 'utf8')).roads);

describe('the opening camera', () => {
  it('opens on the first entry by default, at the mission’s own point when it gives one', () => {
    const { balance: b, battle: s } = startMission(g, B, MISSIONS['harz-1']!), entry = s.routes[0]!.pts[0]!;
    expect(openingCamera(b, s.routes).at).toEqual({ x: entry[0], y: entry[1] });
    expect(openingCamera(b, s.routes, { at: [100, -4000], dist: 1200 })).toMatchObject({ at: { x: 100, y: -4000 }, dist: 1200 });
  });

  it('frames every position and the first wave’s way in, further out for two positions than for one', () => {
    const one = startMission(g, B, MISSIONS['harz-1']!), two = startMission(g, B, MISSIONS['harz-4']!);
    const a = openingCamera(one.balance, one.battle.routes, 'frame'), b = openingCamera(two.balance, two.battle.routes, 'frame');
    for (const [cam, run] of [[a, one], [b, two]] as const) {
      const ps = positionsOf(run.balance), xs = ps.map(p => p.x), ys = ps.map(p => p.y);
      // Centred among them: inside the box of the positions and the entry (50 m slack: the way in is a little along a
      // road that bends).
      const entry = run.battle.routes[0]!.pts[0]!;
      expect(cam.at.x).toBeGreaterThanOrEqual(Math.min(...xs, entry[0]) - 50);
      expect(cam.at.x).toBeLessThanOrEqual(Math.max(...xs, entry[0]) + 50);
      expect(cam.at.y).toBeGreaterThanOrEqual(Math.min(...ys, entry[1]) - 50);
      expect(cam.at.y).toBeLessThanOrEqual(Math.max(...ys, entry[1]) + 50);
    }
    expect(b.dist).toBeGreaterThan(a.dist);
    for (const m of Object.values(MISSIONS)) {
      // (A front mission's camera is over its front, not its road: src/rules/front.ts.)
      if (m.look?.camera === 'frame' || m.front) continue;
      // A mission names its own camera only when its way in is too long for the frame, which would stand at its 2 km
      // limit with the position off the screen's edge (chapter 2's SPIT and BRIDGE).
      const area = CHAPTER_OF[m.id]?.area ?? 'pointalpha-1985', { balance: mb, battle: ms } = startMission(roadGraph(JSON.parse(readFileSync(`areas/${area}/network.json`, 'utf8')).roads), B, m);
      expect(openingCamera(mb, ms.routes, 'frame').dist, m.id).toBe(2000);
    }
  });

  it('opens north up for every mission, so the table’s dive lands without turning the map (the owner, 2026-12-15)', () => {
    for (const m of Object.values(MISSIONS)) {
      const area = CHAPTER_OF[m.id]?.area ?? 'pointalpha-1985', { balance: mb, battle: ms } = startMission(roadGraph(JSON.parse(readFileSync(`areas/${area}/network.json`, 'utf8')).roads), B, m);
      if (!ms.routes.length) continue;
      expect(openingCamera(mb, ms.routes, m.look?.camera).az, m.id).toBe(0);
      expect(m.look?.camera, m.id).not.toHaveProperty('az');
    }
  });
});
