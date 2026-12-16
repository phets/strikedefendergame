/**
 * The chapter screen's trips to the battle and back (a video game's case chooser, tableScreen.ts): the room built and
 * warmed off the screen; the dive into a mission's map to the battle's opening camera, its last frame handed over; the
 * room and the case built again behind the result (`prepare`), then opened from where the battle's camera ended, the
 * camera rising back to the open case (a newly won star filled in live on the slide), the next mission's briefing
 * brought down after the result's NEXT; and everything freed after a dive (but the briefings' painted maps, kept for the way back: tableBrief.ts).
 *
 * @module
 */
import type { Handover, TableOpening } from '../../game/stage';
import { boundInSlices } from '../../render/core/warmUp';
import { buildRoom } from './room';
import { freeScene } from './sceneMemory';
import { DIVE_S, diveStep, diveStepOf, riseStep, WOODS_FINAL } from './tableDive';
import { BATTLE_FOV, onTable } from './tableShots';
import { modelAt, openMission, type TableParts } from './tableState';
import { startsOnSecondPress } from './tableBrief';
import { LAMP_SHARE, TABLE_BLUR } from './tableUniforms';

/** The trips over the screen's parts `p`. */
export function createTableTrips(p: TableParts) {
  const { st, camera } = p;
  /** The dive's or the way back's step now (tableDive.ts), written into each frame. */
  const diving = diveStepOf();
  /** A prepare() still running: open() waits for it. */
  let preparing: Promise<void> | null = null;
  /** The room and its post chain built (the case shut, the opening's slides painted). */
  const build = async () => {
    const renderer = p.rd.renderer, room = st.room = await buildRoom(renderer.shadowMap.enabled);
    p.rd.buildChain({ room, camera, worldHolder: p.world.holder, worldCamera: p.world.worldCamera, isWorldDue: p.world.isDue });
    p.hitLayer.clear();
    await boundInSlices([room.scene]);
  };
  /** The room's textures sent and its shaders made, a slice a frame, off the screen: everything shown (the case open,
   * a slide on), then as the view has it. */
  const warmRoom = async () => {
    const room = st.room;
    if (!room || !p.rd.pipeline) return;
    p.rig.jumpTo(p.opening.chooserShot());
    await p.rd.warmRoom(room);
  };
  /** Dives into mission `id`'s map: the hand-over once the camera is at the battle's opening camera, its last frame
   * drawn into a render target. The mission slide slides off as the camera goes down. */
  const dive = (id: string) => new Promise<Handover | null>(done => {
    const scene = st.scene, site = scene?.sites.get(id), room = st.room;
    if (!scene || !room || !site?.camera || !openMission(st, id) || st.busy) { done(null); return; }
    st.busy = true; st.picked = id; st.kept = null; st.hovered = null;
    // (The battle's own panel from here: src/game/app.ts. The table's screen kept till the hand-over, leave.)
    p.frames.menuOff();
    p.world.diving();
    p.rig.moveTo(onTable(scene, site.camera, 1), DIVE_S, u => {
      diveStep(u, diving);
      scene.flatten(diving.exaggeration);
      room.projector.push(Math.min(1, diving.flags), 0);
      if (u >= WOODS_FINAL) p.world.woodsDue();
      LAMP_SHARE.value = diving.lamp;
      TABLE_BLUR.value = diving.blurPx;
    }, () => {
      p.rig.place();
      done({ mission: id, camera: { ...site.camera!, at: { ...site.camera!.at } }, fov: BATTLE_FOV, lastFrame: p.rd.drawLastFrame() });
    });
  });
  /** Hands the table over to the battle: its frames stopped, its presses hidden. */
  const leave = () => { p.frames.panelOff(); st.isDrawing = false; p.root.style.display = 'none'; p.world.hide(); };
  /** The room and the case built again behind the result, warmed (prepare). */
  const prepareNow = async (o: Pick<TableOpening, 'models' | 'focus'>) => {
    p.table.takeOn(o);
    if (!st.room) { await build(); await p.table.ensure(); }
    p.opening.opened();
    await warmRoom();
  };
  /** The way back from the battle (`o`): the case built where it was freed, the mission played still picked, the dive
   * undone up to the open case. */
  const open = async (o: TableOpening) => {
    if (preparing) await preparing;
    p.table.takeOn(o);
    if (!st.room) { await build(); await p.table.ensure(); }
    st.busy = false; st.kept = null;
    p.opening.opened();
    st.picked = st.played && st.scene?.sites.get(st.played) ? st.played : modelAt(st).missions.find(t => t.isNext)?.id ?? st.picked;
    st.hatched = st.played && st.picked === st.played ? st.played : null; st.hatchedAt = -Infinity; st.wiped = null;
    p.table.show(modelAt(st));
    p.table.marks();
    p.input.reportPick();
    riseOut(o);
    await p.frames.draw();
    if (st.heldS === null) p.rig.restartAt(p.frames.clock());
  };
  /** From where the battle's camera ended (`o.from`), up to the open case: the dive backwards; a won star filled in
   * then; `o.next` started at once (AGAIN), or for the result's NEXT (`o.isNext`) hatched with its briefing down, START
   * there starting it (a mission with no briefing started at once, as before: tableBrief.ts startsOnSecondPress). */
  const riseOut = (o: TableOpening) => {
    const scene = st.scene!, room = st.room!;
    p.rig.jumpTo(onTable(scene, o.from, 1));
    st.nowS = p.frames.clock();
    scene.flatten(1);
    p.rig.moveTo(p.opening.chooserShot(), DIVE_S, u => {
      riseStep(u, diving);
      scene.flatten(diving.exaggeration);
      room.projector.push(Math.min(1, diving.flags), 0);
      LAMP_SHARE.value = diving.lamp;
      TABLE_BLUR.value = diving.blurPx;
    }, () => {
      scene.starsFrom(st.nowS);
      // (AGAIN replays at once; NEXT brings its mission's briefing down, START there starting it.)
      if (o.next) { if (o.isNext && !startsOnSecondPress(o.next)) p.input.pickAndBrief(o.next); else p.input.start(o.next); }
    });
  };
  return {
    build, warmRoom, dive, leave, open,
    /** Dives into mission `id` and hands it to the outer loop to play. */
    async play(id: string) {
      const h = await dive(id);
      if (!h) return;
      st.played = id;
      leave();
      st.controls.play(id, h);
    },
    /** The room built again behind the result, in slices (one at a time: a second call while one runs waits for it). */
    prepare(o: Pick<TableOpening, 'models' | 'focus'>) {
      preparing ??= prepareNow(o).finally(() => { preparing = null; });
      return preparing;
    },
    /** Everything the table holds on the GPU freed after a dive (built again for `open`). */
    dispose() {
      p.brief.reset();
      p.frames.panelOff();
      st.isDrawing = false;
      p.root.style.display = 'none';
      p.hitLayer.clear();
      if (st.room) freeScene(st.room.scene);
      p.rd.dispose();
      p.table.drop();
      st.scene = null; st.room = null; p.rig.drop();
    },
  };
}
