/**
 * The chapter screen as a map room of sand tables (a video game; the owner's pick of 2026-11-27 and his wish for one
 * room of every chapter's table): the room (room.ts) with the chapter in play's full table (tableScene.ts) on its
 * seat, drawn on the page's one renderer (src/game/gpu.ts) under the look's own grade (src/render/look/grade.ts), with
 * its camera and its controls. One page from the table to the battle and back, and between chapters (the one-page
 * plan, src/game/stage.ts): nothing here loads a page.
 *
 * - **At a table.** The camera opens over the whole table and drifts; a press on a flag picks its mission and eases the
 *   camera to it (the mission plate shows its stars); Escape, or a press beside everything, goes back over the table.
 *   Each pick, and the suggested mission once at a table's opening, is told to the outer loop (`controls.pick`), which
 *   builds its world.
 * - **The start.** The start key's lamp says whether the picked mission's world is ready: dark while it is built, lit
 *   once it is. The start key, a second press on the picked flag, Enter or Space, or a mission's number key starts it:
 *   at once when its world is ready; else the press is kept (the lamp blinks) and the start follows the moment it is,
 *   never a wait half-way. The camera dives into the model and ends at the battle's opening camera
 *   (src/game/opening.ts), the heights easing from the model's raise to the real ground's over the last part (agreed
 *   with Rendering); its last frame drawn into a render target, the hand-over goes to the battle in memory.
 * - **The room.** Escape over a table pulls back to the room: every chapter's table in a row. A press on a table, or
 *   its number key, goes to it: an open chapter's becomes the full table (its flags, plates and depot built on it, the
 *   one acceptable wait, seen in the room); a locked one's is looked at under its sheet.
 * - **After the battle** (`open`): the camera starts where the battle's ended and pulls out to the mission's flag; a
 *   chapter the result opened is unlocked in the room (the camera pulled back and pushed in on it: the lamp, the
 *   sheet, the paint, the board); then `next`, when given, starts (Retry, Next: the lead's ruling).
 * - A press on a desk model buys its offer (when the funds allow).
 * - The upgrade tree (treeStand.ts): a press on a unit's stand grows its tree out of its model (again: drops it; an
 *   unowned unit's tree all locked with its price at the foot, and a second press buys it),
 *   the rest of the table blurred (treeFocus.ts); a press on a lens (or the refit cap) picks it, a second press on it
 *   buys it (when the funds allow); any other press, or Escape, drops the tree.
 *
 * The presses land on plain buttons laid over the picture at each thing's place, moved every frame (the sound's
 * `data-sound`, the checks' `data-smoke` hooks on them). No sentence, nothing scrolls.
 *
 * Quality follows the battle's ladder (src/render/look/quality.ts): the rung an integrated chip starts at, or `?rung=`;
 * its resolution scale and its shadows. `window.__table` is the pictures' and the measures' hook (tableHook.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { tableKeys } from './tableKeys';
import { bindKeys } from '../keymap';
import type { Gpu } from '../../game/gpu';
import type { ChapterModel } from '../../game/outerModel';
import type { Handover, TableControls, TableOpening, TableScreen } from '../../game/stage';
import { ktx2Loader } from '../../render/look/ktx2';
import { boundInSlices } from '../../render/look/warmUp';
import { tableGraphics } from './tableGraphics';
import type { Balance } from '../../rules/spec';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import { EXAGGERATION } from './relief';
import { buildRoom } from './room';
import { loadTableKit } from './tableArt';
import type { StartLamp } from './tableScene';
import { createTableTree } from './tableTree';
import { BATTLE_FOV, focusOf, NEAR, onTable, overview, ROOM_S, roomShot, seatShot } from './tableShots';
import { createSeats } from './tableSeats';
import { freeScene } from './sceneMemory';
import { gpuIdle } from '../../render/look/rendererInternals';
import { LAMP, TABLE_BLUR } from './tableUniforms';
import { createWorldLayer } from './worldLayer';
import { installTableHook, tripsOf } from './tableHook';
import { createCameraRig } from './cameraRig';
import { createHitLayer } from './hitLayer';
import { DIVE_S, diveStep, diveStepOf, riseStep, WOODS_FINAL } from './tableDive';
import { createTableState, modelAt, nextOf, openMission } from './tableState';
import { createTableRenderer } from './tableRenderer';

/** The hit areas' sizes round each thing's middle, m: a flag's pennant, an offer's model, the start key, a table in
 * the room, a lens or the refit cap on a unit's upgrade tree. */
const HIT_M = { flag: 0.12, offer: 0.15, start: 0.17, table: 1.5, lens: 0.12 } as const;

/** The map room in `host`, drawn on the page's `gpu`: `chapters` in the order of play (their missions, the table `b`
 * they are laid over), each one's model in `models`, chapter `focus` the one at its table; `controls` what its picks
 * and presses call. */
export async function tableScreen(host: HTMLElement, chapters: readonly Chapter[], missions: Readonly<Record<string, Mission>>, b: Balance, models: Readonly<Record<string, ChapterModel>>, focus: string, controls: TableControls, gpu: Gpu): Promise<TableScreen> {
  const hook = installTableHook();
  const startedAt = performance.now(), { renderer, canvas } = gpu;
  const root = host.appendChild(Object.assign(document.createElement('div'), { className: 'table-screen' }));
  // (Over the page's canvas, see-through: the picture is the canvas's; only the hit areas are this screen's. Its own
  // layer, so the page's canvas, added to the page whenever it is made, never covers the presses.)
  root.style.cssText = 'position:fixed;inset:0;overflow:hidden;z-index:1';
  if (!canvas.style.position) canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  const query = new URLSearchParams(location.search), timing = query.has('timing');
  // The settings the player chose in the graphics panel (graphicsSettings.ts, kept in this browser), or the checks' ?rung.
  const rd = createTableRenderer(gpu, query);
  hook.rung = rd.heldAt ?? 0;
  rd.take();
  ktx2Loader(renderer);
  await loadTableKit();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, NEAR.least, 60);

  // The hit areas over the picture: the full table's (made again with each table built), the room's tables'.
  const hitLayer = createHitLayer(root), hitOver = hitLayer.add;

  // The state (tableState.ts): every chapter's model, the seats, the chapter at its table, the view, the missions picked.
  const st = createTableState(chapters, missions, b, models, focus, controls);
  // The world built behind the table and laid into it (worldLayer.ts).
  const world = createWorldLayer({ renderer, camera, controls, chapters, missions, scene: () => st.s, picked: () => st.picked, chain: () => ({ pipeline: rd.pipeline, worldPass: rd.worldPass }) });
  const tableHits = () => {
    hitLayer.dropTable();
    const s = st.s;
    if (!s) return;
    for (const [id, f] of s.flags) hitOver(f.hit, HIT_M.flag, { mission: id, sound: 'tile' });
    for (const [id] of s.shelf) hitOver(s.shelf.get(id)!.hit, HIT_M.offer, { offer: id, sound: 'buy' });
    hitOver(s.start.hit, HIT_M.start, { smoke: 'start', sound: 'tile' });
    for (const h of s.tree?.hits ?? []) hitOver(h.at, HIT_M.lens, { ...h.data, sound: 'tile' });
    s.treeUp(null, null);
    show(modelAt(st));
  };
  // The camera: from one view to the next, eased; a slow drift once there (cameraRig.ts).
  const rig = createCameraRig(camera, overview(camera.aspect, 0), () => st.now), { moveTo, jumpTo } = rig;
  const place = () => rig.place(st.busy, st.view === 'table');
  // The seats' tables, each built when its chapter is turned to, and their unlocking (tableSeats.ts).
  const seats = createSeats(st, { renderer, camera, moveTo, onBuilt: tableHits });
  /** The seat the camera waits at for its table to be made, -1 none. */
  let awaited = -1;
  const build = async () => {
    const room = st.room = await buildRoom(st.seats, missions, b, renderer.shadowMap.enabled, ktx2Loader(renderer));
    room.status(seats.statusLines());
    rd.buildChain({ room, camera, worldHolder: world.holder, worldCam: world.cam, isWorldDue: world.isDue });
    hitLayer.clear();
    room.hits.forEach((h, k) => hitOver(h, HIT_M.table, { chapter: `${k}`, sound: 'tile' }, true));
    await seats.buildAll();
    await boundInSlices([room.scene, room.haze]);
  };
  const resize = () => { if (st.isDrawing) rd.fit(camera); };
  addEventListener('resize', resize);

  // The upgrade tree's presses and focus (tableTree.ts); its state is the table's own (tableScene.ts treeState).
  const tree = createTableTree({
    scene: () => st.s, hitLayer, camera, controls, chapterId: () => chapters[st.at]!.id, show: next => show(next), isBusy: () => st.busy, hook,
  });

  // What the presses do.
  const tell = () => {
    const picked = st.picked;
    if (!picked || picked === st.told) return;
    // (A mission on another place than the world laid in (Lübeck's BRIDGE, on its own patch): that world handed back at
    // once, before the outer loop frees it for the new place's (outerLoop.ts worldFor). Left laid in, the table drew the
    // freed world, washed out over the bay with a seam at its edge, and lit the lamp for a world not the mission's.)
    world.dropIfElsewhere(picked);
    st.told = picked;
    controls.pick(picked);
  };
  const tableView = () => overview(camera.aspect, st.room?.x(st.at) ?? 0);
  const pick = (id: string | null) => {
    const s = st.s;
    if (!s) return;
    const t = id ? openMission(st, id) : undefined;
    st.picked = t?.id ?? st.picked;
    st.focused = t?.id ?? null;
    if (st.kept && st.kept !== st.picked) st.kept = null;
    s.show(modelAt(st), st.picked, st.now);
    tell();
    st.view = 'table';
    moveTo(t ? focusOf(s, t.id) : tableView());
  };
  /** Back over the table (from a mission), or out to the room (from over the table). */
  const back = () => {
    st.kept = null;
    if (st.view === 'table' && st.focused) { st.focused = null; moveTo(tableView()); return; }
    if (st.view === 'table' || st.view === 'seat') {
      st.view = 'room'; st.focused = null; awaited = -1;
      if (st.room) moveTo(roomShot(st.room, st.seats.length, camera.aspect), ROOM_S);
      // (The room shows every seat: the tables not made yet made now, one after another, their lumps till then.)
      void seats.ensureAll();
    }
  };
  /** Goes to seat `k`'s table from the room: an open chapter's becomes the full table; a locked one's is looked at. */
  const toSeat = (k: number) => {
    const q = st.seats[k], room = st.room;
    if (!room || !q || st.busy) return;
    if (q.state !== 'open') { st.view = 'seat'; awaited = -1; moveTo(seatShot(room, k), ROOM_S); void seats.ensure(k); return; }
    // (Its table not made yet: the camera goes to its seat (its lump) at once, and on to the table once it is made, if
    // the player is still there.)
    if (!seats.tableAt(k)) {
      st.view = 'seat'; awaited = k;
      moveTo(seatShot(room, k), ROOM_S);
      void seats.ensure(k).then(() => { if (awaited === k && st.view === 'seat') { awaited = -1; toSeat(k); } });
      return;
    }
    st.view = 'table'; st.focused = null;
    const isNew = k !== st.at;
    if (isNew) {
      // (Its table stands there already, laid out as in focus, its next mission picked: only the camera moves, the
      // shadow lamp handed over on the way, a world laid into the table left faded out first.)
      world.leave();
      st.at = k; st.kept = null;
      st.s = seats.tableAt(k) ?? st.s; st.sweep = seats.paintAt(k);
      st.sweep?.clear();
      st.picked = nextOf(st, k);
      st.s?.show(modelAt(st), st.picked, st.now);
      tell();
      room.focus(k, st.now);
      tableHits();
    }
    moveTo(overview(camera.aspect, room.x(k)), ROOM_S);
  };
  /** Dives into mission `id`'s model: the hand-over once the camera is at the battle's opening camera, its last frame
   * drawn into a render target. */
  const dive = (id: string) => new Promise<Handover | null>(done => {
    // (The dive's frames the table's alone: the rest of the warm-up stopped, the battle's rung as it was.)
    world.stopMore();
    const s = st.s, f = s?.flags.get(id), t = openMission(st, id);
    if (!s || !f?.camera || !t || st.busy) { done(null); return; }
    const scene = s;
    st.busy = true; st.picked = id; st.kept = null;
    // (The battle's own panel from here: src/game/app.ts.)
    gfx.off();
    scene.show(modelAt(st), id, st.now);
    // (The heights easing to the real ground's, the flags fading; the landing: the lamp's light giving way to the
    // world's own sun, the table's tilt-shift closing to the battle's: tableDive.ts.)
    moveTo(onTable(scene, f.camera, 1), DIVE_S, u => {
      diveStep(u, diving);
      scene.flatten(diving.exaggeration, diving.flags);
      if (u >= WOODS_FINAL) world.woodsDue();
      LAMP.value = diving.lamp;
      TABLE_BLUR.value = diving.blurPx;
    }, () => {
      place();
      done({ mission: id, camera: { ...f.camera!, at: { ...f.camera!.at } }, fov: BATTLE_FOV, lastFrame: rd.drawLastFrame() });
    });
  });
  /** The dive's or the way back's step now (tableDive.ts), written into each frame. */
  const diving = diveStepOf();
  /** Hands the table over to the battle: its frames stopped, its presses hidden. */
  const leave = () => { gfx.off(); st.isDrawing = false; root.style.display = 'none'; world.hide(); };
  const play = async (id: string) => {
    const h = await dive(id);
    if (!h) return;
    st.played = id;
    leave();
    controls.play(id, h);
  };
  /** Starts mission `id`: at once when its world is ready and laid into the table; else its press kept (the lamp
   * blinks) until it is (the one-file build laid it in some 40 s after the table showed, and a Start before dived
   * through the old relief). */
  const start = (id: string) => {
    const t = openMission(st, id);
    if (!st.s || st.busy || !t || st.view !== 'table') return;
    if (st.picked !== id) pick(id);
    if (controls.isReady(id) && world.isLaidIn()) { void play(id); return; }
    st.kept = id;
    controls.whenReady(id).then(world.laidIn).then(() => { if (st.kept === id && st.isDrawing && !st.busy) void play(id); }, () => { if (st.kept === id) st.kept = null; });
  };
  root.addEventListener('click', e => {
    const hit = (e.target as Element).closest<HTMLElement>('[data-mission],[data-offer],[data-smoke="start"],[data-chapter],[data-lens]');
    if (st.busy) return;
    if (hit?.dataset.lens) { tree.pressLens(hit); return; }
    if (hit?.dataset.offer) { tree.pressStand(hit.dataset.offer); return; }
    // (With a tree up, any other press only drops it.)
    if (tree.at()) { tree.up(null); return; }
    if (!hit) { if (st.view === 'table') { st.focused = null; st.kept = null; moveTo(tableView()); } else if (st.view === 'seat') back(); return; }
    if (hit.dataset.chapter) toSeat(Number(hit.dataset.chapter));
    else if (hit.dataset.mission) { if (hit.dataset.mission === st.focused) start(st.focused); else pick(hit.dataset.mission); }
    else if (st.picked) start(st.picked);
  });
  bindKeys('table', tableKeys({
    isLive: () => st.isDrawing && !st.busy, view: () => st.view, hasTree: () => !!tree.at(), dropTree: () => tree.up(null), back,
    seatCount: () => st.seats.length, toSeat, picked: () => st.picked, missions: () => modelAt(st).missions, start,
  }));
  const show = (next: ChapterModel) => {
    st.all = { ...st.all, [next.id]: next };
    seats.showAll();
    st.room?.status(seats.statusLines());
    tree.sounds();
  };

  // The frames.
  const t0 = performance.now();
  const lampNow = (): StartLamp => st.kept ? 'blink' : st.picked && controls.isReady(st.picked) && world.isLaidIn() ? 'lit' : 'dark';
  const frame = async () => {
    const room = st.room, pipeline = rd.pipeline;
    if (!room || !pipeline) return;
    st.now = st.held ?? (performance.now() - t0) / 1000;
    place();
    hook.lamp = lampNow(); hook.view = st.view;
    // (For the checks: whether a world is laid into the table, or the place has none to lay.)
    hook.laid = world.laidState();
    // The world's build shown once Start is pressed: the varnish swept across the table as far as it has got (held
    // through the dive), the kept press's blink quickening, its lamp a step brighter near the end.
    const ready = world.readiness();
    st.sweep?.set(st.kept || st.busy ? ready : 0, st.now);
    // (For the checks: how far toward the dive, and how far the sweep shows it (-1: no sweep on this relief).)
    Object.assign(hook, { toward: ready, swept: st.sweep?.shown() ?? -1 });
    st.s?.lamp(hook.lamp, ready);
    seats.update();
    // The world laid in faded in over the bake, or out as the camera leaves its table (then handed back).
    world.fade();
    room.update(st.now);
    tree.focus();
    world.ask();
    world.follow();
    world.render(() => rd.asTable(() => pipeline.render()));
    hitLayer.place(camera, st.busy, st.view);
    rig.arriveIfDone();
  };
  /** Each frame's time from the last drawn one, ms (the pictures' measure: the page's own pace, nothing waited for). */
  const paces: number[] = [];
  let lastAt = 0;
  // The graphics panel (G) and the stats overlay at the table (tableGraphics.ts): the picture's size put in at once;
  // the shadows and the occlusion, built with the room, kept for its next build; every setting handed to the battle's
  // view built behind the table.
  const gfx = tableGraphics({
    canvas,
    apply: r => { if (rd.resizeTo(r)) resize(); },
    world: r => controls.graphics?.(r),
    paceMs: () => { const last = paces.slice(-30); return last.length ? last.reduce((a, b) => a + b, 0) / last.length : 0; },
    counts: () => ({ draws: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles }),
  });
  const loop = () => {
    if (!st.isDrawing) return;
    const n = performance.now();
    if (lastAt) { paces.push(n - lastAt); if (paces.length > 4000) paces.shift(); }
    lastAt = n;
    gfx.begin();
    void frame().then(() => { gfx.end(); requestAnimationFrame(loop); });
  };
  /** Draws again from its first frame: the renderer set for the table, the screen shown, the frames running; the far
   * tables built behind it. */
  const draw = async () => {
    rd.choose(gfx.on());
    rd.take(); resize();
    root.style.display = '';
    st.isDrawing = true;
    await frame();
    requestAnimationFrame(loop);
  };

  await build();
  // Behind the loading screen, the room warmed as prepare() warms it (its first frames held the page about 1 s writing
  // its textures, then 0.7 s on the GPU): the break the owner allows at the page's load, none once it shows.
  await warmRoom();
  tell();
  jumpTo(tableView());
  Object.assign(hook, {
    pick, start, dive,
    room: () => { st.view = 'table'; st.focused = null; back(); },
    paces: () => paces.splice(0),
    seat: toSeat,
    unlock: (k: number) => seats.unlock(k),
    // (A result opening seat `k` rehearsed, its battle left out: the seat locked as takeOn locks it, made ready and the
    // room warmed as prepare() does behind the result, then its unlocking played as open() plays it.)
    afterResult: async (k: number) => {
      st.seats = st.seats.map((q, j) => (j === k ? { ...q, state: 'locked' } : q));
      await seats.readyToOpen(k);
      await warmRoom();
      return performance.now();
    },
    project: (x: number, y: number) => { const s = st.s!, v = s.world(s.relief.at(x, y, 0, s.relief.mesh.scale.y * EXAGGERATION)).project(camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; },
    camera: () => ({ dist: camera.position.distanceTo(rig.look) / st.s!.relief.scale, el: Math.asin((camera.position.y - rig.look.y) / camera.position.distanceTo(rig.look)), fov: camera.fov, aspect: camera.aspect, ex: st.s!.relief.mesh.scale.y }),
    at: (sec: number | null) => { st.held = sec; },
    // (The checks' read-out of the world on the table (tools/diveShots.mjs): whether it is laid in.)
    model: () => ({ shown: world.isShown() }),
    frames: async (n: number) => {
      let cpu = 0, worst = 0, gpuMs = 0, gpuN = 0;
      for (let k = 0; k < n; k++) {
        // (Not over the battle once the table has handed over.)
        if (!st.isDrawing) break;
        const a = performance.now();
        await frame();
        // (The GPU waited for: the frame's work done before its time is taken.)
        await gpuIdle(renderer);
        const ms = performance.now() - a;
        cpu += ms; worst = Math.max(worst, ms);
        const g = timing ? await renderer.resolveTimestampsAsync('render') : 0;
        if (typeof g === 'number' && g > 0) { gpuMs += g; gpuN++; }
      }
      return { cpuMs: cpu / n, worstMs: worst, gpuMs: gpuN ? gpuMs / gpuN : null };
    },
  });
  await draw();
  // Drawn: the look's loading screen (look/game.html) goes only now, so the page is never a black void while the room
  // is built; and the checks' hook is set (tools/smokeOwner.mjs looks for a drawn screen).
  document.getElementById('loading')?.remove();
  root.dataset.smoke = 'chapter';
  // (The checks' clock: the table's first frame, and the world laid into it (tools/smokeOwner.mjs).)
  window.__tableShownAt ??= performance.now();
  hook.tree = () => { const p = tree.picked(); return { at: tree.at(), grown: st.s?.tree?.grown() ?? 0, picked: p ? `${p.path}:${p.k}` : null, refusedAt: st.s?.tree?.refusedAt() ?? NaN }; };
  hook.builtMs = Math.round(performance.now() - startedAt);
  hook.ready = true;

  /** A prepare() still running (its build in slices): open() waits for it, so it never finds a half-built table (an
   * "again" pressed mid-rebuild read a scene not made yet: smoke:owner's "reading 'flags'"). */
  let preparing: Promise<void> | null = null;
  /** The table built behind the result, and one frame drawn (prepare). */
  const prepareNow = async (o: Pick<TableOpening, 'models' | 'focus'>) => {
    const opened = seats.takeOn(o);
    if (!st.room) await build();
    await seats.readyToOpen(opened);
    // The room drawn through its real chain into a target never shown, a few meshes a frame (Rendering's warmInSlices,
    // the battle world's way): its shaders made now, behind the result, not in open()'s first frames; in one draw, three's
    // node building held a frame 100 to 150 ms.
    await warmRoom();
  };
  /** The room's textures sent and its shaders made, a slice a frame, off the screen (prepare(), and the page's first
   * table behind the loading screen). */
  // (Declared as a function: the first table calls it before this point.)
  async function warmRoom(): Promise<void> {
    const room = st.room, scene = st.s;
    if (!room || !rd.pipeline || !scene) return;
    jumpTo(overview(camera.aspect, room.x(st.at)));
    scene.show(modelAt(st), st.picked, st.now); scene.lamp('dark');
    await rd.warmRoom(room);
  }
  const screen: TableScreen = {
    show,
    prepare(o: Pick<TableOpening, 'models' | 'focus'>) {
      // (One at a time: a second call while one runs waits for that one.)
      preparing ??= prepareNow(o).finally(() => { preparing = null; });
      return preparing;
    },
    async open(o: TableOpening) {
      if (preparing) await preparing;
      const opened = seats.takeOn(o);
      if (!st.room) await build();
      st.busy = false; st.kept = null; st.view = 'table';
      const back = st.played && st.s!.flags.get(st.played) ? st.played : null;
      st.picked = back ?? modelAt(st).missions.find(t => t.isNext)?.id ?? st.picked;
      st.focused = st.picked;
      show(modelAt(st));
      tell();
      // From where the battle's camera ended, out to the mission's flag: the dive backwards.
      const scene = st.s!, next = o.next;
      jumpTo(onTable(scene, o.from, 1));
      // (The screen's time brought to now before the move starts: it only moves when a frame is drawn, and it stood where
      // the dive left it, so after the rebuild the pull-out counted as long over and its first frame was the flag's.)
      st.now = st.held ?? (performance.now() - t0) / 1000;
      scene.flatten(1, 0);
      const after = () => { if (opened >= 0) seats.unlock(opened, next ? () => { toSeat(st.at); start(next); } : undefined); else if (next) start(next); };
      // (The dive undone (tableDive.ts): the landing over the way up's first part, the lamp's light back, the table's
      // tilt-shift; the heights raised, the flags back.)
      moveTo(st.picked ? focusOf(scene, st.picked) : tableView(), DIVE_S, u => {
        riseStep(u, diving);
        scene.flatten(diving.exaggeration, diving.flags);
        LAMP.value = diving.lamp;
        TABLE_BLUR.value = diving.blurPx;
      }, after);
      await draw();
      // (And started again once that first frame is drawn: what its drawing cost, its shaders made, is not the move's.)
      if (st.held === null) rig.restartAt((performance.now() - t0) / 1000);
    },
    dispose() {
      gfx.off();
      st.isDrawing = false;
      root.style.display = 'none';
      hitLayer.clear();
      if (st.s) freeScene(st.s.group);
      if (st.room) { freeScene(st.room.scene); freeScene(st.room.haze); }
      rd.dispose();
      seats.drop();
      st.s = null; st.room = null; rig.drop();
    },
  };
  Object.assign(hook, tripsOf({
    dive,
    handOver: id => { st.played = id; leave(); screen.dispose(); },
    open: from => screen.open({ from, models: st.all, focus: chapters[st.at]!.id }),
    prepare: () => screen.prepare!({ models: st.all, focus: chapters[st.at]!.id }),
    memory: () => { const mem = renderer.info.memory as { geometries: number; textures: number }; return { geometries: mem.geometries, textures: mem.textures }; },
  }));
  return screen;
}
