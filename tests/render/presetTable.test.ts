/**
 * The graphics presets' table (a video game; src/render/core/quality.ts RUNGS, retuned 2026-12-07 from the measured
 * profile): every setting in its range, the numbered presets ordered by cost (src/render/core/presetCost.ts), the top
 * one inside the frame budget at the owner's 4K, and the order the settings step down in.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { SETTINGS } from '../../src/render/core/graphicsSettings';
import { cpuMsOf, frameMsOf, gpuMs4kOf, pixelShareOf } from '../../src/render/core/presetCost';
import { RUNGS } from '../../src/render/core/quality';

/** The numbered presets (the laptop candidates, named, after them). */
const NUMBERED = RUNGS.filter(r => !r.name);
/** The frame budget, ms (60 frames a second). */
const BUDGET_MS = 16.6;

describe('the graphics presets', () => {
  it('has every setting of every preset in its range, a lever on its step', () => {
    for (const r of RUNGS) for (const s of SETTINGS) {
      const v = r[s.key];
      if (s.kind === 'cap') { expect(typeof v, `${s.key}`).toBe('boolean'); continue; }
      expect(typeof v).toBe('number');
      expect(v as number).toBeGreaterThanOrEqual(s.min);
      expect(v as number).toBeLessThanOrEqual(s.max);
      const steps = ((v as number) - s.min) / s.step;
      expect(Math.abs(steps - Math.round(steps)), `${s.key} ${v}`).toBeLessThan(1e-6);
    }
  });
  it('orders the numbered presets by cost: less GPU work each step at a DPR 2 screen, never more CPU', () => {
    expect(NUMBERED.length).toBe(6);
    const gpu = NUMBERED.map(r => gpuMs4kOf(r) * pixelShareOf(r, 2)), cpu = NUMBERED.map(cpuMsOf);
    for (let k = 1; k < NUMBERED.length; k++) {
      expect(gpu[k]!, `preset ${k} GPU`).toBeLessThan(gpu[k - 1]!);
      expect(cpu[k]!, `preset ${k} CPU`).toBeLessThanOrEqual(cpu[k - 1]!);
      expect(frameMsOf(NUMBERED[k]!, 2)).toBeLessThanOrEqual(frameMsOf(NUMBERED[k - 1]!, 2));
    }
  });
  it('keeps the top preset inside the frame budget at the owner\'s 4K (DPR 2), the old full look not', () => {
    expect(frameMsOf(RUNGS[0]!, 2)).toBeLessThan(BUDGET_MS * 0.7);
    expect(frameMsOf({ ...RUNGS[0]!, bakedFar: false }, 2)).toBeGreaterThanOrEqual(BUDGET_MS);
  });
  it('turns hiDpi off first on a DPR 2 screen: preset 1 is the full look drawn at the page\'s pixels', () => {
    expect(RUNGS[1]).toEqual({ ...RUNGS[0]!, hiDpi: false, bakedFar: false });
  });
  it('steps the shadows down live, then drawn once, then none, never back up', () => {
    const level = (r: (typeof RUNGS)[number]) => (r.shadows ? 2 : r.staticShadows ? 1 : 0);
    for (const r of RUNGS) expect(r.shadows && r.staticShadows).toBe(false);
    for (let k = 1; k < NUMBERED.length; k++) expect(level(NUMBERED[k]!)).toBeLessThanOrEqual(level(NUMBERED[k - 1]!));
    expect(NUMBERED.some(r => level(r) === 1)).toBe(true);
  });
  it('cuts the full ground before AO, and AO and the full ground before TRAA', () => {
    for (const r of NUMBERED) {
      if (!r.ao) expect(r.liteGround || r.bakedFar).toBe(true);
      if (!r.traa) expect(r.ao || !(r.liteGround || r.bakedFar)).toBe(false);
    }
  });
  it('keeps TRAA on every preset that still draws shadows or AO', () => {
    for (const r of NUMBERED) if (r.shadows || r.staticShadows || r.ao) expect(r.traa).toBe(true);
  });
});
