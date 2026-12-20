/**
 * The woods' trees started ahead at a world's start (in the strike video game; src/render/look/world/woodsAhead.ts,
 * the load workers' areaTreesJob): from Geisa's own files, read where the page fetches them, the trees taken by the
 * woods' part are the very ones, to the bit, that the woods' own ask (built from the grid as lookScene decodes it)
 * gives; taken once; another box or place takes nothing (the woods then make their own).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { decodeGrid, type AreaFile } from '../../src/area/area';
import { areaTreesJob } from '../../src/render/core/jobs';
import { DEFAULT_PLACE } from '../../src/render/core/patchFiles';
import { patchOf, type PatchJson } from '../../src/render/ground/patchGround';
import { gunzip, jsonOf, patchUrls } from '../../src/render/look/world/patchData';
import { playBox, startWoodsAhead, takeWoodsAhead, woodsAskOf } from '../../src/render/look/world/woodsAhead';

// (The load worker stood in for by the job itself, through a copy as postMessage makes it.)
vi.mock('../../src/render/core/workerPool', () => ({ offThread: (_: string, ask: unknown) => Promise.resolve(areaTreesJob(structuredClone(ask) as never).value) }));

// (The area's files read from the disk where the page fetches them.)
beforeAll(() => {
  vi.stubGlobal('fetch', (url: string) => Promise.resolve(new Response(readFileSync(decodeURIComponent(url.replace(/^\//, '').replace(/\?.*$/, ''))))));
});
afterAll(() => { vi.unstubAllGlobals(); });

/** FNV-1a over a typed array's bytes, as hex. */
const sum = (a: ArrayBufferView) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 0x01000193) >>> 0; return h.toString(16); };

describe('the woods started ahead', () => {
  it('are the woods\' own trees for Geisa, taken once; another box takes none', async () => {
    const at = DEFAULT_PLACE, urls = patchUrls(at), p = patchOf(await jsonOf<PatchJson>(urls.patchJson)), area = await jsonOf<AreaFile>(urls.groundJson);
    const grid = { ...area.grid, ...decodeGrid(area.grid, await gunzip(await (await fetch(urls.groundBin)).arrayBuffer())) };
    const play = playBox({ x: p.box.x0 + p.box.w / 2, y: p.box.y0 + p.box.h / 2 });
    startWoodsAhead(at);
    const early = await takeWoodsAhead(at, play), own = areaTreesJob(await woodsAskOf(at, p, urls, grid, play)).value;
    expect(early).not.toBeNull();
    expect(own.trees.length).toBeGreaterThan(600000);
    expect([early!.trees.length, sum(early!.trees), sum(early!.start)]).toEqual([own.trees.length, sum(own.trees), sum(own.start)]);
    // (Taken once.)
    expect(await takeWoodsAhead(at, play)).toBeNull();
    // (Started again, but asked over another box or for another place: none.)
    startWoodsAhead(at);
    expect(await takeWoodsAhead(at, { ...play, w: play.w - 1 })).toBeNull();
    startWoodsAhead(at);
    expect(await takeWoodsAhead({ ...at, patch: 'patch-other' }, play)).toBeNull();
  }, 120000);
});
