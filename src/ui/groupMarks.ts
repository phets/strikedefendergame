/**
 * The enemy's groups drawn in the 3D world (a video game; the lead, 2026-12-02: the group's band, its cover hatch and
 * dashed edges out of the page's SVG, src/ui/threat.ts groupSvg, into the world's marks, src/render/marks): what
 * groupSvg drew over the picture where the view has the world's marks, the same shapes in the same look.
 *
 * - **The band** on the ground along the group's road from its last vehicle to its first: a faint fill, its two edges
 *   and a round end at its head and at its tail; at least GROUP.bandM m to each side, or GROUP.bandPx px where that is
 *   wider.
 * - **Under forest**, while the weapon in hand picks one vehicle (a call there is refused: src/rules/cover.ts): that
 *   stretch hatched gray and its edges dashed; its ends always solid (the owner's c2 in gray, 2026-12-02).
 * - **The diamond** over the group's middle on a dashed drop line, its count inside; not while a call is drawn (the
 *   columns' ghosts carry the count then: src/ui/columnMarks.ts).
 *
 * All of it is drawn whole (Ink.whole: over the trees it drives under) and kept through the pause's drain (Ink.keep), as the
 * page's SVG was.
 *
 * @module
 */
import type { Ink, MarkLayer, Pt } from '../render/marks/markLayer';
import { appearedShare, type MarkStyle } from './marks';
import type { EnemyGroup } from './threat';
import type { XY } from '../rules/pattern';

/** What the marks need of the view. */
interface GroupContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
}

/** A group's diamond over it (a fixed size on the screen: its half-width and its height over its band, px), and the
 * band's least half-width on the screen, px, and on the ground, m (groupSvg's GROUP). */
const GROUP = { half: 20, lift: 14, bandPx: 10, bandM: 14 } as const;
/** A band's stretch under forest (groupSvg's COVER): its edges' dashes (px on, off), its hatch's ink, strength,
 * spacing, line width (px) and slant (degrees). */
const COVER = { dash: [8, 6] as const, hatch: '185,185,180', alpha: 0.8, spacing: 8, width: 2.4, slant: 35 } as const;
/** The diamond's fill (a dark red), its edge's width, the drop line's width and dashes, the count's size (px). */
const DIAMOND = { fill: '46,0,0', fillAlpha: 0.72, edge: 2.8, drop: 1.6, dropDash: [5, 4] as const, count: 23 } as const;

/** Each group's marks for this frame added to `layer`, in style `m`: `picks` whether the weapon in hand picks one
 * vehicle (its forest stretches drawn as cover), `isDrawing` whether a call is being drawn (no diamond then). */
export function mountGroupMarks(layer: MarkLayer, c: GroupContext, groups: readonly EnemyGroup[], m: MarkStyle, picks: boolean, isDrawing: boolean, now: number = performance.now()): void {
  if (!m.enemy.group) return;
  for (const g of groups) groupMark(layer, c, g, m, picks, isDrawing, now);
}

/** One group's band and diamond. */
function groupMark(layer: MarkLayer, c: GroupContext, g: EnemyGroup, m: MarkStyle, picks: boolean, isDrawing: boolean, now: number): void {
  const e = m.enemy, mid = { x: g.at.x, y: g.at.y, z: c.heightAt(g.at.x, g.at.y) + 1 }, q = c.project(mid);
  if (!q.isVisible || g.path.length < 2) return;
  const a = appearedShare(m, `group ${g.id}`, now), mpp = c.metresPerPx(mid), half = Math.max(GROUP.bandM, GROUP.bandPx * mpp);
  const { left, right, edge } = bandOf(g.path, half), n = left.length;
  const glow = m.glow > 0 ? 1 : 0, line: Ink = { rgb: e.rgb, alpha: e.bandAlpha * a, width: e.bandWidth, casing: m.casing, under: e.bandUnder, glow, whole: true, keep: true };
  const isHid = (k: number) => picks && !!g.covered?.[k] && !!g.covered[k + 1];
  // The fill under all of it: the strip between the edges, then the two round ends.
  layer.ground.fill([...stripOf(left, right, 0, n - 1), ...fanOf(edge.slice(n - 1, n + 4)), ...fanOf([...edge.slice(2 * n + 2), edge[0]!])], { rgb: e.rgb, alpha: e.bandFill * a, whole: true, keep: true });
  // Its edges by runs of road points all open or all under forest: under forest hatched, its edges dashed.
  for (let i = 0; i < n - 1;) {
    let j = i + 1;
    while (j < n - 1 && isHid(j) === isHid(i)) j++;
    const hid = isHid(i), pen = hid ? { ...line, dash: COVER.dash } : line;
    if (hid) layer.ground.fill(stripOf(left, right, i, j), { rgb: COVER.hatch, alpha: COVER.alpha * a, hatch: { spacing: COVER.spacing, width: COVER.width, slant: COVER.slant }, whole: true, keep: true });
    layer.ground.polyline(left.slice(i, j + 1), pen);
    layer.ground.polyline(right.slice(i, j + 1), pen);
    i = j;
  }
  // Its two round ends, always solid.
  layer.ground.polyline(edge.slice(n - 1, n + 4), line);
  layer.ground.polyline([...edge.slice(2 * n + 2), edge[0]!], line);
  if (!isDrawing) diamond(layer, q, half / mpp, String(g.count), m, a);
}

/** The diamond over the band at `q` (the group's middle on the screen; `over` its band's half-width there, px) with
 * `count` inside, dropping onto its line as it appears (`a`, 0 to 1). */
function diamond(layer: MarkLayer, q: Pt, over: number, count: string, m: MarkStyle, a: number): void {
  const e = m.enemy, h = GROUP.half, x = q.x, y = q.y - over - GROUP.lift - 10 * (1 - a), glow = m.glow > 0 ? 1 : 0;
  const pts = [{ x, y: y - 2 * h }, { x: x + h, y: y - h }, { x, y }, { x: x - h, y: y - h }];
  layer.screen.polyline([q, { x, y }], { rgb: e.rgb, alpha: a, width: DIAMOND.drop, dash: DIAMOND.dropDash, casing: m.casing, under: m.casingAlpha, glow, keep: true });
  layer.screen.polygon(pts, { rgb: DIAMOND.fill, alpha: DIAMOND.fillAlpha * a, keep: true });
  layer.screen.polyline([...pts, pts[0]!], { rgb: e.rgb, alpha: a, width: DIAMOND.edge, casing: m.casing, under: m.casingAlpha, glow, keep: true });
  layer.screen.text({ x, y: y - h }, count, { face: 'digits', px: DIAMOND.count, align: 'centre', ink: { rgb: e.core, alpha: a, casing: 1.5, under: 0.8 * a, keep: true } });
}

/** A band `half` m to each side of `path`: its left and right edges (one point each per road point) and its whole
 * outline (left, the head's round end, right back, the tail's), as groupSvg's. */
export function bandOf(path: readonly XY[], half: number): { left: Pt[]; right: Pt[]; edge: Pt[] } {
  const last = path.length - 1, quarter = Math.PI / 2;
  const way = (k: number) => { const p = path[Math.max(0, k - 1)]!, n = path[Math.min(last, k + 1)]!, len = Math.hypot(n.x - p.x, n.y - p.y) || 1; return { x: (n.x - p.x) / len, y: (n.y - p.y) / len }; };
  const out = (k: number, turn: number) => { const d = way(k), p = path[k]!, cos = Math.cos(turn), sin = Math.sin(turn); return { x: p.x + (d.x * cos + d.y * sin) * half, y: p.y + (d.y * cos - d.x * sin) * half }; };
  const left = path.map((_, k) => out(k, quarter)), right = path.map((_, k) => out(k, -quarter));
  const edge = [...left, out(last, quarter / 2), out(last, 0), out(last, -quarter / 2), ...[...right].reverse(), out(0, -1.5 * quarter), out(0, 2 * quarter), out(0, 1.5 * quarter)];
  return { left, right, edge };
}

/** The triangles of the strip between `left` and `right` from point `i` to point `j`. */
function stripOf(left: readonly Pt[], right: readonly Pt[], i: number, j: number): Pt[] {
  const t: Pt[] = [];
  for (let k = i; k < j; k++) t.push(left[k]!, right[k]!, right[k + 1]!, left[k]!, right[k + 1]!, left[k + 1]!);
  return t;
}

/** The triangles of the convex fan through `pts` (a round end: its first and last points the band's corners). */
function fanOf(pts: readonly Pt[]): Pt[] {
  const t: Pt[] = [];
  for (let k = 2; k < pts.length; k++) t.push(pts[0]!, pts[k - 1]!, pts[k]!);
  return t;
}
