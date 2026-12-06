/**
 * The chapter screen's and the battle view's reach into three's renderer (a video game's map room and battle, src/render/look/rendererInternals.ts), on a
 * fake renderer: the pipelines made in the background while a draw runs and the renderer's own way put back after it,
 * even when the draw throws; the node frame moved on; the GPU's queue waited for.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import type * as THREE from 'three/webgpu';
import { collectingPipelines, gpuIdle, keepPipelines, nextNodeFrame } from '../src/render/look/rendererInternals';

/** A renderer with only the private parts the screen reads: each pipeline asked for is logged with where its promise
 * went (null: built at once, three's own way). */
function fakeRenderer() {
  const asked: (Promise<unknown>[] | null)[] = [];
  const pipes = {
    getForRender(_r: unknown, made: Promise<unknown>[] | null) { asked.push(made); made?.push(Promise.resolve()); },
    updateForRender(r: unknown) { this.getForRender(r, null); },
    released: 0,
    _releasePipeline() { this.released++; },
    _releaseProgram() { this.released++; },
  };
  const own = pipes.updateForRender;
  let idle = 0;
  const fake = { _pipelines: pipes, _nodes: { nodeFrame: { frameId: 7 } }, backend: { device: { queue: { onSubmittedWorkDone: () => { idle++; return Promise.resolve(); } } } } };
  return { renderer: fake as unknown as THREE.Renderer, fake, asked, own, idle: () => idle };
}

describe('the renderer internals', () => {
  it('collects the draw\'s pipelines, returns its value, and puts the renderer\'s own way back', () => {
    const f = fakeRenderer(), made: Promise<unknown>[] = [];
    const got = collectingPipelines(f.renderer, made, () => { f.fake._pipelines.updateForRender({}); f.fake._pipelines.updateForRender({}); return 'drawn'; });
    expect(got).toBe('drawn');
    expect(made).toHaveLength(2);
    expect(f.asked).toEqual([made, made]);
    expect(f.fake._pipelines.updateForRender).toBe(f.own);
    f.fake._pipelines.updateForRender({});
    expect(f.asked[2]).toBeNull();
  });
  it('puts the renderer\'s own way back when the draw throws', () => {
    const f = fakeRenderer();
    expect(() => collectingPipelines(f.renderer, [], () => { throw new Error('lost device'); })).toThrow('lost device');
    expect(f.fake._pipelines.updateForRender).toBe(f.own);
  });
  it('moves the node frame on by one, and waits for the GPU\'s queue', async () => {
    const f = fakeRenderer();
    nextNodeFrame(f.renderer);
    expect(f.fake._nodes.nodeFrame.frameId).toBe(8);
    await gpuIdle(f.renderer);
    expect(f.idle()).toBe(1);
  });
  it('waits for nothing while the backend has no device yet', async () => {
    const f = fakeRenderer();
    delete (f.fake.backend as { device?: unknown }).device;
    await expect(gpuIdle(f.renderer)).resolves.toBeUndefined();
  });
  it('keeps every pipeline and program once made (the battle view’s warm-up)', () => {
    const f = fakeRenderer();
    keepPipelines(f.renderer);
    f.fake._pipelines._releasePipeline(); f.fake._pipelines._releaseProgram();
    expect(f.fake._pipelines.released).toBe(0);
  });
});
