/**
 * The mission briefing's map (in the strike video game, a 1985 tower defence on a painted sand table; the owner's
 * approved briefing of 2026-12-13; src/ui/board/briefMap.ts, its ground baked by tools/bake/briefMaps.ts): BORDER's
 * extent and bridges as the approved mock-up's, every label placed and crossing no stroke, the six inks only, and
 * nothing drawn from the enemy's reserve (`front.reserve`).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { labelBox, marksOf, MAP_FRAME, type BriefDef, type BriefGround } from '../src/ui/board/briefMap';
import { resample } from '../src/ui/board/briefGeom';
import briefs from '../src/ui/board/briefs.json';
import maps from '../src/ui/board/briefMaps.json';
import { MISSIONS } from '../src/missions';
import type { Mission } from '../src/rules/mission';

const DEFS = (briefs as unknown as { missions: Record<string, BriefDef> }).missions;
const GROUNDS = (maps as unknown as { missions: Record<string, BriefGround> }).missions;
const GEISA = ['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town'];
const marksFor = (id: string, mission: Mission = MISSIONS[id]!) => marksOf({ mission, def: DEFS[id]!, ground: GROUNDS[id]! });

describe('the briefing map', () => {
  it('bakes every Geisa mission\'s ground, and only theirs', () => {
    expect(Object.keys(GROUNDS).sort()).toEqual([...GEISA].sort());
    expect(Object.keys(DEFS).sort()).toEqual([...GEISA].sort());
  });
  it('frames BORDER as the approved mock-up: its extent, and its three bridges over the Ulster', () => {
    expect(GROUNDS['geisa-hold']!.view).toEqual({ x0: -2300, y1: -1650, k: 0.038 });
    // (brief6_final.py prints them: (126.2, 104.0), (150.0, 35.1), (118.2, 150.0), sheet mm.)
    const found = marksFor('geisa-hold').bridges;
    expect(found).toHaveLength(3);
    for (const [x, y] of [[126.2, 104.0], [150.0, 35.1], [118.2, 150.0]] as const) expect(found.some(b => Math.hypot(b[0] - x, b[1] - y) <= 1), `${x}, ${y}`).toBe(true);
  });
  it('places every label, inside the frame and crossing no stroke', () => {
    for (const id of GEISA) {
      const m = marksFor(id);
      expect(m.misplaced, id).toEqual([]);
      for (const l of m.labels) {
        const b = labelBox(l.x, l.y, l.text, true);
        expect(b.x0 > MAP_FRAME.x0 && b.x1 < MAP_FRAME.x1 && b.y0 > MAP_FRAME.y0 && b.y1 < MAP_FRAME.y1, `${id}: ${l.text} in the frame`).toBe(true);
        for (const mk of m.marks) {
          if (mk.kind === 'frame') continue;
          const hit = resample(mk.pts, 0.2).find(p => p[0] > b.x0 && p[0] < b.x1 && p[1] > b.y0 && p[1] < b.y1);
          expect(hit, `${id}: ${l.text} crosses a ${mk.kind}`).toBeUndefined();
        }
      }
    }
  });
  it('draws in the six inks only, and ULSTER\'s push in ours with no enemy course or hour', () => {
    for (const id of GEISA) for (const mk of marksFor(id).marks) expect(['black', 'red', 'blue', 'green', 'brown', 'cyan']).toContain(mk.ink);
    const ulster = marksFor('geisa-nw');
    expect(ulster.marks.filter(m => m.ink === 'red')).toEqual([]);
    expect(ulster.marks.some(m => m.kind === 'arrow' && m.ink === 'blue')).toBe(true);
    expect(ulster.labels.map(l => l.text)).toContain('BRIDGEHEAD');
    expect(ulster.labels.some(l => /^\d\d:00$/.test(l.text))).toBe(false);
  });
  it('marks ULSTER’s bridge to take where the B278 crosses the Ulster, and no other bridge', () => {
    const { view } = GROUNDS['geisa-nw']!, take = MISSIONS['geisa-nw']!.front!.take!;
    const mid = [(take[0]![0] + take[take.length - 1]![0]) / 2, (take[0]![1] + take[take.length - 1]![1]) / 2] as const;
    const at = [MAP_FRAME.x0 + (mid[0] - view.x0) * view.k, MAP_FRAME.y0 + (view.y1 - mid[1]) * view.k] as const;
    const found = marksFor('geisa-nw').bridges;
    expect(found).toHaveLength(1);
    expect(Math.hypot(found[0]![0] - at[0], found[0]![1] - at[1])).toBeLessThan(1.5);
  });
  it('draws nothing from the enemy\'s reserve (front.reserve): EAST QUARTER the same with any reserve or none', () => {
    const m = MISSIONS['geisa-town']!;
    expect(m.front?.reserve).toBeDefined();
    const none = { ...m, front: { ...m.front!, reserve: undefined } } as Mission;
    const other = { ...m, front: { ...m.front!, reserve: { mix: ['t72'], at: [1500, -4400] } } } as unknown as Mission;
    const base = JSON.stringify(marksFor('geisa-town'));
    expect(JSON.stringify(marksFor('geisa-town', none))).toBe(base);
    expect(JSON.stringify(marksFor('geisa-town', other))).toBe(base);
  });
});
