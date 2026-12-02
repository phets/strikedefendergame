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
export interface BorderSpec { states: [number, number]; about: string; checkpoints: Checkpoint[] }
/** A road crossing the line: where (m), the road's id and kind, open (a checkpoint, named) or cut. */
export interface Crossing { at: [number, number]; road: string; kind: string; open: boolean; name?: string }
/** The area's border.json. */
export interface BorderFile { version: string; about: string; lines: [number, number][][]; crossings: Crossing[] }

/** The areas' borders (the states: OSM relations; 1985's checkpoints within them). */
export const AREAS: Record<string, BorderSpec> = {
  'pointalpha-1985': { states: [62650, 62366], checkpoints: [], about: 'The inner German border of 1985 (the Hesse / Thuringia boundary, which follows it here, past OP Alpha and Geisa), m in the area frame. No road crossed it here in 1985: every one was cut.' },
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
    const lines = clipLines((await sharedWays(spec.states, bb)).map(l => l.map(to)), gr.x0 - MARGIN_M, gr.y0 - MARGIN_M, gr.x0 + gr.nx * gr.step + MARGIN_M, gr.y0 + gr.ny * gr.step + MARGIN_M);
    const roads = (JSON.parse(readFileSync(`areas/${area}/network.json`, 'utf8')) as { roads: { id: string; kind: string; pts: [number, number][] }[] }).roads;
    const crossings = crossingsOf(roads, lines, spec.checkpoints.map(k => ({ name: k.name, at: to([k.lat, k.lon]) })));
    const out: BorderFile = { version: BORDER_VERSION, about: spec.about, lines, crossings };
    writeFileSync(`areas/${area}/border.json`, JSON.stringify(out));
    console.log(`border: ${area}, ${lines.length} lines, ${crossings.length} crossings (${crossings.filter(q => q.open).map(q => q.name).join(', ') || 'none open'})`);
  }
}
