/**
 * Which model draws an aircraft (src/render/units/lookAircraft.ts modelOf): the pose's own `model` (the roster's), else
 * the one its asset's type flies, a copy's as its template's, else none (the arrowhead stands in).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { modelOf } from '../src/render/units/lookAircraft';

const pose = (extra: Record<string, unknown>) => ({ id: 'f1', x: 0, y: 0, z: 0, ground: 0, heading: 0, health: 1, ...extra });

describe('modelOf', () => {
  it('takes the pose\'s own model first', () => expect(modelOf(pose({ asset: 'hog', model: 'f16' }))).toBe('f16'));
  it('takes a type\'s model from its asset, a copy\'s from its template', () => {
    expect(modelOf(pose({ asset: 'hog' }))).toBe('a10');
    expect(modelOf(pose({ asset: 'buff-3' }))).toBe('b52');
  });
  it('has none for an unknown or missing asset', () => {
    expect(modelOf(pose({ asset: 'light' }))).toBeUndefined();
    expect(modelOf(pose({}))).toBeUndefined();
  });
});
