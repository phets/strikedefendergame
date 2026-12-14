/**
 * The mission briefing's map as marks (in the strike video game, a 1985 tower defence on a painted sand table; the
 * owner's approved briefing slide of 2026-12-13, round6/brief-final6.png, and the art director's spec
 * art-direction/briefing-upgrades/SPEC.md): every stroke of the framed map in the A4 sheet's millimetres, its ink and
 * what it is, and the typed labels, from the mission's own data (src/missions), its baked ground (briefMaps.json:
 * tools/bake/briefMaps.ts) and its briefing's choices (briefs.json). Pure: briefArt.ts paints the marks, the tests
 * read them.
 *
 * - **The pen:** every stroke is the wall's one felt tip (boardLayout.ts PEN_MM, about 1.47 mm); the mock-up's symbol
 *   sizes were drawn at a 1.0 mm pen and are scaled to it (`S`). Hatch spacings, dashes, the frame and the type keep
 *   their millimetres.
 * - **The ground clears** round the enemy's arrow, its courses, the depots and the bridges, and under every label (no
 *   label sits on hatch); a label never crosses a stroke.
 * - **Never the enemy's reserve park** (`front.reserve`, EAST QUARTER's): nothing here reads it.
 *
 * @module
 */
import type { Mission } from '../../rules/mission';
import { chaikin, chaikinClosed, clipToRect, crossing, isInside, lengthOf, Mask, offsetLine, pointAlong, project, resample, simplify, simplifyRing, substring, wayAt, type Line, type P, type Rect } from './briefGeom';
import { HANDS, PEN_MM, type Ink } from './boardLayout';

/** The map's frame on the A4 sheet, mm (the neatline: the approved mock-up's brief6_c2.py WIN). */
export const MAP_FRAME: Rect = { x0: 6, y0: 6, x1: 182, y1: 204 };

/** The mock-up's sizes were drawn with a 1.0 mm pen: each symbol's size is scaled to the wall's one pen (the spec's
 * 4a; the art director, 2026-12-13: "keep the wall's one pen, 1.47 mm ... Scale the symbols to it"). */
const S = PEN_MM / 1.0;

/** The map's sizes, mm at the mock-up's 1.0 mm pen where `S` scales them (the spec's 4e). */
const SIZE = {
  woods: { simplifyM: 40, smooth: 3, least: 14, spacing: 6.0, inset: 1.4 * S, hatchLeast: 5 },
  towns: { simplifyM: 30, smooth: 2, least: 6, spacing: 4.5, inset: 0.8 * S, hatchLeast: 1.5 },
  river: { simplifyM: 140, smooth: 4 },
  roads: { simplifyM: 18, smooth: 2, least: 6 },
  border: { dash: 4.5, gap: 2.6 },
  clear: 1.6 * S, bridgeClear: 5.0 * S, depotClear: 14 * S,
  arrow: { hw: 3.4 * S, headW: 8 * S, headL: 11 * S, smooth: 4 },
  course: { off: 4.4, head: 4.5 * S, trim0: 2, feeds: 22, bridgeBreak: 6.2 * S, beforeLine: 5 },
  depot: 11 * S, strikeX: 7.5 * S,
  // (Kept off the border by two pens and more where its ticks would reach it: their tips a pen clear of the dashes.)
  line: { smooth: 2, tickR: 2.0 * S, tickEvery: 8.0, offBorder: Math.max(2 * PEN_MM, 2.0 * S + PEN_MM) },
  unit: { w: 11 * S, h: 7 * S },
  op: 5.0 * S,
  bridge: { g: 1.6 * S, f: 1.0 * S, merge: 4, inset: 3, confirmM: 60, nearM: 300 },
  label: { pad: 1.2, under: 1.8, ink: 0.5, tries: [2, 5, 8] },
  hour: { dx: 2, dy: -8.5 },
} as const;

/** OP Alpha's observation post (src/render/areaSpecials.ts landmark), the map's only OP. */
const OP_ALPHA: P = [-540, -3430];

/** An enemy course as briefs.json names it, where the mission's own waves are not drawn as they are (the approved
 * BORDER's): along a wave's route (`route`: its entry and its place) or a way through places (`via`), run beside its
 * road on `side` (1 left of travel) (or beside road `along`, m, drawn as given: the approved BORDER's own), its points within `away` [x, y, m] of a place left off, trimmed [start, end] mm;
 * or a free line (`path`, m) from the end of course `from`; `then`: free points after it; `head`: its open head
 * (true). */
export interface CourseDef { route?: [string, string?]; via?: P[]; along?: P[]; path?: P[]; side?: 1 | -1; away?: [number, number, number]; trim?: [number, number]; from?: number; then?: P[]; head?: boolean }
/** A road the briefing draws besides the courses' (bake: a way through places, its points as given, the major road
 * nearest a place, or a traced road; each held to x between xMin and xMax). */
type RoadDef = { via: P[]; xMin?: number; xMax?: number } | { pts: P[]; xMin?: number; xMax?: number } | { near: P; xMin?: number; xMax?: number } | { traced: string; xMin?: number; xMax?: number };
/** A label: its text at place `at` (m), its baseline's left `dx`, `dy` mm from it (tried first), its ink; `exit`: the
 * place lies off the map, the label at the drawn road's way out toward it, an open head on the road at the edge. */
interface LabelDef { text: string; at: P; dx?: number; dy?: number; ink?: 'black' | 'blue'; exit?: boolean }
/** A mission's briefing as briefs.json gives it: the day of June 1985, the three paragraphs typed as their lines, and
 * the map's choices over its defaults. */
export interface BriefDef {
  day: number;
  win?: string;
  paragraphs: string[][];
  map?: { x0: number; y1: number; k: number };
  roads?: RoadDef[];
  woods?: P[];
  towns?: P[];
  push?: { path?: P[]; route?: [string, string?] } | null;
  ourPush?: { path: P[]; label?: string; labelAt?: P };
  ourRoad?: boolean;
  courses?: CourseDef[];
  line?: { border: number; north: number; south: number };
  units?: P[];
  depots?: Record<string, P>;
  labels?: LabelDef[];
}
/** A mission's ground as baked (tools/bake/briefMaps.ts), m: the map's extent (its left and top, mm a metre), the
 * woods' and towns' outlines, the river, the border, the roads named, the routes by key (routeKey, `via:<n>`), our
 * arrival road, our line, and the network's bridges. */
export interface BriefGround {
  area: string; view: { x0: number; y1: number; k: number };
  woods: P[][]; towns: P[][]; river: P[][]; border: P[][]; roads: P[][];
  routes: Record<string, P[]>; ourRoad: P[] | null; line: P[]; bridges: P[];
}

/** A route's key: its entry and its place (none: the mission's position). */
export const routeKey = (entry: string, to?: string): string => `${entry}>${to ?? ''}`;

/** The places of mission `m` a map must show (the spec's 2a): its entries, its front's ends and our entry, its
 * depots, its positions, its crossings and its bridge to take. Never `front.reserve`. */
function placesOf(m: Mission): P[] {
  const f = m.front, out: P[] = [...Object.values(m.entries), ...Object.values(m.landings ?? {})] as P[];
  if (f) {
    out.push(f.from as P, f.to as P);
    if (f.ours.entry) out.push(f.ours.entry as P);
    for (const s of f.sources ?? []) { out.push(s.at as P); if (s.box) out.push([s.box[0], s.box[1]], [s.box[2], s.box[3]]); }
    for (const c of f.crossings ?? []) out.push(...(c as P[]));
    if (f.take) out.push(...(f.take as P[]));
  }
  if (m.position?.x !== undefined && m.position.y !== undefined) out.push([m.position.x, m.position.y]);
  out.push(...(m.positions ?? []).map(p => [p.x, p.y] as P));
  return out;
}

/** The map's extent for mission `m` (its left, its top, mm a metre): briefs.json's, else its places' box grown 15 %
 * each side, widened to the frame's shape, 2500 to 12000 m across. */
export function extentOf(m: Mission, def: Pick<BriefDef, 'map'>): { x0: number; y1: number; k: number } {
  if (def.map) return def.map;
  const ps = placesOf(m), xs = ps.map(p => p[0]), ys = ps.map(p => p[1]), fw = MAP_FRAME.x1 - MAP_FRAME.x0, fh = MAP_FRAME.y1 - MAP_FRAME.y0;
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const gx = (x1 - x0) * 0.15, gy = (y1 - y0) * 0.15;
  x0 -= gx; x1 += gx; y0 -= gy; y1 += gy;
  let w = Math.max(x1 - x0, ((y1 - y0) * fw) / fh);
  w = Math.min(12000, Math.max(2500, w));
  const h = (w * fh) / fw, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { x0: Math.round(cx - w / 2), y1: Math.round(cy + h / 2), k: fw / w };
}

/** A stroke on the map: its ink, its points (mm), what it is, and the way its felt runs where known (rad: a hatch's). */
export interface Mark { ink: Ink; pts: P[]; kind: string; angle?: number }
/** A typed label: its text, its baseline's left (mm), its ink. */
interface LabelMark { text: string; x: number; y: number; ink: Ink }
/** The map drawn: its strokes, its labels, the bridges' places (mm), and what could not be placed. */
export interface BriefMarks { marks: Mark[]; labels: LabelMark[]; bridges: P[]; misplaced: string[] }

/** What the marks are made from: the mission, its briefing's choices and its baked ground. */
interface MapInput { mission: Mission; def: BriefDef; ground: BriefGround }

/** A typed label's box (mm) at baseline-left (x, y): its text and pad, and under its baseline (the spec's 4e: the
 * ground's hole); `isInk`: the box no stroke may cross, its letters and a little round them (`SIZE.label.ink`). */
export function labelBox(x: number, y: number, text: string, isInk = false): Rect {
  const T = HANDS.typed, L = SIZE.label, pad = isInk ? L.ink : L.pad, under = isInk ? L.ink + 0.6 : L.under;
  return { x0: x - pad, y0: y - T.capMm - pad, x1: x + text.length * T.pitchMm + pad, y1: y + under };
}

/** The main push's outline (mm): the path smoothed, a shaft of half-width hw, a head `headW` either side and `headL`
 * long (mapkit.main_geom). */
function arrowOutline(mm: Line): P[] {
  const A = SIZE.arrow, r = resample(chaikin(mm, A.smooth), 0.6);
  let k = r.length - 1, acc = 0;
  while (k > 0 && acc < A.headL) { acc += Math.hypot(r[k]![0] - r[k - 1]![0], r[k]![1] - r[k - 1]![1]); k--; }
  const shaft = r.slice(0, k + 1), tip = r[r.length - 1]!;
  const ns = shaft.map((_, i) => { const a = shaft[Math.max(0, i - 1)]!, b = shaft[Math.min(shaft.length - 1, i + 1)]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L] as P; });
  const left = shaft.map((p, i): P => [p[0] + ns[i]![0] * A.hw, p[1] + ns[i]![1] * A.hw]), right = shaft.map((p, i): P => [p[0] - ns[i]![0] * A.hw, p[1] - ns[i]![1] * A.hw]);
  const b = shaft[shaft.length - 1]!, n = ns[ns.length - 1]!;
  return [...left, [b[0] + n[0] * A.headW, b[1] + n[1] * A.headW], tip, [b[0] - n[0] * A.headW, b[1] - n[1] * A.headW], ...right.reverse(), left[0]!];
}

/** The open head of a course ending at its last point (`size` long, 30° either side; kit6.arrow_mm). */
function headOf(mm: Line, size: number): P[] {
  const tip = mm[mm.length - 1]!, r = resample(mm, 0.5);
  let k = r.length - 1, acc = 0;
  while (k > 0 && acc < 3) { acc += Math.hypot(r[k]![0] - r[k - 1]![0], r[k]![1] - r[k - 1]![1]); k--; }
  const a = r[k]!, L = Math.hypot(tip[0] - a[0], tip[1] - a[1]) || 1, dx = (tip[0] - a[0]) / L, dy = (tip[1] - a[1]) / L;
  const arm = (sg: number): P => { const c = Math.cos((Math.PI / 6) * sg), s = Math.sin((Math.PI / 6) * sg); return [tip[0] - size * (dx * c - dy * s), tip[1] - size * (dx * s + dy * c)]; };
  return [arm(1), tip, arm(-1)];
}

/** Parallel lines at `angleDeg` (on the sheet, y down) `spacing` apart across ring `ring` (mm): each line's pieces
 * inside the ring. */
function hatchIn(ring: Line, angleDeg: number, spacing: number): P[][] {
  const a = (angleDeg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of ring) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.hypot(x1 - x0, y1 - y0), out: P[][] = [];
  // (Lines on a grid fixed to the sheet, so two woods' hatches line up as one hand ruled them.)
  const t0 = Math.floor((-sa * cx + ca * cy - R) / spacing) * spacing;
  for (let t = t0; t <= -sa * cx + ca * cy + R; t += spacing) {
    const px = -sa * t, py = ca * t, along = ca * cx + sa * cy, a0: P = [px + ca * (along - R), py + sa * (along - R)], a1: P = [px + ca * (along + R), py + sa * (along + R)];
    const hits: number[] = [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const q = crossing(a0, a1, ring[j]!, ring[i]!);
      if (q) hits.push((q[0] - a0[0]) * ca + (q[1] - a0[1]) * sa);
    }
    hits.sort((u, v) => u - v);
    for (let k = 0; k + 1 < hits.length; k += 2) out.push([[a0[0] + ca * hits[k]!, a0[1] + sa * hits[k]!], [a0[0] + ca * hits[k + 1]!, a0[1] + sa * hits[k + 1]!]]);
  }
  return out;
}

/** `pts` cut where any of `masks` is set: the clear pieces at least `least` long. */
function cutBy(pts: Line, masks: readonly Mask[], least: number, step = 0.2): P[][] {
  const out: P[][] = [];
  let run: P[] = [];
  const end = () => { if (run.length > 1 && lengthOf(run) >= least) out.push(simplify(run, 0.04)); run = []; };
  for (const p of resample(pts, step)) { if (masks.some(m => m.has(p))) end(); else run.push(p); }
  end();
  return out;
}

/** The hour of the main push on the map, `HH:00`: the battle's local summer hour (look.hour) less two, in Zulu (the
 * spec's 3). */
const pushHourOf = (m: Mission): string => `${String((((m.look?.hour ?? 10) - 2) % 24 + 24) % 24).padStart(2, '0')}:00`;

/** The section of the map's marks the last slice worked on (briefArt.ts names its steps' measures with it). */
let stage = '';
/** The section of the map's marks the last slice worked on. */
export const briefStage = (): string => stage;

/** The map's marks for mission `input.mission`, made in slices (a yield every few ms of work: briefArt.ts paces them
 * into the frames; `marksOf` runs them whole). */
export function* briefMarks(input: MapInput): Generator<void, BriefMarks, void> {
  const { mission: m, def, ground: gd } = input, F = MAP_FRAME, v = gd.view, k = v.k;
  const mm = (p: P): P => [F.x0 + (p[0] - v.x0) * k, F.y0 + (v.y1 - p[1]) * k];
  const mmOf = (l: Line, simplifyM = 0): P[] => (simplifyM ? simplify(l, simplifyM) : l).map(mm);
  const box: Rect = { x0: F.x0 - 4, y0: F.y0 - 4, x1: F.x1 + 4, y1: F.y1 + 4 }, RES = 0.25;
  const inFrame = (p: P, inset = 0) => p[0] > F.x0 + inset && p[0] < F.x1 - inset && p[1] > F.y0 + inset && p[1] < F.y1 - inset;
  const marks: Mark[] = [], labels: LabelMark[] = [], misplaced: string[] = [];
  const add = (ink: Ink, kind: string, pts: Line, angle?: number) => { for (const q of clipToRect(pts, F)) if (q.length > 1) marks.push({ ink, kind, pts: q, ...(angle === undefined ? {} : { angle }) }); };
  // The masks: the ground cleared for the woods and towns, for the roads, for the river; the strokes a label must miss.
  const groundOff = new Mask(box, RES), roadOff = new Mask(box, RES), riverOff = new Mask(box, RES), strokes = new Mask(box, RES), outside = new Mask(box, RES);
  outside.box({ x0: box.x0, y0: box.y0, x1: F.x0, y1: box.y1 }); outside.box({ x0: F.x1, y0: box.y0, x1: box.x1, y1: box.y1 });
  outside.box({ x0: box.x0, y0: box.y0, x1: box.x1, y1: F.y0 }); outside.box({ x0: box.x0, y0: F.y1, x1: box.x1, y1: box.y1 });
  // (A label's box crosses no stroke's line: the box's pad keeps the ink clear of its letters.)
  const half = 0.25;
  const stroked: { kind: string; pts: Line }[] = [];
  const stroke = (pts: Line, kind = 'mark') => { strokes.line(pts, half); stroked.push({ kind, pts }); };
  strokes.line([[F.x0, F.y0], [F.x1, F.y0], [F.x1, F.y1], [F.x0, F.y1], [F.x0, F.y0]], half);
  yield;

  stage = 'setup';
  // Our line (blue) and which way the enemy is from it.
  const f = m.front, enemy: P = (() => {
    if (def.line) return [1, 0];
    if (!f) return [0, 0];
    const a = mm(f.from as P), b = mm(f.to as P), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  })();
  // (Our line on our side of the border (a map's convention: our trace sits on our side of the boundary): where it
  // runs nearer the drawn border than SIZE.line.offBorder, moved back from it toward our side, so the line, its ticks
  // and the dashes never run together; then smoothed again.)
  const borderMm = gd.border.map(l => mmOf(l));
  const lineMm = (() => {
    if (gd.line.length < 2) return [];
    const near = (p: P) => { let best = Infinity, at: P = p; for (const l of borderMm) for (let i = 1; i < l.length; i++) { const a = l[i - 1]!, b = l[i]!, dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)), q: P = [a[0] + t * dx, a[1] + t * dy], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < best) { best = d; at = q; } } return { d: best, q: at }; };
    const gap = SIZE.line.offBorder, pts = resample(chaikin(gd.line.map(mm), SIZE.line.smooth), 1).map((p): P => {
      const { d, q } = near(p);
      if (d >= gap) return p;
      const isOurs = d > 0.05 && (p[0] - q[0]) * enemy[0] + (p[1] - q[1]) * enemy[1] < 0, n: P = isOurs ? [(p[0] - q[0]) / d, (p[1] - q[1]) / d] : [-enemy[0], -enemy[1]];
      return [q[0] + n[0] * gap, q[1] + n[1] * gap];
    });
    return chaikin(simplify(pts, 0.15), 2);
  })();

  stage = 'roads';
  // The roads drawn: the briefing's, our arrival road, and the courses' routes (each where an earlier one is not).
  const courseDefs: CourseDef[] = def.courses ?? autoCourses(m, def);
  const routeOf = (c: CourseDef, i: number): P[] | null => (c.along ?? null) ?? (c.via ? gd.routes[`via:${i}`] ?? null : c.route ? gd.routes[routeKey(c.route[0], c.route[1])] ?? null : null);
  const pushRoute = def.push === null ? null : def.push?.path ?? (def.push?.route ? gd.routes[routeKey(def.push.route[0], def.push.route[1])] : autoPush(m, gd));
  // (Our arrival road up to our line: past it, it is the enemy's ground.)
  const ourRoad = def.ourRoad === false ? null : gd.ourRoad && lineMm.length > 1 ? (() => { const r = resample(gd.ourRoad, 10), stop = r.findIndex(p => project(lineMm, mm(p)).off < 2); return stop > 1 ? r.slice(0, stop + 1) : gd.ourRoad; })() : gd.ourRoad;
  const roadsM: P[][] = [...gd.roads, ...(ourRoad ? [ourRoad] : []), ...courseDefs.flatMap((c, i) => { const r = routeOf(c, i); return r ? [r] : []; }), ...(pushRoute && !def.push?.path ? [pushRoute] : [])];
  const roadsMm: P[][] = [], riverMm: P[][] = [];
  for (const r of roadsM) { roadsMm.push(chaikin(mmOf(r, SIZE.roads.simplifyM), SIZE.roads.smooth)); yield; }
  for (const r of gd.river) { riverMm.push(chaikin(mmOf(r, SIZE.river.simplifyM), SIZE.river.smooth)); yield; }
  yield;

  stage = 'bridges';
  // The bridges: where a drawn road crosses the drawn river (confirmed by a bridge of the network within 60 m), and the
  // mission's own crossings and its bridge to take always.
  const bridges: { at: P; road: P; river: P }[] = [], netMm = gd.bridges.map(mm), confirm = SIZE.bridge.confirmM * k;
  const addBridge = (at: P, road: P, river: P) => { if (inFrame(at, SIZE.bridge.inset) && !bridges.some(b => Math.hypot(b.at[0] - at[0], b.at[1] - at[1]) < SIZE.bridge.merge)) bridges.push({ at, road, river }); };
  for (const c of [...(f?.crossings ?? []), ...(f?.take ? [f.take] : [])]) {
    const a = mm(c[0] as P), b = mm(c[c.length - 1] as P), at: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const riv = riverMm.reduce((best, r) => (project(r, at).off < project(best, at).off ? r : best), riverMm[0] ?? [at, at]);
    addBridge(at, [(b[0] - a[0]) / L, (b[1] - a[1]) / L], wayAt(riv, project(riv, at).at, 1.5));
  }
  const boxOf = (l: Line, i: number) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of [l[i - 1]!, l[i]!]) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } return { x0, y0, x1, y1 }; };
  for (const r of roadsMm) for (const w of riverMm) for (let i = 1; i < r.length; i++) {
    const rb = boxOf(r, i);
    if (i % 10 === 0) yield;
    for (let j = 1; j < w.length; j++) {
    const wb = boxOf(w, j);
    if (wb.x1 < rb.x0 || wb.x0 > rb.x1 || wb.y1 < rb.y0 || wb.y0 > rb.y1) continue;
    const at = crossing(r[i - 1]!, r[i]!, w[j - 1]!, w[j]!);
    // (Confirmed by a bridge of the network on this road (within 60 m of it) near the crossing: the drawn river, thinned
    // to 140 m, crosses the road up to a few hundred metres from where the real one does.)
    if (!at || !netMm.some(q => project(r, q).off <= confirm && Math.hypot(q[0] - at[0], q[1] - at[1]) <= SIZE.bridge.nearM * k)) continue;
    addBridge(at, wayAt(r, project(r, at).at, 1.5), wayAt(w, project(w, at).at, 1.5));
    }
  }
  yield;

  stage = 'arrows';
  // The main push (red, hollow), cut where it meets our line; our own push (blue) where the briefing draws one.
  const untilLine = (pts: P[]): P[] => {
    if (lineMm.length < 2) return pts;
    const r = resample(pts, 0.5), stop = r.findIndex(p => project(lineMm, p).off < SIZE.course.beforeLine + SIZE.arrow.headW);
    return stop > 4 ? r.slice(0, stop) : pts;
  };
  const arrows: { ink: Ink; outline: P[]; tip: P }[] = [];
  if (pushRoute) { const p = def.push?.path ? def.push.path.map(mm) : untilLine(simplify(mmOf(pushRoute), 3)); arrows.push({ ink: 'red', outline: arrowOutline(p), tip: p[p.length - 1]! }); }
  if (def.ourPush) { const p = def.ourPush.path.map(mm); arrows.push({ ink: 'blue', outline: arrowOutline(p), tip: p[p.length - 1]! }); }
  for (const a of arrows) {
    add(a.ink, 'arrow', a.outline);
    stroke(a.outline, 'arrow');
    // (Hollow, the ground cleared under it: the approved brief-final6.png's, brief6_final.py inks its outline only; the
    // spec's -35° hatch was round 6's concept 1.)
    for (const mk of [groundOff, roadOff, riverOff]) { mk.ring(a.outline, SIZE.clear); yield; }
  }
  yield;

  stage = 'courses';
  // The courses (red): beside their roads, trimmed, broken round the bridges, an open head at the end.
  const bridgeOff = new Mask(box, RES);
  for (const b of bridges) bridgeOff.disc(b.at, SIZE.course.bridgeBreak);
  const ends: P[] = [];
  for (const [i, c] of courseDefs.entries()) {
    let line: P[] = [];
    if (c.path) line = chaikin([...(c.from !== undefined && ends[c.from] ? [ends[c.from]!] : []), ...c.path.map(mm)], 3);
    else {
      let r = routeOf(c, i);
      if (!r) continue;
      if (c.away) { const [ax, ay, ar] = c.away; r = r.filter(p => Math.hypot(p[0] - ax, p[1] - ay) > ar); }
      line = offsetLine(chaikin(mmOf(r, 25), 3), SIZE.course.off * (c.side ?? 1));
      yield;
      if (!c.trim) line = untilLine(line);
    }
    const [t0, t1] = c.trim ?? [SIZE.course.trim0, 0], L = lengthOf(line);
    if (L - t0 - t1 < 3) continue;
    line = substring(line, t0, L - t1);
    if (c.then) line = chaikin([...line, ...c.then.map(mm)], 3);
    ends[i] = line[line.length - 1]!;
    for (const q of cutBy(line, [bridgeOff], 6)) { add('red', 'course', q); stroke(q, 'course'); }
    if (c.head ?? true) { const h = headOf(line, SIZE.course.head); add('red', 'course', h); stroke(h, 'course'); }
    yield;
    for (const mk of [groundOff, roadOff]) { mk.line(line, SIZE.clear); yield; }
  }
  yield;

  stage = 'depots';
  // The depots (red boxes, lettered), the strike X on the one to flatten (blue).
  const flatten = (m.stars ?? []).some(s => s.is === 'flatten');
  for (const s of f?.sources ?? []) {
    const at = mm(def.depots?.[s.id] ?? (s.box ? [(s.box[0] + s.box[2]) / 2, (s.box[1] + s.box[3]) / 2] : (s.at as P))), h = SIZE.depot / 2;
    const sq: P[] = [[at[0] - h, at[1] - h], [at[0] + h, at[1] - h], [at[0] + h, at[1] + h], [at[0] - h, at[1] + h], [at[0] - h, at[1] - h]];
    add('red', 'depot', sq); stroke(sq);
    const c = SIZE.depotClear / 2;
    for (const mk of [groundOff, roadOff, riverOff]) mk.box({ x0: at[0] - c, y0: at[1] - c, x1: at[0] + c, y1: at[1] + c });
    const T = HANDS.typed, isAimed = flatten && !!s.box, x = at[0] - T.pitchMm / 2;
    // (The aimed depot's letter above its box, between the X's arms; another's inside it.)
    labels.push({ text: s.id, x, y: isAimed ? at[1] - h - 1.6 * S : at[1] + T.capMm / 2, ink: 'black' });
    if (isAimed) {
      const r = SIZE.strikeX;
      add('blue', 'x', [[at[0] - r, at[1] - r], [at[0] + r, at[1] + r]]); add('blue', 'x', [[at[0] - r, at[1] + r], [at[0] + r, at[1] - r]]);
    }
  }
  yield;

  stage = 'ours';
  // Our line (blue) and its ticks on the enemy's side; our units; the OP.
  // (The OP's triangle kept clear of our line, its ticks and the border's dashes.)
  const op = mm(OP_ALPHA), opOff = new Mask(box, RES), hasOp = inFrame(op, SIZE.op);
  if (hasOp) opOff.disc(op, SIZE.op * 0.62 + PEN_MM);
  if (lineMm.length > 1) {
    for (const q of cutBy(lineMm, [opOff], 1)) { add('blue', 'line', q); stroke(q, 'line'); }
    const r = resample(lineMm, SIZE.line.tickEvery), R = SIZE.line.tickR;
    for (let i = 1; i + 1 < r.length; i++) {
      const p = r[i]!, w = wayAt(lineMm, project(lineMm, p).at, 1), n0: P = [-w[1], w[0]], sg = n0[0] * enemy[0] + n0[1] * enemy[1] >= 0 ? 1 : -1, n: P = [n0[0] * sg, n0[1] * sg], t: P = [-n[1], n[0]];
      const arc = Array.from({ length: 11 }, (_, j): P => { const a = (Math.PI * j) / 10; return [p[0] + R * (Math.cos(a) * t[0] + Math.sin(a) * n[0]), p[1] + R * (Math.cos(a) * t[1] + Math.sin(a) * n[1])]; });
      if (inFrame(p, R) && !arc.some(q => opOff.has(q))) { add('blue', 'tick', arc); stroke(arc, 'tick'); }
    }
  }
  // (Our tanks: the briefing's, else one on each third of our line, 300 m behind it.)
  const units: P[] = def.units?.map(mm) ?? (f && lineMm.length > 1 ? [1 / 6, 1 / 2, 5 / 6].map((t): P => { const p = pointAlong(lineMm, t * lengthOf(lineMm)); return [p[0] - enemy[0] * 300 * k, p[1] - enemy[1] * 300 * k]; }) : []);
  for (const c of units) {
    const U = SIZE.unit, x0 = c[0] - U.w / 2, y0 = c[1] - U.h / 2, x1 = c[0] + U.w / 2, y1 = c[1] + U.h / 2;
    const frame: P[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], rx = U.w * 0.32, ry = U.h * 0.25, st: P[] = [];
    for (let j = 0; j <= 18; j++) { const t = -Math.PI / 2 + (Math.PI * j) / 18; st.push([c[0] + rx - ry + ry * Math.cos(t), c[1] + ry * Math.sin(t)]); }
    for (let j = 0; j <= 18; j++) { const t = Math.PI / 2 + (Math.PI * j) / 18; st.push([c[0] - rx + ry + ry * Math.cos(t), c[1] + ry * Math.sin(t)]); }
    st.push(st[0]!);
    const bar: P[] = [[c[0], y0 - 1.3 * S], [c[0], y0 - 3.6 * S]];
    for (const q of [frame, st, bar]) { add('blue', 'unit', q); stroke(q, 'unit'); }
  }
  if (hasOp) {
    const s = SIZE.op, h = s * 0.866, tri: P[] = [[op[0], op[1] - (h * 2) / 3], [op[0] + s / 2, op[1] + h / 3], [op[0] - s / 2, op[1] + h / 3], [op[0], op[1] - (h * 2) / 3]];
    add('blue', 'op', tri); add('blue', 'op', [[op[0] - 0.05, op[1]], [op[0] + 0.05, op[1]]]); stroke(tri);
  }
  yield;

  stage = 'symbols';
  // The bridges (black): two lines along the road either side, their ends flared out; woods and towns clear round them.
  for (const b of bridges) {
    const [dx, dy] = b.road, n: P = [-dy, dx], sin = Math.abs(dx * b.river[1] - dy * b.river[0]), cos = Math.abs(dx * b.river[0] + dy * b.river[1]);
    const B = SIZE.bridge, hl = Math.min(5.0, Math.max(2.8, (1.6 * cos) / Math.max(sin, 0.2) + 1.7)) * S;
    for (const sg of [1, -1]) {
      const p = (a: number, l: number): P => [b.at[0] + n[0] * sg * a + dx * l, b.at[1] + n[1] * sg * a + dy * l];
      const q = [p(B.g + B.f, -hl - B.f), p(B.g, -hl), p(B.g, hl), p(B.g + B.f, hl + B.f)];
      add('black', 'bridge', q); stroke(q);
    }
    groundOff.disc(b.at, SIZE.bridgeClear);
  }
  // The border (black, dashed), inside the frame.
  for (const l of borderMm) for (const piece of clipToRect(l, F)) for (const seg of cutBy(piece, [opOff], 0.5)) {
    const r = resample(seg, 0.5);
    let run: P[] = [], acc = 0, on = true;
    for (let i = 1; i < r.length; i++) {
      acc += Math.hypot(r[i]![0] - r[i - 1]![0], r[i]![1] - r[i - 1]![1]);
      if (on) run.push(r[i - 1]!);
      if (on && acc >= SIZE.border.dash) { run.push(r[i]!); add('black', 'border', run); stroke(run, 'border'); run = []; acc = 0; on = false; }
      else if (!on && acc >= SIZE.border.gap) { acc = 0; on = true; }
    }
    // (A dash cut short by the frame's edge is kept only when it reads as one.)
    if (on && run.length > 1 && lengthOf(run) > 1.5) { add('black', 'border', run); stroke(run, 'border'); }
  }
  for (const r of roadsMm) { stroke(r, 'road'); yield; }
  for (const r of riverMm) { stroke(r, 'river'); yield; }
  yield;

  stage = 'labels';
  // The labels: the hour tag at the push's tip, then the briefing's, each in the first place round its anchor whose box
  // lies inside the frame and crosses no stroke; each a hole in all the ground.
  const fits = (b: Rect) => b.x0 > F.x0 + 0.5 && b.x1 < F.x1 - 0.5 && b.y0 > F.y0 + 0.5 && b.y1 < F.y1 - 0.5 && !strokes.hasIn(b);
  const place = (text: string, anchor: P, ink: Ink, first?: P): boolean => {
    const w = text.length * HANDS.typed.pitchMm, cap = HANDS.typed.capMm, tries: P[] = first ? [first] : [];
    for (const d of SIZE.label.tries) tries.push(
      [anchor[0] + d, anchor[1] + cap / 2], [anchor[0] - d - w, anchor[1] + cap / 2], [anchor[0] - w / 2, anchor[1] - d], [anchor[0] - w / 2, anchor[1] + d + cap],
      [anchor[0] + d, anchor[1] - d], [anchor[0] - d - w, anchor[1] - d], [anchor[0] + d, anchor[1] + d + cap], [anchor[0] - d - w, anchor[1] + d + cap]);
    const at = tries.find(t => fits(labelBox(t[0], t[1], text, true)));
    if (!at) {
      // (Named with what is in the way of its first place: the bake prints it, the test fails on it.)
      const b = labelBox(tries[0]![0], tries[0]![1], text, true), inBox = (p: P) => p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1;
      misplaced.push(`${text} (${[...new Set(stroked.filter(q => resample(q.pts, 0.25).some(inBox)).map(q => q.kind))].join(', ') || 'the frame'})`);
      return false;
    }
    const b = labelBox(at[0], at[1], text);
    labels.push({ text, x: at[0], y: at[1], ink });
    strokes.box(labelBox(at[0], at[1], text, true));
    for (const mk of [groundOff, roadOff, riverOff]) mk.box(b);
    return true;
  };
  // (The depots' letters first: theirs are fixed.)
  for (const l of labels.slice()) { for (const mk of [groundOff, roadOff, riverOff]) mk.box(labelBox(l.x, l.y, l.text)); strokes.box(labelBox(l.x, l.y, l.text, true)); }
  const red = arrows.find(a => a.ink === 'red');
  if (red) place(pushHourOf(m), red.tip, 'black', [red.tip[0] + SIZE.hour.dx, red.tip[1] + SIZE.hour.dy]);
  const blue = arrows.find(a => a.ink === 'blue'), crossingAt = bridges[0]?.at;
  // (By the bridge, or first where the briefing sets it: its baseline's left, m.)
  if (blue && def.ourPush?.label) place(def.ourPush.label, crossingAt ?? blue.tip, 'blue', def.ourPush.labelAt && mm(def.ourPush.labelAt));
  for (const l of def.labels ?? []) {
    let anchor = mm(l.at);
    if (l.exit) {
      // (Off the map: the drawn road's way out toward it, an open head on the road at the frame's edge.)
      let best: { at: P; d: number; edge: P } | null = null;
      for (const r of roadsMm) for (let i = 1; i < r.length; i++) for (const [a, b, n] of [[[F.x0, F.y0], [F.x0, F.y1], [1, 0]], [[F.x1, F.y0], [F.x1, F.y1], [-1, 0]], [[F.x0, F.y0], [F.x1, F.y0], [0, 1]], [[F.x0, F.y1], [F.x1, F.y1], [0, -1]]] as [P, P, P][]) {
        const q = crossing(r[i - 1]!, r[i]!, a, b), d = q ? Math.hypot(q[0] - anchor[0], q[1] - anchor[1]) : Infinity;
        if (q && (!best || d < best.d)) best = { at: q, d, edge: n };
      }
      if (best) {
        const { at, edge: n } = best, t: P = [-n[1], n[0]], hd = [[at[0] + n[0] * 3.4 * S + t[0] * 2 * S, at[1] + n[1] * 3.4 * S + t[1] * 2 * S], [at[0] + n[0] * 0.9 * S, at[1] + n[1] * 0.9 * S], [at[0] + n[0] * 3.4 * S - t[0] * 2 * S, at[1] + n[1] * 3.4 * S - t[1] * 2 * S]] as P[];
        add('black', 'head', hd); stroke(hd, 'head');
        anchor = at;
      }
    }
    place(l.text, anchor, l.ink ?? 'black', l.dx === undefined ? undefined : [anchor[0] + l.dx, anchor[1] + (l.dy ?? 0)]);
    yield;
  }
  yield;

  stage = 'ground';
  // The ground under it all: the woods (green, cross-hatched), the towns (brown, hatched), the river (cyan), the roads.
  const keep = (rings: P[][], at: P[] | undefined) => (at ? rings.filter(r => at.some(p => isInside(p, r))) : rings);
  // (The towns the briefing names: briefs.json's, else those holding one of its labels' places; drawn first, and the
  // woods kept out of them: a town's hatch over a wood's read as a tangle.)
  const towns = keep(gd.towns, def.towns ?? (def.labels ?? []).map(l => l.at)), inTown = new Mask(box, RES), townShrink = new Mask(box, RES);
  for (const r of towns) {
    const ring = chaikinClosed(simplifyRing(r, SIZE.towns.simplifyM).map(mm), SIZE.towns.smooth);
    for (const q of cutBy([...ring, ring[0]!], [groundOff, outside], SIZE.towns.least)) add('brown', 'town', q);
    yield;
    townShrink.line([...ring, ring[0]!], SIZE.towns.inset);
    yield;
    inTown.ring(ring, SIZE.towns.inset);
    yield;
    let n = 0;
    for (const seg of hatchIn(ring, -45, SIZE.towns.spacing)) {
      for (const q of cutBy(seg, [groundOff, outside, townShrink], SIZE.towns.hatchLeast)) add('brown', 'town-hatch', q, -Math.PI / 4);
      if (++n % 8 === 0) yield;
    }
    yield;
  }
  const woods = keep(gd.woods, def.woods), shrink = new Mask(box, RES);
  for (const r of woods) {
    const ring = chaikinClosed(simplifyRing(r, SIZE.woods.simplifyM).map(mm), SIZE.woods.smooth);
    for (const q of cutBy([...ring, ring[0]!], [groundOff, outside, inTown], SIZE.woods.least)) add('green', 'woods', q);
    yield;
    // (The hatch inside, kept off its outline by the inset.)
    shrink.line([...ring, ring[0]!], SIZE.woods.inset);
    yield;
    for (const a of [45, -45]) {
      let n = 0;
      for (const seg of hatchIn(ring, a, SIZE.woods.spacing)) {
        for (const q of cutBy(seg, [groundOff, outside, shrink, inTown], SIZE.woods.hatchLeast)) add('green', 'woods-hatch', q, (a * Math.PI) / 180);
        if (++n % 8 === 0) yield;
      }
      yield;
    }
  }
  for (const r of riverMm) {
    // (In pieces: the river's line is the longest.)
    for (let at = 0, L = lengthOf(r); at < L; at += 60) { for (const q of cutBy(substring(r, at, Math.min(L, at + 60.2)), [riverOff, outside], 0)) add('cyan', 'river', q); yield; }
  }
  yield;
  const drawn = new Mask(box, RES);
  for (const r of roadsMm) {
    for (const q of cutBy(r, [roadOff, outside, drawn], SIZE.roads.least)) add('black', 'road', q);
    drawn.line(r, 0.9);
    yield;
  }
  add('black', 'frame', [[F.x0, F.y0], [F.x1, F.y0], [F.x1, F.y1], [F.x0, F.y1], [F.x0, F.y0]]);
  return { marks, labels, bridges: bridges.map(b => b.at), misplaced };
}

/** The courses drawn from mission `m`'s own waves (no course in briefs.json): one a distinct entry and place, none for
 * the main push's own (its arrow), each to where it meets our line. */
function autoCourses(m: Mission, def: BriefDef): CourseDef[] {
  const push = def.push === null ? null : def.push?.route ?? pushPairOf(m), seen = new Set<string>(), out: CourseDef[] = [];
  for (const w of [...m.waves.list, ...(m.acts ?? []).slice(1).flatMap(a => a.waves?.list ?? [])]) {
    const key = routeKey(w.entry, w.to);
    if (seen.has(key) || (push && key === routeKey(push[0], push[1]))) continue;
    seen.add(key);
    out.push({ route: [w.entry, w.to] });
  }
  return out;
}

/** The main push's entry and place (the spec's 2d): the `push` waves' most common place; else the counter-attack;
 * else the entry and place whose waves carry the most vehicles. */
function pushPairOf(m: Mission): [string, string?] | null {
  const list = [...m.waves.list, ...(m.acts ?? []).slice(1).flatMap(a => a.waves?.list ?? [])] as { entry: string; to?: string; mix: string[]; push?: boolean; counter?: boolean }[];
  const count = (ws: typeof list, by: (w: (typeof list)[number]) => number) => {
    const c = new Map<string, number>();
    for (const w of ws) c.set(routeKey(w.entry, w.to), (c.get(routeKey(w.entry, w.to)) ?? 0) + by(w));
    const best = [...c.entries()].sort((a, b) => b[1] - a[1])[0];
    if (!best) return null;
    const [entry, to] = best[0].split('>');
    return [entry!, to || undefined] as [string, string?];
  };
  const pushes = list.filter(w => w.push), counters = list.filter(w => w.counter);
  if (pushes.length) return count(pushes, () => 1);
  if (counters.length) return count(counters, w => w.mix.length);
  return count(list, w => w.mix.length);
}

/** The main push's route (m) from mission `m`'s waves, baked. */
function autoPush(m: Mission, gd: BriefGround): P[] | null {
  const p = pushPairOf(m);
  return p ? gd.routes[routeKey(p[0], p[1])] ?? null : null;
}

/** The map's marks for `input`, made whole (the tests' and the bake's). */
export function marksOf(input: MapInput): BriefMarks {
  const g = briefMarks(input);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}
