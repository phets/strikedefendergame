/**
 * The black aim on its film (in the strike video game; `?aim=black`, src/ui/callMarks.ts; the owner's notes of
 * 2026-12-12): a gun's salvo is one spiky outline on one disc of film, no tint, dots or ring at the drag's end; a lane
 * lies on one band of film; the film is cut only by its carrier (an inkless shape), every inked shape `filmUncut`.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { afterEach, describe, expect, it, vi } from 'vitest';
import balance from '../src/balance.json';
import type { WeaponSpec } from '../src/rules/spec';

/** A view straight down: 1 px a metre round (0, 0). */
const view = { project: (p: { x: number; y: number; z: number }) => ({ x: 640 + p.x, y: 360 - p.y, isVisible: true }), heightAt: () => 0, metresPerPx: () => 1 };
const camera = () => { const c = new THREE.PerspectiveCamera(35, 1280 / 720, 2, 40000); c.position.set(0, 1000, 0); c.lookAt(0, 0, 0); c.updateMatrixWorld(); return c; };
const weaponOf = (id: string) => balance.assets.find(a => a.id === id)!.weapon as unknown as WeaponSpec;
const page = globalThis as { location?: unknown };
afterEach(() => { delete page.location; vi.resetModules(); });

/** The shapes one call lays with the black aim (`query` the page's), each its kind, flags and strength. */
async function shapesOf(id: string, laid: { start: { x: number; y: number }; heading: number; length: number }, query = '?aim=black') {
  vi.resetModules();
  page.location = { search: query };
  const { mountCallMarks } = await import('../src/ui/callMarks');
  const { KIND, TEXELS, markLayer } = await import('../src/render/marks/markLayer');
  const { emptyAtlas } = await import('../src/render/marks/faces');
  const { MARKS } = await import('../src/ui/marks');
  const layer = markLayer({ x0: -3200, y0: -3200, size: 6400 }, emptyAtlas()), w = weaponOf(id);
  layer.begin();
  mountCallMarks(layer, view, MARKS.console!, { laid, aims: [{ x: laid.start.x + 5, y: laid.start.y }], weapon: w, alpha: 1, key: 'drawn' });
  layer.end(camera(), 1280, 720);
  const d = layer.gpu.shapes.image.data as Float32Array, out: { kind: number; flags: number; alpha: number }[] = [];
  for (let k = 0; d[k * TEXELS * 4 + 2] || d[k * TEXELS * 4 + 3]; k++) out.push({ kind: d[k * TEXELS * 4]!, flags: d[k * TEXELS * 4 + 1]!, alpha: d[k * TEXELS * 4 + 15]! });
  return { out, KIND };
}
const isFilm = (f: number) => Math.floor(f / 128) % 2 === 1, isUncut = (f: number) => Math.floor(f / 256) % 2 === 1;

describe('the black aim on film', () => {
  it("draws a gun's salvo as one spiky outline on one disc of film: no tint, dots or end ring", async () => {
    const { out, KIND } = await shapesOf('light', { start: { x: 100, y: 50 }, heading: 1, length: 30 });
    // The carrier: an inkless disc on film that cuts it.
    expect(out[0]).toMatchObject({ kind: KIND.disc, alpha: 0 });
    expect(isFilm(out[0]!.flags) && !isUncut(out[0]!.flags)).toBe(true);
    // Then the outline's segments only, on the film, cutting none: 20 spikes, two segments each.
    const rest = out.slice(1);
    expect(rest.length).toBe(40);
    expect(rest.every(s => s.kind === KIND.segment && isFilm(s.flags) && isUncut(s.flags))).toBe(true);
  });

  it('is the default: no address draws a call on film', async () => {
    const { out } = await shapesOf('light', { start: { x: 100, y: 50 }, heading: 1, length: 30 }, '');
    expect(out.every(s => isFilm(s.flags))).toBe(true);
  });

  it("draws a strafe as a row of open chevrons pointing its way, evenly spaced from its start to its end, on one band of film", async () => {
    const laid = { start: { x: 100, y: 50 }, heading: 0, length: 150 }, { out, KIND } = await shapesOf('hog', laid);
    const cutting = out.filter(s => !isUncut(s.flags)), inked = out.filter(s => isUncut(s.flags));
    expect(cutting.every(s => s.kind === KIND.triangle && s.alpha === 0)).toBe(true);
    // (Each chevron a closed outline of six segments; nothing else inked: no pill, dots, rings or ticks.)
    expect(inked.every(s => s.kind === KIND.segment)).toBe(true);
    expect(inked.length % 6).toBe(0);
    expect(inked.length / 6).toBeGreaterThanOrEqual(8);
  });

  it('fills the burst grey behind &burst=fill, with no stroke', async () => {
    const { out, KIND } = await shapesOf('heavy', { start: { x: 100, y: 50 }, heading: 0, length: 50 }, '?aim=black&burst=fill');
    expect(out[0]).toMatchObject({ kind: KIND.disc, alpha: 0 });
    const rest = out.slice(1);
    // (One fan, a triangle to each of the outline's 40 sides: their soft edges laid outside them, so they meet whole.)
    expect(rest.length).toBe(40);
    expect(rest.every(s => s.kind === KIND.triangle && isUncut(s.flags) && Math.abs(s.alpha - 0.45) < 1e-6)).toBe(true);
  });

  it("lays a lane on one band of film, every inked shape on it cutting none, and no tint", async () => {
    const { out } = await shapesOf('hog', { start: { x: 100, y: 50 }, heading: 1, length: 300 });
    const cutting = out.filter(s => !isUncut(s.flags));
    // (The carrier's band, a fan of triangles, inkless: the only shapes that cut the film.)
    expect(cutting.length).toBeGreaterThan(0);
    expect(cutting.every(s => s.alpha === 0 && isFilm(s.flags))).toBe(true);
    expect(out.filter(s => isUncut(s.flags)).every(s => s.alpha > 0)).toBe(true);
  });

  it('leaves the green aim (`?aim=green`) as it was: no film, its tint first', async () => {
    const { out, KIND } = await shapesOf('light', { start: { x: 100, y: 50 }, heading: 1, length: 30 }, '?aim=green');
    expect(out.every(s => !isFilm(s.flags) && !isUncut(s.flags))).toBe(true);
    expect(out[0]).toMatchObject({ kind: KIND.triangle });
    expect(out[0]!.alpha).toBeGreaterThan(0);
  });
});
