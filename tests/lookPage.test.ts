/**
 * The tool scripts' shared browser start-up (a video game's tools; tools/lib/lookPage.mjs): the save the scripts seed
 * is the game's own key and shape, and the browser always starts headless on the GPU.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error: a tool's plain module, without types
import { GPU_FLAGS, SAVE_KEY, lookFileUrl, wonSave } from '../tools/lib/lookPage.mjs';
import { SAVE_KEY as GAME_SAVE_KEY } from '../src/game/save';

describe('the tool scripts\' seeded save', () => {
  it('is written under the game\'s own key', () => {
    expect(SAVE_KEY).toBe(GAME_SAVE_KEY);
  });
  it('has the given missions won with every star, and the currency', () => {
    const save = wonSave(['geisa-hold', 'geisa-nw'], { currency: 1650 });
    expect(save).toEqual({
      version: 1, currency: 1650, unlocked: [],
      missions: { 'geisa-hold': { won: true, stars: [true, true, true], bestKills: 10 }, 'geisa-nw': { won: true, stars: [true, true, true], bestKills: 10 } },
    });
    expect(wonSave([]).currency).toBe(2000);
  });
});

describe('the tool scripts\' browser', () => {
  it('runs on the GPU through Direct3D, muted', () => {
    expect(GPU_FLAGS).toEqual(['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio']);
  });
  it('opens the look file from disk with its query', () => {
    expect(lookFileUrl('dist/look.html', 'rung=0&mission=geisa-hold')).toMatch(/^file:\/\/\/.*\/dist\/look\.html\?rung=0&mission=geisa-hold$/);
    expect(lookFileUrl('dist/look.html')).toMatch(/look\.html$/);
  });
});
