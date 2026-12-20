/**
 * The world built behind the sand table and laid into it (a video game's map room, tableScreen.ts; the look's one-page
 * build, src/render/core/tableWorld.ts): asked of the outer loop once the picked mission's world is built, its shaders
 * built off the screen a slice a frame, then laid in over the relief's cut and faded in over the table's bake; faded out
 * and handed back as the camera leaves its table, or at once for another place. Its woods chosen again as the camera
 * moves (at most every WOODS_EVERY_S), once more near the dive's end, and none after. Whether the table is ready to dive
 * (`isLaidIn`) and how far toward it (`readiness`) are read here.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { pass } from 'three/tsl';
import { tableCamera, type TableWorld } from '../../render/core/tableWorld';
import type { TableControls } from '../../game/stage';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import { warmInSlices, type Sent } from '../../render/core/warmUp';
import { joinTableWarm, type TableWarm } from '../../render/core/tableWarm';
import { collectingPipelines, gpuIdle, nextNodeFrame } from '../../render/core/rendererInternals';
import { reliefFrame } from './tableShots';
import { REACH, WORLD_FADE } from './tableUniforms';
import type { TableScene } from './tableScene';

/** The world's build's share of the wait for a dive, where the table lays the world in after (the rest the lay-in's;
 * the build is most of it: 212 s of 224 at the laptop's rung). */
const BUILD_SHARE = 0.9;

/** The lay-in's share counted for its batches sent (the rest for their shaders built: worldLayer's warm). */
const LAY_SENT = 0.2;

/** The lay-in's share done once the battle's walk drew the table's batches too (worldLayer's joinedWalk): its pipelines
 * all made, the table's own frames left. */
const WALKED_SHARE = 0.9;

/** How long the world laid in takes to fade over the table's bake, s (0.4 s or more, never a switch): slow enough to
 * read as the map coming into focus under the lamp, its heights and its light already the bake's. */
const WORLD_FADE_S = 1.2;
/** The shortest time between two choices of the world's woods while the table's camera moves, s. */
const WOODS_EVERY_S = 0.12;

/** What the world layer reads of the screen. */
interface WorldDeps {
  renderer: THREE.WebGPURenderer;
  camera: THREE.PerspectiveCamera;
  controls: TableControls;
  chapters: readonly Chapter[];
  missions: Readonly<Record<string, Mission>>;
  /** The full table in focus (null: none built). */
  scene(): TableScene | null;
  /** The mission picked (null: none). */
  picked(): string | null;
  /** The table's post chain and its world pass (null: not built). */
  chain(): { pipeline: THREE.RenderPipeline | null; worldPass: ReturnType<typeof pass> | null };
}

/** The world laid into a table: the world, its camera, the table it is laid into, its mission. */
interface Laid { world: TableWorld; worldCamera: THREE.PerspectiveCamera; on: TableScene; id: string }

/** The world layer of the screen's `deps`. */
export function createWorldLayer(deps: WorldDeps) {
  const { renderer, camera, controls } = deps;
  /** The empty stand-in the world pass draws while no world is laid in, and the camera it draws the world from. */
  const holder = new THREE.Scene(), worldCamera = new THREE.PerspectiveCamera();
  /** Whether this page lays a world into the table at all (the look's one-page build; `?noWorld` leaves it out). */
  const worldsOnTable = !!controls.world && !new URLSearchParams(location.search).has('noWorld');
  // Whether the world's pass draws this frame, and the camera it last drew from (its view and projection).
  let due = true;
  let woodsAt = -Infinity, woodsStale = true, woodsFinal: 'no' | 'due' | 'done' = 'no';
  const lastSeen = new Float64Array(32).fill(NaN);
  let worldOn: TableWorld | null = null, warmStop: AbortController | null = null, laterStop: AbortController | null = null;
  /** The worlds whose later parts were warmed behind the table (TableWorld.warmLater): once each. */
  const laterWarmed = new WeakSet<TableWorld>();
  const warmed = new WeakSet<TableWorld>();
  /** The worlds whose every batch the battle's walk drew through the table's chain too (joinedWalk): their own walk
   * left out at the lay-in. */
  const walked = new WeakSet<TableWorld>();
  let canvasWarm = false;
  const lateBuilds: Promise<unknown>[] = [];
  let model: Laid | null = null, asking: string | null = null;
  /** The world laid in is fading out, the camera leaving its table: handed back once faded (hide). */
  let leaving = false;
  /** Who waits for a world laid into the table (a Start pressed before: the dive must go into the world, not through
   * the old relief); told when one is (show), or when none can be (the place has none). */
  let laidWaiters: (() => void)[] = [];
  /** The place picked has no world to lay in (its relief is the model). */
  let worldless = false;
  /** The share of the table's own lay-in done (warm). */
  let layShare = 0;
  let fadedAtMs = performance.now();

  /** Whether `c` sees the world otherwise than when it was last drawn (its matrices kept then). The tolerance lets
   * only float rounding through: a view matrix entry moves when it differs by more than a billionth of its size (at
   * least 1e-9), a projection entry by more than 1e-9. */
  const hasCameraMoved = (c: THREE.PerspectiveCamera): boolean => {
    const a = c.matrixWorldInverse.elements, b = c.projectionMatrix.elements;
    let moved = false;
    for (let k = 0; k < 16; k++) {
      if (!(Math.abs(a[k]! - lastSeen[k]!) <= 1e-9 * Math.max(1, Math.abs(a[k]!)) && Math.abs(b[k]! - lastSeen[16 + k]!) <= 1e-9)) moved = true;
      lastSeen[k] = a[k]!; lastSeen[16 + k] = b[k]!;
    }
    return moved;
  };
  /** The table's chain drawn once into a target of its last frame's format (lastFrame, the dive's end), its pipelines
   * made in the background: made at once, the dive's end waited for its last quad's. */
  const warmLastFrame = () => {
    const t = new THREE.RenderTarget(1, 1), was = renderer.getRenderTarget(), made: Promise<unknown>[] = [];
    t.texture.colorSpace = THREE.SRGBColorSpace;
    t.texture.name = 'worldLastFrameWarm';
    renderer.setRenderTarget(t);
    try { collectingPipelines(renderer, made, () => deps.chain().pipeline?.render()); } finally { renderer.setRenderTarget(was); }
    void Promise.all(made).then(() => t.dispose());
  };
  /** The place mission `id` is played on: its chapter's area and patch (a mission's own patch where it has one). */
  const placeKeyOf = (id: string) => {
    const c = deps.chapters.find(q => q.missions.includes(id));
    return `${c?.area}/${(deps.missions[id] as Mission & { patch?: string })?.patch ?? c?.patch}`;
  };
  /** Whether the table is ready to dive: a world laid in where the page lays one. */
  const isLaidIn = () => {
    const picked = deps.picked();
    return !worldsOnTable || (model !== null && model.on === deps.scene() && !leaving && (!picked || placeKeyOf(model.id) === placeKeyOf(picked))) || worldless;
  };
  /** Tells the waiters (laidIn). */
  const tellLaid = () => { const w = laidWaiters; laidWaiters = []; for (const r of w) r(); };

  /** Every shader the world's pass on the table draws with built before it is laid in, off the screen, a slice a
   * frame, each pipeline made by the GPU's own compiler in the background (as lookView.ts warmBehind does for the
   * battle's passes): built at the lay-in, they would all hold one frame, over a second. */
  const warm = async (world: TableWorld, signal: AbortSignal) => {
    const target = warmTarget(), draw = warmDraw(world, target);
    // (The lay-in's share: the meshes whose shaders are built, each batch counted once its pipelines are in (the GPU's
    // compiler: on the RTX 5080 they came in some 4.6 s after the last batch was sent, 2026-12-16), a little for the
    // batches sent. Counted as sent alone, the loading sheet's last tick waited seconds on a share already whole.)
    let sent = 0, built = 0, lastWait: Promise<unknown> | undefined;
    const shareNow = () => { layShare = LAY_SENT * sent + (1 - LAY_SENT) * built; };
    const tracked = async () => { const s = await draw(); lastWait = s.wait; return s; };
    try {
      // (Walked already with the battle's (joinedWalk): only the table's own frames below.)
      if (!walked.has(world)) layShare = 0;
      // (Each batch's share added once its own pipelines are in: they come in out of order.)
      if (!walked.has(world)) await warmInSlices(world.scene, tracked, signal, f => { const batch = f - sent; sent = f; shareNow(); void lastWait?.then(() => { built += batch; shareNow(); }); }, { overDraw: true });
      // (The table's own frame once more, as it will be drawn: every object as it stands, culled by the camera.)
      // (The static sun's map drawn whole once, by the first: it keeps from then.)
      for (let k = 0; k < 2; k++) { signal.throwIfAborted(); await (await draw(k === 0)).wait; }
    } finally { target.dispose(); }
    // (The GPU lets the warm-up's work finish before the lay-in: else the first frames' buffer writes wait on it.)
    await gpuIdle(renderer);
  };
  /** A target of the drawing buffer's size for the warm-up's draws. */
  const warmTarget = () => {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()), target = new THREE.RenderTarget(Math.max(1, size.x), Math.max(1, size.y));
    target.texture.name = 'worldWarm';
    return target;
  };
  /** The table's side of world `world`'s own warm-up walk (core/tableWarm.ts; lookView.ts warmBehind, at the start):
   * each batch the battle's walk shows drawn through the table's chain too, with the world on the table (its cut, no
   * fog, the static sun: other node graphs than the battle's) for that draw only, put back as it was in the same task
   * (the battle's walk hides and shows the meshes: every object's `visible` kept round it, as setOnTable hides the
   * battle's things and the near grass on the table and shows them again after). Null where the table walks it itself:
   * worlds off on this page, no table or chain yet, a world laid in already, this one walked. */
  const joinedWalk = (world: TableWorld): TableWarm | null => {
    const on = deps.scene(), chain = deps.chain();
    if (!worldsOnTable || model || !on || !chain.pipeline || !chain.worldPass || warmed.has(world) || walked.has(world)) return null;
    const target = warmTarget(), draw = warmDraw(world, target), reach = new THREE.Vector3(), cut = on.relief.cut;
    const objects: THREE.Object3D[] = [], shown: boolean[] = [];
    return {
      prepare() { tableCamera(worldCamera, camera, reliefFrame(on)); world.update(worldCamera); },
      draw() {
        objects.length = 0; shown.length = 0;
        world.scene.traverse(o => { objects.push(o); shown.push(o.visible); });
        reach.copy(REACH.value);
        world.setOnTable(true, cut);
        REACH.value.set(world.box.x0 + world.box.w / 2, -(world.box.y0 + world.box.h / 2), world.reach);
        try { return draw(); } finally {
          world.setOnTable(false);
          REACH.value.copy(reach);
          for (let k = 0; k < objects.length; k++) objects[k]!.visible = shown[k]!;
        }
      },
      progress(share) { layShare = LAY_SENT * share; },
      // (Whole: the walk waited for every pipeline it asked for; the table's own frames and the lay-in left.)
      done() { walked.add(world); layShare = WALKED_SHARE; },
      free() { target.dispose(); },
    };
  };
  joinTableWarm(joinedWalk);
  /** One warm-up draw of world `world` into `target`.
   * (Through the table's own world pass, its scene swapped in for the warm-up's draws only (the table's frames meanwhile
   * draw the empty stand-in): what three makes for each object in that pass (its pipeline, its render object and
   * bindings) is then what the table's frames find: a pass of its own makes the first frame with the world make them
   * all again.)
   * (Drawn through the table's own chain: three keys what it builds for an object to the passes drawn before it in
   * the frame, so a chain of its own makes the first frame with the world rebuild every material.) */
  const warmDraw = (world: TableWorld, target: THREE.RenderTarget) => {
    const worldNow = deps.chain().worldPass!, chain = deps.chain().pipeline!;
    return async (shadows = true): Promise<Sent> => {
      const was = renderer.getRenderTarget(), promises: Promise<unknown>[] = [];
      renderer.setRenderTarget(target);
      worldNow.scene = world.scene;
      due = true;
      if (shadows) world.shadowsAgain();
      // (A pass draws once a frame: the table's frame drew this one with the stand-in already, so the warm-up's draw is
      // a frame of its own to three's nodes.)
      nextNodeFrame(renderer);
      try { collectingPipelines(renderer, promises, () => chain.render()); } finally { renderer.setRenderTarget(was); worldNow.scene = holder; }
      return { wait: Promise.all(promises) };
    };
  };
  /** The world `world` drawn as the table's model, over the whole of the relief's cut: laid wherever the room's pass sees
   * the relief's top (relief.ts RELIEF_MARK), lit by the lamp's light the room's pass shows on it (its pool, the flags'
   * shadows); its pass laid into the chain. */
  const show = async (world: TableWorld, id: string) => {
    const scene = deps.scene();
    if (!scene || !deps.chain().pipeline || !deps.chain().worldPass) return;
    const on = scene;
    world.setOnTable(true, scene.relief.cut);
    REACH.value.set(world.box.x0 + world.box.w / 2, -(world.box.y0 + world.box.h / 2), world.reach);
    worldOn = world;
    // (The woods' bands chosen for the table's view first: the warm-up builds what the table will draw, not a band
    // made afterwards.)
    tableCamera(worldCamera, camera, reliefFrame(scene));
    world.update(worldCamera);
    // (Once a world: laid in again at once on the way back from its battles. Stopped if the table hands the world back
    // first: left running, a warm-up draws on through the battle, its targets piling up.)
    if (!warmed.has(world)) {
      warmStop = new AbortController();
      try { await warm(world, warmStop.signal); } catch { return; } finally { warmStop = null; }
      warmed.add(world);
    }
    // (No map of the static sun drawn here: the warm-up drew it whole and it keeps; drawn at each lay-in, it holds the
    // first frame over a second.)
    // (Not laid into a table the camera has left meanwhile.)
    const worldPass = deps.chain().worldPass;
    if (deps.scene() !== on || worldOn !== world || !worldPass) return;
    layIn(world, id, on, worldPass);
  };
  /** World `world` laid into table `on` through `worldPass`, faded in from nothing; the waiters told; the battle's other
   * rungs warmed behind it.
   * (The relief left where it is: the world is laid wherever the room sees its top (RELIEF_MARK), no depth test to win.
   * Never lowered under the world: its low ground sinks under the plinth's top, and the kept arrays keep the drop.) */
  const layIn = (world: TableWorld, id: string, on: TableScene, worldPass: ReturnType<typeof pass>) => {
    worldPass.scene = world.scene;
    model = { world, worldCamera, on, id };
    // (Faded in over the bake from nothing: the frames run WORLD_FADE up.)
    WORLD_FADE.value = 0; leaving = false;
    // (The checks' clock: the world laid into the table (tools/smokeOwner.mjs).)
    window.__tableLaidAt ??= performance.now();
    lastSeen.fill(NaN);
    canvasWarm = true;
    tellLaid();
    // (Nothing warmed behind the play: the battle's other rungs were warmed here, behind the table, a slice a frame
    // (lookView.ts warmMore); the owner's "warm everything at start" (2026-12-09) has the start's rung warmed behind the
    // splash and the others at each mission's own loading moment.)
    // TODO(splash): warm the mission's other likely rungs at its loading moment: `world.warmMore(signal)`, whole.
    // (What the battle builds later than the world, its staged collapses, built behind the table now, in the background.)
    if (world.warmLater && !laterWarmed.has(world) && !laterStop) {
      const stop = laterStop = new AbortController();
      void world.warmLater(stop.signal).then(() => { laterWarmed.add(world); }, () => undefined).finally(() => { if (laterStop === stop) laterStop = null; });
    }
  };
  /** The world handed back (the battle's own again), the relief as it was. */
  const hide = () => {
    // (On the table already while its shaders were built, not yet laid in: handed back all the same.)
    warmStop?.abort();
    laterStop?.abort();
    worldOn?.setOnTable(false);
    worldOn = null; asking = null; woodsFinal = 'no';
    const worldPass = deps.chain().worldPass;
    if (worldPass) worldPass.scene = holder;
    model = null; leaving = false; worldless = false; WORLD_FADE.value = 0;
  };
  /** The picked mission's world asked of the outer loop once it is built (none laid in, not asked yet), and laid in
   * when it comes. */
  const ask = () => {
    const scene = deps.scene(), picked = deps.picked();
    if (model || !scene || !picked || asking === picked || !controls.isReady(picked) || !controls.world || !worldsOnTable) return;
    const id = asking = picked;
    // (A place with no world to lay in lets a kept Start go: it dives into the relief.)
    const asked = controls.world(id), none = () => { worldless = true; tellLaid(); };
    worldless = false;
    if (!asked) none();
    void asked?.then(tw => { if (!tw) { none(); return; } if (asking === id && deps.scene()) return show(tw as TableWorld, id); }, none);
  };
  /** The world laid in faded in over the bake, or out as the camera leaves its table (then handed back). */
  const fade = () => {
    if (model) {
      // (At most a 30th of a second's step a frame: the lay-in's own frame is a long one, and it faded the whole way in it.)
      const to = leaving ? 0 : 1, step = Math.min(1 / 30, (performance.now() - fadedAtMs) / 1000) / WORLD_FADE_S;
      WORLD_FADE.value += Math.sign(to - WORLD_FADE.value) * Math.min(Math.abs(to - WORLD_FADE.value), step);
      if (leaving && WORLD_FADE.value <= 0) hide();
    }
    fadedAtMs = performance.now();
  };
  /** The world's camera kept on the table's; the world's pass due when it moved; its woods chosen again. */
  const follow = () => {
    if (model) {
      tableCamera(model.worldCamera, camera, reliefFrame(model.on));
      // (Drawn again when the camera moved (the dive, a pan along the room) or the world was just laid in.)
      due = hasCameraMoved(model.worldCamera);
      chooseWoods(model);
    }
    // (Once, the world laid in: the table's last quad in its last frame's format, made in the background.)
    if (canvasWarm && model) { canvasWarm = false; warmLastFrame(); }
  };
  /** The woods chosen again at most every WOODS_EVERY_S while the camera moves, and once when it stops: three sends
   * a band's whole instance buffer at each choice, a megabyte a mesh: chosen every frame, 13 MB a frame queue up
   * ahead of the battle's first frames. */
  const chooseWoods = (m: Laid) => {
    const at = performance.now() / 1000;
    if (due) woodsStale = true;
    // (Near the dive's end, one choice from where it lands, and none after: the battle, its camera where the dive's
    // ends, then finds its woods chosen; chosen by both, the hand-over's frames queue 28 MB of buffers at once.)
    if (woodsFinal === 'due') { m.world.update(m.worldCamera); woodsFinal = 'done'; woodsStale = false; } else if (woodsFinal === 'no' && woodsStale && (!due || at - woodsAt >= WOODS_EVERY_S)) { m.world.update(m.worldCamera); woodsAt = at; woodsStale = due; }
  };
  /** The frame drawn by `draw`. (With the world laid in, any shader still unbuilt (one the warm-up could not reach) is
   * built by the GPU's compiler in the background, its object left out of the frames until then, never built inside a
   * frame: built inside the first frames, they hold them for seconds.) */
  const render = (draw: () => void) => {
    if (model) {
      collectingPipelines(renderer, lateBuilds, draw);
      lateBuilds.length = 0;
    } else draw();
  };
  return {
    holder, worldCamera,
    /** Whether the world's pass draws this frame. */
    isDue: () => due,
    isLaidIn,
    /** Settles once the table's world is laid in (at once where it is, or where the page lays none). */
    laidIn: () => (isLaidIn() ? Promise.resolve() : new Promise<void>(r => { laidWaiters.push(r); })),
    /** How far the picked mission's world is toward the dive, 0 to 1: its build (BUILD_SHARE of it), then the table's
     * lay-in where the page lays one; 1 once both are done. */
    readiness(): number {
      const picked = deps.picked();
      if (!picked) return 0;
      const isBuilt = controls.isReady(picked);
      if (isBuilt && isLaidIn()) return 1;
      if (!worldsOnTable || worldless) return isBuilt ? 1 : controls.progress(picked);
      return isBuilt ? BUILD_SHARE + (1 - BUILD_SHARE) * layShare : BUILD_SHARE * controls.progress(picked);
    },
    /** How far the picked world's lay-in has got, 0 to 1: its shaders warmed behind the table (1 once laid in). */
    layShare: () => (isLaidIn() ? 1 : layShare),
    /** Whether a world is laid into the table now. */
    isShown: () => !!model,
    /** Whether this page lays a world into the table (none known to be missing for the place): the relief then stands
     * at the world's true heights from its first frame (tableCamera holds it there once the world is in), never
     * raised first and flattened as the world comes. */
    laysWorld: () => worldsOnTable && !worldless,
    /** For the checks: a world laid in, none to lay (the place has none), one awaited, or worlds off on this page. */
    laidState: (): 'world' | 'none' | 'waiting' | 'off' => (model ? 'world' : worldless ? 'none' : worldsOnTable ? 'waiting' : 'off'),
    placeKeyOf,
    /** The world laid in handed back at once when it is not on mission `picked`'s place (before the outer loop frees it
     * for the new place's: outerLoop.ts worldFor). */
    dropIfElsewhere(picked: string) { if (model && placeKeyOf(model.id) !== placeKeyOf(picked)) hide(); },
    /** The camera leaving the table: the world laid in faded out first, then handed back (none laid in: at once). */
    leave() { if (model) leaving = true; else hide(); },
    hide,
    /** Near the dive's end: the woods' last choice due. */
    woodsDue() { if (woodsFinal === 'no') woodsFinal = 'due'; },
    /** The dive begun: the later warm-up behind the table (TableWorld.warmLater) stopped, so no slice of it lands in the
     * dive's frames (left running, one held a dive's frame 70 ms; stopped, the battle's own warm-up does the rest). */
    diving() { laterStop?.abort(); },
    fade, ask, follow, render,
  };
}
