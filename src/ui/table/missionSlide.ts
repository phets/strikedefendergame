/**
 * The mission slide (a video game's mission chooser; the owner, 2026-12-11): one acetate on the projector over the
 * map in the open case. Each mission's area bounded by a hand-drawn felt-tip border that follows the ground's own lines
 * (the 1985 border, the rivers, the main roads: missionAreas.ts grows the areas), its number circled, its name and its
 * stars written inside; a locked mission's faint and crossed through. The hover's bolder border, the friendly blue
 * hatching of the picked area and the won stars' fill are the projector's (projector.ts), read from this slide's
 * codes.
 *
 * @module
 */
import type { MissionTile } from '../../game/outerModel';
import { areaMiddle, areasOf, isBorder } from './missionAreas';
import { AREAS, SLIDE_PX } from './projector';
import { canvasOf, newSlide, seeded, sheetBody, SHEET_RECT, type SlidePaint } from './slideArt';
import { feltOn } from './feltStroke';

/** The handwriting's face (the mock-up's, approved: Windows' own felt-tip hand), and its fallbacks. */
const HAND = '"Ink Free", "Segoe Print", "Comic Sans MS", cursive';

/** The black felt tip's light let through, and the faint ink of a locked mission's writing. */
const BLACK = 'rgba(2,2,3,1)', FAINT = 'rgba(24,24,30,0.42)';

/** The grid the areas grow over (cells across the map's slide width), and each line's crossing cost by kind (a cell a
 * line runs through costs 1 + this). */
const GRID_W = 380;
const COST = { border: 160, river: 120, main: 90, minor: 36, stream: 30 } as const;

/** A line of the ground (the area's frame, m) with its kind. */
export interface GroundLine { kind: keyof typeof COST; pts: readonly (readonly [number, number])[] }

/** What the slide is painted from: the missions (in order), each one's place on the slide (u, v), the map's corners on
 * the slide (u, v; from, to), the ground's lines on the slide (u v points). */
interface SlideInput {
  missions: readonly MissionTile[];
  sites: readonly (readonly [number, number])[];
  map: { u0: number; v0: number; u1: number; v1: number };
  lines: readonly { kind: GroundLine['kind']; uv: readonly (readonly [number, number])[] }[];
}

/** The slide painted: its picture, each mission's area at a slide point (`areaAt(u, v)`, -1 none) and where its writing
 * (number) stands (u, v). */
export interface MissionSlide { paint: SlidePaint; areaAt(u: number, v: number): number; labels: [number, number][] }

/** The areas' grids by the map and sites they were grown for (the table is built again after every battle). */
const GROWN = new Map<string, { ids: Int16Array; gw: number; gh: number }>();

/** The areas grown over the map's grid from the sites, the lines dear to cross (GROWN keeps them). */
function grow(i: SlideInput): { ids: Int16Array; gw: number; gh: number } {
  const key = JSON.stringify([i.map, i.sites]);
  const kept = GROWN.get(key);
  if (kept) return kept;
  const { u0, v0, u1, v1 } = i.map, gw = GRID_W, gh = Math.max(8, Math.round((gw * (v1 - v0)) / (u1 - u0)));
  const feat = canvasOf(gw, gh), g = feat.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000'; g.fillRect(0, 0, gw, gh);
  g.globalCompositeOperation = 'lighten'; g.lineCap = 'round'; g.lineJoin = 'round';
  const toGrid = ([u, v]: readonly [number, number]) => [((u - u0) / (u1 - u0)) * gw, ((v - v0) / (v1 - v0)) * gh] as const;
  // (Each kind its own byte: the dearest line through a cell sets its cost.)
  const byteOf = (k: GroundLine['kind']) => Math.round((COST[k] / COST.border) * 255);
  for (const l of [...i.lines].sort((a, b) => COST[a.kind] - COST[b.kind])) {
    g.strokeStyle = `rgb(${byteOf(l.kind)},0,0)`; g.lineWidth = l.kind === 'border' ? 2.4 : l.kind === 'river' || l.kind === 'main' ? 1.8 : 1.2;
    g.beginPath();
    l.uv.forEach((p, k) => { const [x, y] = toGrid(p); if (k) g.lineTo(x, y); else g.moveTo(x, y); });
    g.stroke();
  }
  const d = g.getImageData(0, 0, gw, gh).data, cost = new Float32Array(gw * gh);
  for (let c = 0; c < gw * gh; c++) cost[c] = 1 + (d[c * 4]! / 255) * COST.border;
  const ids = areasOf({ w: gw, h: gh, cost }, i.sites.map(s => toGrid(s)));
  const made = { ids, gw, gh };
  GROWN.set(key, made);
  return made;
}

/** A star's outline path, its middle (x, y), its outer radius `r`. */
function starPath(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  for (let a = 0; a < 10; a++) { const rr = a % 2 ? r * 0.42 : r, t = -Math.PI / 2 + (a * Math.PI) / 5; g.lineTo(x + Math.cos(t) * rr, y + Math.sin(t) * rr); }
  g.closePath();
}

/** The mission slide for `i` (see the module's notes). */
/** The map's borders last laid as a felt tip lays them (feltOn: about 0.5 s of the main thread on the 3070), kept for
 * the page with what they were drawn from: the slide is painted anew on each trip back to the table (its writing,
 * its stars, behind the result), its borders only when the map is another (smoke:owner's off-battle frames,
 * 2026-12-12: a 750 ms frame each trip back). One kept, the size of the map's part of the slide. */
let feltKept: { key: string; lines: HTMLCanvasElement } | null = null;

/** What the borders are drawn from, as a key: the areas' grid `ids` (hashed, FNV-1a) and the map's place, cell and
 * tip on the slide (`nums`). */
function feltKeyOf(ids: Int16Array, nums: readonly number[]): string {
  let h = 0x811c9dc5;
  for (let k = 0; k < ids.length; k++) { h ^= ids[k]! & 0xffff; h = Math.imul(h, 0x01000193); }
  return `${ids.length}:${h >>> 0}:${nums.join(',')}`;
}

export function paintMissionSlide(i: SlideInput): MissionSlide {
  const s = newSlide(), R = SHEET_RECT, rnd = seeded(31), n = SLIDE_PX;
  sheetBody(s, R.x, R.y, R.w, R.h, 29);
  const { ids, gw, gh } = grow(i), { u0, v0, u1, v1 } = i.map;
  const px0 = u0 * n, py0 = v0 * n, cw = ((u1 - u0) * n) / gw, ch = ((v1 - v0) * n) / gh;
  const g = s.ink.getContext('2d')!, g2 = s.second.getContext('2d')!;
  // The codes: each slide pixel over the map its area's (mission k: (k + 1) × 16).
  for (let y = Math.max(0, Math.floor(py0)); y < Math.min(n, Math.ceil(py0 + gh * ch)); y++) {
    const j = Math.min(gh - 1, Math.max(0, Math.floor((y - py0) / ch)));
    for (let x = Math.max(0, Math.floor(px0)); x < Math.min(n, Math.ceil(px0 + gw * cw)); x++) {
      const c = Math.min(gw - 1, Math.max(0, Math.floor((x - px0) / cw))), a = ids[j * gw + c]!;
      s.code[y * n + x] = a >= 0 && a < AREAS ? (a + 1) * 16 : 0;
    }
  }
  // The borders: the felt tip run along every cell where two areas meet, and round the map's edge (the hover's bolder
  // ink beside it on the second layer).
  // (Drawn on a layer of their own over the map, its ink then laid as a felt tip's (feltStroke.ts) and multiplied on.)
  // (The map's corners either way round: its v runs up the slide where the light is thrown so.)
  const tip = Math.max(11, cw * 2.4), xs = [px0, px0 + (gw + 1) * cw], ys = [py0, py0 + (gh + 1) * ch];
  const bx = Math.max(0, Math.floor(Math.min(...xs) - tip * 2)), by = Math.max(0, Math.floor(Math.min(...ys) - tip * 2));
  // (The felted borders made before for this same map used again: feltKept.)
  const key = feltKeyOf(ids, [gw, gh, px0, py0, cw, ch, tip]), kept = feltKept?.key === key ? feltKept.lines : null;
  const lines = kept ?? canvasOf(Math.max(1, Math.min(n, Math.ceil(Math.max(...xs) + tip * 2)) - bx), Math.max(1, Math.min(n, Math.ceil(Math.max(...ys) + tip * 2)) - by)), lg = lines.getContext('2d')!;
  if (!kept) { lg.fillStyle = '#fff'; lg.fillRect(0, 0, lines.width, lines.height); lg.globalCompositeOperation = 'multiply'; }
  g2.save(); g2.globalCompositeOperation = 'multiply';
  // (A felt tip's line, some 4 px on the slide whatever the grid's cell.)
  for (let j = 0; j < gh; j++) for (let c = 0; c < gw; c++) {
    const edge = c === 0 || j === 0 || c === gw - 1 || j === gh - 1;
    if (!edge && !isBorder(ids, gw, gh, c, j)) continue;
    const x = px0 + (c + 1) * cw + (rnd() - 0.5) * 0.8, y = py0 + (j + 1) * ch + (rnd() - 0.5) * 0.8;
    // (The pen's pressure: a slow swell along the line.)
    const p = 0.74 + 0.26 * (0.5 + 0.5 * Math.sin(c * 0.071 + j * 0.053) * Math.sin(c * 0.023 - j * 0.031 + 1.3));
    if (!kept) { lg.fillStyle = `rgba(3,3,4,${0.96 * p})`; lg.beginPath(); lg.arc(x - bx, y - by, tip * 0.6, 0, Math.PI * 2); lg.fill(); }
    g2.fillStyle = 'rgba(2,2,3,1)'; g2.beginPath(); g2.arc(x, y, tip * 1.6, 0, Math.PI * 2); g2.fill();
  }
  g2.restore();
  if (!kept) { feltOn(lines, 'white', tip * 1.2); feltKept = { key, lines }; }
  g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(lines, bx, by); g.restore();
  // The writing: each mission's number circled, its name, its stars' outlines; a locked one faint, crossed through.
  const labels: [number, number][] = [];
  const size = n * 0.06;
  i.missions.forEach((t, k) => {
    if (k >= AREAS) return;
    const mid = areaMiddle(ids, gw, k), site = i.sites[k]!;
    const mu = u0 + ((mid.i + 0.5) / gw) * (u1 - u0), mv = v0 + ((mid.j + 0.5) / gh) * (v1 - v0);
    // (In its area's middle, a little toward the mission's place, kept off the map's edge; the whole writing, the
    // circled number to the name's end, kept on the map, a two-word name on two lines when one is too long, and the
    // pen smaller only when even that is.)
    const name = t.name.toUpperCase(), words = name.split(' ');
    const want = site[0] * 0.2 + mu * 0.8, room = (u1 - (u1 - u0) * 0.02 - Math.max(u0 + (u1 - u0) * 0.06, want - (u1 - u0) * 0.05)) * n;
    g.font = `bold ${Math.round(size)}px ${HAND}`;
    const widthOf = (ls: readonly string[]) => Math.max(...ls.map(l => g.measureText(l).width)) * 1.04 + size * 0.82;
    let lines = [name];
    if (widthOf(lines) > room && words.length > 1) { const h = Math.ceil(words.length / 2); lines = [words.slice(0, h).join(' '), words.slice(h).join(' ')]; }
    const pen = size * Math.min(1, room / widthOf(lines)), wide = (widthOf(lines) * pen) / size / n;
    const lu = Math.max(u0 + (pen * 0.75) / n, Math.min(u1 - wide - (u1 - u0) * 0.02, want));
    const lv = Math.min(v1 - (v1 - v0) * 0.14 - (lines.length - 1) * pen / n, Math.max(v0 + (v1 - v0) * 0.1, site[1] * 0.2 + mv * 0.8));
    labels.push([lu, lv]);
    const x = lu * n, y = lv * n, ink = t.isOpen ? BLACK : FAINT;
    g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = g.strokeStyle = ink; g.textBaseline = 'middle'; g.lineCap = 'round';
    g.font = `bold ${Math.round(pen * 1.1)}px ${HAND}`; g.textAlign = 'center';
    g.fillText(`${t.n}`, x, y);
    g.lineWidth = pen * 0.11; g.beginPath(); g.ellipse(x + pen * 0.03, y + pen * 0.04, pen * 0.62, pen * 0.66, 0.2, 0.35, Math.PI * 2 + 0.15); g.stroke();
    g.font = `bold ${Math.round(pen)}px ${HAND}`; g.textAlign = 'left';
    // (Bold felt tip: the letters gone over once more.)
    g.lineWidth = pen * 0.05; g.lineJoin = 'round';
    lines.forEach((l, q) => { const ly = y - pen * 0.06 + q * pen * 0.95; g.fillText(l, x + pen * 0.82, ly); g.strokeText(l, x + pen * 0.82, ly); });
    const sy = y + pen * 0.98 + (lines.length - 1) * pen * 0.95;
    t.stars.forEach((_, q) => {
      const sx = x + pen * 0.95 + q * pen * 0.82;
      g.lineWidth = pen * 0.08; starPath(g, sx, sy, pen * 0.33); g.stroke();
      markStar(s, sx, sy, pen * 0.33, k, q + 1);
    });
    if (!t.isOpen) {
      const len = g.measureText(lines[0]!).width + pen * 1.4;
      g.lineWidth = pen * 0.07; g.beginPath(); g.moveTo(x - pen * 0.6, y + pen * 0.45); g.lineTo(x - pen * 0.6 + len, y - pen * 0.35); g.stroke();
    }
    g.restore();
  });
  const areaAt = (u: number, v: number) => {
    if (u < u0 || v < v0 || u >= u1 || v >= v1) return -1;
    const a = ids[Math.min(gh - 1, Math.floor(((v - v0) / (v1 - v0)) * gh)) * gw + Math.min(gw - 1, Math.floor(((u - u0) / (u1 - u0)) * gw))]!;
    return a < i.missions.length ? a : -1;
  };
  return { paint: s, areaAt, labels };
}

/** Star `slot` (1-3) of area `k` at (x, y), radius `r` px: its inside coded (A) and its fill's ink (B: dense black
 * strokes, shown once won). */
function markStar(s: SlidePaint, x: number, y: number, r: number, k: number, slot: number): void {
  const pad = Math.ceil(r * 1.3), w = pad * 2, c = canvasOf(w, w), g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff'; starPath(g, pad, pad, r * 0.92); g.fill();
  const d = g.getImageData(0, 0, w, w).data, n = SLIDE_PX, code = (k + 1) * 16 + slot;
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const sx = Math.round(x - pad + i), sy = Math.round(y - pad + j);
    if (d[(j * w + i) * 4 + 3]! > 100 && sx >= 0 && sy >= 0 && sx < n && sy < n) s.code[sy * n + sx] = code;
  }
  const b = s.third.getContext('2d')!;
  b.save(); b.globalCompositeOperation = 'multiply'; b.fillStyle = 'rgba(2,2,3,1)'; starPath(b, x, y, r); b.fill(); b.restore();
}
