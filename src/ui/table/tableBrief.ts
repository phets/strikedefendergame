/**
 * The mission briefing on the wall at the case chooser (in the strike video game, a 1985 tower defence on a painted sand
 * table; the owner's approved briefing slide of 2026-12-13, "Approve, build it"; the art director's spec
 * art-direction/briefing-upgrades/SPEC.md):
 *
 * - **A press on a mission's area** (or its digit) hatches it, as before, and pulls the wall's screen down with that
 *   mission's briefing (src/ui/board/briefLayout.ts); with the screen down already, the slide changes (whiteboard.ts
 *   `change`).
 * - **START** rolls the screen up and starts the mission (tableInput.ts `start`: the dive, or the press kept until the
 *   world is laid in). **BACK** rolls it up; the area stays hatched. Enter is START; Escape and Backspace are BACK; the
 *   arrows move the keys' choice (START first). START is the only way into a briefed mission from the table.
 * - **Painted with the table's load** (the owner, 2026-12-15: the first briefing of a page waited 3-4 s): every briefed
 *   mission of the chapter in the case (`briefedOf`) has its slide's marks and map painted while its world is laid
 *   into the map, behind the title frame (tableScreen.ts load: the case opens once they are in), in slices of
 *   PRELOAD_SLICE_MS; kept through the battles (some 6.7 MB a map, 27 MB for Geisa's four) and freed only when another
 *   chapter's map is put in the case (tableScreen.ts reload). Never painted in a battle.
 *
 * @module
 */
import { bindKeys } from '../keymap';
import { briefModelOf, briefSlide } from '../board/briefLayout';
import { freeBriefMaps, registerBriefMap } from '../board/briefArt';
import type { BriefDef, BriefGround } from '../board/briefMap';
import type { BoardInput } from '../board/whiteboard';
import { focusAfter } from '../board/boardKeys';
import briefs from '../board/briefs.json';
import briefMaps from '../board/briefMaps.json';
import { modelAt, openMission, type TableParts } from './tableState';
import { isStarting } from '../../game/startup';
import { glassDust, HOVER_PEN, newBoardSlide, paintSheetSlide, SHEET, warmSteps } from '../board/boardArt';
import { A4, PEN_MM, uOfMm, vOfMm, type Slide } from '../board/boardLayout';
import { compareOffThread, paintBriefsOffThread } from '../board/briefOffThread';

/** Each briefed mission's briefing and baked ground (briefs.json, briefMaps.json). */
const DEFS = (briefs as unknown as { missions: Record<string, BriefDef> }).missions;
const GROUNDS = (briefMaps as unknown as { missions: Record<string, BriefGround> }).missions;

/** Whether mission `id` has a briefing (its choices and its baked ground). */
export const hasBrief = (id: string): boolean => !!DEFS[id] && !!GROUNDS[id];

/** The missions whose briefings the table's load paints: chapter `chapter`'s briefed ones, in its order (the table's
 * missions only, not every area's). */
export const briefedOf = (chapter: { readonly missions: readonly string[] }): string[] => chapter.missions.filter(hasBrief);

/** The longest the table's load paints the briefings before the page draws a frame, ms (the title frame's 1985 fill
 * keeps moving; the world's build and lay-in take their own slices in between). */
const PRELOAD_SLICE_MS = 50;

/** A briefing's usual paint, ms of work (its map's felt and its words: Geisa's four took some 3.5 s together on the
 * RTX 5080, 2026-12-16): the preload's share while one is under way. */
const BRIEF_USUAL_MS = 900;

/**
 * THE FALLBACK (the coordinator, 2026-12-13): a mission with no briefing keeps the old way in, a second press on its
 * hatched area starts it. Only Geisa's four have briefings for now (the owner: "concentrate on polishing geisa"); DAM
 * (harz-2) has none on purpose while its fate is decided. Remove this, and its two callers (tableInput.ts pressOf,
 * tableTrips.ts riseOut), once every mission has a briefing.
 */
export const startsOnSecondPress = (id: string): boolean => !hasBrief(id);

/** The board's panel the briefing is (the checks' hook: the presses' layer is `.brief.open` while it is up). */
const KIND = 'brief';

/** The briefing over the screen's parts `p`. */
export function createTableBrief(p: TableParts) {
  const { st } = p;
  /** The screen the briefing comes down on: the wall's (in the operations room its one pull-down screen). */
  const screenOf = () => p.wall;
  /** The mission whose briefing is up (or coming), its keys' choice, a START waiting for the screen to roll up, and
   * whether the open missions' briefings were pushed to be painted ahead (once each time the case is opened). */
  let shown: string | null = null, focus = 'start', starting: string | null = null, warmed = false;
  /** The preload's progress (null: not begun): the slides painted of how many, the work done on the one under way, ms,
   * and when the workers were sent them all (null: painted here). */
  let preloaded: { done: number; of: number; inMs: number; sent: number | null } | null = null;
  /** The briefing's slide of mission `id` now (its tile's stars and record), its map's source registered. */
  const slideOf = (id: string) => {
    const m = st.missions[id], tile = modelAt(st).missions.find(t => t.id === id);
    if (!m || !tile || !hasBrief(id)) return null;
    registerBriefMap(id, { mission: m, def: DEFS[id]!, ground: GROUNDS[id]! });
    return briefSlide(briefModelOf(m, DEFS[id]!, tile));
  };
  const input: BoardInput = { press: id => act(id), drag: () => {}, release: () => {}, hover: id => { if (id) focus = id; } };
  /** What START and BACK do. */
  const act = (id: string) => {
    const wall = screenOf();
    if (!wall || wall.kind !== KIND || !shown) return;
    if (id === 'start') { starting = shown; shown = null; wall.hide(KIND); }
    else if (id === 'back') { shown = null; wall.hide(KIND); }
  };
  /** Mission `id`'s briefing on the wall: the screen pulled down with it, or its slide changed in. */
  const show = (id: string) => {
    const wall = screenOf(), slide = wall && !st.busy && st.view === 'table' && openMission(st, id) ? slideOf(id) : null;
    if (!wall || !slide || id === shown || starting) return;
    focus = 'start';
    if (wall.kind === KIND && shown) wall.change(slide, input, 1, focus); else wall.show(KIND, slide, input, focus);
    shown = id;
  };
  /** The keys while the briefing is up: Enter START (the choice in focus), Escape and Backspace BACK, the arrows move
   * the choice; a digit is the table's (another mission's briefing). */
  bindKeys('brief', {
    down(e) {
      const wall = screenOf();
      if (!wall || wall.kind !== KIND || !shown || e.altKey || e.ctrlKey || e.metaKey) return false;
      const controls = ['start', 'back'], moved = focusAfter(e.code, controls.indexOf(focus), controls.length);
      if (e.code === 'Escape' || e.code === 'Backspace') { e.preventDefault(); if (wall.isLive) act('back'); return true; }
      if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) { e.preventDefault(); if (wall.isLive) act(focus); return true; }
      if (moved !== null) { e.preventDefault(); if (wall.isLive) { focus = controls[moved]!; wall.hover(focus); } return true; }
      return false;
    },
  });
  // The pictures' hook (read-only): a briefing's sheet on the board's light, and whether one is up.
  (window as { __brief?: unknown }).__brief = {
    picture: (id: string) => { const sl = slideOf(id); return sl ? sheetPicture(sl).toDataURL('image/png') : null; },
    shown: () => shown, isLive: () => screenOf()?.kind === KIND && !!screenOf()?.isLive, warming: () => !!screenOf()?.isWarming,
    // (The briefings' worker against the page's own painting: tools/briefWorkerCheck.mjs, on a page with ?briefWorker=off.)
    compareWorker: () => { const ch = st.chapters[st.at]; return compareOffThread(ch ? briefedOf(ch).flatMap(id => { const s = slideOf(id); return s ? [s] : []; }) : []); },
  };
  return {
    show,
    /** Whether a briefing is up (or coming). */
    isUp: () => !!shown && screenOf()?.kind === KIND,
    /** Each frame: a START waiting starts once the screen is rolled up (the dive takes the camera down from the table,
     * not from the wall); the open missions' briefings pushed to be painted ahead once the case is open and idle (the
     * world laid in). A press before that paints its own briefing first, the screen waiting on its bare light. */
    step() {
      const wall = screenOf();
      if (starting && (!wall || wall.lift <= 0)) { const id = starting; starting = null; p.input.start(id); }
      // (Only once the picked mission's world is laid into the table: its build's own work and collections, behind the
      // table, landed on the briefings' steps and made them 18-41 ms.)
      if (!warmed && wall && st.view === 'table' && !st.busy && st.isDrawing && st.scene && !wall.kind && !isStarting() && p.world.isLaidIn()) {
        warmed = true;
        const open = modelAt(st).missions.filter(t => t.isOpen && hasBrief(t.id)).map(t => t.id);
        const order = st.hatched && open.includes(st.hatched) ? [st.hatched, ...open.filter(id => id !== st.hatched)] : open;
        const slides = order.flatMap(id => { const s = slideOf(id); return s ? [s] : []; });
        // (In the background: a slide coming on waits for its own marks only, whiteboard.ts.)
        if (slides.length) wall.warmSoon(slides, false, true);
      }
    },
    /** The briefings of the chapter in the case painted whole (their maps and their words), PRELOAD_SLICE_MS at a time
     * with the page's frames between: the table's load (tableScreen.ts load) waits for it. */
    async preload() {
      const chapter = st.chapters[st.at];
      const slides = chapter ? briefedOf(chapter).flatMap(id => { const s = slideOf(id); return s ? [s] : []; }) : [];
      preloaded = { done: 0, of: slides.length, inMs: 0, sent: performance.now() };
      // (In workers first (briefOffThread.ts): the same marks, off the page's thread; else here, as before.)
      if (await paintBriefsOffThread(slides)) { preloaded.done = slides.length; return; }
      preloaded.sent = null;
      for (const slide of slides) {
        const steps = warmSteps([slide]);
        for (let k = 0; k < steps.length;) {
          const from = performance.now();
          while (k < steps.length && performance.now() - from < PRELOAD_SLICE_MS) if (steps[k]!() !== true) k++;
          preloaded.inMs += performance.now() - from;
          await new Promise(r => setTimeout(r, 0));
        }
        preloaded.done++; preloaded.inMs = 0;
      }
    },
    /** How far the briefings' preload has got, 0 to 1: the slides painted, and the one under way by its work's usual
     * time (BRIEF_USUAL_MS, held short of its whole); 1 once all are in (none to paint: 1). */
    preloadShare(): number {
      if (!preloaded) return 0;
      if (preloaded.done >= preloaded.of) return 1;
      // (In the workers: all under way at once, by the time since they were sent.)
      if (preloaded.sent !== null) return Math.min(0.9, (performance.now() - preloaded.sent) / (BRIEF_USUAL_MS * preloaded.of));
      return (preloaded.done + Math.min(0.9, preloaded.inMs / BRIEF_USUAL_MS)) / preloaded.of;
    },
    /** The briefing let go (the dive); its maps kept for the way back. */
    reset() { shown = null; starting = null; warmed = false; },
    /** Every map kept freed (another chapter's map put in the case). */
    free() { freeBriefMaps(); preloaded = null; },
  };
}

/** The sheet picture's size, px, and its pixels a millimetre of the A4 (the approved mock-up's: brief-final6.png). */
const SHEET_PX = { w: 1600, h: 1130, mm: 4.6 } as const;
/** The board's light as the sheet picture lays it (whiteboard.ts LIGHT: the cut corners, the gentle falloff, the
 * table lamp's colour; its brightness in the middle as the mock-up's), and the dust's gain: its own (the board deepens it
 * 3 times, whiteboard.ts DUST_GAIN, because the picture's tone map flattens it again; this picture has none). */
const PICTURE_LIGHT = { cut: 0.14, fall: 0.12, soft: 0.012, tint: [1, 0.965, 0.918], room: 0.1, top: 0.93, dustGain: 1 } as const;

/** Briefing slide `slide` as the wall shows it, for the shots (the spec's 5b: `<id>-sheet.png`): the A4 at 4.6 px a
 * millimetre in the middle of the projector's light (its cut corners, its falloff, the glass's dust), the sheet's body
 * and cut edge, its ink multiplied on, START underlined as the keys' choice is (HOVER_PEN). */
function sheetPicture(slide: Slide): HTMLCanvasElement {
  const P = SHEET_PX, L = PICTURE_LIGHT, out = Object.assign(document.createElement('canvas'), { width: P.w, height: P.h }), g = out.getContext('2d')!;
  const aw = A4.wMm * P.mm, ah = A4.hMm * P.mm, ax = (P.w - aw) / 2, ay = (P.h - ah) / 2, hx = aw / 2 / A4.halfU, hy = (hx * 3) / 4;
  // The light's pool.
  const img = g.createImageData(P.w, P.h), d = img.data, smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) {
    const lu = (x - P.w / 2) / hx, lv = (y - P.h / 2) / hy, ax2 = Math.abs(lu), ay2 = Math.abs(lv), edge = Math.max(ax2, ay2, (ax2 + ay2) / (2 - L.cut));
    const inside = 1 - smooth(1 - L.soft, 1, edge), fall = 1 - L.fall * smooth(0, 1.15, Math.hypot(lu, lv * 0.92)) ** 1.3;
    const film = x >= ax && x < ax + aw && y >= ay && y < ay + ah ? SHEET.body : 1, k = (y * P.w + x) * 4;
    for (let c = 0; c < 3; c++) d[k + c] = Math.round(255 * film * (L.top * L.tint[c]! * fall * inside + L.room * (1 - inside)));
    d[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // The sheet's cut edge, a faint line.
  g.globalCompositeOperation = 'multiply';
  g.strokeStyle = `rgb(${Math.round(255 * (1 - (1 - SHEET.edge) * 0.5))},${Math.round(255 * (1 - (1 - SHEET.edge) * 0.5))},${Math.round(255 * (1 - (1 - SHEET.edge) * 0.5))})`; g.lineWidth = 1;
  g.strokeRect(ax + 0.5, ay + 0.5, aw - 1, ah - 1);
  // The slide's ink, its A4 laid on the sheet.
  const sl = newBoardSlide(), boxes = paintSheetSlide(sl, slide).boxes, u0 = uOfMm(0), u1 = uOfMm(A4.wMm), v0 = vOfMm(0), v1 = vOfMm(A4.hMm);
  g.drawImage(sl, u0 * sl.width, v0 * sl.height, (u1 - u0) * sl.width, (v1 - v0) * sl.height, ax, ay, aw, ah);
  // START underlined as the keys' choice: the hover's light pass of the one pen.
  const b = boxes.get('start');
  if (b?.under !== undefined) {
    const x = (u: number) => ax + ((u - u0) / (u1 - u0)) * aw, y = ay + ((b.under - v0) / (v1 - v0)) * ah, c = HOVER_PEN.rgb.map(v => Math.round(255 * (1 - HOVER_PEN.density * (1 - v))));
    g.strokeStyle = `rgb(${c.join(',')})`; g.lineWidth = PEN_MM * P.mm; g.lineCap = 'butt';
    g.beginPath(); g.moveTo(x(b.u0), y); g.lineTo(x(b.u1), y); g.stroke();
  }
  // The glass's dust over the light's pool, deepened as the board lays it.
  const dust = glassDust(), dg = dust.getContext('2d')!, di = dg.getImageData(0, 0, dust.width, dust.height);
  for (let k = 0; k < di.data.length; k += 4) for (let c = 0; c < 3; c++) di.data[k + c] = Math.round(255 * Math.max(0, 1 - (1 - di.data[k + c]! / 255) * L.dustGain));
  dg.putImageData(di, 0, 0);
  g.drawImage(dust, P.w / 2 - hx, P.h / 2 - hy, 2 * hx, 2 * hy);
  g.globalCompositeOperation = 'source-over';
  return out;
}
