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

  it("leave the page's target after a compile started with another (r187: its first object begins inside the call)", async () => {
    // (three r187's steps, as Renderer.js has them: a step on the frame buffer's way sets its target as it begins and the
    // compile's starting target as it ends; the compile's own step sets none.)
    type Step = { useFrameBufferTarget: boolean; renderTarget: unknown; outputRenderTarget: unknown };
    let ended: () => void = () => undefined;
    const r = {
      target: null as unknown, mrt: null as unknown, _precompilationState: null as Step | null,
      getRenderTarget() { return this.target; }, setRenderTarget(t: unknown) { this.target = t; },
      getMRT() { return this.mrt; }, setMRT(m: unknown) { this.mrt = m; },
      _beginPreCompile(st: Step) { if (st.useFrameBufferTarget) this.target = st.renderTarget; this._precompilationState = st; },
      _finishPreCompile() { const st = this._precompilationState!; if (st.useFrameBufferTarget) this.target = st.outputRenderTarget; this._precompilationState = null; },
      compileAsync() {
        const bake = r.target, own: Step = { useFrameBufferTarget: false, renderTarget: bake, outputRenderTarget: bake };
        r._beginPreCompile(own); r._finishPreCompile();
        const item: Step = { useFrameBufferTarget: true, renderTarget: bake, outputRenderTarget: bake };
        r._beginPreCompile(item);
        return new Promise<void>(res => { ended = () => { r._finishPreCompile(); res(); }; });
      },
    };
    const renderer = r as unknown as THREE.WebGPURenderer;
    serialCompile(renderer);
    r.target = 'bake';
    const done = renderer.compileAsync({} as THREE.Object3D, {} as THREE.Camera);
    r.target = null;
    await tick();
    expect(r.target).toBe(null);
    ended();
    await done;
    expect(r.target).toBe(null);
  });
});

