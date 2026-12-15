/**
 * The battle's opening camera (a video game; src/game/opening.ts): by default on the first wave's entry; `frame`
 * centred among every position held and the first wave's way in, standing further out the wider they spread; or the
 * mission's own point; always north up, and always inside the battle camera's reach, so the first turn of the wheel
 * after the dive moves the view as any other does.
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
import { comingInAt, limitsOnPatch, takingIn } from '../src/game/cameraBox';
import { placeOf } from '../src/game/places';
import { patchBox } from '../src/area/patchBox';
import { BATTLE_REACH, EL_MAX, EL_MIN, listenCamera } from '../src/ui/camera';
import { CHAPTER_OF, MISSIONS } from '../src/missions';

const B = balance as unknown as Balance;
const g = roadGraph(JSON.parse(readFileSync('areas/harz-1985/network.json', 'utf8')).roads);

/** Every mission that has a way in, started on its own chapter's area, with its opening camera (worked out once). */
let opened: { m: (typeof MISSIONS)[string]; cam: ReturnType<typeof openingCamera> }[] | undefined;
function openings() {
  return opened ??= Object.values(MISSIONS).flatMap(m => {
    const area = CHAPTER_OF[m.id]?.area ?? 'pointalpha-1985', { balance: mb, battle: ms } = startMission(roadGraph(JSON.parse(readFileSync(`areas/${area}/network.json`, 'utf8')).roads), B, m);
    return ms.routes.length ? [{ m, cam: openingCamera(mb, ms.routes, m.look?.camera) }] : [];
  });
}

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

  it('opens every mission inside the battle camera’s reach, the dive never landing where the wheel can’t go (the owner, 2026-12-15)', () => {
    for (const { m, cam } of openings()) {
      expect(cam.dist, m.id).toBeGreaterThanOrEqual(BATTLE_REACH.distMin);
      expect(cam.dist, m.id).toBeLessThanOrEqual(BATTLE_REACH.distMax);
      expect(cam.el, m.id).toBeGreaterThanOrEqual(EL_MIN);
      expect(cam.el, m.id).toBeLessThanOrEqual(EL_MAX);
      // (A mission's file says what it gets: no distance held in silently.)
      const own = m.look?.camera;
      if (own && own !== 'frame') expect(own.dist, m.id).toBe(cam.dist);
      // And over the ground the camera is held to (src/game/app.ts: the place's patch less its margin, grown to take in
      // the ways in), so the first pan doesn't jump it either.
      const place = placeOf(m.id), box = JSON.parse(readFileSync(`areas/${place.area}/${place.patch}/patch.json`, 'utf8')).box;
      const b = takingIn(limitsOnPatch(BATTLE_REACH, patchBox(box)), comingInAt(m)).box!;
      expect(cam.at.x, m.id).toBeGreaterThanOrEqual(b.x0); expect(cam.at.x, m.id).toBeLessThanOrEqual(b.x1);
      expect(cam.at.y, m.id).toBeGreaterThanOrEqual(b.y0); expect(cam.at.y, m.id).toBeLessThanOrEqual(b.y1);
    }
    expect(openingCamera(B, [{ pts: [[0, 0]] }] as never, { at: [0, 0], dist: 3300 }).dist).toBe(BATTLE_REACH.distMax);
  });

  it('moves the view by one step at the first turn of the wheel after the dive, never a jump', () => {
    const el = Object.assign(new EventTarget(), { clientWidth: 1280, clientHeight: 720, setPointerCapture: () => {} }) as unknown as HTMLElement;
    const page = globalThis as { window?: unknown };
    page.window = new EventTarget();
    try {
      for (const { m, cam } of openings()) {
        const scope = new AbortController(), v = { ...cam, at: { ...cam.at } }, d0 = v.dist;
        listenCamera(el, v, { ...BATTLE_REACH }, scope.signal);
        el.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: -100 }));
        expect(v.dist, m.id).toBeCloseTo(d0 * Math.exp(-0.15), 6);
        el.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: 100 }));
        expect(v.dist, m.id).toBeCloseTo(d0, 6);
        scope.abort();
      }
    } finally { delete page.window; }
  });
});
