/**
 * The border on the Geisa campaign's big table (a video game's scenery; src/render/props/borderCourse.ts and
 * assets/props/border/geisa_course.json): the fence is unbroken, stands on the GDR's side of the line, and every piece
 * is the border kit's.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { borderGround, borderPlaces, type BorderCourse } from '../../src/render/props/borderCourse';

const course = JSON.parse(readFileSync('assets/props/border/geisa_course.json', 'utf8')) as BorderCourse;
// (The kit stands by the boundary as the map has it, border.json's `state`; the line the game draws runs on the fence.)
const lines = (JSON.parse(readFileSync('areas/pointalpha-1985/border.json', 'utf8')) as { state: [number, number][][] }).state;
/** The distance from (x, y) to the border's line, m. */
const toLine = (x: number, y: number) => Math.min(...lines.flatMap(l => l.slice(1).map((b, k) => {
  const a = l[k]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
})));

describe('the border on the big Geisa table', () => {
  const fence = course.places.filter(p => p.piece === 'border_fence');
  it('runs its fence unbroken, a 3 m panel a post, set back from the line', () => {
    expect(fence.length).toBeGreaterThan(1000);
    // (Each panel's far end is the next panel's post, whichever way it was laid.)
    const ends = fence.map(p => [p.x + 3 * Math.cos(p.turn), p.y + 3 * Math.sin(p.turn)] as const);
    const posts = [...fence.map(p => [p.x, p.y] as const), ...ends];
    // (Only the fence's two ends, at the table's edges, are free.)
    const loose = ends.filter(([x, y]) => Math.min(...posts.filter(q => q[0] !== x || q[1] !== y).map(q => Math.hypot(q[0] - x, q[1] - y))) > 0.6);
    expect(loose.length).toBeLessThanOrEqual(2);
    for (const p of fence.filter((_, k) => k % 25 === 0)) expect(toLine(p.x, p.y)).toBeGreaterThan(8);
  });
  it('faces every panel and pillar to the West, the line\'s side', () => {
    for (const p of [...fence.filter((_, k) => k % 50 === 0), ...course.places.filter(q => q.piece === 'border_pillar')]) {
      // (The kit's front, +Z, toward (sin, -cos) of its turn: a step that way comes nearer the line.)
      const fx = Math.sin(p.turn), fy = -Math.cos(p.turn);
      expect(toLine(p.x + fx * 1.5, p.y + fy * 1.5)).toBeLessThan(toLine(p.x, p.y));
    }
  });
  it('stands Point Alpha\'s square tower where it stood, and hands the props\' layer the border kit', () => {
    expect(course.places.find(p => p.piece === 'watchtower_square')).toMatchObject({ x: -499.1, y: -3632.6 });
    expect(new Set(borderPlaces(course).map(p => p.kit))).toEqual(new Set(['border']));
    expect(new Set(course.places.map(p => p.piece))).toEqual(new Set(['border_fence', 'border_pillar', 'watchtower', 'watchtower_square', 'road_block']));
  });
  it('keeps the farm\'s props off the strip', () => {
    const on = borderGround(course, course.strip.width / 2 + 6), [x, y] = course.strip.line[300]!;
    expect(on(x, y)).toBe(true);
    expect(on(x + 200, y)).toBe(false);
  });
});
