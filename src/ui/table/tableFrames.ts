/**
 * The chapter screen's frames (a video game's map room of sand tables, tableScreen.ts): each frame's work in its
 * order (the camera, the start lamp and the build's sweep, every chapter's table, the world laid in, the room, the
 * tree's focus, the draw, the hit areas), the loop that runs them while the screen draws, the graphics panel and stats
 * overlay at the table (tableGraphics.ts), and the checks' measures of them.
 *
 * @module
 */
import { gpuIdle } from '../../render/core/rendererInternals';
import { isStarting, startProgress, whenGameReady } from '../../game/startup';
import { createTableGraphics } from './tableGraphics';
import type { StartLamp } from './tableScene';
import type { TableParts } from './tableState';

/** The frames over the screen's parts `p`, the page's `canvas`; `timing`: the GPU's own time read too (`?timing`). */
export function createTableFrames(p: TableParts, canvas: HTMLCanvasElement, timing: boolean) {
  const { st, camera, hook } = p;
  let startMs = performance.now();
  // (Held at its start while the page is starting, behind the loading screen (src/game/startup.ts): the camera, the
  // dossiers and the title wait, and the room's opening plays from its start once the game is ready.)
  if (isStarting()) void whenGameReady().then(() => { startMs = performance.now(); });
  /** The screen's time now, s (held by the checks, and at 0 while the page is starting). */
  const clock = () => st.heldS ?? (isStarting() ? 0 : (performance.now() - startMs) / 1000);
  const lampNow = (): StartLamp => st.kept ? 'blink' : st.picked && st.controls.isReady(st.picked) && p.world.isLaidIn() ? 'lit' : 'dark';
  /** The start lamp and the build's sweep: the world's build shown once Start is pressed, the varnish swept across the
   * table as far as it has got (held through the dive), the kept press's blink quickening, its lamp a step brighter
   * near the end; the checks told. */
  const showBuild = () => {
    hook.lamp = lampNow(); hook.view = st.view;
    // (For the checks: whether a world is laid into the table, or the place has none to lay.)
    hook.laid = p.world.laidState();
    const ready = p.world.readiness();
    st.sweep?.set(st.kept || st.busy ? ready : 0, st.nowS);
    // (For the checks: how far toward the dive, and how far the sweep shows it (-1: no sweep on this relief).)
    Object.assign(hook, { toward: ready, swept: st.sweep?.shown() ?? -1, loading: startProgress() });
    st.scene?.lamp(hook.lamp, ready);
  };
  const frame = async () => {
    const room = st.room, pipeline = p.rd.pipeline;
    if (!room || !pipeline) return;
    st.nowS = clock();
    p.rig.place();
    showBuild();
    // (Every chapter's table moves as the one in focus does: its tanks, its turning models.)
    p.seats.update();
    // The world laid in faded in over the bake, or out as the camera leaves its table (then handed back).
    p.world.fade();
    room.update(st.nowS);
    p.tree.focus();
    p.world.ask();
    p.world.follow();
    p.world.render(() => p.rd.asTable(() => pipeline.render()));
    p.hitLayer.place(camera, st.busy || st.trip, st.view);
    p.rig.arriveIfDone();
  };
  /** Each frame's time from the last drawn one, ms (the pictures' measure: the page's own pace, nothing waited for). */
  const paceMs: number[] = [];
  let lastFrameMs = 0;
  // The graphics panel (G) and the stats overlay at the table (tableGraphics.ts): the picture's size put in at once;
  // the shadows and the occlusion, built with the room, kept for its next build; every setting handed to the battle's
  // view built behind the table.
  const gfx = createTableGraphics({
    canvas,
    apply: r => { if (p.rd.resizeTo(r)) fit(); },
    world: r => st.controls.graphics?.(r),
    paceMs: () => { const last = paceMs.slice(-30); return last.length ? last.reduce((a, b) => a + b, 0) / last.length : 0; },
    counts: () => ({ draws: p.rd.renderer.info.render.drawCalls, triangles: p.rd.renderer.info.render.triangles }),
  });
  const loop = () => {
    if (!st.isDrawing) return;
    const n = performance.now();
    if (lastFrameMs) { paceMs.push(n - lastFrameMs); if (paceMs.length > 4000) paceMs.shift(); }
    lastFrameMs = n;
    gfx.begin();
    void frame().then(() => { gfx.end(); requestAnimationFrame(loop); });
  };
  /** The canvas and the camera fitted to the window, while the screen draws. */
  const fit = () => { if (st.isDrawing) p.rd.fit(camera); };
  addEventListener('resize', fit);
  /** `n` frames drawn one after another, each one's GPU work waited for: their mean and worst time, ms, and the GPU's own
   * mean (`?timing`; null without). */
  const measure = async (n: number) => {
    let cpu = 0, worst = 0, gpuMs = 0, gpuN = 0;
    for (let k = 0; k < n; k++) {
      // (Not over the battle once the table has handed over.)
      if (!st.isDrawing) break;
      const a = performance.now();
      await frame();
      // (The GPU waited for: the frame's work done before its time is taken.)
      await gpuIdle(p.rd.renderer);
      const ms = performance.now() - a;
      cpu += ms; worst = Math.max(worst, ms);
      const g = timing ? await p.rd.renderer.resolveTimestampsAsync('render') : 0;
      if (typeof g === 'number' && g > 0) { gpuMs += g; gpuN++; }
    }
    return { cpuMs: cpu / n, worstMs: worst, gpuMs: gpuN ? gpuMs / gpuN : null };
  };
  return {
    clock, frame, measure,
    /** The frames' paces since the last call (the list emptied). */
    paces: () => paceMs.splice(0),
    /** The graphics panel put away (the battle's own from the dive on: src/game/app.ts). */
    panelOff: () => gfx.off(),
    /** Draws again from its first frame: the renderer set for the table, the screen shown, the frames running; the far
     * tables built behind it. */
    async draw() {
      p.rd.choose(gfx.on());
      p.rd.take(); fit();
      p.root.style.display = '';
      st.isDrawing = true;
      await frame();
      requestAnimationFrame(loop);
    },
  };
}
