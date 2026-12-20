/**
 * The village's pure work in a load worker (in the strike video game; src/render/houses/villageJobs.ts): from Geisa's
 * own files, read where the page fetches them, and asked through a copy as postMessage makes it, the houses' shapes
 * (the patch's and the far villages') and the props' places are the very ones, to the bit, that the page's paced path
 * gives with its own functions (written out here as villagePart.ts, lookScene.ts and farGround.ts had them before the
 * jobs: the patch's surface, the far ground's height with three's lerp and smoothstep, the road's and house's edges,
 * the plots).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { decodeGrid, type AreaFile } from '../../src/area/area';
import { isInBox } from '../../src/area/patchBox';
import { paced } from '../../src/render/core/paced';
import { DEFAULT_PLACE } from '../../src/render/core/patchFiles';
import { offThread } from '../../src/render/core/workerPool';
import { patchOf, type PatchJson } from '../../src/render/ground/patchGround';
import { drivesOf, openHedges } from '../../src/render/houses/drives';
import { houseShapesInPieces } from '../../src/render/houses/houseShapes';
import type { Shapes, Trim } from '../../src/render/houses/houseTypes';
import { footprintsAround, footprintsIn, townOf } from '../../src/render/houses/village';
import { footprintsAsk, houseShapesJob, propHousesAsk, propPlanJob, type PropPlanAsk } from '../../src/render/houses/villageJobs';
import { gunzip, jsonOf, patchUrls } from '../../src/render/look/world/patchData';
import { propPlanInPieces } from '../../src/render/props/propPlan';

// (The area's files read from the disk where the page fetches them.)
beforeAll(() => {
  vi.stubGlobal('fetch', (url: string) => Promise.resolve(new Response(readFileSync(decodeURIComponent(url.replace(/^\//, '').replace(/\?.*$/, ''))))));
});
afterAll(() => { vi.unstubAllGlobals(); });

/** FNV-1a over a typed array's bytes, as hex. */
const sum = (a: ArrayBufferView) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 0x01000193) >>> 0; return h.toString(16); };
/** Every output of the shapes: the arrays' sums, the rest as it is. */
const sums = (s: Shapes) => ({ position: sum(s.position), normal: sum(s.normal), tangent: sum(s.tangent), rect: sum(s.rect), tile: sum(s.tile), tint: sum(s.tint), info: sum(s.info), size: sum(s.size), index: sum(s.index), chimneys: s.chimneys, counts: s.counts, built: s.built, feet: s.feet });
const step = async () => {};

/** Geisa's patch and area as the page reads them, and the page's own functions over them. */
async function geisa() {
  const at = DEFAULT_PLACE, urls = patchUrls(at), p = patchOf(await jsonOf<PatchJson>(urls.patchJson)), area = await jsonOf<AreaFile>(urls.groundJson);
  const grid = { ...area.grid, ...decodeGrid(area.grid, await gunzip(await (await fetch(urls.groundBin)).arrayBuffer())) };
  const heights = new Float32Array(await (await fetch(urls.heights)).arrayBuffer()), { nx: n, ny: rows } = p.heights, hs = p.heights.step;
  const bilinear = (x: number, y: number) => {
    const gx = Math.min(n - 1.001, Math.max(0, (x - p.box.x0) / hs)), gy = Math.min(rows - 1.001, Math.max(0, (y - p.box.y0) / hs));
    const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * n + i;
    return (heights[k]! * (1 - u) + heights[k + 1]! * u) * (1 - v) + (heights[k + n]! * (1 - u) + heights[k + n + 1]! * u) * v;
  };
  const b = p.box, outside = (x: number, y: number) => Math.max(b.x0 - x, x - (b.x0 + b.w), b.y0 - y, y - (b.y0 + b.h));
  const gridAt = (x: number, y: number) => {
    const gx = Math.min(grid.nx - 1.001, Math.max(0, (x - grid.x0) / grid.step)), gy = Math.min(grid.ny - 1.001, Math.max(0, (y - grid.y0) / grid.step));
    const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * grid.nx + i, h = grid.heights;
    return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - v) + (h[k + grid.nx]! * (1 - u) + h[k + grid.nx + 1]! * u) * v;
  };
  const farAt = (x: number, y: number) => { const d = outside(x, y); return d <= 0 ? bilinear(x, y) : THREE.MathUtils.lerp(bilinear(x, y), gridAt(x, y), THREE.MathUtils.smoothstep(d, 0, 90)); };
  const eb = new Uint8Array(await (await fetch(urls.edges)).arrayBuffer()), en = p.weights.nx, eny = p.weights.ny, es = p.weights.step;
  const roadEdge = (x: number, y: number) => {
    if (!isInBox({ x0: b.x0 - 100, y0: b.y0 - 100, w: b.w + 200, h: b.h + 200 }, x, y)) return 100;
    const i = Math.min(en - 1, Math.max(0, Math.round((x - b.x0) / es))), j = Math.min(eny - 1, Math.max(0, Math.round((y - b.y0) / es))), k = 4 * (j * en + i);
    return (eb[k]! - eb[k + 1]!) / 10;
  };
  const cell = (x: number, y: number) => 4 * (Math.min(eny - 1, Math.max(0, Math.round((y - b.y0) / es))) * en + Math.min(en - 1, Math.max(0, Math.round((x - b.x0) / es))));
  const bin = new Float32Array(await (await fetch(urls.buildingsBin)).arrayBuffer()), json = await jsonOf<{ offsets: number[]; base: number[]; top: number[] }>(urls.buildingsJson);
  const fp = footprintsIn(bin, json, p.box, bilinear, townOf(at.patch));
  const far = footprintsAround(bin, json, { x: b.x0 + b.w / 2, y: b.y0 + b.h / 2, reach: 6500 }, p.box, farAt, new Set());
  const trim = JSON.parse(readFileSync('assets/houses/trim.json', 'utf8')) as Trim;
  const surface = { heights, box: p.box, step: hs, nx: n, ny: rows }, gridHeights = { x0: grid.x0, y0: grid.y0, step: grid.step, nx: grid.nx, ny: grid.ny, heights: grid.heights };
  const edges = { bytes: eb, box: p.box, nx: en, ny: eny, step: es };
  return { urls, p, bilinear, farAt, roadEdge, cell, eb, fp, far, trim, surface, gridHeights, edges };
}

describe('the village worked out in a load worker', () => {
  it('gives the page\'s own houses, near on the patch and on the far ground, and the far villages', async () => {
    const g = await geisa();
    expect(g.fp.length).toBeGreaterThan(1000);
    expect(g.far.length).toBeGreaterThan(1000);
    const cases = [
      { list: g.fp, seed: 1985, level: 'near' as const, groundAt: g.bilinear, roadAt: g.roadEdge, ask: { ground: { surface: g.surface, far: null }, edges: g.edges } },
      { list: g.fp, seed: 1985, level: 'far' as const, groundAt: g.farAt, roadAt: g.roadEdge, ask: { ground: { surface: g.surface, far: g.gridHeights }, edges: g.edges } },
      { list: g.far, seed: 1986, level: 'near' as const, groundAt: g.farAt, roadAt: undefined, ask: { ground: { surface: g.surface, far: g.gridHeights }, edges: null } },
    ];
    for (const c of cases) {
      const here = await paced(houseShapesInPieces(c.list, g.trim, c.seed, c.groundAt, c.roadAt, c.level), step);
      const { value, transfer } = houseShapesJob(structuredClone({ footprints: footprintsAsk(c.list), trim: g.trim, seed: c.seed, level: c.level, ...c.ask }));
      expect(sums(value)).toEqual(sums(here));
      expect(value.index.length).toBeGreaterThan(0);
      // (Its nine arrays handed back, not copied.)
      expect(transfer).toHaveLength(9);
    }
  }, 240000);

  it('gives the page\'s own props', async () => {
    const g = await geisa();
    const roadEdge = g.roadEdge, drives = drivesOf(g.fp, roadEdge), hedgeBin = openHedges(new Float32Array(await (await fetch(g.urls.hedges)).arrayBuffer()), drives, roadEdge);
    const hedges: [number, number][][] = [];
    for (let k = 0; k < hedgeBin.length;) { const n = hedgeBin[k++]!, run: [number, number][] = []; for (let j = 0; j < n; j++, k += 3) run.push([hedgeBin[k]!, hedgeBin[k + 1]!]); hedges.push(run); }
    const s = houseShapesJob({ footprints: footprintsAsk(g.fp), trim: g.trim, seed: 1985, level: 'near', ground: { surface: g.surface, far: null }, edges: g.edges }).value;
    const walls = new Map(s.built.map(b => [g.fp[b.n]?.index ?? -1, b.paint.wall]));
    const houses = g.fp.filter(f => f.index !== undefined).map(f => ({ index: f.index!, ring: f.ring, isBarn: walls.get(f.index!) === 'wall_barn_boards' }));
    expect(houses.some(h => h.isBarn)).toBe(true);
    const fb = new Uint8Array(await (await fetch(g.urls.fields)).arrayBuffer()), pb = new Uint8Array(await (await fetch(g.urls.plots)).arrayBuffer());
    const pf = (g.p as unknown as { fields: { step: number; nx: number; ny: number; list: number[][]; edgeUnit?: number } }).fields, b = g.p.box;
    const inBox = ([x, y]: [number, number]) => x >= b.x0 && y >= b.y0 && x <= b.x0 + b.w && y <= b.y0 + b.h;
    const roads = (await jsonOf<{ roads: { pts: [number, number][]; width?: number }[] }>(g.urls.network)).roads.filter(r => r.pts.some(inBox));
    const fields = { x0: b.x0, y0: b.y0, step: pf.step, n: pf.nx, ny: pf.ny, cells: fb, list: pf.list, edgeUnit: pf.edgeUnit ?? 1 };
    const here = await paced(propPlanInPieces({ houses, fields, roadAt: roadEdge, houseAt: (x, y) => g.eb[g.cell(x, y) + 3]! / 10 - 12.8, plotAt: (x, y) => pb[g.cell(x, y)]!, roads, hedges, drives }), step);
    const ask: PropPlanAsk = { houses: propHousesAsk(houses), fields, roads, hedges, drives, edges: g.edges, plots: pb };
    const { value } = propPlanJob(structuredClone(ask));
    expect(here.length).toBeGreaterThan(1000);
    expect(value).toEqual(here);
  }, 240000);

  it('is refused where the page has no workers, so the page works it out itself', async () => {
    await expect(offThread('propPlan', {} as PropPlanAsk)).rejects.toThrow(/no load workers/);
  });
});
