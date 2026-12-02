/**
 * The 1985 bridge laid straight (a video game's area data; the lead's decision of 2026-12-02 for BRIDGE): the bake
 * draws the 1985 road over the Trave along today's Herrentunnel (openArea.ts bridge1985), which curves 35 to 80 m south-east
 * of where the 1964 Herrenbrücke stood, straight between its abutments. This step lays that road on the bridge's
 * axis, so the road the columns drive, their routes, the bridge's span (the mission's `bridges`) and the drawn bridge
 * agree: run after package.ts on an area whose config names `bridge1985.straight`.
 *
 * Each carriageway over the river (a chain of bridge roads within `reach` m of the axis, end to end) keeps its two
 * outer ends, which join the approaches; everything between lies on a line parallel to the axis: on the axis itself
 * for a carriageway whose ends are on it, else a deck's half width (`deck`) to the side its ends lie. The nodes it
 * moves move in the network's node list too, so the graph stays joined. Pure arithmetic, the same every run.
 *
 *   npx vite-node tools/bake/straighten1985.ts <area>
 *
 * @module
 */
import { readFileSync, writeFileSync } from 'node:fs';

/** The config's straightening: the bridge's axis (its two abutments' ends, m), how near it a bridge road must lie to be
 * one of its carriageways, m, and a deck's half width, m. */
export interface Straight { axis: [[number, number], [number, number]]; reach: number; deck: number }
/** A network road as the package writes it (only what this step reads and writes). */
interface Road { id: string; bridge?: boolean; from: number; to: number; pts: [number, number][] }

/** Roads `roads` and node places `nodes` with the carriageways over `st.axis` laid straight; the ids of the roads
 * moved. */
export function straighten(roads: Road[], nodes: [number, number][], st: Straight): string[] {
  const [a, b] = st.axis, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
  const sOf = (p: [number, number]) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uy, offOf = (p: [number, number]) => (p[0] - a[0]) * -uy + (p[1] - a[1]) * ux;
  const at = (s: number, off: number): [number, number] => [Math.round((a[0] + ux * s - uy * off) * 10) / 10, Math.round((a[1] + uy * s + ux * off) * 10) / 10];
  const near = (p: [number, number]) => { const s = sOf(p); return s >= -st.reach && s <= L + st.reach && Math.abs(offOf(p)) <= st.reach; };
  const over = roads.filter(r => r.bridge && r.pts.every(near));
  // (Carriageways: the bridge roads joined end to end.)
  const chains: Road[][] = [];
  for (const r of over) {
    const c = chains.find(q => q.some(o => o.from === r.from || o.from === r.to || o.to === r.from || o.to === r.to));
    if (c) c.push(r); else chains.push([r]);
  }
  const moved: string[] = [];
  for (const c of chains) {
    const ids = c.flatMap(r => [r.from, r.to]), outer = ids.filter(n => ids.filter(m => m === n).length === 1);
    const ends = outer.map(n => nodes[n]!), mean = ends.reduce((s, p) => s + offOf(p), 0) / Math.max(1, ends.length);
    const off = Math.abs(mean) < 1 ? 0 : Math.sign(mean) * st.deck;
    for (const r of c) {
      r.pts = r.pts.map((p, k) => ((k === 0 && outer.includes(r.from)) || (k === r.pts.length - 1 && outer.includes(r.to)) ? p : at(sOf(p), off)));
      for (const [k, n] of [[0, r.from], [r.pts.length - 1, r.to]] as const) if (!outer.includes(n)) nodes[n] = r.pts[k]!;
      moved.push(r.id);
    }
  }
  return moved;
}

// (Run by the baker, its area the first argument (vite-node passes it so); never under the tests, which import straighten.)
if (!process.env.VITEST) {
  const area = process.argv[2];
  if (!area) throw new Error('straighten1985: npx vite-node tools/bake/straighten1985.ts <area>');
  const cfg = JSON.parse(readFileSync(`tools/bake/areas/${area}.json`, 'utf8')) as { bridge1985?: { straight?: Straight } };
  const st = cfg.bridge1985?.straight;
  if (!st) throw new Error(`straighten1985: ${area} names no bridge1985.straight`);
  const path = `areas/${area}/network.json`, net = JSON.parse(readFileSync(path, 'utf8')) as { version: string; nodes: [number, number][]; roads: Road[] };
  const moved = straighten(net.roads, net.nodes, st);
  writeFileSync(path, JSON.stringify(net));
  console.log(`straighten1985: ${area}, ${moved.join(', ') || 'nothing'} laid on the axis`);
}
