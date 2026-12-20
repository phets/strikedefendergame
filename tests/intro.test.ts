/**
 * The intro (in the strike video game; the owner, 2026-12-20: the FEZ GAMES ident, then POINT ALPHA 1985, its last
 * frame the loading screen; src/ui/intro): a click skips the animation playing, the ident first, then the title to its
 * held frame; the bar never goes back; the game's load waits for the hold; the same block in both pages.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { driveIntro, shownShare, tableShareOf } from '../src/ui/intro/introTimeline';
import { stageShare, startsHeld } from '../src/ui/intro/introScreen';

const PAGES = ['index.html', 'look/game.html'];
/** A page's intro block: its CSS (the font's path aside, relative to each page) and its markup and scripts. */
const introOf = (html: string) => ({
  css: html.slice(html.indexOf('/* The intro'), html.indexOf('</style>')),
  markup: html.slice(html.indexOf('<!-- The intro'), html.lastIndexOf('introBoot.ts')).replace(/src="[./]*src\/ui\/intro\/$/, ''),
});
/** Lets the promises settle. */
const settled = () => new Promise(r => setTimeout(r, 0));

/** A stand-in Web Animation: finished when it ends by itself (`end`) or is finished at once (`finish`). */
const fakeAnimation = () => {
  let done: (v: unknown) => void = () => {};
  const finished = new Promise(resolve => { done = resolve; });
  return { finished, finish: vi.fn(() => done(null)), end: () => done(null) };
};
/** A fake intro: its ident's and title's animations, the frame painted at once, and the load wired to its hold. */
const fakeIntro = (identCount = 3) => {
  const ident = Array.from({ length: identCount }, fakeAnimation), title = Array.from({ length: 4 }, fakeAnimation), load = vi.fn();
  const loops = [{ pause: vi.fn() }], skippedTo = vi.fn(), drive = driveIntro({ ident, title, loops }, () => Promise.resolve(), skippedTo);
  void drive.whenHeld().then(load);
  return { ident, title, loops, load, drive, skippedTo };
};

describe('the intro', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('holds the title when its animations end by themselves, and only then starts the load, once', async () => {
    const f = fakeIntro();
    for (const a of f.ident) a.end();
    await settled();
    expect(f.load).not.toHaveBeenCalled();
    f.title.slice(0, 3).forEach(a => a.end());
    await settled();
    expect(f.load).not.toHaveBeenCalled();
    f.title[3]!.end();
    await settled();
    expect(f.drive.isHeld()).toBe(true);
    expect(f.load).toHaveBeenCalledTimes(1);
    f.drive.skip();
    await settled();
    expect(f.load).toHaveBeenCalledTimes(1);
  });

  it('skips the ident on the first click and the title to its held frame on the second, through the same event', async () => {
    const f = fakeIntro();
    f.drive.skip();
    expect(f.ident.every(a => a.finish.mock.calls.length === 1)).toBe(true);
    expect(f.title.some(a => a.finish.mock.calls.length)).toBe(false);
    expect(f.skippedTo).toHaveBeenLastCalledWith('title');
    await settled();
    expect(f.load).not.toHaveBeenCalled();
    f.drive.skip();
    expect(f.title.every(a => a.finish.mock.calls.length === 1)).toBe(true);
    expect(f.skippedTo).toHaveBeenLastCalledWith('held');
    await settled();
    expect(f.load).toHaveBeenCalledTimes(1);
  });

  it('holds a still frame: every animation finished and every loop stopped before the hold, nothing left running but the bar', async () => {
    const f = fakeIntro();
    f.drive.skip();
    f.drive.skip();
    await settled();
    expect(f.load).toHaveBeenCalledTimes(1);
    expect(f.loops[0]!.pause).toHaveBeenCalledTimes(1);
    // (The title's scene has no motion left to run on the held frame: no cruise, no drift.)
    const scenes = readFileSync('src/ui/intro/introScenes.ts', 'utf8');
    expect(scenes).not.toMatch(/iterations: Infinity|cruise|drift/i);
  });

  it('skips the title to its held frame when the first click comes during the title', async () => {
    const f = fakeIntro();
    for (const a of f.ident) a.end();
    await settled();
    f.drive.skip();
    await settled();
    expect(f.load).toHaveBeenCalledTimes(1);
  });

  it('holds a page that starts on the title (no ident) down the same path', async () => {
    const f = fakeIntro(0);
    f.drive.skip();
    await settled();
    expect(f.load).toHaveBeenCalledTimes(1);
  });

  it('never starts the load from a timer: time passing alone holds nothing', async () => {
    vi.useFakeTimers();
    const f = fakeIntro();
    vi.advanceTimersByTime(10 * 60 * 1000);
    await vi.runAllTimersAsync();
    expect(f.load).not.toHaveBeenCalled();
    expect(f.drive.isHeld()).toBe(false);
  });

  it('has no clock in the gate: no timer or time read in the intro\'s rules and driver, the game imported only on the hold', () => {
    for (const f of ['src/ui/intro/introTimeline.ts', 'src/ui/intro/introScreen.ts']) expect(readFileSync(f, 'utf8')).not.toMatch(/setTimeout|setInterval|performance\.now|document\.timeline|Date\.now/);
    for (const f of ['src/main.ts', 'src/lookMain.ts']) expect(readFileSync(f, 'utf8')).toMatch(/whenIntroHeld\(\)\.then\(\(\) => Promise\.all\(\[import\(/);
  });

  it('loads nothing but the intro before the hold: each page\'s only scripts the intro\'s and an entry that imports the intro alone', () => {
    for (const page of PAGES) {
      const html = readFileSync(page, 'utf8');
      const sources = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(m => m[1]!.replace(/^\.{1,2}\//, ''));
      expect(sources).toEqual(['src/ui/intro/introBoot.ts', page === 'index.html' ? 'src/main.ts' : 'src/lookMain.ts']);
      expect(html).not.toMatch(/<link\b(?![^>]*rel="icon"[^>]*href="data:,")[^>]*>|<img\b|<audio\b|<video\b|<iframe\b|<object\b|<embed\b/);
      const urls = [...html.matchAll(/url\(([^)]+)\)/g)].map(m => m[1]!);
      expect(urls.every(u => u.startsWith('data:'))).toBe(true);
      expect(html).not.toMatch(/HOLD THE LINE/);
    }
    // (The entries' only static import is the intro's screen: the game's every module comes in by import() on the hold.)
    for (const entry of ['src/main.ts', 'src/lookMain.ts']) {
      const statics = [...readFileSync(entry, 'utf8').matchAll(/^import\s.*?from\s+'([^']+)'/gm)].map(m => m[1]);
      expect(statics).toEqual(['./ui/intro/introScreen']);
    }
  });

  it('holds the title from the start on a battle\'s page, a check\'s and after a reset', () => {
    for (const q of ['mission=geisa-hold', 'opening=off', 'table']) expect(startsHeld(new URLSearchParams(q), false)).toBe(true);
    expect(startsHeld(new URLSearchParams(''), true)).toBe(true);
    expect(startsHeld(new URLSearchParams('room=table'), false)).toBe(false);
  });

  it('shows a bar that never goes back', () => {
    const show = shownShare(), shown: number[] = [];
    for (const share of [0, 0.2, 0.15, 0.5, Number.NaN, 0.4, 1.3, 0.9]) shown.push(show(share));
    for (let k = 1; k < shown.length; k++) expect(shown[k]!).toBeGreaterThanOrEqual(shown[k - 1]!);
    expect(shown.at(-1)).toBe(1);
  });

  it('weighs the room\'s load and the battle\'s into one share', () => {
    expect(tableShareOf(0, 0)).toBe(0);
    expect(tableShareOf(1, 0)).toBeCloseTo(0.35);
    expect(tableShareOf(1, 1)).toBe(1);
  });

  it("follows a battle page's load to its first frame", () => {
    expect(stageShare({})).toBe(0);
    expect(stageShare({ payload: 120, ground: 900, 'payload-harz': 3, trees: 4000 })).toBe(0.35);
    expect(stageShare({ warm: 1, firstFrame: 2 })).toBe(1);
  });

  it('is the same block in every page, taken away only for ?splash or without WebGPU, no olive screen left', () => {
    const [a, b] = PAGES.map(p => introOf(readFileSync(p, 'utf8')));
    expect(a!.css).toContain('data:image/webp;base64,');
    expect(b).toEqual(a);
    expect(a!.markup).toContain('<div id="splash"></div>');
    expect(a!.markup).not.toMatch(/has\('mission'\)|has\('table'\)/);
    for (const p of PAGES) expect(readFileSync(p, 'utf8')).not.toMatch(/POINT ALPHA 1985<\/b>|id="loading"|Leroy Lettering/);
  });
});
