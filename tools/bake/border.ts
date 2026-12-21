/**
 * The inner German border of 1985 in an area (a video game's area data; the lead, 2026-12-02, for Rendering's border
 * props): the line, as the boundary between the two states it ran between (OpenStreetMap, ODbL: today's state boundary
 * follows the 1985 line here), as polylines in metres in the area's frame; and every road of the area's network that
 * crossed it, where it crossed, each `open` when it was one of 1985's checkpoints (a GÜSt; every other road was cut by
 * the fence), with the checkpoint's name. Written as the area's border.json (version border-2, its `lines` as
 * plain-1 had them), so the picture can stand the fence, the strip and the barriers on it. Run after openArea.ts
 * (which writes the plain line alone). Pure but for the one Overpass query (a generic client name, no user data):
 *
 *   npx vite-node tools/bake/border.ts <area> [...]
 *
 * The line players see (the owner, 2026-12-21, of Point Alpha: "why is the black dashed line representing the border
 * jagged like this? There are a fence and a road along the border - surely the dashed line should go along those?"):
 * the state boundary follows the old parcels' edges, a zigzag of 30 to 170 m beside the fence. So where the area has
 * the fence (its spec's `fence`: the border kit's course file, whose `foot` is the fence's posts as drawn, made by
 * assets/props/border/tools/course.py from the patrol road), the joined line takes the fence's course between its ends
 * (`alongFence`), and elsewhere, eased over its spec's `ease` m (`eased`), the parcels' small steps smoothed off. The
 * boundary as the map has it is kept as `state` (course.py places the pillars on it; run course.py before this).
 *
 * @module
 */
import { readFileSync, writeFileSync } from 'node:fs';

/** The border file's format. */
export const BORDER_VERSION = 'border-2';
/** How near a checkpoint's place a crossing must be to be that checkpoint, m. */
export const CHECKPOINT_M = 400;

/** A 1985 checkpoint (Grenzübergangsstelle) by its place, for the crossing nearest it. */
export interface Checkpoint { name: string; lat: number; lon: number }
/** What the bake reads of an area: the two states' OSM relations the line runs between, what the file says of it, and
 * its 1985 checkpoints. */
export interface BorderSpec {
  states: [number, number]; about: string; checkpoints: Checkpoint[];
  /** The border kit's course file (its `foot`, the fence's line), whose course the line takes where it runs. */
  fence?: string;
  /** How far along the line, m, each point is averaged over elsewhere (`eased`); none: the line as the map has it. */
  ease?: number;
}
/** A road crossing the line: where (m), the road's id and kind, open (a checkpoint, named) or cut. */
export interface Crossing { at: [number, number]; road: string; kind: string; open: boolean; name?: string }
/** The area's border.json. */
export interface BorderFile { version: string; about: string; lines: [number, number][][]; crossings: Crossing[]; state?: [number, number][][] }

/** The areas' borders (the states: OSM relations; 1985's checkpoints within them). */
export const AREAS: Record<string, BorderSpec> = {
  'pointalpha-1985': { states: [62650, 62366], checkpoints: [], fence: 'assets/props/border/geisa_course.json', ease: 100, about: 'The inner German border of 1985 (the Hesse / Thuringia boundary, which follows it here, past OP Alpha and Geisa), m in the area frame: along the fence between Rasdorf and Geisa, eased elsewhere (`state`: the boundary as the map has it). No road crossed it here in 1985: every one was cut.' },
  'harz-1985': { states: [62771, 62607], checkpoints: [], about: "The inner German border of 1985 (the Lower Saxony / Saxony-Anhalt boundary, which follows it here, over the Brocken's massif and across the Ecker dam's crest), m in the area frame. No road crossed it in the Harz in 1985: every one was cut." },
  'luebeck-1985': { states: [51529, 28322], checkpoints: [{ name: 'Lübeck-Schlutup / Selmsdorf', lat: 53.8846, lon: 10.8083 }], about: 'The inner German border of 1985 (the Schleswig-Holstein / Mecklenburg-Vorpommern boundary, which follows it here; on land and on the water), m in the area frame. One road crossed it open in 1985: the Schlutup / Selmsdorf checkpoint on the B 104.' },
};

/** How far past the grid's edge a line is kept, m. */
export const MARGIN_M = 500;

/** `lines` cut to the box from (x0, y0) to (x1, y1): each run of points inside it, run on to where the line meets the
 * box's edge at either end; runs of fewer than two points dropped. Rounded to 0.1 m. */
export function clipLines(lines: readonly [number, number][][], x0: number, y0: number, x1: number, y1: number): [number, number][][] {
  const isIn = (p: readonly number[]) => p[0]! >= x0 && p[0]! <= x1 && p[1]! >= y0 && p[1]! <= y1, out: [number, number][][] = [];
  // (From `a` inside towards `b` outside, the point where the segment leaves the box.)
  const edge = (a: readonly number[], b: readonly number[]): [number, number] => {
    let t = 1;
    for (const [k, lo, hi] of [[0, x0, x1], [1, y0, y1]] as const) {
      const d = b[k]! - a[k]!;
      if (d > 0 && b[k]! > hi) t = Math.min(t, (hi - a[k]!) / d);
      if (d < 0 && b[k]! < lo) t = Math.min(t, (lo - a[k]!) / d);
    }
    return [Math.round((a[0]! + t * (b[0]! - a[0]!)) * 10) / 10, Math.round((a[1]! + t * (b[1]! - a[1]!)) * 10) / 10];
  };
  for (const l of lines) {
    let run: [number, number][] = [];
    l.forEach((p, i) => {
      if (isIn(p)) { if (!run.length && i > 0) run.push(edge(p, l[i - 1]!)); run.push(p); } else if (run.length) { run.push(edge(run[run.length - 1]!, p)); out.push(run); run = []; }
    });
    if (run.length) out.push(run);
  }
  return out.filter(r => r.length > 1);
}

type P = [number, number];
const same = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];

/** `lines` joined end to end where one ends where another starts (either way round), each chain once. */
export function chainsOf(lines: readonly (readonly P[])[]): P[][] {
  const left = lines.map(l => l.slice()), out: P[][] = [];
  while (left.length) {
    const c = left.shift()!;
    for (let grew = true; grew;) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const l = left[i]!, a = l[0]!, b = l[l.length - 1]!;
        if (same(c[c.length - 1]!, a)) c.push(...l.slice(1));
        else if (same(c[c.length - 1]!, b)) c.push(...l.slice(0, -1).reverse());
        else if (same(c[0]!, b)) c.unshift(...l.slice(0, -1));
        else if (same(c[0]!, a)) c.unshift(...l.slice(1).reverse());
        else continue;
        left.splice(i, 1); grew = true; break;
      }
    }
    out.push(c);
  }
  return out;
}

/** The index of the segment of `line` nearest `p` and how far it is, m. */
function nearestSeg(line: readonly P[], p: readonly number[]): { i: number; d: number } {
  let best = { i: 0, d: Infinity };
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0]! - a[0]) * dx + (p[1]! - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(a[0] + dx * t - p[0]!, a[1] + dy * t - p[1]!);
    if (d < best.d) best = { i: i - 1, d };
  }
  return best;
}

/** How near the line the fence's ends must be for the line to take the fence's course, m. */
export const FENCE_REACH_M = 400;

/** `chain` taking `fence`'s course between where the fence's ends meet it (its points from the segment nearest the
 * fence's first end to the one nearest its last left out, the fence's run, either way round, put in), and the parts
 * before and after (eased each by `ease`, its ends kept); the chain eased whole where the fence is not by it. */
export function alongFence(chain: readonly P[], fence: readonly P[] | undefined, ease: number): P[] {
  const s = fence?.length ? nearestSeg(chain, fence[0]!) : null, e = fence?.length ? nearestSeg(chain, fence[fence.length - 1]!) : null;
  if (!fence || !s || !e || s.d > FENCE_REACH_M || e.d > FENCE_REACH_M || s.i === e.i) return eased(chain, ease);
  const [lo, hi, run] = s.i < e.i ? [s.i, e.i, fence] : [e.i, s.i, fence.slice().reverse()];
  return [...eased(chain.slice(0, lo + 1), ease), ...simplified(run, 0.5), ...eased(chain.slice(hi + 1), ease)];
}

/** `line` with each point averaged over `ease` m along it (read every 10 m; the window shrinks toward the ends, which
 * stay), simplified again to within 1 m; the line itself when `ease` is 0 or it has two points or fewer. */
export function eased(line: readonly P[], ease: number): P[] {
  if (!ease || line.length < 3) return line.slice();
  const STEP = 10, pts: P[] = [line[0]!];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP));
    for (let j = 1; j <= n; j++) pts.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
  }
  const k = Math.round(ease / STEP / 2), out = pts.map((_, i): P => {
    const r = Math.min(k, i, pts.length - 1 - i);
    let x = 0, y = 0;
    for (let j = i - r; j <= i + r; j++) { x += pts[j]![0]; y += pts[j]![1]; }
    return [x / (2 * r + 1), y / (2 * r + 1)];
  });
  return simplified(out, 1);
}

/** `line` with the points dropped that lie within `tol` m of the line through their neighbours kept (Douglas-Peucker),
 * rounded to 0.1 m. */
export function simplified(line: readonly P[], tol: number): P[] {
  const keep = new Uint8Array(line.length); keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!, A = line[a]!, B = line[b]!, dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1;
    let far = -1, fd = tol;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dx * (line[i]![1] - A[1]) - dy * (line[i]![0] - A[0])) / L; if (d > fd) { fd = d; far = i; } }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return line.filter((_, i) => keep[i]).map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
}

/** Where the segments a-b and c-d cross, or null. */
function crossAt(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[]): [number, number] | null {
  const r = [b[0]! - a[0]!, b[1]! - a[1]!], s = [d[0]! - c[0]!, d[1]! - c[1]!], den = r[0]! * s[1]! - r[1]! * s[0]!;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0]! - a[0]!) * s[1]! - (c[1]! - a[1]!) * s[0]!) / den, u = ((c[0]! - a[0]!) * r[1]! - (c[1]! - a[1]!) * r[0]!) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0]! + t * r[0]!, a[1]! + t * r[1]!] : null;
}

/** How near the crossing nearest a checkpoint another must be to be the same road's other carriageway, m. */
export const CARRIAGEWAY_M = 60;

/** Every crossing of `roads` (the network's: id, kind, points) with the border `lines`; the one nearest each checkpoint
 * (`checkpoints`, in metres here) within CHECKPOINT_M open and named, with any other within CARRIAGEWAY_M of it (its
 * other carriageway), the rest cut. Rounded to 0.1 m. */
export function crossingsOf(roads: readonly { id: string; kind: string; pts: readonly (readonly number[])[] }[], lines: readonly (readonly (readonly number[])[])[], checkpoints: readonly { name: string; at: [number, number] }[]): Crossing[] {
  const out: Crossing[] = [];
  for (const r of roads) for (let i = 1; i < r.pts.length; i++) for (const l of lines) for (let j = 1; j < l.length; j++) {
    const p = crossAt(r.pts[i - 1]!, r.pts[i]!, l[j - 1]!, l[j]!);
    if (p) out.push({ at: [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10], road: r.id, kind: r.kind, open: false });
  }
  for (const c of checkpoints) {
    const d = (q: Crossing) => Math.hypot(q.at[0] - c.at[0], q.at[1] - c.at[1]), near = out.filter(q => d(q) <= CHECKPOINT_M && q.kind !== 'track').sort((p, q) => d(p) - d(q))[0];
    if (near) for (const q of out) if (q.kind !== 'track' && Math.hypot(q.at[0] - near.at[0], q.at[1] - near.at[1]) <= CARRIAGEWAY_M) Object.assign(q, { open: true, name: c.name });
  }
  return out;
}

/** The ways both states' relations share, over box `bb` (south, west, north, east), from Overpass: [lat, lon] lines. */
async function sharedWays(states: [number, number], bb: [number, number, number, number]): Promise<[number, number][][]> {
  const q = `[out:json][timeout:120];rel(${states[0]});way(r)->.a;rel(${states[1]});way(r)->.b;way.a.b(${bb.join(',')});out geom;`;
  // (Each server in turn, three rounds 30 s apart: a public server limits how often it answers.)
  for (let round = 0; round < 3; round++) {
    for (const url of ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']) {
      const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'area-baker/0.1 (open-data terrain tool for a game)' } }).catch(() => null);
      if (res?.ok) return ((await res.json()) as { elements: { geometry?: { lat: number; lon: number }[] }[] }).elements.filter(e => e.geometry).map(e => e.geometry!.map(p => [p.lat, p.lon] as [number, number]));
    }
    await new Promise(done => setTimeout(done, 30_000));
  }
  throw new Error('border: no Overpass server answered');
}

// (Run by the baker; never under the tests, which import crossingsOf.)
if (!process.env.VITEST) {
  for (const area of process.argv.slice(2)) {
    const spec = AREAS[area];
    if (!spec) throw new Error(`border: no border for ${area}`);
    const g = JSON.parse(readFileSync(`areas/${area}/ground.json`, 'utf8')) as { frame: { centre: { lat: number; lon: number }; kx: number; ky: number }; grid: { x0: number; y0: number; step: number; nx: number; ny: number } };
    const { centre: c, kx, ky } = g.frame, gr = g.grid;
    const to = ([lat, lon]: [number, number]): [number, number] => [Math.round((lon - c.lon) * kx * 10) / 10, Math.round((lat - c.lat) * ky * 10) / 10];
    const bb: [number, number, number, number] = [c.lat + gr.y0 / ky, c.lon + gr.x0 / kx, c.lat + (gr.y0 + gr.ny * gr.step) / ky, c.lon + (gr.x0 + gr.nx * gr.step) / kx];
    const state = clipLines((await sharedWays(spec.states, bb)).map(l => l.map(to)), gr.x0 - MARGIN_M, gr.y0 - MARGIN_M, gr.x0 + gr.nx * gr.step + MARGIN_M, gr.y0 + gr.ny * gr.step + MARGIN_M);
    const fence = spec.fence ? (JSON.parse(readFileSync(spec.fence, 'utf8')) as { foot?: P[] }).foot : undefined;
    // (The fence goes to the chain nearest it; the others are eased alone.)
    const chains = chainsOf(state), byFence = fence?.length ? chains.indexOf(chains.slice().sort((a, b) => nearestSeg(a, fence[0]!).d - nearestSeg(b, fence[0]!).d)[0]!) : -1;
    const lines = spec.fence || spec.ease ? chains.map((c, k) => alongFence(c, k === byFence ? fence : undefined, spec.ease ?? 0)) : state;
    const roads = (JSON.parse(readFileSync(`areas/${area}/network.json`, 'utf8')) as { roads: { id: string; kind: string; pts: [number, number][] }[] }).roads;
    const crossings = crossingsOf(roads, lines, spec.checkpoints.map(k => ({ name: k.name, at: to([k.lat, k.lon]) })));
    const out: BorderFile = { version: BORDER_VERSION, about: spec.about, lines, crossings, ...(lines === state ? {} : { state }) };
    writeFileSync(`areas/${area}/border.json`, JSON.stringify(out));
    console.log(`border: ${area}, ${lines.length} lines, ${crossings.length} crossings (${crossings.filter(q => q.open).map(q => q.name).join(', ') || 'none open'})`);
  }
}
