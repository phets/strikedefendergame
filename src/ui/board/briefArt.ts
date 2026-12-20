/**
 * The mission briefing's map painted (in the strike video game, a 1985 tower defence on a painted sand table; the
 * owner's approved briefing slide of 2026-12-13): its marks (briefMap.ts) laid with the wall sheets' one felt tip into
 * one white canvas, the inks multiplied on, the typed labels laid over them; kept by mission id and laid into the slide
 * with one draw (boardArt.ts drawItem's `map`).
 *
 * - **In slices of the frames** (the spec's 1): a map is one job of many short steps, each a `board-warm` measure (the
 *   ESC sheets' painting ahead, whiteboard.ts warmSoon, AHEAD_MS 2.5 ms a frame): its marks worked out a slice at a time
 *   (briefMap.ts yields), then its felt laid a tile of the canvas and an ink at a time, then its labels.
 * - **Never in a battle:** the table's load paints its chapter's maps whole (src/ui/table/tableBrief.ts preload); they
 *   are kept through the battles and freed when another chapter's map is put in the case (`freeBriefMaps`).
 * - **No new texture, shader or draw:** the map is painted into the slide's own canvas.
 *
 * @module
 */
import { feltOn } from '../table/feltStroke';
import { canvasOf, type Picture } from '../table/canvasKit';
import type { Ink } from './boardLayout';
import { briefMarks, briefStage, MAP_FRAME, type BriefMarks, type BriefDef, type BriefGround, type Mark } from './briefMap';
import { MAP_PAD_MM } from './briefLayout';
import type { Mission } from '../../rules/mission';

/** What a map is painted from: the mission, its briefing's choices, its baked ground. */
export type MapSource = { mission: Mission; def: BriefDef; ground: BriefGround };

/** What the painter is lent by boardArt.ts: its name (the wall's or the sheet picture's: each kept apart), the inks' light let through (RGB 0-255), the pen's tip (px), the slide's
 * texels a millimetre, and typed writing painted as the sheets type it (white, its ink multiplied on; its origin its
 * capitals' middle line at its left end). */
export interface MapKit { name: string; pen: Readonly<Record<Ink, readonly [number, number, number]>>; tip: number; texMm: number; typed(text: string, ink: Ink): { c: Picture; ox: number; oy: number } }

/** A tile of the map's canvas painted at a time, px (smaller where the felt must find the strokes' way itself, which
 * costs more than a hatch's given way), and how far past it its strokes are drawn (their felt then finds no edge at the
 * tile's own). */
const TILE = { px: 104, found: 64, over: 22 } as const;
/** The most of a step's time a job's slices take, ms (whiteboard.ts AHEAD_MS is the frame's whole share). */
const SLICE_MS = 1.6;

/** What the last call of a map's job did (its `board-warm` measure's detail: the marks, the plan, a tile's felt, a
 * label). */
let phase = '';
/** What the last call of a map's job did. */
export const briefJobPhase = (): string => phase;

/** The canvases a tile's felt is laid in, by size (made once: a canvas a tile added to the collections in the steps). */
const tileCanvases: Record<number, HTMLCanvasElement> = {};

/** The maps' sources by mission id (tableBrief.ts registers them), and the maps painted or being painted. */
const sources = new Map<string, MapSource>();
const maps = new Map<string, { canvas: Picture | null; job: (() => boolean) | null }>();

/** Mission `id`'s map's source, for its jobs and its draw. */
export function registerBriefMap(id: string, src: MapSource): void { sources.set(id, src); }

/** Mission `id`'s map's source, as registered (the briefings' worker is sent it), or undefined. */
export const briefMapSource = (id: string): MapSource | undefined => sources.get(id);

/** Every map kept freed (another chapter's map put in the case). */
export function freeBriefMaps(): void { maps.clear(); }

/** The maps painted, by mission id and kit (`<id> <kit>`), with their pictures (the briefings' worker hands them to the
 * page: briefWorker.ts). */
export const paintedMaps = (): [string, Picture][] => [...maps].flatMap(([key, m]) => (m.canvas ? [[key, m.canvas] as [string, Picture]] : []));

/** Maps painted elsewhere (the briefings' worker: the very same maps) kept, where the page has not painted its own;
 * a job the page had begun on one is dropped for it. */
export function keepMaps(list: readonly (readonly [string, Picture])[]): void {
  for (const [key, canvas] of list) if (!maps.get(key)?.canvas) maps.set(key, { canvas, job: null });
}

/** The map's canvas size, px, at `texMm` texels a millimetre (its frame and the pad round it). */
const sizeOf = (texMm: number) => ({ w: Math.ceil((MAP_FRAME.x1 - MAP_FRAME.x0 + 2 * MAP_PAD_MM) * texMm), h: Math.ceil((MAP_FRAME.y1 - MAP_FRAME.y0 + 2 * MAP_PAD_MM) * texMm) });

/** The job that paints mission `id`'s map with `kit`, a slice a call: true while it has more to do (none: painted, or
 * no source). One job a map, shared by every caller. */
export function briefMapJob(id: string, kit: MapKit): (() => boolean) | null {
  const key = `${id} ${kit.name}`, had = maps.get(key);
  if (had?.canvas) return null;
  if (had?.job) return had.job;
  const src = sources.get(id);
  if (!src) return null;
  const { w, h } = sizeOf(kit.texMm), x0 = MAP_FRAME.x0 - MAP_PAD_MM, y0 = MAP_FRAME.y0 - MAP_PAD_MM;
  const px = (p: readonly [number, number]): [number, number] => [(p[0] - x0) * kit.texMm, (p[1] - y0) * kit.texMm];
  let marks: BriefMarks | null = null, canvas: HTMLCanvasElement | null = null, lastSlice = 0;
  const gen = briefMarks(src);
  const tasks: (() => void)[] = [];
  /** The felt's tiles: each ink's strokes by the way they run (a hatch's given, the rest found) and the tile. */
  const plan = (m: BriefMarks) => {
    const groups = new Map<string, Mark[]>();
    for (const mk of m.marks) { const key = `${mk.ink} ${mk.angle ?? ''}`; const g = groups.get(key); if (g) g.push(mk); else groups.set(key, [mk]); }
    for (const [key, list] of groups) {
      const [ink, angle] = key.split(' ') as [Ink, string], px1 = angle === '' ? TILE.found : TILE.px, nx = Math.ceil(w / px1), ny = Math.ceil(h / px1);
      const tiles = new Map<number, Mark[]>();
      for (const mk of list) {
        let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
        for (const p of mk.pts) { const q = px(p); a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); }
        for (let j = Math.max(0, Math.floor((b - TILE.over) / px1)); j <= Math.min(ny - 1, Math.floor((d + TILE.over) / px1)); j++)
          for (let i = Math.max(0, Math.floor((a - TILE.over) / px1)); i <= Math.min(nx - 1, Math.floor((c + TILE.over) / px1)); i++) {
            const t = tiles.get(j * nx + i); if (t) t.push(mk); else tiles.set(j * nx + i, [mk]);
          }
      }
      for (const [t, list2] of tiles) tasks.push(() => paintTile(t % nx, Math.floor(t / nx), px1, ink, angle === '' ? undefined : Number(angle), list2));
    }
    for (const l of m.labels) tasks.push(() => { const p = kit.typed(l.text, l.ink), [x, y] = px([l.x, l.y - 4.2 / 2]), g = canvas!.getContext('2d')!; g.globalCompositeOperation = 'multiply'; g.drawImage(p.c, Math.round(x - p.ox), Math.round(y - p.oy)); g.globalCompositeOperation = 'source-over'; });
  };
  /** One tile's strokes of one ink drawn, their felt laid, multiplied onto the map. */
  const paintTile = (i: number, j: number, px1: number, ink: Ink, angle: number | undefined, list: readonly Mark[]) => {
    const ox = i * px1 - TILE.over, oy = j * px1 - TILE.over, size = px1 + 2 * TILE.over, c = (tileCanvases[size] ??= canvasOf(size, size)), g = c.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, size, size);
    g.strokeStyle = `rgb(${kit.pen[ink].join(',')})`; g.lineWidth = kit.tip; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    for (const mk of list) mk.pts.forEach((p, k) => { const q = px(p); if (k) g.lineTo(q[0] - ox, q[1] - oy); else g.moveTo(q[0] - ox, q[1] - oy); });
    g.stroke();
    feltOn(c, 'white', kit.tip, angle, ox, oy);
    const m = canvas!.getContext('2d')!;
    m.globalCompositeOperation = 'multiply';
    m.drawImage(c, TILE.over, TILE.over, px1, px1, ox + TILE.over, oy + TILE.over, px1, px1);
    m.globalCompositeOperation = 'source-over';
  };
  const job = () => {
    const from = performance.now();
    phase = '';
    if (!marks) {
      // (Another slice only when the last one says it fits in the step's share.)
      do { const at = performance.now(), r = gen.next(); lastSlice = performance.now() - at; if (r.done) { marks = r.value; break; } } while (performance.now() - from + lastSlice < SLICE_MS);
      phase = `marks:${briefStage()}`;
      return true;
    }
    if (!canvas) {
      canvas = canvasOf(w, h);
      const g = canvas.getContext('2d')!;
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      plan(marks);
      phase = 'plan';
      return true;
    }
    phase = tasks.length > marks.labels.length ? 'felt' : 'label';
    tasks.shift()?.();
    if (tasks.length) return true;
    maps.set(key, { canvas, job: null });
    return false;
  };
  maps.set(key, { canvas: null, job });
  return job;
}

/** Mission `id`'s map painted (its whole job at once, if not painted ahead: the pictures' and the tests'), or null. */
export function briefMapCanvas(id: string, kit: MapKit): Picture | null {
  const job = briefMapJob(id, kit);
  if (job) while (job()) { /* (the whole job) */ }
  return maps.get(`${id} ${kit.name}`)?.canvas ?? null;
}
