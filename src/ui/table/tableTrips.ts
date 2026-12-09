/**
 * The chapter screen's trips to the battle and back (a video game's endless table, tableScreen.ts): the endless table
 * and the chapter's sand table built and warmed off the screen; the dive into a mission's model to the battle's opening camera,
 * its last frame handed over; the table built again behind the result (`prepare`), then opened from where the battle's
 * camera ended, out to the mission's flag (a chapter the result opened unlocked on the way); and everything freed after
 * a dive.
 *
 * @module
 */
import type { Handover, TableOpening } from '../../game/stage';
import { ktx2Loader } from '../../render/core/ktx2';
import { boundInSlices } from '../../render/core/warmUp';
import { buildRoom } from './room';
import { freeScene } from './sceneMemory';
import { DIVE_S, diveStep, diveStepOf, riseStep, WOODS_FINAL } from './tableDive';
import { BATTLE_FOV, chooserShot, focusOf, frameOf, onTable, overview } from './tableShots';
import { modelAt, openMission, type TableParts } from './tableState';
import { LAMP_SHARE, TABLE_BLUR } from './tableUniforms';
import { startSplash } from './splash';

/** The trips over the screen's parts `p`. */
export function createTableTrips(p: TableParts) {
  const { st, camera } = p;
  /** The dive's or the way back's step now (tableDive.ts), written into each frame. */
  const diving = diveStepOf();
  /** A prepare() still running (its build in slices): open() waits for it, so it never finds a half-built table (an
   * "again" pressed mid-rebuild read a scene not made yet: smoke:owner's "reading 'flags'"). */
  let preparing: Promise<void> | null = null;
  /** The room, its post chain, its tables' hit areas and the focused seat's table built. */
  const build = async () => {
    const renderer = p.rd.renderer, room = st.room = await buildRoom(st.seats, st.all, renderer.shadowMap.enabled, ktx2Loader(renderer), st.isTitlePulled);
    p.rd.buildChain({ room, camera, worldHolder: p.world.holder, worldCamera: p.world.worldCamera, isWorldDue: p.world.isDue });
    p.hitLayer.clear();
    await p.seats.buildAll();
    await boundInSlices([room.scene]);
  };
  /** The endless table's textures sent and its shaders made, a slice a frame, off the screen (prepare(), and the
   * page's first table behind the loading screen): the sand table in focus up and the dossiers on their places, both
   * warmed; then as the view has them. */
  const warmRoom = async () => {
    const room = st.room, scene = st.scene;
    if (!room || !p.rd.pipeline || !scene) return;
    p.rig.jumpTo(overview(camera.aspect, 0, frameOf(scene)));
    room.lift(st.at, 1); room.slide(room.dossiers.map(() => 0)); room.away(1);
    scene.show(modelAt(st), st.picked, st.nowS); scene.lamp('dark');
    await p.rd.warmRoom(room);
    standAsView();
  };
  /** Whether the screen has stood as a view once (the splash only on the page's first). */
  let hasOpened = false;
  /** The sand table in focus and the dossiers as the view has them: on the chooser the table sunk, the dossiers on
   * their places, the camera over them; over the table it up, the dossiers off the frame. */
  const standAsView = () => {
    const room = st.room;
    if (!room) return;
    const onChooser = st.view === 'chooser';
    room.lift(st.at, onChooser ? 0 : 1); room.slide(room.dossiers.map(() => (onChooser ? 0 : 1))); room.away(onChooser ? 0 : 1);
    p.rig.jumpTo(onChooser ? chooserShot(camera.aspect) : p.input.tableView());
    // (The page's first chooser opens on the loading splash while the game starts up: splash.ts.)
    if (!hasOpened) startSplash({ st, room, rig: p.rig, camera }, onChooser);
    hasOpened = true;
  };
  /** Dives into mission `id`'s model: the hand-over once the camera is at the battle's opening camera, its last frame
   * drawn into a render target. */
  const dive = (id: string) => new Promise<Handover | null>(done => {
    // (The dive's frames the table's alone: the rest of the warm-up stopped, the battle's rung as it was.)
    p.world.stopMore();
    const scene = st.scene, f = scene?.flags.get(id);
    if (!scene || !f?.camera || !openMission(st, id) || st.busy) { done(null); return; }
    st.busy = true; st.picked = id; st.kept = null;
    // (The battle's own panel from here: src/game/app.ts.)
    p.frames.panelOff();
    scene.show(modelAt(st), id, st.nowS);
    // (The heights easing to the real ground's, the flags fading; the landing: the lamp's light giving way to the
    // world's own sun, the table's tilt-shift closing to the battle's: tableDive.ts.)
    p.rig.moveTo(onTable(scene, f.camera, 1), DIVE_S, u => {
      diveStep(u, diving);
      scene.flatten(diving.exaggeration, diving.flags);
      if (u >= WOODS_FINAL) p.world.woodsDue();
      LAMP_SHARE.value = diving.lamp;
      TABLE_BLUR.value = diving.blurPx;
    }, () => {
      p.rig.place();
      done({ mission: id, camera: { ...f.camera!, at: { ...f.camera!.at } }, fov: BATTLE_FOV, lastFrame: p.rd.drawLastFrame() });
    });
  });
  /** Hands the table over to the battle: its frames stopped, its presses hidden. */
  const leave = () => { p.frames.panelOff(); st.isDrawing = false; p.root.style.display = 'none'; p.world.hide(); };
  /** The table built behind the result, and one frame drawn (prepare). */
  const prepareNow = async (o: Pick<TableOpening, 'models' | 'focus'>) => {
    const opened = p.seats.takeOn(o);
    if (!st.room) await build();
    await p.seats.readyToOpen(opened);
    // The room drawn through its real chain into a target never shown, a few meshes a frame (Rendering's warmInSlices,
    // the battle world's way): its shaders made now, behind the result, not in open()'s first frames; in one draw, three's
    // node building held a frame 100 to 150 ms.
    await warmRoom();
  };
  /** The way back from the battle (`o`): the table taken on and built where it was freed, the mission played picked
   * (its flag the way back), then the dive undone out to it. */
  const open = async (o: TableOpening) => {
    if (preparing) await preparing;
    const opened = p.seats.takeOn(o);
    if (!st.room) await build();
    st.busy = false; st.kept = null; st.view = 'table'; st.trip = false;
    standAsView();
    const back = st.played && st.scene!.flags.get(st.played) ? st.played : null;
    st.picked = back ?? modelAt(st).missions.find(t => t.isNext)?.id ?? st.picked;
    st.focused = st.picked;
    p.seats.show(modelAt(st));
    p.input.reportPick();
    riseOut(o, opened);
    await p.frames.draw();
    // (And started again once that first frame is drawn: what its drawing cost, its shaders made, is not the move's.)
    if (st.heldS === null) p.rig.restartAt(p.frames.clock());
  };
  /** From where the battle's camera ended (`o.from`), out to the mission's flag: the dive backwards; then the unlocking
   * of seat `opened` (-1: none), then `o.next` started where given. */
  const riseOut = (o: TableOpening, opened: number) => {
    const scene = st.scene!, next = o.next, { input } = p;
    p.rig.jumpTo(onTable(scene, o.from, 1));
    // (The screen's time brought to now before the move starts: it only moves when a frame is drawn, and it stood where
    // the dive left it, so after the rebuild the pull-out counted as long over and its first frame was the flag's.)
    st.nowS = p.frames.clock();
    scene.flatten(1, 0);
    // (A chapter the result opened: unlocked on the chooser, the sand table sinking back to it; with a mission to start
    // next (Retry, Next), that starts first and the unlocking waits for the next return to the chooser.)
    const after = () => {
      if (opened >= 0 && !next) { input.unlockAt(opened); return; }
      if (opened >= 0) st.pendingUnlock = opened;
      if (next) input.start(next);
    };
    // (The dive undone (tableDive.ts): the landing over the way up's first part, the lamp's light back, the table's
    // tilt-shift; the heights raised, the flags back.)
    // (Back over the mission played, its sign open again.)
    st.focused = st.picked;
    scene.focus(st.focused, st.nowS);
    p.rig.moveTo(st.picked ? focusOf(scene, st.picked, p.camera.aspect) : input.tableView(), DIVE_S, u => {
      riseStep(u, diving);
      scene.flatten(diving.exaggeration, diving.flags);
      LAMP_SHARE.value = diving.lamp;
      TABLE_BLUR.value = diving.blurPx;
    }, after);
  };
  return {
    build, warmRoom, standAsView, dive, leave, open,
    /** Dives into mission `id` and hands it to the outer loop to play. */
    async play(id: string) {
      const h = await dive(id);
      if (!h) return;
      st.played = id;
      leave();
      st.controls.play(id, h);
    },
    /** The table built again behind the result, in slices (one at a time: a second call while one runs waits for it). */
    prepare(o: Pick<TableOpening, 'models' | 'focus'>) {
      preparing ??= prepareNow(o).finally(() => { preparing = null; });
      return preparing;
    },
    /** Everything the table holds on the GPU freed after a dive (built again for `open`). */
    dispose() {
      p.frames.panelOff();
      st.isDrawing = false;
      p.root.style.display = 'none';
      p.hitLayer.clear();
      if (st.scene) freeScene(st.scene.group);
      if (st.room) freeScene(st.room.scene);
      p.rd.dispose();
      p.seats.drop();
      st.scene = null; st.room = null; p.rig.drop();
    },
  };
}
