/**
 * The renderer's compiles one at a time (src/render/core/serialCompile.ts): each starts after the one before has
 * settled, failed or not, with the target and MRT set at its call, and the renderer's own put back round it.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import type * as THREE from 'three/webgpu';
import { serialCompile } from '../../src/render/core/serialCompile';

/** A renderer stand-in: its target and MRT, and a compile that records what it found and ends when told. */
function fake() {
  const ends: (() => void)[] = [], fails: (() => void)[] = [], seen: { target: unknown; mrt: unknown }[] = [];
  const r = {
    target: null as unknown, mrt: null as unknown,
    getRenderTarget() { return this.target; }, setRenderTarget(t: unknown) { this.target = t; },
    getMRT() { return this.mrt; }, setMRT(m: unknown) { this.mrt = m; },
    compileAsync() { seen.push({ target: r.target, mrt: r.mrt }); return new Promise<void>((res, rej) => { ends.push(res); fails.push(() => rej(new Error('x'))); }); },
  };
  return { r, renderer: r as unknown as THREE.WebGPURenderer, ends, fails, seen };
}

const tick = () => new Promise(res => setTimeout(res, 0));

describe("the renderer's compiles", () => {
  it('run one after another, each with the target and MRT set at its call, the renderer\'s own kept', async () => {
    const { r, renderer, ends, fails, seen } = fake();
    serialCompile(renderer);
    r.target = 'bake'; r.mrt = 'm1';
    const a = renderer.compileAsync({} as THREE.Object3D, {} as THREE.Camera);
    r.target = null; r.mrt = null;
    const b = renderer.compileAsync({} as THREE.Object3D, {} as THREE.Camera);
    await tick();
    expect(seen).toEqual([{ target: 'bake', mrt: 'm1' }]);
    expect(r.target).toBe(null);
    r.target = 'frame';
    fails[0]!();
    await a.catch(() => undefined);
    await tick();
    expect(seen).toEqual([{ target: 'bake', mrt: 'm1' }, { target: null, mrt: null }]);
    expect(r.target).toBe('frame');
    ends[1]!();
    await b;
  });
});
