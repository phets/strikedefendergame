/**
 * What a press does on the chapter screen (a video game's map room of sand tables, src/ui/table/tableInput.ts
 * `pressOf`): nothing on a move or a dive; a lens or a stand goes to the upgrade tree first; with a tree up any other
 * press only drops it; beside everything, back over the table (or out of a seat); a table in the room goes to it; a
 * flag picks its mission and a second press starts it; the start key starts the one picked.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { pressOf } from '../src/ui/table/tableInput';

const idle = { busy: false, hasTree: false, view: 'table' as const, focused: null, picked: 'm1' };
const on = (data: Record<string, string>) => data as DOMStringMap;

describe('a press on the chapter screen', () => {
  it('does nothing on a move or a dive, whatever it is on', () => {
    expect(pressOf(on({ mission: 'm1' }), { ...idle, busy: true })).toEqual({ kind: 'none' });
    expect(pressOf(on({ lens: 'a:0' }), { ...idle, busy: true })).toEqual({ kind: 'none' });
    expect(pressOf(null, { ...idle, busy: true })).toEqual({ kind: 'none' });
  });
  it('goes to the upgrade tree on a lens or a stand, a tree up or not', () => {
    expect(pressOf(on({ lens: 'a:0' }), { ...idle, hasTree: true })).toEqual({ kind: 'lens' });
    expect(pressOf(on({ offer: 'hog' }), idle)).toEqual({ kind: 'stand', offer: 'hog' });
    expect(pressOf(on({ offer: 'hog' }), { ...idle, hasTree: true })).toEqual({ kind: 'stand', offer: 'hog' });
  });
  it('only drops the tree up on any other press', () => {
    expect(pressOf(on({ mission: 'm2' }), { ...idle, hasTree: true })).toEqual({ kind: 'dropTree' });
    expect(pressOf(null, { ...idle, hasTree: true })).toEqual({ kind: 'dropTree' });
    expect(pressOf(on({ chapter: '1' }), { ...idle, hasTree: true, view: 'room' })).toEqual({ kind: 'dropTree' });
  });
  it('goes back over the table, or out of a seat, on a press beside everything; nothing in the room', () => {
    expect(pressOf(null, idle)).toEqual({ kind: 'overTable' });
    expect(pressOf(null, { ...idle, view: 'seat' })).toEqual({ kind: 'back' });
    expect(pressOf(null, { ...idle, view: 'room' })).toEqual({ kind: 'none' });
  });
  it('goes to a table in the room by its seat', () => {
    expect(pressOf(on({ chapter: '2' }), { ...idle, view: 'room' })).toEqual({ kind: 'seat', k: 2 });
  });
  it('picks a flag\'s mission, and starts it on a second press', () => {
    expect(pressOf(on({ mission: 'm2' }), idle)).toEqual({ kind: 'pick', id: 'm2' });
    expect(pressOf(on({ mission: 'm2' }), { ...idle, focused: 'm2' })).toEqual({ kind: 'start', id: 'm2' });
  });
  it('starts the mission picked on the start key, and nothing with none picked', () => {
    expect(pressOf(on({ smoke: 'start' }), idle)).toEqual({ kind: 'start', id: 'm1' });
    expect(pressOf(on({ smoke: 'start' }), { ...idle, picked: null })).toEqual({ kind: 'none' });
  });
});
