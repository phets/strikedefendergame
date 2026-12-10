/**
 * The chapter table's mission signs (a video game's chapter screen, src/ui/table/tableFlags.ts): a goal's words said
 * once; the post ends under the plate, under the panel once it is open, so no post runs behind a board; a sign in focus
 * grows, a sunk one is hidden.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { goalRowsY, standSign, wordsOf, type Flag } from '../src/ui/table/tableFlags';

/** A sign's parts as standSign moves them. */
const signOf = (height: number, open: number, sunk = 0) => ({
  group: new THREE.Group(), body: new THREE.Group(), post: new THREE.Mesh(), panel: new THREE.Group(), height, open, sunk, scale: 1,
}) as unknown as Flag;

describe('the mission signs', () => {
  it('says a goal\'s label once', () => {
    expect(wordsOf({ label: 'AT ONCE', target: '≥ 2 at once' })).toEqual({ label: '', target: '≥ 2 AT ONCE' });
    expect(wordsOf({ label: 'SPEND', target: '≤ $3300' })).toEqual({ label: 'SPEND', target: '≤ $3300' });
  });
  it('lays two goals as two rows, centred where three would be (a mission with one condition beside the win)', () => {
    const three = goalRowsY(3), two = goalRowsY(2);
    expect(two).toHaveLength(2);
    expect(two[1]! - two[0]!).toBe(three[1]! - three[0]!);
    expect((two[0]! + two[1]!) / 2).toBe(three[1]);
  });

  it('ends the post at the plate\'s foot shut, and at the panel\'s foot open', () => {
    const shut = signOf(0.2, 0), open = signOf(0.2, 1);
    standSign(shut); standSign(open);
    // (The post's top: its middle plus half its length.)
    const top = (f: Flag) => f.post.position.y + f.post.scale.y / 2;
    expect(top(shut)).toBeCloseTo(0.2 - 0.1, 6);
    expect(top(open)).toBeCloseTo(open.body.position.y + 0.2 - 0.1 - 0.27, 6);
    expect(open.panel.visible).toBe(true);
    expect(shut.panel.visible).toBe(false);
    expect(open.scale).toBeGreaterThan(shut.scale);
  });
  it('hides a sunk sign', () => {
    const f = signOf(0.2, 0, 1);
    standSign(f);
    expect(f.group.visible).toBe(false);
  });
});
