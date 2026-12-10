/**
 * The front in coloured string between brass pushpins (the table-kit mock-up `?frontlook=string`, in the strike video
 * game; the owner's list of 2026-12-10, "Pinned String / Twine"): each side's zone outline (the circles the zones'
 * shader draws, src/render/marks/frontZones.ts: the same row of units) traced every REPIN.everyS s of the battle, a pin
 * stuck every PIN.apartM m along it and a green or a red cotton string stretched from pin to pin over the ground. When
 * the outline moves, each pin that must move is pulled up, carried and stuck in again (REPIN), and its string follows
 * it; a pin no longer needed is pulled out, a new one pushed in.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { ZONES } from '../../render/marks/frontZones';
import { KIT, createRods, tautPoints, toThree, type P3 } from './kitParts';

/** The trace's grid, m a cell, and how far inside each zone's edge its string runs, m (the two strings along the
 * shared border run apart, as the two lines did). */
const TRACE = { cellM: 14, insideM: 9 } as const;
/** The pins: how far apart along the outline, m; the head's least radius, m, and on the screen, px; its shaft's
 * height over the ground as a share of the head's radius. */
const PIN = { apartM: 120, headM: 3, headPx: 4.6, rise: 1.6 } as const;
/** The string: its least radius, m, and on the screen, px; the step it is laid over the ground in, m. */
const STRING = { radiusM: 0.5, radiusPx: 1.25, stepM: 12 } as const;
/** Re-pinning: how often the outline is traced again, s of the battle; a pin moved less than `stayM` m stays; the pull,
 * carry and push, s of the page's time, and how high a pin is pulled, head radii. */
const REPIN = { everyS: 3, stayM: 10, pull: 0.22, carry: 0.38, push: 0.2, lift: 4 } as const;
/** The cottons: ours, theirs. */
const COTTON = { ours: [0.06, 0.62, 0.16], theirs: [0.9, 0.08, 0.04] } as const;

/** A circle of the zones: its middle, radius (m) and side. */
interface Circle { x: number; y: number; r: number; side: number }

/** Each side's zone field at (x, y), m outside its edge (less than 0 inside): its circles' union, cut by the shared
 * border (the shader's own rule). */
export function zoneField(circles: readonly Circle[], x: number, y: number): [number, number] {
  let gO = 1e6, gT = 1e6;
  for (const c of circles) { const g = Math.hypot(x - c.x, y - c.y) - c.r; if (c.side < 0.5) gO = Math.min(gO, g); else gT = Math.min(gT, g); }
  const border = (gO - gT) / 2;
  return [Math.max(gO, border), Math.max(gT, -border)];
}

/** The outlines where `field` crosses `level` over the grid (x0, y0, `cell` m, `nx` × `ny` corners, the field's values
 * row by row): marching squares, its pieces joined into chains (closed or open), each a list of points. */
export function traceChains(field: Float32Array, nx: number, ny: number, x0: number, y0: number, cell: number, level: number): { x: number; y: number }[][] {
  const v = (i: number, j: number) => field[j * nx + i]! - level;
  // (Each edge's crossing, by its key: horizontal edges 2k, vertical 2k + 1, k the corner it starts from.)
  const cross = (i: number, j: number, horizontal: boolean) => {
    const a = v(i, j), b = horizontal ? v(i + 1, j) : v(i, j + 1), t = a / (a - b);
    return horizontal ? { x: x0 + (i + t) * cell, y: y0 + j * cell } : { x: x0 + i * cell, y: y0 + (j + t) * cell };
  };
  const next = new Map<number, number>(), at = new Map<number, { x: number; y: number }>();
  const key = (i: number, j: number, horizontal: boolean) => 2 * (j * nx + i) + (horizontal ? 0 : 1);
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = (v(i, j) < 0 ? 1 : 0) | (v(i + 1, j) < 0 ? 2 : 0) | (v(i + 1, j + 1) < 0 ? 4 : 0) | (v(i, j + 1) < 0 ? 8 : 0);
    if (c === 0 || c === 15) continue;
    const S = key(i, j, true), E = key(i + 1, j, false), N = key(i, j + 1, true), W = key(i, j, false);
    const edge = { [S]: () => cross(i, j, true), [E]: () => cross(i + 1, j, false), [N]: () => cross(i, j + 1, true), [W]: () => cross(i, j, false) } as Record<number, () => { x: number; y: number }>;
    // (Inside kept on one hand: each case's pieces from one edge to the next.)
    const pieces: [number, number][] = ({ 1: [[W, S]], 2: [[S, E]], 3: [[W, E]], 4: [[E, N]], 5: [[W, N], [E, S]], 6: [[S, N]], 7: [[W, N]], 8: [[N, W]], 9: [[N, S]], 10: [[N, E], [S, W]], 11: [[N, E]], 12: [[E, W]], 13: [[E, S]], 14: [[S, W]] } as Record<number, [number, number][]>)[c]!;
    for (const [from, to] of pieces) { next.set(from, to); if (!at.has(from)) at.set(from, edge[from]!()); if (!at.has(to)) at.set(to, edge[to]!()); }
  }
  const chains: { x: number; y: number }[][] = [], used = new Set<number>(), starts = new Set(next.keys());
  for (const to of next.values()) starts.delete(to);
  const walk = (first: number) => {
    const chain: { x: number; y: number }[] = [];
    let k: number | undefined = first;
    while (k !== undefined && !used.has(k)) { used.add(k); chain.push(at.get(k)!); k = next.get(k); }
    if (k === first) chain.push(at.get(first)!);
    if (chain.length > 2) chains.push(chain);
  };
  for (const s of starts) walk(s);
  for (const s of next.keys()) if (!used.has(s)) walk(s);
  return chains;
}

/** Points along `chain` every `apart` m (its ends kept; a closed chain's first point once). */
export function pinsAlong(chain: readonly { x: number; y: number }[], apart: number): { x: number; y: number }[] {
  let length = 0;
  for (let k = 1; k < chain.length; k++) length += Math.hypot(chain[k]!.x - chain[k - 1]!.x, chain[k]!.y - chain[k - 1]!.y);
  const n = Math.max(2, Math.round(length / apart)), step = length / n, pts = [chain[0]!];
  let want = step, gone = 0;
  for (let k = 1; k < chain.length && pts.length < n + 1; k++) {
    const a = chain[k - 1]!, b = chain[k]!, d = Math.hypot(b.x - a.x, b.y - a.y);
    while (gone + d >= want && pts.length < n + 1) { const t = (want - gone) / d; pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); want += step; }
    gone += d;
  }
  const last = chain[chain.length - 1]!;
  if (Math.hypot(pts[pts.length - 1]!.x - last.x, pts[pts.length - 1]!.y - last.y) > step * 0.3) pts.push(last);
  return pts;
}

/** A pin as drawn: where it stands now and where it goes (m), when its move began (page s) and whether it leaves. */
interface Pin { from: { x: number; y: number }; to: { x: number; y: number }; at: number; leaves: boolean; isNew: boolean }

/** The strings and pins in `props` over the ground `heightAt`; `draw(time, now, mpp)` each frame (`time` the battle's,
 * `now` the page's, s; `mpp` the metres a px at the front's middle). */
export function createFrontString(props: THREE.Group, heightAt: (x: number, y: number) => number) {
  const root = new THREE.Group(); root.name = 'kit: front string'; props.add(root);
  const brass = KIT.brass(), sides = [createRods(root, KIT.cotton(COTTON.ours), 3000), createRods(root, KIT.cotton(COTTON.theirs), 3000)];
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), brass, 600);
  const shafts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.08, 1, 6).translate(0, 0.5, 0), KIT.steel(), 600);
  for (const m of [heads, shafts]) { m.count = 0; m.castShadow = true; root.add(m); }
  KIT.neverCulled(root);
  /** Each side's chains of pins, in order. */
  let chains: { side: number; pins: Pin[]; closed: boolean }[] = [];
  let tracedAt = -1;
  const circles: Circle[] = [], mat = new THREE.Matrix4(), pos = new THREE.Vector3(), one = new THREE.Quaternion(), size = new THREE.Vector3();
  const moveS = REPIN.pull + REPIN.carry + REPIN.push;
  /** Where pin `p` is at page time `now`: its place and its lift over the ground, m, and its scale (0 gone). */
  const pose = (p: Pin, now: number, head: number) => {
    const t = now - p.at;
    if (p.isNew) { const k = Math.min(1, Math.max(0, t / REPIN.push)); return { x: p.to.x, y: p.to.y, lift: (1 - k) * REPIN.lift * head, scale: Math.min(1, k * 2) }; }
    if (t >= moveS || (p.from.x === p.to.x && p.from.y === p.to.y && !p.leaves)) return { x: p.to.x, y: p.to.y, lift: 0, scale: p.leaves ? 0 : 1 };
    const up = Math.min(1, t / REPIN.pull), carry = Math.min(1, Math.max(0, (t - REPIN.pull) / REPIN.carry)), down = Math.min(1, Math.max(0, (t - REPIN.pull - REPIN.carry) / REPIN.push));
    const c = carry * carry * (3 - 2 * carry), lift = (up - down) * REPIN.lift * head;
    return { x: p.from.x + (p.to.x - p.from.x) * c, y: p.from.y + (p.to.y - p.from.y) * c, lift, scale: p.leaves ? 1 - down : 1 };
  };
  /** The outlines traced again from the zones' row, the pins matched to the old ones (page time `now`). */
  const retrace = (now: number) => {
    const data = ZONES.units.image.data as Float32Array, n = ZONES.u.count.value as number, box = ZONES.u.box.value as THREE.Vector4;
    circles.length = 0;
    for (let k = 0; k < n; k++) if (data[k * 4 + 2]! > 1) circles.push({ x: data[k * 4]!, y: data[k * 4 + 1]!, r: data[k * 4 + 2]!, side: data[k * 4 + 3]! });
    const x0 = box.x - TRACE.cellM, y0 = box.y - TRACE.cellM, nx = Math.ceil((box.z - box.x) / TRACE.cellM) + 3, ny = Math.ceil((box.w - box.y) / TRACE.cellM) + 3;
    const fields = [new Float32Array(nx * ny), new Float32Array(nx * ny)];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const [o, t] = zoneField(circles, x0 + i * TRACE.cellM, y0 + j * TRACE.cellM); fields[0]![j * nx + i] = o; fields[1]![j * nx + i] = t; }
    const old = chains.flatMap(c => c.pins.filter(p => !p.leaves).map(p => ({ p, side: c.side, taken: false })));
    const next: typeof chains = [];
    for (const side of [0, 1]) for (const chain of traceChains(fields[side]!, nx, ny, x0, y0, TRACE.cellM, -TRACE.insideM)) {
      const first = chain[0]!, last = chain[chain.length - 1]!, closed = Math.hypot(first.x - last.x, first.y - last.y) < 1;
      const spots = pinsAlong(chain, PIN.apartM);
      if (closed && spots.length > 1 && Math.hypot(spots[0]!.x - spots[spots.length - 1]!.x, spots[0]!.y - spots[spots.length - 1]!.y) < 1) spots.pop();
      const pins = spots.map(s => {
        // (The nearest old pin of this side not yet taken: it stays, or is carried here.)
        let best: (typeof old)[number] | null = null, bestD = PIN.apartM * 0.75;
        for (const o of old) { if (o.taken || o.side !== side) continue; const d = Math.hypot(o.p.to.x - s.x, o.p.to.y - s.y); if (d < bestD) { bestD = d; best = o; } }
        if (!best) return { from: s, to: s, at: tracedAt < 0 ? -1e9 : now, leaves: false, isNew: tracedAt >= 0 };
        best.taken = true;
        return bestD < REPIN.stayM ? { from: best.p.to, to: best.p.to, at: -1e9, leaves: false, isNew: false } : { from: best.p.to, to: s, at: now + Math.random() * 0.25, leaves: false, isNew: false };
      });
      next.push({ side, pins, closed });
    }
    // (The old pins no one took: pulled out where they stand.)
    const gone = old.filter(o => !o.taken).map(o => ({ from: o.p.to, to: o.p.to, at: now, leaves: true, isNew: false }));
    if (gone.length) next.push({ side: -1, pins: gone, closed: false });
    chains = next;
  };
  return {
    draw(time: number, now: number, mpp: number): void {
      const on = ZONES.u.on.value as number > 0.5;
      root.visible = on;
      if (!on) return;
      if (tracedAt < 0 || time - tracedAt >= REPIN.everyS || time < tracedAt) {
        const t0 = performance.now();
        retrace(now); tracedAt = time;
        // (Its cost, for the mock-up's shot tool: tools/kitShots.mjs.)
        (globalThis as { __kitRetraceMs?: number }).__kitRetraceMs = performance.now() - t0;
      }
      const head = Math.max(PIN.headM, PIN.headPx * mpp), thread = Math.max(STRING.radiusM, STRING.radiusPx * mpp), rise = head * PIN.rise;
      heads.count = 0; shafts.count = 0;
      for (const r of sides) r.begin();
      for (const c of chains) {
        const tops: P3[] = c.pins.map(p => {
          const q = pose(p, now, head), g = heightAt(q.x, q.y), top = { x: q.x, y: q.y, z: g + rise + q.lift };
          if (q.scale > 0.01 && heads.count < 600) {
            mat.compose(toThree({ x: q.x, y: q.y, z: top.z }, pos), one, size.setScalar(head * q.scale)); heads.setMatrixAt(heads.count++, mat);
            mat.compose(toThree({ x: q.x, y: q.y, z: g - 0.5 + q.lift }, pos), one, size.set(head * q.scale, rise + 0.5, head * q.scale)); shafts.setMatrixAt(shafts.count++, mat);
          }
          return top;
        });
        if (c.side < 0) continue;
        // (The string tied round each shaft under its head, stretched to the next pin.)
        const rods = sides[c.side]!, n = tops.length, spans = c.closed ? n : n - 1;
        for (let k = 0; k < spans; k++) {
          const a = { ...tops[k]!, z: tops[k]!.z - head * 0.45 }, b = { ...tops[(k + 1) % n]!, z: tops[(k + 1) % n]!.z - head * 0.45 };
          const pts = tautPoints(a, b, STRING.stepM, thread * 1.2, heightAt);
          for (let j = 1; j < pts.length; j++) rods.rod(pts[j - 1]!, pts[j]!, thread);
        }
      }
      heads.instanceMatrix.needsUpdate = shafts.instanceMatrix.needsUpdate = true;
      for (const r of sides) r.end();
    },
    dispose(): void { props.remove(root); },
  };
}
