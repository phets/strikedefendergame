/**
 * The world laid into the sand table (a video game's map room, src/ui/table/worldLayer.ts): how ready the table is to
 * dive, and how far toward it, with no world laid in yet: worlds off on the page, a place with none, a world awaited;
 * the place of a mission (its chapter's area and patch, or its own patch).
 *
 * @module
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { createWorldLayer } from '../src/ui/table/worldLayer';
import type { TableControls } from '../src/game/stage';
import type { Chapter } from '../src/rules/chapter';
import type { Mission } from '../src/rules/mission';

afterEach(() => { vi.unstubAllGlobals(); });

const chapters = [{ id: 'one', area: 'a1', patch: 'p1', missions: ['m1', 'm2'] }] as unknown as Chapter[];
const missions = { m1: {}, m2: { patch: 'p2' } } as unknown as Record<string, Mission>;

function layer(controls: Partial<TableControls>, picked: string | null = 'm1', search = '') {
  vi.stubGlobal('location', { search });
  return createWorldLayer({
    renderer: {} as THREE.WebGPURenderer, camera: new THREE.PerspectiveCamera(), controls: controls as TableControls, chapters, missions,
    scene: () => null, picked: () => picked, chain: () => ({ pipeline: null, worldPass: null }),
  });
}

describe('the world laid into the table', () => {
  it('is ready at once where the page lays no world, as far as the build is', async () => {
    const w = layer({ isReady: () => false, progress: () => 0.4 });
    expect(w.isLaidIn()).toBe(true);
    expect(w.readiness()).toBeCloseTo(0.4, 12);
    expect(w.laidState()).toBe('off');
    await expect(w.laidIn()).resolves.toBeUndefined();
  });
  it('leaves the world out with ?noWorld', () => {
    expect(layer({ world: () => null, isReady: () => true, progress: () => 1 }, 'm1', '?noWorld').laidState()).toBe('off');
  });
  it('waits for a world where the page lays one: the build is 90% of the way, the lay-in the rest', () => {
    let built = false;
    const w = layer({ world: () => null, isReady: () => built, progress: () => 0.5 });
    expect(w.isLaidIn()).toBe(false);
    expect(w.laidState()).toBe('waiting');
    expect(w.readiness()).toBeCloseTo(0.45, 12);
    built = true;
    expect(w.readiness()).toBeCloseTo(0.9, 12);
  });
  it('is nowhere with nothing picked', () => {
    expect(layer({ world: () => null, isReady: () => true, progress: () => 1 }, null).readiness()).toBe(0);
  });
  it('keys a mission\'s place by its chapter\'s area and its own patch where it has one', () => {
    const w = layer({ isReady: () => true, progress: () => 1 });
    expect(w.placeKeyOf('m1')).toBe('a1/p1');
    expect(w.placeKeyOf('m2')).toBe('a1/p2');
  });
});
