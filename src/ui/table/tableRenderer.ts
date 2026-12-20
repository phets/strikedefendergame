/**
 * The chapter screen's renderer settings and post chain (a video game's map room of sand tables, tableScreen.ts): the
 * picture's size and rung (the battle's ladder, src/render/core/quality.ts: the player's choice in the graphics panel,
 * or the checks' `?rung=`), the table's tone mapping and shadows held round each of its draws, the post chain built
 * with the room and freed after a dive, the warm-up's draws behind the loading screen and the result, and the last
 * frame handed to the battle.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { pass } from 'three/tsl';
import type { Gpu } from '../../game/gpu';
import { GRADE } from '../../render/core/grade';
import { uploadInSlices, warmInSlices } from '../../render/core/warmUp';
import { RUNGS, type Rung } from '../../render/core/quality';
import { loadGraphics } from '../../render/core/graphicsSettings';
import { collectingPipelines, gpuIdle, nextNodeFrame } from '../../render/core/rendererInternals';
import { BLOOM_SWITCH, buildChain } from './tableChain';
import { TRAA_SWITCH } from './tableTraa';
import { captureDue, reflectRoom, ROOM_REFLECT } from '../room/roomEnvironment';
import { isOpsRoom } from '../room/opsRoom';
import { TABLE } from './tableScene';
import type { Room } from './room';
import { OPENED } from './openingTimeline';

/** The renderer's settings a table's draw is keyed to by three. */
interface Settings { tone: THREE.ToneMapping; exposure: number; shadows: boolean; space: string }

/** What the post chain is built from besides the renderer: the room, the camera, the world's stand-in scene and its
 * camera, and whether the world's pass draws this frame (worldLayer.ts). */
interface ChainFrom { room: Room; camera: THREE.PerspectiveCamera; worldHolder: THREE.Scene; worldCamera: THREE.PerspectiveCamera; isWorldDue(): boolean }

/** How far over the map the ops room's reflections are seen from, m (about a standing officer's eyes). */
const REFLECT_UP_M = 0.8;

/** What the kept chain's room pass draws between a dive and the way back: nothing (the room freed). */
const EMPTY = new THREE.Scene();

/** The table's renderer on the page's `gpu`, its rung held at `?rung=` in `query` where given. */
export function createTableRenderer(gpu: Gpu, query: URLSearchParams) {
  const { renderer } = gpu;
  const heldAt = query.has('rung') ? Math.min(RUNGS.length - 1, Math.max(0, Number(query.get('rung')) || 0)) : null, heldRung = heldAt === null ? null : RUNGS[heldAt]!;
  let rung: Rung = heldRung ?? loadGraphics().rung;
  /** The ops room's switches the rung has put into its picture, live (its TRAA, its bloom, its reflections). */
  const switchPost = () => { TRAA_SWITCH.on = rung.traa; BLOOM_SWITCH.on = rung.bloom; ROOM_REFLECT.value = rung.reflections ? 1 : 0; };
  switchPost();
  const settingsNow = (): Settings => ({ tone: renderer.toneMapping, exposure: renderer.toneMappingExposure, shadows: renderer.shadowMap.enabled, space: renderer.outputColorSpace });
  const put = (o: Settings) => { renderer.toneMapping = o.tone; renderer.toneMappingExposure = o.exposure; renderer.shadowMap.enabled = o.shadows; renderer.outputColorSpace = o.space; };
  /** The renderer's settings the table draws with (take's), and its draws held to them (`asTable`): three keys
   * every object it draws to them, and a world built behind the table left the battle's on across its own waits (a
   * texture's load, a decode), so the table's frames in between built the room's every material again (the toy tanks,
   * the aircraft, the chain's quad: 25 frames over 20 ms while the lamp was dark at rung 4). */
  let tableSettings = settingsNow();
  /** The picture's size as the settings have it. */
  const takeSize = () => {
    renderer.setPixelRatio(rung.scale * (rung.hiDpi ? devicePixelRatio : 1));
    renderer.setSize(innerWidth, innerHeight, false);
  };
  let chain: { pipeline: THREE.RenderPipeline; scenePass: ReturnType<typeof pass>; worldPass: ReturnType<typeof pass>; passes: { dispose(): void }[] } | null = null;
  /** Whether the chain stands built with ambient occlusion (the rung it was built for). */
  let chainAo = false;
  /** The post chain freed (built anew for another rung). */
  const freeChain = () => {
    chain?.pipeline.dispose(); chain?.scenePass.dispose();
    for (const q of chain?.passes ?? []) q.dispose();
    chain = null;
  };
  let lastFrame: THREE.RenderTarget | null = null;
  return {
    renderer,
    /** The ladder's rung index held by `?rung=` (null: the player's). */
    heldAt,
    get rung(): Rung { return rung; },
    /** The rung the graphics panel chose (`?rung=` wins). */
    choose(chosen: Rung) { rung = heldRung ?? chosen; switchPost(); },
    /** The picture's size the graphics panel chose, put in at once, and the ops room's switches with it (TRAA, BLOOM,
     * REFLECTIONS); false where `?rung=` holds the rung (nothing put). */
    resizeTo(size: Pick<Rung, 'scale' | 'hiDpi' | 'traa' | 'bloom' | 'reflections'>): boolean {
      if (heldRung) return false;
      rung = { ...rung, scale: size.scale, hiDpi: size.hiDpi, traa: size.traa, bloom: size.bloom, reflections: size.reflections };
      switchPost();
      takeSize();
      return true;
    },
    /** The renderer set for the table (each screen sets its own when it starts drawing: src/game/gpu.ts). */
    take() {
      takeSize();
      renderer.toneMapping = THREE.AgXToneMapping;
      renderer.toneMappingExposure = GRADE.exposure;
      renderer.shadowMap.enabled = rung.shadows || rung.staticShadows;
      tableSettings = settingsNow();
    },
    /** `draw` run with the table's settings, the renderer's own put back after. */
    // (The ops room's reflections captured here when due, with the table's settings: roomEnvironment.ts.)
    asTable(draw: () => void) {
      const was = settingsNow();
      put(tableSettings);
      try { captureDue(); draw(); } finally { put(was); }
    },
    /** The canvas sized to the window and `camera` to its aspect. */
    fit(camera: THREE.PerspectiveCamera) { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); },
    /** The post chain built round the room (tableChain.ts). */
    // (Kept from the trip before where it was built for the same rung, its room's pass given the new room: three keys
    // what it builds for each object (pipelines, render objects, bindings) to the chain's passes and their targets, so a
    // chain made anew had the laid world's 55 or so shaders built again at each dive's end, a 270 ms frame from the
    // second trip on (the 3070, smoke:owner, 2026-12-12).)
    buildChain(p: ChainFrom) {
      if (chain && chainAo === rung.ao) { chain.scenePass.scene = p.room.scene; return; }
      freeChain();
      chain = buildChain({ renderer, ...p, hasAo: rung.ao }); chainAo = rung.ao;
    },
    /** The post chain (null: not built, or freed). */
    get pipeline(): THREE.RenderPipeline | null { return chain?.pipeline ?? null; },
    /** The chain's pass the world is laid in by (null: not built). */
    get worldPass(): ReturnType<typeof pass> | null { return chain?.worldPass ?? null; },
    /** The last frame freed after a dive; the post chain kept for the way back (buildChain), its room's pass let go of the
     * room freed. */
    dispose() {
      if (chain) chain.scenePass.scene = EMPTY;
      lastFrame?.dispose(); lastFrame = null;
    },
    /** The table's frame as it stands drawn into a render target of its own (the dive's end, the battle's hand-over). */
    drawLastFrame(): THREE.RenderTarget {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      lastFrame?.dispose();
      lastFrame = new THREE.RenderTarget(size.x, size.y);
      lastFrame.texture.name = 'tableLastFrame';
      // (What the screen shows: graded, tone-mapped and encoded by the post chain, so drawn from as it is.)
      lastFrame.texture.colorSpace = THREE.SRGBColorSpace;
      renderer.setRenderTarget(lastFrame);
      chain!.pipeline.render();
      renderer.setRenderTarget(null);
      return lastFrame;
    },
    /** The room's textures sent and its shaders made through the chain, a slice a frame, off the screen. */
    async warmRoom(room: Room) {
      const pipeline = chain!.pipeline;
      // (The case stood open, dropped and with its table in it while warmed: hidden as it is before the drop, none of it
      // was warmed, and its first frame in the drop took 100 ms (the art director's review). The opening's next frame
      // stands it as the opening has it; the frames are held meanwhile.)
      room.stand(OPENED, 1);
      // (The ops room's materials given its reflections before their shaders are made, the room seen from over the map.)
      if (isOpsRoom()) reflectRoom(renderer, room.scene, new THREE.Vector3(0, TABLE.top + room.layout.hingeY + REFLECT_UP_M, room.layout.lidZ));
      // (Each texture's first upload one after another, not all inside the first draw: the page's first table spent
      // 664 ms of one frame writing them, the Architect measured.)
      await uploadInSlices(renderer, room.scene);
      const size = renderer.getDrawingBufferSize(new THREE.Vector2()), warm = new THREE.RenderTarget(size.x, size.y);
      warm.texture.name = 'tableWarm';
      try { await warmInSlices(room.scene, () => warmDraw(pipeline, warm)); } finally { warm.dispose(); }
      // (The GPU's own share of it, the pipelines' and uploads' last work, done before the table is shown.)
      await gpuIdle(renderer);
    },
  };
  /** One warm draw of `pipeline` into `warm`: the renderer set as the table sets it (its tone mapping and shadows: each
   * render object's key holds them, and a draw with the battle's would be built again in open()) for this draw only, the
   * battle drawing behind the result between; its pipelines made off the main thread (three's async hook, as the look's
   * warm-up does), waited for. */
  async function warmDraw(pipeline: THREE.RenderPipeline, warm: THREE.RenderTarget): Promise<void> {
    const was = { tone: renderer.toneMapping, exposure: renderer.toneMappingExposure, shadows: renderer.shadowMap.enabled, target: renderer.getRenderTarget() };
    const promises: Promise<unknown>[] = [];
    renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = GRADE.exposure; renderer.shadowMap.enabled = rung.shadows || rung.staticShadows;
    // (A pass draws once a node frame: moved on, so this draw is not skipped as the battle's frame's.)
    nextNodeFrame(renderer);
    renderer.setRenderTarget(warm);
    try { collectingPipelines(renderer, promises, () => pipeline.render()); } finally {
      renderer.setRenderTarget(was.target);
      renderer.toneMapping = was.tone; renderer.toneMappingExposure = was.exposure; renderer.shadowMap.enabled = was.shadows;
    }
    await Promise.all(promises);
  }
}
