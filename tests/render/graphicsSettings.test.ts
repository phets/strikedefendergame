/**
 * The picture's settings as the player chooses them (a video game; src/render/core/graphicsSettings.ts, the owner's
 * graphics panel of 2026-12-04): one setting a rung field, the presets, the choice kept and read back.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { graphicsOf, loadGraphics, postKey, postVariants, presetMatching, presetOf, saveGraphics, SETTINGS, withSetting } from '../../src/render/core/graphicsSettings';
import { RUNGS } from '../../src/render/core/quality';

/** A store in memory. */
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };

describe('the picture\'s settings', () => {
  it('has one setting for every field of a rung but its name', () => {
    expect(SETTINGS.map(s => s.key).sort()).toEqual(Object.keys(RUNGS[0]!).filter(k => k !== 'name').sort());
  });
  it('starts at the full look on a fresh install, its stats overlay off', () => {
    const g = loadGraphics(memory());
    expect(presetMatching(g.rung)).toBe(0);
    expect(g.stats).toBe(false);
  });
  it('sets every setting from a preset, and finds the preset again until one is changed by hand', () => {
    for (let k = 0; k < RUNGS.length; k++) expect(presetMatching(presetOf(k))).toBe(k);
    const ao = SETTINGS.find(s => s.key === 'ao')!;
    expect(presetMatching(withSetting(presetOf(0), ao, false))).toBe(-1);
  });
  it('keeps a lever to its range and step', () => {
    const scale = SETTINGS.find(s => s.key === 'scale')!, fires = SETTINGS.find(s => s.key === 'fireLights')!;
    expect(withSetting(presetOf(0), scale, 0.1).scale).toBeCloseTo(0.38, 6);
    expect(withSetting(presetOf(0), scale, 0.734).scale).toBeCloseTo(0.73, 6);
    expect(withSetting(presetOf(0), fires, 1.6).fireLights).toBe(2);
    expect(graphicsOf(JSON.stringify({ rung: { fireLights: 4 } })).rung.fireLights).toBe(2);
  });
  it('keeps the choice and reads it back, a broken or older store falling back to the full look setting by setting', () => {
    const store = memory(), own = withSetting(presetOf(3), SETTINGS.find(s => s.key === 'grass')!, true);
    saveGraphics({ rung: own, stats: true }, store);
    expect(loadGraphics(store)).toEqual({ rung: own, stats: true });
    expect(graphicsOf('not json')).toEqual({ rung: presetOf(0), stats: false });
    const partial = graphicsOf(JSON.stringify({ rung: { shadows: false, trees: 'many' } }));
    expect(partial.rung.shadows).toBe(false);
    expect(partial.rung.trees).toBe(presetOf(0).trees);
  });
  it('names the post chains one press away for the table to warm: each once, never the settings own, all else unchanged', () => {
    const full = presetOf(0), vs = postVariants(full), keys = vs.map(postKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain(postKey(full));
    expect(keys).toEqual(expect.arrayContaining([postKey({ ...full, ao: false }), postKey({ ...full, traa: false }), postKey({ ...full, traa: false, fxaa: true }), postKey({ ...full, ao: false, traa: false })]));
    for (const v of vs) expect({ ...v, ao: full.ao, traa: full.traa, fxaa: full.fxaa, sharpen: full.sharpen }).toEqual(full);
  });
});
