/**
 * The game's key registry (a video game's keys, src/ui/keymap.ts): no two listeners of one screen act on the same code
 * unless one names the other in `shares`; no Alt key; and the registry offers each key in `KEYMAP`'s order whatever the
 * bind order, a `first` listener taking a key from every later one, a `last` one hearing it after the page's elements.
 *
 * @module
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KEYMAP, SCREENS, createKeyRegistry, type KeyOwner, type KeyRow } from '../src/ui/keymap';
import { fakePage } from './support/keyPage';

const rows: readonly KeyRow[] = KEYMAP;

describe('the key map', () => {
  it('has each listener once', () => {
    expect(new Set(rows.map(r => r.id)).size).toBe(rows.length);
  });

  it('names only listeners it has, in screens it has', () => {
    const ids = new Set(rows.map(r => r.id)), scopes = new Set(Object.values(SCREENS).flat());
    for (const r of rows) {
      for (const s of r.shares ?? []) expect(ids.has(s), `${r.id} shares ${s}`).toBe(true);
      for (const s of r.scopes) expect(scopes.has(s), `${r.id} lives in ${s}`).toBe(true);
    }
  });

  it('has no clash: two listeners of a screen acting on one code name each other in `shares`', () => {
    const clashes: string[] = [];
    for (const [screen, scopes] of Object.entries(SCREENS)) {
      const live = rows.filter(r => r.scopes.some(s => scopes.includes(s)));
      for (const [i, a] of live.entries()) {
        for (const b of live.slice(i + 1)) {
          const both = a.codes.filter(c => c !== '*' && b.codes.includes(c));
          if (both.length && !a.shares?.includes(b.id) && !b.shares?.includes(a.id)) clashes.push(`${screen}: ${a.id} and ${b.id} on ${both.join(', ')}`);
        }
      }
    }
    expect(clashes).toEqual([]);
  });

  it('is the only listener of the page\'s keys (the balance table keeps its own element\'s)', () => {
    const files = (readdirSync('src', { recursive: true }) as string[]).filter(f => /\.ts$/.test(f)).map(f => join('src', f).replace(/\\/g, '/'));
    const listening = files.filter(f => /addEventListener\(\s*['"]key(down|up|press)['"]/.test(readFileSync(f, 'utf8')));
    expect(listening.sort()).toEqual(['src/ui/balancePanel.ts', 'src/ui/keymap.ts']);
    expect(readFileSync('src/ui/balancePanel.ts', 'utf8')).toMatch(/host\.addEventListener\('keydown', e => e\.stopPropagation\(\)\)/);
  });

  it('uses no Alt key', () => {
    for (const r of rows) expect(r.codes.filter(c => /^Alt/.test(c)), r.id).toEqual([]);
  });

  it('keeps the first listeners before the last ones', () => {
    const phases = rows.map(r => r.phase), firstLast = phases.indexOf('last');
    expect(phases.slice(firstLast).includes('first')).toBe(false);
  });
});

describe('the key registry', () => {
  /** A registry on a stand-in page, each listener noting its id as it hears a key. */
  const rig = () => {
    const page = fakePage(), keys = createKeyRegistry(page as unknown as EventTarget), heard: string[] = [];
    const note = (id: KeyOwner, takes = false) => ({ down: () => { heard.push(id); return takes; }, up: () => { heard.push(`${id}↑`); } });
    return { page, keys, heard, note };
  };

  it('offers a key in KEYMAP\'s order, whatever the bind order', () => {
    const { page, keys, heard, note } = rig();
    for (const id of ['watch', 'pause', 'audio', 'camera', 'orderDrag'] as const) keys.bind(id, note(id));
    page.press('Escape');
    expect(heard).toEqual(['audio', 'orderDrag', 'pause', 'camera', 'watch', 'audio↑', 'orderDrag↑', 'pause↑', 'camera↑', 'watch↑']);
  });

  it('stops at a listener that takes the key, the page\'s other listeners too, but never a key released', () => {
    const { page, keys, heard, note } = rig();
    let other = 0;
    page.addEventListener('keydown', () => { other++; });
    keys.bind('watch', note('watch'));
    keys.bind('pause', note('pause', true));
    keys.bind('audio', note('audio'));
    page.press('KeyP');
    expect(heard).toEqual(['audio', 'pause', 'audio↑', 'pause↑', 'watch↑']);
    expect(other).toBe(0);
  });

  it('lets an element stop the last half only', () => {
    const { page, keys, heard, note } = rig();
    keys.bind('audio', note('audio'));
    keys.bind('style', note('style'));
    // (The balance table's own listener: keys typed into it are never the game's.)
    page.press('KeyM', { isHeld: true, onElement: e => e.stopPropagation() });
    expect(heard).toEqual(['audio']);
  });

  it('drops a listener whose signal aborts, at once, also while a key is being offered', () => {
    const { page, keys, heard, note } = rig(), scope = new AbortController();
    keys.bind('pause', { down: () => { heard.push('pause'); scope.abort(); } });
    keys.bind('watch', note('watch'), scope.signal);
    page.press('Escape', { isHeld: true });
    expect(heard).toEqual(['pause']);
    keys.bind('shelf', note('shelf'), scope.signal);
    page.press('Digit1', { isHeld: true });
    expect(heard).toEqual(['pause', 'pause']);
  });

  it('offers a key to a listener bound while it is offered only in the half still to come, as the page does', () => {
    const { page, keys, heard, note } = rig();
    keys.bind('pause', { down: () => { heard.push('pause'); keys.bind('store', note('store')); keys.bind('watch', note('watch')); } });
    page.press('Escape', { isHeld: true });
    expect(heard).toEqual(['pause', 'watch']);
  });
});
