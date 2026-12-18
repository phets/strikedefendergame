/**
 * The chapter screen's frames (a video game's case chooser, tableScreen.ts): each frame's work in its order (the
 * opening, the camera, the build's sweep, the picks on the slide, the case's table, the world laid in, the draw,
 * the hit areas), the loop that runs them while the screen draws, the ESC menu and stats
 * overlay at the table (tableGraphics.ts), and the checks' measures of them.
 *
 * @module
 */
import { createTableUpgrades } from './tableUpgrades';
import { createTableUnits } from './tableUnits';
import { mountBoard } from '../board/boardPanels';
import { gpuIdle, nextNodeFrame } from '../../render/core/rendererInternals';
import { startProgress } from '../../game/startup';
import { createTableGraphics } from './tableGraphics';
import { WORLD_FADE } from './tableUniforms';
import { chapterNameOf, modelAt, type TableParts } from './tableState';
import { isOpsRoom, opsShot } from '../room/opsRoom';
import { compOf, stateOf, type RoomState } from '../room/roomComps';
import { TABLE } from './tableScene';

/** How far the table's camera tilts up as it rises to the screen on the wall behind the table (the opening's, the map's
 * menu's), rad. */
const TABLE_RISE = 0.5;

/** A screen with its projector off (the operations room's middle one before it is made). */
const DARK_SCREEN = { on: 0, rgb: [0, 0, 0] as [number, number, number] } as const;

/** The camera's eased move between the composition variants' shots (roomComps.ts), s. */
const STATE_MOVE_S = 0.9;

/** The table loop's pacing: how many frames it may have sent that the GPU has not yet finished. */
const PACE = { ahead: 2 } as const;

/** The frames over the screen's parts `p`, the page's `canvas`; `timing`: the GPU's own time read too (`?timing`). */
export function createTableFrames(p: TableParts, canvas: HTMLCanvasElement, timing: boolean) {
  const { st, camera, hook } = p;
  // (The operations room's middle screen: none until the room's first frame, then the briefings' and the menu's sheets.)
  if (isOpsRoom()) p.sheet = null;
  /** When the screen's clock started: its first frame drawn (the opening's start). */
  let startMs = NaN;
  /** The screen's time now, s (held by the checks; 0 until the first frame). */
  const clock = () => st.heldS ?? (Number.isNaN(startMs) ? 0 : (performance.now() - startMs) / 1000);
  // (A mission's world asked about only once it was told to the outer loop: each of the controls' questions builds the
  // world it asks about, and asked at the opening's first frames the world was built while the logo slid in.)
  const isTold = () => !!st.picked && st.told === st.picked;
  const lampNow = () => (st.kept ? 'blink' : isTold() && st.controls.isReady(st.picked!) && p.world.isLaidIn() ? 'lit' : 'dark') as 'blink' | 'lit' | 'dark';
  /** The build's sweep: the world's build shown once a start is kept, the varnish swept across the map as far as it has
   * got (held through the dive); the checks told (the start's progress among them). */
  const showBuild = () => {
    hook.lamp = lampNow(); hook.view = st.view;
    const ready = isTold() ? p.world.readiness() : 0;
    // (For the checks: whether a world is laid into the table, or the place has none to lay.)
    hook.laid = p.world.laidState();
    st.sweep?.set(st.kept || st.busy ? ready : 0, st.nowS);
    // (For the checks: how far toward the dive, and how far the sweep shows it (-1: no sweep on this relief).)
    Object.assign(hook, { toward: ready, swept: st.sweep?.shown() ?? -1, loading: startProgress() });
  };
  /** How many warm-ups of the room run now: while any does, no frame is drawn (the screen keeps its last picture: the
   * warm-up hides all but a batch of the room's meshes, and a frame drawn between its batches showed the room half
   * empty). Only on the opening's still title frame, or behind a shut case. */
  let warming = 0;
  /** The lid's swing's places the table is first drawn at, off the screen, while the opening stands still (frame), and
   * how many are done. */
  const SWING_PRIMES = [0.35, 0.6, 0.8, 1] as const;
  let primedSwing = 0;
  /** Whether a target left bound before the table's frame was said (once a page). */
  let warnedLeft = false;
  /** The front-end state the camera frames (the composition variants, `&comp=`: roomComps.ts); the mission's whenever
   * the table is not the view (the opening, the dive and the way back stand at the mission's shot). */
  let framed: RoomState = 'mission';
  const isComp = compOf() !== null;
  /** The camera eased to the shot of the state the menu's sheet calls for, once it changes. */
  const frameState = () => {
    if (!isComp || !st.room) return;
    if (st.view !== 'table' || st.busy) { framed = 'mission'; return; }
    const want = stateOf(gfx.sheet());
    if (want === framed) return;
    framed = want;
    p.rig.moveTo(opsShot(st.room.layout, TABLE.top, want), STATE_MOVE_S);
  };
  const frame = async () => {
    const room = st.room, pipeline = p.rd.pipeline;
    if (!room || !pipeline || warming > 0) return;
    st.nowS = clock();
    // The opening's state shown (its camera too), then the camera placed.
    const wall = wallOf(), sheet = sheetOf();
    p.opening.step();
    wall?.tick(); sheet?.tick();
    // (The operations room's light from its projectors' state: each screen's, the table's lamp as the opening has it.)
    if (room.ops && wall) { const on = p.opening.lamps.table; room.tableLamp(on); room.ops.lights.set(wall.light, sheet?.light ?? DARK_SCREEN, on); }
    frameState();
    p.rig.place();
    // (The screen on the wall behind the table: the camera tilted up toward it as far as it has risen.)
    const rise = wall?.lift ?? 0;
    if (rise > 0) { camera.rotateX(rise * TABLE_RISE); camera.updateMatrixWorld(); }
    showBuild();
    p.input.showPicks();
    p.brief.step();
    p.table.update();
    // The world laid in faded in over the bake from the lid's first move (the map faces away from the camera then;
    // held back until the lid lay open, the map swung up as the bake's coarse picture), or out as the camera leaves.
    p.world.fade();
    if (st.view === 'opening' && (hook.opening?.lid ?? 0) <= 0) WORLD_FADE.value = 0;
    if (isTold()) p.world.ask();
    // (While the opening stands still with the world laid in (the loaded hold before the slide goes off): the table
    // drawn once each, off the screen, as the lid's swing will show it (the map, the foam and the world in it): their
    // first draw after the world was laid in took a 33-44 ms frame as the lid began to open. Through the table's own
    // chain (three keys what it builds for an object to the passes drawn before it), a node frame of its own.)
    if (st.view === 'table') primedSwing = 0;
    // (All in the one still frame: spread over frames, the last ones ran into the slide's going off when the world was
    // laid in just before it.)
    if (st.view === 'opening' && hook.opening?.still === true && primedSwing < SWING_PRIMES.length && p.world.isLaidIn()) {
      // (From the chooser's camera: what the swing shows is in view.)
      const pos = camera.position.clone(), turn = camera.quaternion.clone(), fov = camera.fov, shot = p.opening.chooserShot();
      camera.position.copy(shot.pos); camera.lookAt(shot.look); camera.fov = shot.fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      for (const swing of SWING_PRIMES.slice(primedSwing)) {
        room.zarges.lid(swing); p.world.follow();
        p.world.render(() => p.rd.asTable(() => p.rd.drawLastFrame()));
        nextNodeFrame(p.rd.renderer);
      }
      primedSwing = SWING_PRIMES.length; room.zarges.lid(0);
      camera.position.copy(pos); camera.quaternion.copy(turn); camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    }
    p.world.follow();
    // (The table's frame is the screen's: a target someone left bound between frames (a bake's, a warm-up's, over a wait)
    // took it, the canvas left blank (the 5080's chapter screen, 2026-12-11). Put back, and said once with its size.)
    const left = p.rd.renderer.getRenderTarget();
    if (left) {
      if (!warnedLeft) { warnedLeft = true; console.warn(`table: a ${left.width}×${left.height} render target ${left.texture.name || '(unnamed)'} was left bound before the table's frame; drawn to the screen`); }
      p.rd.renderer.setRenderTarget(null);
    }
    p.world.render(() => p.rd.asTable(() => pipeline.render()));
    p.hitLayer.place(camera, st.busy || st.view !== 'table');
    p.rig.arriveIfDone();
  };
  /** Each frame's time from the last drawn one, ms (the pictures' measure: the page's own pace, nothing waited for). */
  const paceMs: number[] = [];
  let lastFrameMs = 0;
  // The ESC menu and the stats overlay at the table (tableGraphics.ts): a graphics setting's picture size put in at once;
  // the shadows and the occlusion, built with the room, kept for its next build; every setting handed to the battle's
  // view built behind the table.
  // (The ESC list's UPGRADES: the HOG's upgrade sheet, tableUpgrades.ts.)
  const upgrades = createTableUpgrades(p);
  // (The ops room's UNITS: the roster's sheet on the middle screen, bought from with the tray's own buy, tableUnits.ts.)
  const units = isOpsRoom() ? createTableUnits({ model: () => modelAt(st), buy: id => p.input.buy(id) }) : null;
  const gfx = createTableGraphics({
    canvas,
    apply: r => { if (p.rd.resizeTo(r)) fit(); },
    world: r => st.controls.graphics?.(r),
    paceMs: () => { const last = paceMs.slice(-30); return last.length ? last.reduce((a, b) => a + b, 0) / last.length : 0; },
    counts: () => ({ draws: p.rd.renderer.info.render.drawCalls, triangles: p.rd.renderer.info.render.triangles }),
    board: () => wallOf(),
    sheet: () => sheetOf(),
    // (The ESC menu in the room: only on the open case with nothing under way; its CHAPTERS the opening's map menu.)
    menu: {
      canOpen: () => st.isDrawing && st.view === 'table' && !st.busy && !p.opening.isSwitching(),
      isBusy: () => p.opening.isSwitching(),
      head: () => { const c = st.chapters[st.at]; return { left: `POINT ALPHA${c ? ` - ${chapterNameOf(c).toUpperCase()}` : ''}`, right: `CHAPTER ${st.at + 1}` }; },
      chapters: p.opening.chapters,
      ...(upgrades ? { upgrades } : {}),
      ...(units ? { units } : {}),
      ...(st.controls.sound ? { sound: st.controls.sound } : {}),
      reset: () => st.controls.reset?.(),
    },
  });
  /** The screen on the wall behind the table (src/ui/board), made with the room's first frame, kept till the table goes
   * (taken away with its panel: `panelOff`); its presses' layer over the screen's own while it is up. */
  let wallScope: AbortController | null = null;
  // (In the operations room it is the left pull-down screen, standing in the room: src/ui/room/roomScreens.ts.)
  const wallOf = () => {
    if (!p.wall && st.room) {
      wallScope = new AbortController();
      const left = st.room.ops?.screens.left;
      p.wall = mountBoard({ scene: st.room.scene, camera }, document.body, wallScope.signal, left ? { world: left, withYear: true, forResult: false } : { attach: true, fill: true, withYear: true, forResult: false });
    }
    return p.wall;
  };
  /** The operations room's middle screen (src/ui/room/roomScreens.ts), made with the room's first frame as the wall's. */
  let sheetScope: AbortController | null = null;
  const sheetOf = () => {
    const middle = st.room?.ops?.screens.middle;
    if (!p.sheet && st.room && middle) {
      sheetScope = new AbortController();
      p.sheet = mountBoard({ scene: st.room.scene, camera }, document.body, sheetScope.signal, { world: middle, forResult: false });
    }
    return p.sheet ?? null;
  };
  const wallOff = () => {
    wallScope?.abort(); wallScope = null; p.wall = null;
    sheetScope?.abort(); sheetScope = null; if (p.sheet) p.sheet = null;
  };
  /** The GPU's finish of each frame still running on it, oldest first (the loop's pacing, PACE). */
  const onGpu: Promise<void>[] = [];
  const loop = () => {
    if (!st.isDrawing) return;
    const n = performance.now();
    if (lastFrameMs) { paceMs.push(n - lastFrameMs); if (paceMs.length > 4000) paceMs.shift(); }
    lastFrameMs = n;
    gfx.begin();
    void frame().then(async () => {
      gfx.end();
      // (Never more than PACE.ahead frames sent ahead of the GPU: the dive's frames cost the 3070 more than a frame's time,
      // and unpaced it ran up to 0.8 s behind at the display's rate (1.5 s uncapped), which the battle's first frames
      // then waited out: notes/first-frame, 2026-12-12.)
      onGpu.push(gpuIdle(p.rd.renderer));
      while (onGpu.length > PACE.ahead) await onGpu.shift();
      requestAnimationFrame(loop);
    });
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
    /** `work` (a warm-up of the room) run with the frames held on their last picture until it settles. */
    async holdDuring<T>(work: () => Promise<T>): Promise<T> {
      warming++;
      try { return await work(); } finally { warming--; }
    },
    /** The frames' paces since the last call (the list emptied). */
    paces: () => paceMs.splice(0),
    /** The graphics panel put away (the battle's own from the dive on: src/game/app.ts). */
    panelOff: () => { gfx.off(); wallOff(); },
    /** The graphics panel put away; the screen on the wall kept if it is rolled up with nothing on it (the dive: START
     * rolls it up first; it is freed with the table at the hand-over, `panelOff`), else taken away too. (Taken away at
     * the dive's start, it was made again at the dive's next frame in the same rolled-up state: a 32 ms task 0.77 s
     * after START, notes/first-frame, 2026-12-14.) */
    // (The operations room's screens stand in the room: kept, as they are, through the dive.)
    menuOff: () => { gfx.off(); if (p.wall && !st.room?.ops && (p.wall.kind || p.wall.lift > 0)) wallOff(); },
    /** Draws again from its first frame: the renderer set for the table, the screen shown, the frames running; the far
     * tables built behind it. */
    async draw(primes: readonly (readonly [number, number, boolean])[] = []) {
      p.rd.choose(gfx.on());
      p.rd.take(); fit();
      p.root.style.display = '';
      // (The opening's later beats drawn once each first, behind the olive screen, on the opening's held clock: the
      // case's first frame on the screen, dropped and open, cost 117 ms in its drop when it came there first; its
      // pipelines warmed off the screen were not enough.)
      for (const [t, share, isDone] of primes) { p.opening.hold(t, share, isDone); await frame(); }
      if (primes.length) { p.opening.hold(null); await gpuIdle(p.rd.renderer); }
      if (Number.isNaN(startMs)) startMs = performance.now();
      st.isDrawing = true;
      await frame();
      requestAnimationFrame(loop);
    },
  };
}
