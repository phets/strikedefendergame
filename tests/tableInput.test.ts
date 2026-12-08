/**
 * What a press does on the chapter screen (a video game's endless table, src/ui/table/tableInput.ts
 * `pressOf`): nothing on a move, a rise or a dive; a lens or a stand goes to the upgrade tree first; with a tree up any
 * other press only drops it; beside everything, back over the table; a dossier on the chooser is pressed; a
 * sign zooms to its mission (a second press does nothing); only its start strip starts it; zoomed in, a shelf stand
 * goes back over the table.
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
    expect(pressOf(on({ chapter: '1' }), { ...idle, hasTree: true, view: 'chooser' })).toEqual({ kind: 'dropTree' });
  });
  it('goes back over the table on a press beside everything; nothing on the chooser', () => {
    expect(pressOf(null, idle)).toEqual({ kind: 'overTable' });
    expect(pressOf(null, { ...idle, view: 'chooser' })).toEqual({ kind: 'none' });
  });
  it('presses a dossier on the chooser by its seat, never over a table', () => {
    expect(pressOf(on({ chapter: '2' }), { ...idle, view: 'chooser' })).toEqual({ kind: 'dossier', k: 2 });
    expect(pressOf(on({ chapter: '2' }), idle)).toEqual({ kind: 'none' });
  });
  it('goes back to the chooser on the chapter card tab, over a table only; a tree up drops first', () => {
    expect(pressOf(on({ back: 'chooser' }), idle)).toEqual({ kind: 'chooser' });
    expect(pressOf(on({ back: 'chooser' }), { ...idle, focused: 'm2' })).toEqual({ kind: 'chooser' });
    expect(pressOf(on({ back: 'chooser' }), { ...idle, view: 'chooser' })).toEqual({ kind: 'none' });
    expect(pressOf(on({ back: 'chooser' }), { ...idle, hasTree: true })).toEqual({ kind: 'dropTree' });
    expect(pressOf(on({ back: 'chooser' }), { ...idle, busy: true })).toEqual({ kind: 'none' });
  });
  it('zooms to the mission of a sign; a second press on the sign does nothing', () => {
    expect(pressOf(on({ mission: 'm2' }), idle)).toEqual({ kind: 'pick', id: 'm2' });
    expect(pressOf(on({ mission: 'm2' }), { ...idle, focused: 'm2' })).toEqual({ kind: 'none' });
  });
  it('starts a mission only from its own start strip, while in focus', () => {
    expect(pressOf(on({ smoke: 'start', start: 'm2' }), { ...idle, focused: 'm2' })).toEqual({ kind: 'start', id: 'm2' });
    expect(pressOf(on({ smoke: 'start', start: 'm2' }), idle)).toEqual({ kind: 'none' });
    expect(pressOf(on({ goal: '1', mission: 'm2' }), { ...idle, focused: 'm2' })).toEqual({ kind: 'none' });
  });
  it('buys only over the whole table: zoomed in, a stand goes back over it', () => {
    expect(pressOf(on({ offer: 'hog' }), { ...idle, focused: 'm2' })).toEqual({ kind: 'overTable' });
  });
});
