/**
 * The video game's tests: every sound rendered alone against its loudness target (src/audio/levels.ts, tools/audioRender.mjs).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { LEVELS } from '../src/audio/levels';

/** Chrome renders the sounds (headless, muted); without it the levels cannot be measured here. */
const hasChrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].some(p => p && existsSync(p));

describe('audio: every sound on its loudness target', () => {
  it.skipIf(!hasChrome)('renders each sound alone and finds it within its table row', () => {
    const lines = execFileSync('node', ['tools/audioRender.mjs', '--levels'], { encoding: 'utf8', timeout: 120000 }).trim().split('\n');
    const got = JSON.parse(lines[lines.length - 1]!) as Record<string, { peakDb: number; loudDb: number }>;
    const off = Object.entries(LEVELS).flatMap(([name, want]) => {
      const g = got[name];
      if (!g) return [`${name}: not rendered`];
      const bad = g.loudDb < want.loud[0] || g.loudDb > want.loud[1] || g.peakDb > want.peakMax;
      return bad ? [`${name}: loud ${g.loudDb.toFixed(1)} (want ${want.loud.join('..')}), peak ${g.peakDb.toFixed(1)} (max ${want.peakMax})`] : [];
    });
    // Each sound off its row by name, its level and its row.
    expect(off.join('; ')).toBe('');
  }, 150000);
});
