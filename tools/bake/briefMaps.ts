/**
 * The mission briefings' ground (in the strike video game, a 1985 tower defence on a painted sand table; the owner's
 * approved briefing slide of 2026-12-13, the art director's spec art-direction/briefing-upgrades/SPEC.md): for each
 * mission with a briefing (src/ui/board/briefs.json), the map's extent and the ground its sheet draws, in the area's
 * metres (x east, y north), already thinned, cut to the extent: the woods and the towns traced from the area's land
 * classes, the river, the border, the roads the briefing names, and each enemy course's route and our arrival road as
 * the battle routes them (src/rules). The briefing's map (src/ui/board/briefMap.ts) draws its marks from this file, so
 * the 6 MB road network and the ground grid stay off the briefing's path. Written as src/ui/board/briefMaps.json.
 * Re-run when an area, a mission's places or briefs.json change:
 *
 *   npx vite-node tools/bake/briefMaps.ts [mission ids...]
 *
 * (Every mission in briefs.json when none is named; today Geisa's four: the owner, 2026-12-13, "concentrate on
 * polishing geisa".)
 *
 * @module
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeGrid, type AreaFile, type Road } from '../../src/area/area';
import balanceJson from '../../src/balance.json';
import { CHAPTER_OF, MISSIONS } from '../../src/missions';
import { ourRoadOf } from '../../src/rules/frontArrive';
import { leftOf, pointOf } from '../../src/rules/frontFrame';
import { missionBalance, type Mission } from '../../src/rules/mission';
import { nearestNode, roadGraph, shortestWay, type RoadGraph } from '../../src/rules/roadGraph';
import { balanceForLook, type Balance } from '../../src/rules/spec';
import { routesOf } from '../../src/rules/state';
import { areaOf, offsetLine, simplify, simplifyRing, type P } from '../../src/ui/board/briefGeom';
import briefs from '../../src/ui/board/briefs.json';
import { type BriefDef, type BriefGround, type CourseDef, extentOf, MAP_FRAME, routeKey } from '../../src/ui/board/briefMap';

/** How far past the extent the ground is kept, m (a line leaving the frame keeps its way out). */
const MARGIN_M = 600;
/** The grid the land classes are traced on, m a cell (the area's 30 m cells, split three ways). */
const TRACE_M = 10;
/** The woods: closed by 45 m, opened by 90 m, closed by 45 m again; kept over 12 ha; thinned to 25 m (the mock-up's
 * prep.py). The towns: closed by 60 m, kept over 15 ha, thinned to 25 m. */
const WOODS = { cls: 2, steps: [45, -90, 45], leastHa: 12, thinM: 25 } as const;
const TOWNS = { cls: 7, steps: [60, -60], leastHa: 15, thinM: 25 } as const;
/** The thinning of the lines kept, m (the sheet thins them again: the river 140 m, the roads 18 m). */
const LINE_THIN_M = 6;

/** The squared Euclidean distance transform of a 1D row (Felzenszwalb and Huttenlocher), in place over `f`. */
function edt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = ((f[q]! + q * q) - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    while (s <= z[k]!) { k--; s = ((f[q]! + q * q) - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1]! < q) k++; d[q] = (q - v[k]!) ** 2 + f[v[k]!]!; }
  for (let q = 0; q < n; q++) f[q] = d[q]!;
}

/** Each cell's distance (cells) to the nearest cell of `grid` that is `want` (w x h). */
function distanceTo(grid: Uint8Array, w: number, h: number, want: 0 | 1): Float64Array {
  const out = new Float64Array(w * h), BIG = 1e12, n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let k = 0; k < w * h; k++) out[k] = grid[k] === want ? 0 : BIG;
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = out[y * w + x]!; edt1(f, h, d, v, z); for (let y = 0; y < h; y++) out[y * w + x] = f[y]!; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = out[y * w + x]!; edt1(f, w, d, v, z); for (let x = 0; x < w; x++) out[y * w + x] = Math.sqrt(f[x]!); }
  return out;
}

/** `grid` grown by `m` metres (shrunk where negative), as a buffer of the cells' set. */
function buffered(grid: Uint8Array, w: number, h: number, m: number): Uint8Array {
  const r = Math.abs(m) / TRACE_M, out = new Uint8Array(w * h);
  if (m > 0) { const d = distanceTo(grid, w, h, 1); for (let k = 0; k < w * h; k++) out[k] = d[k]! <= r ? 1 : 0; }
  else { const d = distanceTo(grid, w, h, 0); for (let k = 0; k < w * h; k++) out[k] = d[k]! > r ? 1 : 0; }
  return out;
}

/** The outlines of a set's pieces (marching squares on the cells' middles, the grid's edge as unset): closed rings in
 * cells, the outer ones only (a hole's ring, inside another, is dropped by the caller). */
function outlines(grid: Uint8Array, w: number, h: number): P[][] {
  const at = (i: number, j: number) => (i >= 0 && j >= 0 && i < w && j < h ? grid[j * w + i]! : 0);
  // (Each edge's middle by a key: a cell edge (i, j) to (i + 1, j) is 2 k, (i, j) to (i, j + 1) is 2 k + 1.)
  const W = w + 2, mid = (key: number): P => { const k = key >> 1, i = (k % W) - 1, j = Math.floor(k / W) - 1; return key & 1 ? [i, j + 0.5] : [i + 0.5, j]; };
  const hk = (i: number, j: number) => 2 * ((j + 1) * W + (i + 1)), vk = (i: number, j: number) => 2 * ((j + 1) * W + (i + 1)) + 1;
  const next = new Map<number, number>();
  for (let j = -1; j < h; j++) for (let i = -1; i < w; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1), cs = a | (b << 1) | (c << 2) | (d << 3);
    if (cs === 0 || cs === 15) continue;
    const bottom = hk(i, j), right = vk(i + 1, j), top = hk(i, j + 1), left = vk(i, j);
    // (Segments oriented with the set on their left, so they chain into rings.)
    const segs: [number, number][] = ({
      1: [[left, bottom]], 2: [[bottom, right]], 3: [[left, right]], 4: [[right, top]], 5: [[left, top], [right, bottom]], 6: [[bottom, top]], 7: [[left, top]],
      8: [[top, left]], 9: [[top, bottom]], 10: [[bottom, left], [top, right]], 11: [[top, right]], 12: [[right, left]], 13: [[right, bottom]], 14: [[bottom, left]],
    } as Record<number, [number, number][]>)[cs]!;
    for (const [s, e] of segs) next.set(s, e);
  }
  const rings: P[][] = [], seen = new Set<number>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const ring: P[] = [];
    let k = start;
    while (!seen.has(k) && next.has(k)) { seen.add(k); ring.push(mid(k)); k = next.get(k)!; }
    if (ring.length > 3) rings.push(ring);
  }
  return rings;
}

/** The area's land class `cls` traced over box `b` (m): grown and shrunk by `steps` m, its outer rings over `leastHa`
 * hectares, thinned to `thinM`, in metres. */
function traced(classes: Uint8Array, grid: AreaFile['grid'], b: { x0: number; y0: number; x1: number; y1: number }, o: { cls: number; steps: readonly number[]; leastHa: number; thinM: number }): P[][] {
  const w = Math.ceil((b.x1 - b.x0) / TRACE_M), h = Math.ceil((b.y1 - b.y0) / TRACE_M);
  let g = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = b.x0 + (i + 0.5) * TRACE_M, y = b.y0 + (j + 0.5) * TRACE_M, ci = Math.floor((x - grid.x0) / grid.step), cj = Math.floor((y - grid.y0) / grid.step);
    if (ci >= 0 && cj >= 0 && ci < grid.nx && cj < grid.ny && classes[cj * grid.nx + ci] === o.cls) g[j * w + i] = 1;
  }
  for (const m of o.steps) g = buffered(g, w, h, m);
  const rings = outlines(g, w, h).map(r => r.map(([i, j]): P => [b.x0 + (i + 0.5) * TRACE_M, b.y0 + (j + 0.5) * TRACE_M]));
  const big = rings.filter(r => areaOf(r) > o.leastHa * 1e4);
  // (A hole's ring lies inside another's: only the outer ones are drawn, as the mock-up's exteriors.)
  const inside = (r: P[], o2: P[]) => r !== o2 && areaOf(o2) > areaOf(r) && isIn(r[0]!, o2);
  return big.filter(r => !big.some(o2 => inside(r, o2))).map(r => simplifyRing(r, o.thinM).map(p => [Math.round(p[0]), Math.round(p[1])] as P));
}

/** Whether `p` is inside ring `r` (even-odd). */
function isIn(p: P, r: readonly P[]): boolean {
  let s = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i]![1] > p[1] !== r[j]![1] > p[1] && p[0] < ((r[j]![0] - r[i]![0]) * (p[1] - r[i]![1])) / (r[j]![1] - r[i]![1]) + r[i]![0]) s = !s;
  return s;
}

/** Lines that meet end to end joined into one (where only two meet), within 3 m. */
function merged(lines: P[][]): P[][] {
  const out = lines.map(l => [...l]), near = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 3;
  for (let joined = true; joined;) {
    joined = false;
    for (let i = 0; i < out.length && !joined; i++) for (let j = 0; j < out.length && !joined; j++) {
      if (i === j) continue;
      const a = out[i]!, b = out[j]!, ends = (p: P) => out.filter(l => near(l[0]!, p) || near(l[l.length - 1]!, p)).length;
      if (near(a[a.length - 1]!, b[0]!) && ends(b[0]!) === 2) { out[i] = [...a, ...b.slice(1)]; out.splice(j, 1); joined = true; }
      else if (near(a[a.length - 1]!, b[b.length - 1]!) && ends(b[b.length - 1]!) === 2) { out[i] = [...a, ...b.slice(0, -1).reverse()]; out.splice(j, 1); joined = true; }
    }
  }
  return out;
}

/** Whether a polyline comes into box `b`. */
const meets = (l: readonly P[], b: { x0: number; y0: number; x1: number; y1: number }) => l.some(p => p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1);
/** A line's points rounded to the metre, thinned. */
const tidy = (l: readonly P[], tol = LINE_THIN_M): P[] => simplify(l, tol).map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10] as P);

/** The way between two places on the roads `g` (from the node nearest each). */
const wayOn = (g: RoadGraph, a: P, b: P): P[] | null => shortestWay(g, nearestNode(g, a[0], a[1]), nearestNode(g, b[0], b[1])) as P[] | null;

/** The ground of mission `m`'s briefing (`def`, its briefs.json entry) on its area. */
function bake(m: Mission, def: BriefDef, b: Balance): BriefGround {
  const ch = CHAPTER_OF[m.id]!, dir = `areas/${ch.area}`;
  const file = JSON.parse(readFileSync(`${dir}/ground.json`, 'utf8')) as AreaFile, { classes } = decodeGrid(file.grid, gunzipSync(readFileSync(`${dir}/ground.bin`)));
  const network = JSON.parse(readFileSync(`${dir}/network.json`, 'utf8')) as { roads: (Road & { cls: string })[] }, g = roadGraph(network.roads);
  const bal = missionBalance(b, m), view = extentOf(m, def), k = view.k;
  const box = { x0: view.x0 - MARGIN_M, x1: view.x0 + (MAP_FRAME.x1 - MAP_FRAME.x0) / k + MARGIN_M, y1: view.y1 + MARGIN_M, y0: view.y1 - (MAP_FRAME.y1 - MAP_FRAME.y0) / k - MARGIN_M };
  // The ground: the woods and towns traced, the river, the border.
  const woods = traced(classes, file.grid, box, WOODS), towns = traced(classes, file.grid, box, TOWNS);
  const water = JSON.parse(readFileSync(`${dir}/water.json`, 'utf8')) as { lines: { kind: string; cls: string; pts: P[] }[] };
  // (The river's lines as the area has them, not joined: the sheet thins each to 140 m, and the approved BORDER's
  // mock-up thinned them so, its bends where they are.)
  const river = water.lines.filter(l => l.cls === 'river' && meets(l.pts, box)).map(l => l.pts.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10] as P));
  const border = merged((JSON.parse(readFileSync(`${dir}/border.json`, 'utf8')) as { lines: P[][] }).lines.filter(l => meets(l, box))).map(l => tidy(l, 3));
  // The routes: each wave's (by its entry and its place), and every way a course of briefs.json names.
  const routes: Record<string, P[]> = {}, list = [...m.waves.list, ...(m.acts ?? []).slice(1).flatMap(a => a.waves?.list ?? [])];
  const ways = routesOf(g, bal);
  list.forEach((w, i) => { const key = routeKey(w.entry, w.to); if (!routes[key] && ways[i]) routes[key] = tidy(ways[i]!.pts as P[]); });
  const viaOf = (c: CourseDef) => (c.via ? c.via.slice(1).flatMap((p, j) => wayOn(g, c.via![j]!, p)?.slice(j ? 1 : 0) ?? []) : []);
  (def.courses ?? []).forEach((c, i) => { if (c.via) routes[`via:${i}`] = tidy(viaOf(c)); });
  // The roads named: a way through places, a major road's line nearest a place, the owner's traced road.
  const roads: P[][] = [];
  const majors = merged(network.roads.filter(r => r.kind === 'major' && meets(r.pts as P[], box)).map(r => r.pts as P[]));
  for (const r of def.roads ?? []) {
    let pts: P[] = [];
    if ('via' in r) pts = r.via.slice(1).flatMap((p, j) => wayOn(g, r.via[j]!, p)?.slice(j ? 1 : 0) ?? []);
    else if ('near' in r) pts = majors.reduce((a, l) => (nearOf(l, r.near) < nearOf(a, r.near) ? l : a), majors[0]!);
    else if ('pts' in r) pts = r.pts;
    else if ('traced' in r) pts = (JSON.parse(readFileSync(`${dir}/roads.json`, 'utf8')) as { id: string; pts: P[] }[]).find(t => t.id === r.traced)?.pts ?? [];
    if ('xMax' in r && r.xMax !== undefined) pts = pts.filter(p => p[0] < r.xMax!);
    if ('xMin' in r && r.xMin !== undefined) pts = pts.filter(p => p[0] > r.xMin!);
    if (pts.length > 1) roads.push(tidy(pts));
  }
  // Ours: our arrival road, and our line (the front's own line where our tanks stand; or the border offset to our side).
  const ourRoad = bal.front ? ourRoadOf(g, bal) : undefined;
  let line: P[] = [];
  const f = bal.front;
  if (def.line && 'border' in def.line) {
    const d = def.line.border, along = border.reduce((a, l) => (l.length > a.length ? l : a), border[0] ?? []);
    const both = [offsetLine(simplify(along, 30), d, 20), offsetLine(simplify(along, 30), -d, 20)];
    const west = both.reduce((a, l) => (l.reduce((s, p) => s + p[0], 0) / l.length < a.reduce((s, p) => s + p[0], 0) / a.length ? l : a));
    line = tidy(west.filter(p => p[1] <= def.line!.north! && p[1] >= def.line!.south!), 4);
  } else if (f) {
    const at = (m.front?.ours.at ?? []) as number[], depth = (j: number) => at[Math.max(0, Math.min(at.length - 1, j))] ?? 0;
    for (let j = 0; j <= f.stretches * 4; j++) {
      const across = leftOf(f, 0) + (j / 4) * f.width, s = Math.min(f.stretches - 1, Math.floor(j / 4)), p = pointOf(f, depth(s), across);
      line.push([Math.round(p.x), Math.round(p.y)]);
    }
  }
  // The network's bridges in the extent (where a drawn road crossing the drawn river is confirmed).
  const bridges = network.roads.filter(r => r.bridge && meets(r.pts as P[], box)).map(r => { const p = r.pts[Math.floor(r.pts.length / 2)]!; return [Math.round(p[0]), Math.round(p[1])] as P; });
  return { area: ch.area, view, woods, towns, river, border, roads, routes, ourRoad: ourRoad ? tidy(ourRoad.pts as P[]) : null, line, bridges };
}

/** How near a line comes to `p`. */
const nearOf = (l: readonly P[], p: P) => Math.min(...l.map(q => Math.hypot(q[0] - p[0], q[1] - p[1])));

const defs = (briefs as unknown as { missions: Record<string, BriefDef> }).missions;
const only = process.argv.slice(2), ids = only.length ? only : Object.keys(defs);
const out: Record<string, BriefGround> = {}, path = 'src/ui/board/briefMaps.json';
try { Object.assign(out, (JSON.parse(readFileSync(path, 'utf8')) as { missions: Record<string, BriefGround> }).missions); } catch { /* none yet */ }
for (const id of Object.keys(out)) if (!defs[id]) delete out[id];
const b = balanceForLook(balanceJson as unknown as Balance);
for (const id of ids) {
  const m = MISSIONS[id], def = defs[id];
  if (!m || !def) { console.error(`briefMaps: no mission or briefing ${id}`); process.exitCode = 1; continue; }
  const t = Date.now();
  out[id] = bake(m, def, b);
  const o = out[id];
  console.log(`briefMaps: ${id} ${o.woods.length} woods, ${o.towns.length} towns, ${o.river.length} river lines, ${o.roads.length} roads, ${Object.keys(o.routes).length} routes, ${o.bridges.length} network bridges (${Date.now() - t} ms)`);
}
writeFileSync(path, JSON.stringify({ about: 'The mission briefings\' ground, m in the area frame: tools/bake/briefMaps.ts made it from the areas and src/ui/board/briefs.json; src/ui/board/briefMap.ts draws it.', missions: out }) + '\n');
console.log(`briefMaps: wrote ${path} (${Math.round(readFileSync(path).length / 1024)} KB)`);
