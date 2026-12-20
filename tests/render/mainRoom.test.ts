/**
 * The game's main screen is the operations room (in the strike video game; src/ui/room/mainRoom.ts, the owner's word of
 * 2026-12-20: "the main screen room can go into main and become the game's main screen"): with no flag the page opens
 * the ops room; only `?room=table` brings back the old sand table; the live mode (`?live=1`) is a dev page on top of
 * the ops room and never on the sand table.
 *
 * @module
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { roomAsked } from '../../src/ui/room/mainRoom';
import { isOpsRoom } from '../../src/ui/room/opsRoom';
import { isLiveRoom } from '../../src/ui/room/opsLayout';

/** The page's URL query made `search` for the flags' readers. */
const pageAt = (search: string) => vi.stubGlobal('location', { search });

describe('the main screen\'s room', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('is the ops room with no flag, and with any room flag but the sand table\'s', () => {
    expect(roomAsked(null)).toBe('ops');
    expect(roomAsked('ops')).toBe('ops');
    expect(roomAsked('')).toBe('ops');
    expect(roomAsked('table')).toBe('table');
  });

  it('opens the ops room on a page with no flags', () => {
    pageAt('');
    expect(isOpsRoom()).toBe(true);
    expect(isLiveRoom()).toBe(false);
  });

  it('keeps the old flag working and the sand table behind ?room=table', () => {
    pageAt('?room=ops'); expect(isOpsRoom()).toBe(true);
    pageAt('?room=table'); expect(isOpsRoom()).toBe(false);
  });

  it('turns the live mode on only with live=1, never on the sand table', () => {
    pageAt('?live=1'); expect(isLiveRoom()).toBe(true);
    pageAt('?room=ops&live=1'); expect(isLiveRoom()).toBe(true);
    pageAt('?live=0'); expect(isLiveRoom()).toBe(false);
    pageAt('?room=table&live=1'); expect(isLiveRoom()).toBe(false);
  });
});
