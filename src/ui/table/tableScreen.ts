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
 * its resolution scale and its shadows. `window.__table` is the pictures' and the measures' hook.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { convertToTexture, diffuseColor, dot, mix, mrt, normalView, output, pass, positionWorld, smoothstep, step, uniform, vec3, vec4 } from 'three/tsl';
import { lookGrade } from '../../render/look/battleLook';
import { tableCamera, type TableWorld } from '../../render/look/tableWorld';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import type { Gpu } from '../../game/gpu';
import type { ChapterModel } from '../../game/outerModel';
import type { Handover, TableControls, TableOpening, TableScreen } from '../../game/stage';
import type { CameraState } from '../../render/view';
import { GRADE, graded } from '../../render/look/grade';
import { ktx2Loader } from '../../render/look/ktx2';
import { boundInSlices, uploadInSlices, warmInSlices, type Sent } from '../../render/look/warmUp';
import { RUNGS, type Rung } from '../../render/look/quality';
import { loadGraphics } from '../../render/look/graphicsSettings';
import { tableGraphics } from './tableGraphics';
import type { Balance } from '../../rules/battle';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import { sweepOn, type BuildSweep } from './buildSweep';
import { EXAGGERATION, RELIEF_MARK, WORLD_GAIN } from './relief';
import { buildRoom, UNLOCK, type Room, type Seat } from './room';
import { loadTableKit } from './tableArt';
import { buildTable, TABLE, type StartLamp, type TableScene } from './tableScene';
import { isBuyable, isSame, neededFirst, pressOn, pressStand, type Pickable } from './treeLook';
import { FOCUS, focusBlur } from './treeFocus';

/** A view of the camera: where it stands, what it looks at, its field of view (deg). */
interface Shot { pos: THREE.Vector3; look: THREE.Vector3; fov: number }

/** How long the camera takes to a mission and back over the table, to and from the room, and the dive, s; the dive's
 * share in which the heights ease to the real ground's, and in which the flags fade. */
const MOVE_S = 1.1, ROOM_S = 2.0, DIVE_S = 1.8, FLATTEN_FROM = 0.6, FADE_TO = 0.5;
/** The battle's field of view (src/render/view.ts), deg. */
const BATTLE_FOV = 35;
/** The world's build's share of the wait for a dive, where the table lays the world in after (the rest the lay-in's):
 * most of it: 212 s of 224 at the laptop's rung, the lamp's probe of #213). */
const BUILD_SHARE = 0.9;
/** The table's relief as tableCamera reads it. */
const reliefFrame = (s: TableScene) => ({ mesh: s.relief.mesh, w: s.relief.w, d: s.relief.d, scale: s.relief.scale, low: s.relief.low, exaggeration: EXAGGERATION, cut: s.relief.cut });
/** The world on the table: how far the relief under the world's square is let down (m on the table), and the world's light
 * against the lamp's on the relief. */
/** The landing's length at the dive's end, s, and the tilt-shift's blur on the table and in the battle (px at 720 p). */
const LANDING_S = 0.8, TILT = { table: 8, battle: 4 } as const;
/** The lamp's share of the world's light (1 on the table, 0 landed), and the table's tilt-shift blur now. */
const LAMP = uniform(1), TABLE_BLUR = uniform(TILT.table as number);
/** The world laid in: its ground's middle (three's x and z, m) and half side; and how far before its edge it fades into
 * the bake, m. */
const REACH = uniform(new THREE.Vector3(0, 0, 1e9)), WORLD_FEATHER = 400;
/** The most lamp light the world takes from the relief under it, per channel (its lamp-lit colour over its own): a
 * highlight's far more, the lamp's pool on matte paint under it. */
const LIGHT_MAX = 2.5;
/** The least albedo luminance the lamp's light is read against (the darkest paint: water, woods). */
const LIGHT_FLOOR = 0.08;
/** How much of the world laid in is drawn over the table's bake (0 to 1), and how long its fade takes, s (the lead: 0.4 s
 * or more, never a switch). */
const WORLD_FADE = uniform(0), WORLD_FADE_S = 0.5;
/** How long an unlocked chapter's table takes to rise in round its model, s. */
const RISE_S = 0.9;
/** The shortest time between two choices of the world's woods while the table's camera moves, s. */
const WOODS_EVERY = 0.12;
/** The share of the dive after which the world's woods are chosen once more, from (nearly) where it lands, and no more:
 * the camera there within a few metres of its end (the ease), inside what the woods choose again for (forest.ts). */
const WOODS_FINAL = 0.92;
/** The hit areas' sizes round each thing's middle, m: a flag's pennant, an offer's model, the start key, a table in
 * the room, a lens or the refit cap on a unit's upgrade tree. */
const HIT_M = { flag: 0.12, offer: 0.15, start: 0.17, table: 1.5, lens: 0.12 } as const;
/** Chapters to come shown in the room past the last one made (dust sheets). */
const TO_COME = 2;

/** The screen's hook for the pictures and the measures. */
interface TableHook {
  ready: boolean; builtMs?: number; rung: number; lamp: StartLamp; view: 'table' | 'room' | 'seat';
  pick(id: string | null): void; start(id: string): void; dive(id: string): Promise<Handover | null>;
  room(): void; seat(k: number): void; unlock(k: number): void;
  /** A result opening seat `k` rehearsed up to its unlocking (made ready and warmed as behind the result); when done. */
  afterResult?(k: number): Promise<number>;
  frames(n: number): Promise<{ cpuMs: number; worstMs: number; gpuMs: number | null }>; at(s: number | null): void;
  project(x: number, y: number): { x: number; y: number }; camera(): { dist: number; el: number; fov: number; aspect: number; ex: number };
  /** The upgrade tree now: the stand whose tree is up, how far it has grown (0 to 1), the lens picked, and when the
   * last press on it was refused (NaN: none), for the checks (tools/treePressCheck.mjs). */
  tree?(): { at: string | null; grown: number; picked: string | null; refusedAt: number };
}

/** Eases 0 to 1 (smoother step). */
const ease = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * v * (v * (6 * v - 15) + 10); };

/** The battle's camera `c` (the area's frame) as a camera on the table, the heights raised `ex` times. */
function onTable(s: TableScene, c: CameraState, ex: number): Shot {
  const r = s.relief, h = Math.cos(c.el) * c.dist, at = r.at(c.at.x, c.at.y, 0, ex);
  const from = r.at(c.at.x - Math.sin(c.az) * h, c.at.y - Math.cos(c.az) * h, 0, ex);
  from.y = at.y + Math.sin(c.el) * c.dist * r.scale;
  return { pos: s.world(from), look: s.world(at), fov: BATTLE_FOV };
}

/** The view over the whole table at `x` along the room (the shelf along the frame's bottom, the plates at its sides). */
function overview(aspect: number, x: number): Shot {
  // (A narrower screen stands back, so the plates stay in.)
  const back = Math.max(1, 1.78 / aspect);
  return { pos: new THREE.Vector3(x - 0.08, 0.95 + 1.45 * back, 0.4 + 2.5 * back), look: new THREE.Vector3(x - 0.08, TABLE.top, -0.02), fov: 40 };
}

/** The view of mission `id`: its flag, the mission plate and the start key in the frame. */
function focusOf(s: TableScene, id: string): Shot {
  const flag = new THREE.Vector3(), plate = new THREE.Vector3();
  s.flags.get(id)?.group.getWorldPosition(flag);
  s.plates.mission.getWorldPosition(plate);
  const look = flag.clone().lerp(plate, 0.5).setY(TABLE.top + 0.08);
  look.z = 0.02;
  return { pos: look.clone().add(new THREE.Vector3(-0.35, 1.05, 1.55)), look, fov: 40 };
}

/** The room camera's near plane, m: `share` of its height over the model's highest ground (TABLE.top + `model`),
 * between `least` (the dive's end, at the model's ground) and `most`. */
const NEAR = { model: 0.12, share: 0.25, least: 0.008, most: 0.2 } as const;

/** The room's view: down the row of tables from its near end, the first table near, the rest going into the room, the
 * boards over them (a narrower screen stands back). */
function roomShot(room: Room, n: number, aspect: number): Shot {
  const mid = room.x(n - 1) / 2, back = Math.max(1, 1.78 / aspect);
  // (From beside the first table, looking down the row: the near tables fill the frame's foot, the rest and the end
  // wall's map close it; no empty floor.)
  return { pos: new THREE.Vector3(room.x(0) - 4.6 * back, 3.4, 3.9 * back), look: new THREE.Vector3(mid + 2.2, 1.15, -1.1), fov: 46 };
}

/** The look at seat `k`'s table from the room (a locked one under its sheet, its board over it); `near` closer, for the
 * end of the unlock's push-in. */
function seatShot(room: Room, k: number, near = false): Shot {
  const x = room.x(k);
  return near ? { pos: new THREE.Vector3(x - 0.7, 2.75, 3.7), look: new THREE.Vector3(x, 1.45, -1.2), fov: 44 } : { pos: new THREE.Vector3(x - 0.9, 2.6, 3.9), look: new THREE.Vector3(x, 1.25, -0.9), fov: 44 };
}

/** Every opaque shadow caster in `scene` given a tiny alpha test (Rendering's battle fix, lookView.ts steadyShadowKeys):
 * three copies each caster's alpha test onto its one shadow material, and flipping between zero and not (the plates'
 * painted faces test their alpha, the boxes and models do not) made every caster after it work its program key out
 * again, each frame. */
function steadyShadowKeys(scene: THREE.Object3D): void {
  scene.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.castShadow) return;
    for (const m of [mesh.material].flat()) if (m.alphaTest === 0) m.alphaTest = 1e-4;
  });
}

/** Frees what `scene` holds on the GPU: its lamps' shadow maps, its geometries, materials and their textures (a model
 * file's parts kept: they stay for the page). */
function freeScene(scene: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>();
  scene.traverse(o => {
    // (A lamp's shadow map is a render target of its own.)
    const light = o as THREE.SpotLight;
    if (light.isLight) { light.shadow?.dispose(); light.dispose(); }
    const mesh = o as THREE.Mesh, kept = mesh.userData as { shared?: boolean; dark?: THREE.Material };
    if (!mesh.isMesh) return;
    // (A model file's parts stay on the GPU for the page, as its file stays loaded: tableScene.ts `loaded`; only the
    // darkened copies the table made are its own.)
    if (kept.shared) { kept.dark?.dispose(); return; }
    mesh.geometry.dispose();
    const all = [mesh.material, ...Object.values(mesh.userData as Record<string, unknown>)].flat().filter((q): q is THREE.Material => q instanceof THREE.Material);
    for (const mat of all) {
      for (const v of Object.values(mat)) {
        if (v instanceof THREE.Texture) textures.add(v);
        // (A node material holds its textures inside its nodes: the room's concrete, the far tables' paint.)
        else if ((v as { isNode?: boolean } | null)?.isNode) (v as THREE.Node).traverse(n => { const tex = (n as { value?: unknown }).value; if (tex instanceof THREE.Texture) textures.add(tex); });
      }
      mat.dispose();
    }
  });
  for (const t of textures) t.dispose();
  // (Emptied too: whatever still holds the object then holds nothing heavy.)
  scene.clear();
}

/** The room's seats: every chapter in the order of play (open, or locked with the stars got toward it), then the
 * chapters to come. */
function seatsOf(chapters: readonly Chapter[], models: Readonly<Record<string, ChapterModel>>): Seat[] {
  const made = chapters.map((c, k): Seat => {
    const before = k ? models[chapters[k - 1]!.id]?.next : null, isOpen = k === 0 || !!before?.isOpen;
    return { chapter: c, n: k + 1, name: models[c.id]?.name ?? c.name ?? c.id.toUpperCase(), state: isOpen ? 'open' : 'locked', ...(before ? { stars: before.stars, need: before.need } : {}) };
  });
  return [...made, ...Array.from({ length: TO_COME }, (_, j): Seat => ({ n: chapters.length + j + 1, name: '', state: 'coming' }))];
}

/** The map room in `host`, drawn on the page's `gpu`: `chapters` in the order of play (their missions, the table `b`
 * they are laid over), each one's model in `models`, chapter `focus` the one at its table; `controls` what its picks
 * and presses call. */
export async function tableScreen(host: HTMLElement, chapters: readonly Chapter[], missions: Readonly<Record<string, Mission>>, b: Balance, models: Readonly<Record<string, ChapterModel>>, focus: string, controls: TableControls, gpu: Gpu): Promise<TableScreen> {
  const hook: TableHook = { ready: false, rung: 0, lamp: 'dark', view: 'table', pick: () => {}, start: () => {}, dive: async () => null, room: () => {}, seat: () => {}, unlock: () => {}, frames: async () => ({ cpuMs: 0, worstMs: 0, gpuMs: null }), at: () => {}, project: () => ({ x: 0, y: 0 }), camera: () => ({ dist: 0, el: 0, fov: 0, aspect: 1, ex: 1 }) };
  (window as unknown as { __table: TableHook }).__table = hook;
  const startedAt = performance.now(), { renderer, canvas } = gpu;
  const root = host.appendChild(Object.assign(document.createElement('div'), { className: 'table-screen' }));
  // (Over the page's canvas, see-through: the picture is the canvas's; only the hit areas are this screen's. Its own
  // layer, so the page's canvas, added to the page whenever it is made, never covers the presses.)
  root.style.cssText = 'position:fixed;inset:0;overflow:hidden;z-index:1';
  if (!canvas.style.position) canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  const query = new URLSearchParams(location.search), timing = query.has('timing');
  // The settings the player chose in the graphics panel (graphicsSettings.ts, kept in this browser), or the checks' ?rung.
  const heldAt = query.has('rung') ? Math.min(RUNGS.length - 1, Math.max(0, Number(query.get('rung')) || 0)) : null, heldRung = heldAt === null ? null : RUNGS[heldAt]!;
  let rung: Rung = heldRung ?? loadGraphics().rung;
  hook.rung = heldAt ?? 0;
  /** The picture's size as the settings have it. */
  const takeSize = () => {
    renderer.setPixelRatio(rung.scale * (rung.hiDpi ? devicePixelRatio : 1));
    renderer.setSize(innerWidth, innerHeight, false);
  };
  /** The renderer set for the table (each screen sets its own when it starts drawing: src/game/gpu.ts). */
  const takeRenderer = () => {
    takeSize();
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = GRADE.exposure;
    renderer.shadowMap.enabled = rung.shadows || rung.staticShadows;
    tableSettings = { tone: renderer.toneMapping, exposure: renderer.toneMappingExposure, shadows: renderer.shadowMap.enabled, space: renderer.outputColorSpace };
  };
  /** The renderer's settings the table draws with (takeRenderer's), and its draws held to them (`asTable`): three keys
   * every object it draws to them, and a world built behind the table left the battle's on across its own waits (a
   * texture's load, a decode), so the table's frames in between built the room's every material again (the toy tanks,
   * the aircraft, the chain's quad: 25 frames over 20 ms while the lamp was dark at rung 4). */
  let tableSettings = { tone: renderer.toneMapping, exposure: renderer.toneMappingExposure, shadows: renderer.shadowMap.enabled, space: renderer.outputColorSpace };
  const asTable = (draw: () => void) => {
    const was = { tone: renderer.toneMapping, exposure: renderer.toneMappingExposure, shadows: renderer.shadowMap.enabled, space: renderer.outputColorSpace };
    renderer.toneMapping = tableSettings.tone; renderer.toneMappingExposure = tableSettings.exposure; renderer.shadowMap.enabled = tableSettings.shadows; renderer.outputColorSpace = tableSettings.space;
    try { draw(); } finally { renderer.toneMapping = was.tone; renderer.toneMappingExposure = was.exposure; renderer.shadowMap.enabled = was.shadows; renderer.outputColorSpace = was.space; }
  };
  takeRenderer();
  ktx2Loader(renderer);
  await loadTableKit();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, NEAR.least, 60);

  // The hit areas over the picture: the full table's (made again with each table built), the room's tables'.
  const layer = root.appendChild(Object.assign(document.createElement('div'), { className: 'table-hits' }));
  layer.style.cssText = 'position:absolute;inset:0';
  let hits: { el: HTMLButtonElement; at: THREE.Object3D; size: number; inRoom: boolean }[] = [];
  const hitOver = (at: THREE.Object3D, size: number, data: Record<string, string>, inRoom = false) => {
    const el = layer.appendChild(document.createElement('button'));
    el.style.cssText = 'position:absolute;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none';
    Object.assign(el.dataset, data);
    hits.push({ el, at, size, inRoom });
    return el;
  };

  // The state: every chapter's model, the seats, the chapter at its table (`at`), the view, the mission picked.
  let all = models, seats = seatsOf(chapters, all), at = Math.max(0, chapters.findIndex(c => c.id === focus));
  const modelAt = () => all[chapters[at]!.id]!;
  let view: 'table' | 'room' | 'seat' = 'table';
  let picked: string | null = modelAt().missions.find(t => t.isNext)?.id ?? null, focused: string | null = null, told: string | null = null;

  // The room, the full table, and the post chain: built now, freed after a dive (`dispose`), built again for `open`.
  let room: Room | null = null, s: TableScene | null = null, scenePass: ReturnType<typeof pass> | null = null, pipeline: THREE.RenderPipeline | null = null;
  // The world as the table's model (src/render/look/tableWorld.ts): the chain made with its pass or
  // without; the world shown, its pass and camera.
  const worldHolder = new THREE.Scene(), worldCam = new THREE.PerspectiveCamera();
  // Whether the world's pass draws this frame, and the camera it last drew from (its view and projection).
  let worldDue = true;
  let woodsAt = -Infinity, woodsStale = true, woodsFinal: 'no' | 'due' | 'done' = 'no';
  const lastSeen = new Float64Array(32).fill(NaN);
  /** Whether `cam` sees the world otherwise than when it was last drawn (its matrices kept then). */
  const worldMoved = (cam: THREE.PerspectiveCamera): boolean => {
    const a = cam.matrixWorldInverse.elements, b = cam.projectionMatrix.elements;
    let moved = false;
    for (let k = 0; k < 16; k++) {
      if (!(Math.abs(a[k]! - lastSeen[k]!) <= 1e-9 * Math.max(1, Math.abs(a[k]!)) && Math.abs(b[k]! - lastSeen[16 + k]!) <= 1e-9)) moved = true;
      lastSeen[k] = a[k]!; lastSeen[16 + k] = b[k]!;
    }
    return moved;
  };
  let worldPass: ReturnType<typeof pass> | null = null;
  let worldOn: TableWorld | null = null, warmStop: AbortController | null = null;
  // (The battle's other rungs warmed behind the table once its lamp is lit (lookView.ts warmMore): stopped by the dive.)
  let moreStop: AbortController | null = null;
  const warmed = new WeakSet<TableWorld>();
  let canvasWarm = false;
  /** The table's chain drawn once into a target of its last frame's format (lastFrame, the dive's end), its pipelines
   * made in the background: made at once, the dive's end waited for its last quad's. */
  const warmLastFrame = () => {
    const t = new THREE.RenderTarget(1, 1), was = renderer.getRenderTarget(), own = tablePipes.updateForRender, made: Promise<unknown>[] = [];
    t.texture.colorSpace = THREE.SRGBColorSpace;
    renderer.setRenderTarget(t);
    tablePipes.updateForRender = r => tablePipes.getForRender(r, made);
    try { pipeline?.render(); } finally { tablePipes.updateForRender = own; renderer.setRenderTarget(was); }
    void Promise.all(made).then(() => t.dispose());
  };
  const tablePipes = (renderer as unknown as { _pipelines: { updateForRender(r: unknown): void; getForRender(r: unknown, p: Promise<unknown>[] | null): void } })._pipelines, lateBuilds: Promise<unknown>[] = [];
  /** The world laid into a table: the world, its camera, the table it is laid into. */
  let model: { tw: TableWorld; cam: THREE.PerspectiveCamera; on: TableScene; id: string } | null = null, asking: string | null = null;
  /** The world laid in is fading out, the camera leaving its table: handed back once faded (hideWorld). */
  let worldLeaving = false;
  /** Whether this page lays a world into the table at all (the look's one-page build; `?noWorld` leaves it out). */
  const worldsOnTable = !!controls.world && !new URLSearchParams(location.search).has('noWorld');
  /** Who waits for a world laid into the table (a Start pressed before: the dive must go into the world, not through
   * the old relief); told when one is (showWorld), or when none can be (the place has none). */
  let laidWaiters: (() => void)[] = [];
  /** Whether the table is ready to dive: a world laid in where the page lays one. */
  const isLaidIn = () => !worldsOnTable || (model !== null && model.on === s && !worldLeaving && (!picked || placeKeyOf(model.id) === placeKeyOf(picked))) || worldless;
  /** The place picked has no world to lay in (its relief is the model). */
  let worldless = false;
  /** Settles once the table's world is laid in (at once where it is, or where the page lays none). */
  const laidIn = () => (isLaidIn() ? Promise.resolve() : new Promise<void>(r => { laidWaiters.push(r); }));
  /** Tells the waiters (laidIn). */
  const tellLaid = () => { const w = laidWaiters; laidWaiters = []; for (const r of w) r(); };
  /** The relief's sweep of the world's build (buildSweep.ts), and the share of the table's own lay-in done (warmWorld). */
  let sweep: BuildSweep | null = null, layShare = 0;
  /** How far the picked mission's world is toward the dive, 0 to 1: its build (BUILD_SHARE of it), then the table's
   * lay-in where the page lays one; 1 once both are done. */
  const readiness = (): number => {
    if (!picked) return 0;
    const isBuilt = controls.isReady(picked);
    if (isBuilt && isLaidIn()) return 1;
    if (!worldsOnTable || worldless) return isBuilt ? 1 : controls.progress(picked);
    return isBuilt ? BUILD_SHARE + (1 - BUILD_SHARE) * layShare : BUILD_SHARE * controls.progress(picked);
  };
  /** The post chain's other passes (their render targets freed with it): the haze's, the occlusion's. */
  let passes: { dispose(): void }[] = [];
  /** Every chapter's table by seat (a chapter to come has none), and each one's paint (buildSweep.ts); when a seat's
   * table began to rise in (its unlocking: -1 none). */
  let tables: (TableScene | null)[] = [], paints: (BuildSweep | null)[] = [], risingAt: number[] = [];
  const tableHits = () => {
    hits = hits.filter(h => { if (h.inRoom) return true; h.el.remove(); return false; });
    if (!s) return;
    for (const [id, f] of s.flags) hitOver(f.hit, HIT_M.flag, { mission: id, sound: 'tile' });
    for (const [id] of s.shelf) hitOver(s.shelf.get(id)!.hit, HIT_M.offer, { offer: id, sound: 'buy' });
    hitOver(s.start.hit, HIT_M.start, { smoke: 'start', sound: 'tile' });
    for (const h of s.tree?.hits ?? []) hitOver(h.at, HIT_M.lens, { ...h.data, sound: 'tile' });
    treeAt = null; treePicked = null;
    s.treeUp(null, null);
    show(modelAt());
  };
  /** The mission a chapter's table shows picked when it is not the one in focus (its next). */
  const nextOf = (k: number) => all[chapters[k]!.id]?.missions.find(t => t.isNext)?.id ?? null;
  /** Seat `k`'s chapter table built and set on its seat, laid out as it stands in focus (the owner: no abrupt switches
   * as a table is focused), painted for the world's build to sweep across, and its locked relief (room.ts buildFar);
   * once a seat, the first call's promise kept. Each is made from its chapter's whole area, so only when its chapter is
   * turned to (the focused one before the room's first frame; the others as the player goes to them or out to the
   * room): the start and the first chapter pay for none of the others' (the Harz's area made the page's start 9 s
   * longer, 2026-12-01). */
  const seatBuilt = new Map<number, Promise<void>>();
  /** The seat the camera waits at for its table to be made, -1 none. */
  let awaited = -1;
  const ensureSeat = (k: number): Promise<void> => {
    let p = seatBuilt.get(k);
    if (!p) seatBuilt.set(k, p = buildSeat(k).catch((e: unknown) => { console.error(e); }));
    return p;
  };
  const buildSeat = async (k: number) => {
    const q = seats[k], c = q?.chapter, m = c ? all[c.id] : undefined;
    if (c && m && room) {
      const t = await buildTable(c, missions, b, m);
      // (The room handed back meanwhile, a rebuild: the table left unplaced, freed.)
      if (!room) { freeScene(t.group); return; }
      paints[k] = await sweepOn(t.relief, c.area, ktx2Loader(renderer)).catch((e: unknown) => { console.error(e); return null; });
      tables[k] = t; risingAt[k] = -1;
      t.show(m, k === at ? picked : nextOf(k), now);
      room.place(k, t.group);
      await boundInSlices([t.group]);
      if (k === at) { s = t; sweep = paints[k] ?? null; }
      steadyShadowKeys(room.scene);
      tableHits();
    }
    await room?.buildFar(k);
  };
  /** Every seat's table built (going out to the room shows them all), one after another, the focused first. */
  const ensureAll = () => Promise.all(seats.map((_, k) => ensureSeat(k)));
  /** The tables' lists sized to the seats, the focused seat's built, the others given a lump until theirs are. */
  const buildTables = async () => {
    tables = seats.map(() => null); paints = seats.map(() => null); risingAt = seats.map(() => -1);
    seatBuilt.clear();
    await ensureSeat(at);
    s = tables[at] ?? null; sweep = paints[at] ?? null;
    room?.focus(at, now);
    await room?.lumps();
  };
  const build = async () => {
    room = await buildRoom(seats, missions, b, renderer.shadowMap.enabled, ktx2Loader(renderer));
    room.status(statusLines());
    // (GTAO reads the depth single-sampled: with it, FXAA after the grade stands in for MSAA.)
    // (Single-sampled: the world's pass is laid in by comparing the two depths.)
    scenePass = pass(room.scene, camera, { samples: 0 });
    pipeline = new THREE.RenderPipeline(renderer);
    // The look's grade over the room; ambient occlusion where the rung has it (the battle's ladder: the strong
    // machines), so the furniture, the models and the sheets sit in the room: half resolution, 8 samples, reaching
    // 0.6 m, at 70 %.
    // The lamps' haze drawn on its own and added over the room (room.ts `haze`).
    const lit = scenePass.getTextureNode('output').rgb, roomDepth = scenePass.getTextureNode('depth'), hazePass = pass(room.haze, camera), haze = hazePass.getTextureNode('output').rgb;
    passes = [hazePass];
    // (The surfaces' own colour beside the lit picture: the world laid on the relief takes the lamp's light from it, the
    // lit relief over its colour, so laying a world in changes nothing the room draws.)
    scenePass.setMRT(mrt(rung.ao ? { output, normal: normalView, albedo: diffuseColor } : { output, albedo: diffuseColor }));
    // The world's pass, on an empty stand-in until a world is laid in (its scene swapped then: the chain and every one
    // of its pipelines made once, with the table).
    worldPass = pass(worldHolder, worldCam, { samples: 0 });
    // (Drawn only on a frame that asks for it (worldDue): the table's camera stands still most of the time, and the
    // world drawn again each frame cost about 16 ms on the 5080, half the table's frames over 16.6 ms. Its last
    // picture stays in its targets; the room, the flags, the rings and the lamp's haze, drawn by the other passes,
    // move every frame.)
    const drawn = worldPass, own = drawn.getUpdateBeforeType.bind(drawn);
    drawn.getUpdateBeforeType = () => (worldDue ? own() : 'none');
    // (What the world drew, as 1: its pass's colour is cleared to the renderer's, so it cannot tell.)
    // (Its cover: 1 where the world drew, falling to 0 over WORLD_FEATHER m before the edge of its ground's reach (the
    // laid world's REACH, its middle and half side, m in three's axes), so it meets the bake round it without a seam.)
    const inside = REACH.z.sub(positionWorld.x.sub(REACH.x).abs().max(positionWorld.z.sub(REACH.y).abs()));
    worldPass.setMRT(mrt({ output, cover: vec4(smoothstep(0, WORLD_FEATHER, inside), 0, 0, 1) }));
    passes.push(worldPass);
    let occlusion: ReturnType<typeof ao> | null = null;
    if (rung.ao) {
      occlusion = ao(roomDepth, scenePass.getTextureNode('normal'), camera);
      occlusion.resolutionScale = 0.5; occlusion.radius.value = 0.6; occlusion.samples.value = 8;
      passes.push(occlusion);
    }
    const roomLit = occlusion ? lit.mul(occlusion.getTextureNode().r.mul(0.7).add(0.3)) : lit;
    // The world laid in where it is nearer and drawn (a mask, every texture read outside any branch: read inside a
    // select's branches, the room's own picture came out black), lit by the lamp's light on the relief beneath it.
    const w = worldPass, roomNow = scenePass.getTextureNode('output').rgb, albedo = scenePass.getTextureNode('albedo').rgb;
    // (Wherever the room sees the relief's top (relief.ts RELIEF_MARK) and the world drew: what stands on the top (the
    // flags, the rings, the models) writes its own pixels and stays. Laid by the two depths, the world's low ground went
    // past the model's edges over the plinth.)
    const markAt = scenePass.getTextureNode('albedo').a, onTop = step(RELIEF_MARK - 0.25, markAt).mul(step(markAt, RELIEF_MARK + 0.25));
    const near = w.getTextureNode('cover').r.mul(onTop);
    // (Lamp-lit on the table; over the dive's last 0.8 s, LAMP to 0, its own sun's light, the battle's.)
    // (The lamp's light read off the relief, held under LIGHT_MAX: the varnish's highlight over its dark paint (the woods)
    // made the light many times the lamp's, and the woods under it flashed white in the dive.)
    // (Its colour the per-channel ratio's, its strength the luminances' ratio over a floor: on a lit bake's dark water a
    // channel's albedo is a few hundredths, and the varnish's highlight over it made that channel's light many times the
    // lamp's, the river white through the dive.)
    const LUMA = vec3(0.2126, 0.7152, 0.0722), tint = roomNow.div(albedo.max(0.05)), strength = dot(roomNow, LUMA).div(dot(albedo, LUMA).max(LIGHT_FLOOR)).min(LIGHT_MAX);
    const lampLight = tint.div(dot(tint, LUMA).max(1e-3)).mul(strength);
    const worldLit = w.getTextureNode('output').rgb.mul(mix(vec3(1, 1, 1), lampLight.mul(WORLD_GAIN), LAMP));
    // (Faded in over the bake as it is laid in, and out as the camera leaves its table: WORLD_FADE.)
    const seen = mix(roomLit, worldLit, near.mul(WORLD_FADE));
    // (The battle's own last grade over the table too (battleLook.ts: the lamp's tint and pool, the tilt-shift), its blur
    // the table's, closing to the battle's as the dive lands: one look from the table into the battle.)
    // (An upgrade tree up: everything else blurred (treeFocus.ts), the tree and its unit sharp.)
    const planes = scenePass as unknown as { _cameraNear: THREE.Node<'float'>; _cameraFar: THREE.Node<'float'> };
    const focused = focusBlur(seen, scenePass.getTextureNode('depth'), planes._cameraNear, planes._cameraFar);
    passes.push(focused.texture);
    const aa = fxaa(convertToTexture(lookGrade(vec4(graded(focused.node.add(haze.mul(LAMP))), 1), TABLE_BLUR), null, null, { depthBuffer: false }));
    // (FXAA reads its input from a render target of its own: freed with the rest, as it kept two textures a trip.)
    passes.push({ dispose: () => (aa as unknown as { textureNode: { dispose(): void } }).textureNode.dispose() });
    pipeline.outputNode = aa as unknown as THREE.Node;
    layer.replaceChildren(); hits = [];
    room.hits.forEach((h, k) => hitOver(h, HIT_M.table, { chapter: `${k}`, sound: 'tile' }, true));
    await buildTables();
    await boundInSlices([room.scene, room.haze]);
  };
  const resize = () => { if (!isDrawing) return; renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize);
  /** The status board's lines: each chapter's number, name and stars (none locked), the chapters to come. */
  const statusLines = () => seats.map(q => {
    const m = q.chapter ? all[q.chapter.id] : undefined;
    return { n: q.n, name: q.name, stars: q.state === 'open' && m ? m.stars : null, slots: q.state === 'open' && m ? m.slots : null };
  });

  // The camera: from one view to the next, eased; a slow drift once there. `arrived` is called once a move has ended.
  let from: Shot = overview(camera.aspect, 0), to: Shot = from, movedAt = 0, moveS = MOVE_S, now = 0, busy = false, isDrawing = false;
  /** The press kept for a mission whose world is not ready yet; the last mission played (its flag the way back). */
  let kept: string | null = null, played: string | null = null, lastFrame: THREE.RenderTarget | null = null;
  let flatten: ((u: number) => void) | null = null, arrived: (() => void) | null = null;
  const lookNow = new THREE.Vector3().copy(from.look);
  const moveTo = (shot: Shot, seconds = MOVE_S, along?: (u: number) => void, then?: () => void) => {
    from = { pos: camera.position.clone(), look: lookNow.clone(), fov: camera.fov };
    to = shot; movedAt = now; moveS = seconds; flatten = along ?? null; arrived = then ?? null;
  };
  const jumpTo = (shot: Shot) => { from = to = shot; camera.position.copy(shot.pos); lookNow.copy(shot.look); };
  const place = () => {
    const u = ease((now - movedAt) / moveS), drift = u >= 1 && !busy ? (view === 'table' ? 0.012 : 0.03) : 0;
    camera.position.lerpVectors(from.pos, to.pos, u);
    camera.position.x += Math.sin(now * 0.31) * drift; camera.position.y += Math.sin(now * 0.23 + 1) * drift * 0.5;
    lookNow.lerpVectors(from.look, to.look, u);
    camera.lookAt(lookNow);
    camera.fov = from.fov + (to.fov - from.fov) * u;
    // (The near plane a share of the camera's height over the model's top: 8 mm only where the dive needs it, at the
    // model's ground; at 8 mm everywhere, the depth's precision at the back wall was some 0.5 mm, the boards' faces
    // 0.5 mm off their frames, and they fought on the owner's laptop.)
    camera.near = THREE.MathUtils.clamp((camera.position.y - TABLE.top - NEAR.model) * NEAR.share, NEAR.least, NEAR.most);
    camera.updateProjectionMatrix();
    flatten?.(Math.min(1, (now - movedAt) / moveS));
  };
  const w3 = new THREE.Vector3();
  /** Whether `o`'s parents are all shown (a hit inside a hidden part: the tree down, a lens it lacks). */
  const isShown = (o: THREE.Object3D) => { for (let q = o.parent; q; q = q.parent) if (!q.visible) return false; return true; };
  const placeHits = () => {
    const perPx = (p: THREE.Vector3) => (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.distanceTo(p)) / innerHeight;
    for (const h of hits) {
      h.at.getWorldPosition(w3);
      const side = h.size / perPx(w3), p = w3.clone().project(camera);
      const shown = !busy && p.z < 1 && isShown(h.at) && (h.inRoom ? view === 'room' : view === 'table');
      h.el.style.display = shown ? '' : 'none';
      h.el.style.left = `${((p.x + 1) / 2) * innerWidth - side / 2}px`; h.el.style.top = `${((1 - p.y) / 2) * innerHeight - side / 2}px`;
      h.el.style.width = h.el.style.height = `${side}px`;
    }
  };

  // The upgrade tree: the shelf stand whose tree is up (null: none), and the lens or refit cap picked (the first press
  // picks it, a second on the same buys it: treeLook.ts pressOn).
  let treeAt: string | null = null, treePicked: Pickable | null = null;
  /** The tree up now. */
  const treeNow = () => (treeAt && s ? s.treeOf(treeAt) : null);
  /** Each tree press's sound for what it does next: buy (picked, payable), pick (payable), or refused. */
  const treeSounds = () => {
    const v = treeNow();
    for (const h of hits) {
      const lens = h.el.dataset.lens;
      if (!lens || !v) continue;
      const [path, k] = lens.split(':'), what = { path, k: Number(k) } as Pickable;
      h.el.dataset.sound = !isBuyable(v, what) ? 'refused' : isSame(treePicked, what) ? 'buy' : 'tile';
    }
  };
  /** The tree of stand `offer` up (null: down), nothing picked. */
  const treeUp = (offer: string | null) => { treeAt = offer; treePicked = null; s?.treeUp(offer, null); treeSounds(); standSounds(); };
  /** A press on a lens or the refit cap of the tree up: picked, then bought. */
  const pressTree = (el: HTMLElement) => {
    const v = treeNow(), [path, k] = el.dataset.lens!.split(':'), what = { path, k: Number(k) } as Pickable;
    if (!s || !v) return;
    // (Refused: the tree stays as it is, the pick too; the lens shakes and the lens to buy first pulses, the press's
    // sound the refused one: no words. The owner's bug of 2026-12-02.)
    if (!isBuyable(v, what)) { s.tree?.refuse(what, neededFirst(v, what)); return; }
    const r = pressOn(v, treePicked, what);
    treePicked = r.picked;
    const next = r.buy ? controls.buyTree?.(v.asset, r.buy, chapters[at]!.id) ?? null : null;
    if (next) show(next);
    s.treeUp(treeAt, treePicked);
    treeSounds();
  };
  /** Each stand's sound for what a press does next: its tree up (tile), or, its unowned tree up, buying it (buy, or
   * refused when too dear). */
  const standSounds = () => {
    for (const h of hits) {
      const id = h.el.dataset.offer, o = id ? s?.standOf(id) : null;
      if (!id || !o) continue;
      h.el.dataset.sound = treeAt === id && !o.isHad ? (o.canBuy ? 'buy' : 'refused') : 'tile';
    }
  };
  /** A press on shelf stand `offer`: its tree up (an unowned unit's all locked, its price at the foot); again, an owned
   * unit's tree down, an unowned unit bought (pick-then-confirm). */
  const pressShelf = (offer: string) => {
    const o = s?.standOf(offer), r = pressStand(offer, treeAt, !!o?.isHad, !!s?.treeOf(offer), !!o?.canBuy);
    if (r.up !== treeAt) treeUp(r.up);
    if (r.buy) { const next = controls.buy(offer, chapters[at]!.id); if (next) show(next); }
    standSounds();
  };
  /** The focus on the tree up (treeFocus.ts): its crown's and its stand's frames on the screen and its depth, the blur
   * as far in as the tree has grown. */
  const focusBox = new THREE.Box3(), corner = new THREE.Vector3(), inView = new THREE.Vector3();
  /** The frame on the screen of box `b` (in `o`'s frame; none: `o`'s world bounds) into `into`, and its farthest view
   * depth (m). */
  const frameOf = (o: THREE.Object3D, into: THREE.Vector4, b?: THREE.Box3): number => {
    if (!b) focusBox.setFromObject(o);
    const box = b ?? focusBox;
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0, far = 0;
    for (let k = 0; k < 8; k++) {
      corner.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z);
      if (b) corner.applyMatrix4(o.matrixWorld);
      far = Math.max(far, -inView.copy(corner).applyMatrix4(camera.matrixWorldInverse).z);
      corner.project(camera);
      const u = (corner.x + 1) / 2, v = (1 - corner.y) / 2;
      x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
    }
    into.set(x0, y0, x1, y1);
    return far;
  };
  const focusTree = () => {
    const grown = s?.tree?.grown() ?? 0, stand = s?.treeStand() ?? null;
    FOCUS.amount.value = stand ? grown : 0;
    // (The look's tilt-shift eased off while a tree is up: the tree rises into the frame's top, which it blurs; the
    // focus blurs the rest.)
    if (!busy) TABLE_BLUR.value = TILT.table * (1 - FOCUS.amount.value);
    if (!stand || !s?.tree) return;
    // (The crown's frame, from the standard lens up, and the unit's: the stands beside it on the shelf stay out of both.)
    const crownFar = frameOf(s.tree.crown, FOCUS.crown.value, s.tree.crownBox), unitFar = frameOf(stand, FOCUS.unit.value);
    FOCUS.far.value = Math.max(crownFar, unitFar) + 0.03;
    // (For the pictures' checks: the focus's frames and depths.)
    (hook as TableHook & { focus?: number[] }).focus = [...FOCUS.crown.value.toArray(), ...FOCUS.unit.value.toArray(), crownFar, unitFar];
  };

  // What the presses do.
  /** Tells the outer loop the picked mission (its world built from then), once for each change. */
  /** The place mission `id` is played on: its chapter's area and patch (a mission's own patch where it has one). */
  const placeKeyOf = (id: string) => { const c = chapters.find(q => q.missions.includes(id)); return `${c?.area}/${(missions[id] as Mission & { patch?: string })?.patch ?? c?.patch}`; };
  const tell = () => {
    if (!picked || picked === told) return;
    // (A mission on another place than the world laid in (Lübeck's BRIDGE, on its own patch): that world handed back at
    // once, before the outer loop frees it for the new place's (outerLoop.ts worldFor). Left laid in, the table drew the
    // freed world, washed out over the bay with a seam at its edge, and lit the lamp for a world not the mission's.)
    if (model && placeKeyOf(model.id) !== placeKeyOf(picked)) hideWorld();
    told = picked;
    controls.pick(picked);
  };
  const tableView = () => overview(camera.aspect, room?.x(at) ?? 0);
  const pick = (id: string | null) => {
    if (!s) return;
    const t = id ? modelAt().missions.find(q => q.id === id && q.isOpen) : undefined;
    picked = t?.id ?? picked;
    focused = t?.id ?? null;
    if (kept && kept !== picked) kept = null;
    s.show(modelAt(), picked, now);
    tell();
    view = 'table';
    moveTo(t ? focusOf(s, t.id) : tableView());
  };
  /** Back over the table (from a mission), or out to the room (from over the table). */
  const back = () => {
    kept = null;
    if (view === 'table' && focused) { focused = null; moveTo(tableView()); return; }
    if (view === 'table' || view === 'seat') {
      view = 'room'; focused = null; awaited = -1;
      if (room) moveTo(roomShot(room, seats.length, camera.aspect), ROOM_S);
      // (The room shows every seat: the tables not made yet made now, one after another, their lumps till then.)
      void ensureAll();
    }
  };
  /** Goes to seat `k`'s table from the room: an open chapter's becomes the full table; a locked one's is looked at. */
  const toSeat = (k: number) => {
    const q = seats[k];
    if (!room || !q || busy) return;
    if (q.state !== 'open') { view = 'seat'; awaited = -1; moveTo(seatShot(room, k), ROOM_S); void ensureSeat(k); return; }
    // (Its table not made yet: the camera goes to its seat (its lump) at once, and on to the table once it is made, if
    // the player is still there.)
    if (!tables[k]) {
      view = 'seat'; awaited = k;
      moveTo(seatShot(room, k), ROOM_S);
      void ensureSeat(k).then(() => { if (awaited === k && view === 'seat') { awaited = -1; toSeat(k); } });
      return;
    }
    view = 'table'; focused = null;
    const isNew = k !== at;
    if (isNew) {
      // (Its table stands there already, laid out as in focus, its next mission picked: only the camera moves, the
      // shadow lamp handed over on the way, a world laid into the table left faded out first.)
      if (model) worldLeaving = true; else hideWorld();
      at = k; kept = null;
      s = tables[k] ?? s; sweep = paints[k] ?? null;
      sweep?.clear();
      picked = nextOf(k);
      s?.show(modelAt(), picked, now);
      tell();
      room.focus(k, now);
      tableHits();
    }
    moveTo(overview(camera.aspect, room.x(k)), ROOM_S);
  };
  /** Dives into mission `id`'s model: the hand-over once the camera is at the battle's opening camera, its last frame
   * drawn into a render target. */
  /** The world `tw` drawn as the table's model, over the whole of the relief's cut: laid wherever the room's pass sees
   * the relief's top (relief.ts RELIEF_MARK), lit by the lamp's light the room's pass shows on it (its pool, the flags'
   * shadows); its pass laid into the chain. */
  const showWorld = async (tw: TableWorld, id: string) => {
    if (!s || !pipeline || !worldPass) return;
    const on = s;
    tw.setOnTable(true, s.relief.cut);
    REACH.value.set(tw.box.x0 + tw.box.size / 2, -(tw.box.y0 + tw.box.size / 2), tw.reach);
    worldOn = tw;
    // (The woods' bands chosen for the table's view first: the warm-up builds what the table will draw, not a band
    // made afterwards.)
    tableCamera(worldCam, camera, reliefFrame(s));
    tw.update(worldCam);
    // (Once a world: laid in again at once on the way back from its battles. Stopped if the table hands the world back
    // first: left running, a warm-up drew on through the battle, its targets piling up a trip.)
    if (!warmed.has(tw)) {
      warmStop = new AbortController();
      try { await warmWorld(tw, warmStop.signal); } catch { return; } finally { warmStop = null; }
      warmed.add(tw);
    }
    // (No map of the static sun drawn here: the warm-up's whole draw left it whole, and it keeps through the battles;
    // drawn again at each lay-in, it held the first frame 1 to 1.5 s.)
    // (Not laid into a table the camera has left meanwhile.)
    if (!s || s !== on || worldOn !== tw || !worldPass) return;
    // (The relief left where it is: the world is laid wherever the room sees its top (RELIEF_MARK), no depth test to win.
    // Let down 4 mm under the world instead, its low ground and water sank under the plinth's top (two thirds of Lübeck's
    // table dark at lay-in), and, written into the relief's kept arrays and not put back when the table was freed during
    // a battle, 4 mm more at every return.)
    worldPass.scene = tw.scene;
    model = { tw, cam: worldCam, on, id };
    // (Faded in over the bake from nothing: the frames run WORLD_FADE up.)
    WORLD_FADE.value = 0; worldLeaving = false;
    // (The checks' clock: the world laid into the table (tools/smokeOwner.mjs).)
    (window as unknown as { __tableLaidAt?: number }).__tableLaidAt ??= performance.now();
    lastSeen.fill(NaN);
    canvasWarm = true;
    tellLaid();
    moreStop?.abort();
    const more = (moreStop = new AbortController());
    void tw.warmMore?.(more.signal).catch(() => {}).finally(() => { if (moreStop === more) moreStop = null; });
  };
  /** Every shader the world's pass on the table draws with built before it is laid in, off the screen, a slice a
   * frame, each pipeline made by the GPU's own compiler in the background (as lookView.ts warmBehind does for the
   * battle's passes): laid in at once, it built them all in one frame (1.3 s, and 10.7 s in the smoke). */
  const warmWorld = async (tw: TableWorld, signal: AbortSignal) => {
    const scene = tw.scene;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()), target = new THREE.RenderTarget(Math.max(1, size.x), Math.max(1, size.y));
    // (Through the table's own world pass, its scene swapped in for the warm-up's draws only (the table's frames meanwhile
    // draw the empty stand-in): what three makes for each object in that pass (its pipeline, its render object and
    // bindings) is then what the table's frames find. Through a pass of its own, the first frame with the world made
    // them all again: 1.6 s.)
    // (Drawn by the table's own chain, as its frames draw it: three keys what it builds for an object to the passes
    // drawn before it in the frame (the room's outputs, then the world's); through a chain of its own, the table's first
    // frame with the world built every material again, 1.4 s.)
    const worldNow = worldPass!, warm = pipeline!;
    const pipes = (renderer as unknown as { _pipelines: { updateForRender(r: unknown): void; getForRender(r: unknown, p: Promise<unknown>[] | null): void } })._pipelines;
    const draw = async (shadows = true): Promise<Sent> => {
      const was = renderer.getRenderTarget(), promises: Promise<unknown>[] = [], own = pipes.updateForRender;
      renderer.setRenderTarget(target);
      pipes.updateForRender = r => pipes.getForRender(r, promises);
      worldNow.scene = scene;
      worldDue = true;
      if (shadows) tw.shadowsAgain();
      // (A pass draws once a frame: the table's frame drew this one with the stand-in already, so the warm-up's draw is
      // a frame of its own to three's nodes.)
      (renderer as unknown as { _nodes: { nodeFrame: { frameId: number } } })._nodes.nodeFrame.frameId++;
      try { warm.render(); } finally { pipes.updateForRender = own; renderer.setRenderTarget(was); worldNow.scene = worldHolder; }
      return { wait: Promise.all(promises) };
    };
    try {
      layShare = 0;
      await warmInSlices(scene, draw, signal, f => { layShare = f; }, { overDraw: true });
      // (The table's own frame once more, as it will be drawn: every object as it stands, culled by the camera.)
      // (The static sun's map drawn whole once, by the first: it keeps from then.)
      for (let k = 0; k < 2; k++) { signal.throwIfAborted(); await (await draw(k === 0)).wait; }
    } finally { target.dispose(); }
    // (The GPU let finish the warm-up's work before the world is laid in: laid in at once, its first frames' buffer
    // writes waited on it, 0.5 to 0.7 s each.)
    await (renderer.backend as unknown as { device: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device.queue.onSubmittedWorkDone();
  };
  /** The world handed back (the battle's own again), the relief as it was. */
  const hideWorld = () => {
    // (On the table already while its shaders were built, not yet laid in: handed back all the same.)
    warmStop?.abort();
    moreStop?.abort();
    worldOn?.setOnTable(false);
    worldOn = null; asking = null; woodsFinal = 'no';
    if (worldPass) worldPass.scene = worldHolder;
    model = null; worldLeaving = false; worldless = false; WORLD_FADE.value = 0;
  };
  const dive = (id: string) => new Promise<Handover | null>(done => {
    // (The dive's frames the table's alone: the rest of the warm-up stopped, the battle's rung as it was.)
    moreStop?.abort();
    const f = s?.flags.get(id), t = modelAt().missions.find(q => q.id === id && q.isOpen);
    if (!s || !f?.camera || !t || busy) { done(null); return; }
    const scene = s;
    busy = true; picked = id; kept = null;
    // (The battle's own panel from here: src/game/app.ts.)
    gfx.off();
    scene.show(modelAt(), id, now);
    moveTo(onTable(scene, f.camera, 1), DIVE_S, u => {
      scene.flatten(EXAGGERATION + (1 - EXAGGERATION) * ease((u - FLATTEN_FROM) / (1 - FLATTEN_FROM)), 1 - ease(u / FADE_TO));
      // The landing: the lamp's light giving way to the world's own sun, the table's tilt-shift closing to the
      // battle's, over the last LANDING_S.
      const landing = ease((u - (1 - LANDING_S / DIVE_S)) / (LANDING_S / DIVE_S));
      if (u >= WOODS_FINAL && woodsFinal === 'no') woodsFinal = 'due';
      LAMP.value = 1 - landing;
      TABLE_BLUR.value = TILT.table + (TILT.battle - TILT.table) * landing;
    }, () => {
      place();
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      lastFrame?.dispose();
      lastFrame = new THREE.RenderTarget(size.x, size.y);
      // (What the screen shows: graded, tone-mapped and encoded by the post chain, so drawn from as it is.)
      lastFrame.texture.colorSpace = THREE.SRGBColorSpace;
      renderer.setRenderTarget(lastFrame);
      pipeline!.render();
      renderer.setRenderTarget(null);
      done({ mission: id, camera: { ...f.camera!, at: { ...f.camera!.at } }, fov: BATTLE_FOV, lastFrame });
    });
  });
  /** Hands the table over to the battle: its frames stopped, its presses hidden. */
  const leave = () => { gfx.off(); isDrawing = false; root.style.display = 'none'; hideWorld(); };
  const play = async (id: string) => {
    const h = await dive(id);
    if (!h) return;
    played = id;
    leave();
    controls.play(id, h);
  };
  /** Starts mission `id`: at once when its world is ready and laid into the table; else its press kept (the lamp
   * blinks) until it is (the one-file build laid it in some 40 s after the table showed, and a Start before dived
   * through the old relief). */
  const start = (id: string) => {
    const t = modelAt().missions.find(q => q.id === id && q.isOpen);
    if (!s || busy || !t || view !== 'table') return;
    if (picked !== id) pick(id);
    if (controls.isReady(id) && isLaidIn()) { void play(id); return; }
    kept = id;
    controls.whenReady(id).then(laidIn).then(() => { if (kept === id && isDrawing && !busy) void play(id); }, () => { if (kept === id) kept = null; });
  };
  root.addEventListener('click', e => {
    const hit = (e.target as Element).closest<HTMLElement>('[data-mission],[data-offer],[data-smoke="start"],[data-chapter],[data-lens]');
    if (busy) return;
    if (hit?.dataset.lens) { pressTree(hit); return; }
    if (hit?.dataset.offer) { pressShelf(hit.dataset.offer); return; }
    // (With a tree up, any other press only drops it.)
    if (treeAt) { treeUp(null); return; }
    if (!hit) { if (view === 'table') { focused = null; kept = null; moveTo(tableView()); } else if (view === 'seat') back(); return; }
    if (hit.dataset.chapter) toSeat(Number(hit.dataset.chapter));
    else if (hit.dataset.mission) { if (hit.dataset.mission === focused) start(focused); else pick(hit.dataset.mission); }
    else if (picked) start(picked);
  });
  const onKey = (e: KeyboardEvent) => {
    if (!isDrawing || busy || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (e.key === 'Escape') { if (treeAt) treeUp(null); else back(); }
    else if (view === 'room') { const k = Number(e.key) - 1; if (k >= 0 && k < seats.length) toSeat(k); }
    else if (view === 'table' && (e.key === 'Enter' || e.key === ' ') && picked) { e.preventDefault(); start(picked); }
    else if (view === 'table') { const t = modelAt().missions[Number(e.key) - 1]; if (t?.isOpen) start(t.id); }
  };
  addEventListener('keydown', onKey);
  const show = (next: ChapterModel) => {
    all = { ...all, [next.id]: next };
    // (Every chapter's table: the funds on each one's plate are the company's.)
    tables.forEach((t, k) => { if (t && chapters[k]) t.show(all[chapters[k].id]!, k === at ? picked : nextOf(k), now); });
    room?.status(statusLines());
    standSounds();
    treeSounds();
  };

  // The frames.
  const t0 = performance.now();
  let held: number | null = null, fadedAt = performance.now();
  const lampNow = (): StartLamp => kept ? 'blink' : picked && controls.isReady(picked) && isLaidIn() ? 'lit' : 'dark';
  const frame = async () => {
    if (!room || !pipeline) return;
    now = held ?? (performance.now() - t0) / 1000;
    place();
    hook.lamp = lampNow(); hook.view = view;
    // (For the checks: whether a world is laid into the table, or the place has none to lay.)
    (hook as TableHook & { laid?: string }).laid = model ? 'world' : worldless ? 'none' : worldsOnTable ? 'waiting' : 'off';
    // The world's build shown once Start is pressed: the varnish swept across the table as far as it has got (held
    // through the dive), the kept press's blink quickening, its lamp a step brighter near the end.
    const ready = readiness();
    sweep?.set(kept || busy ? ready : 0, now);
    // (For the checks: how far toward the dive, and how far the sweep shows it (-1: no sweep on this relief).)
    Object.assign(hook, { toward: ready, swept: sweep?.shown() ?? -1 });
    s?.lamp(hook.lamp, ready);
    // (Every chapter's table moves as the one in focus does: its tanks, its turning models.)
    for (const [k, t] of tables.entries()) {
      if (!t) continue;
      if (risingAt[k]! >= 0) { const u = (now - risingAt[k]!) / RISE_S; t.dressed(u); if (u >= 1) risingAt[k] = -1; }
      t.update(now);
    }
    // The world laid in faded in over the bake, or out as the camera leaves its table (then handed back).
    if (model) {
      // (At most a 30th of a second's step a frame: the lay-in's own frame is a long one, and it faded the whole way in it.)
      const to = worldLeaving ? 0 : 1, step = Math.min(1 / 30, (performance.now() - fadedAt) / 1000) / WORLD_FADE_S;
      WORLD_FADE.value += Math.sign(to - WORLD_FADE.value) * Math.min(Math.abs(to - WORLD_FADE.value), step);
      if (worldLeaving && WORLD_FADE.value <= 0) hideWorld();
    }
    fadedAt = performance.now();
    room.update(now);
    focusTree();
    if (!model && s && picked && asking !== picked && controls.isReady(picked) && controls.world && worldsOnTable) {
      const id = asking = picked;
      // (A place with no world to lay in lets a kept Start go: it dives into the relief, as it always did.)
      const asked = controls.world(id), none = () => { worldless = true; tellLaid(); };
      worldless = false;
      if (!asked) none();
      void asked?.then(tw => { if (!tw) { none(); return; } if (asking === id && s) return showWorld(tw as TableWorld, id); }, none);
    }
    if (model) {
      tableCamera(model.cam, camera, reliefFrame(model.on));
      // (Drawn again when the camera moved (the dive, a pan along the room) or the world was just laid in.)
      worldDue = worldMoved(model.cam);
      // (The woods chosen again at most every WOODS_EVERY s while the camera moves, and once when it stops: three sends
      // a band's whole instance buffer at each choice, a megabyte a mesh, and chosen every frame of the dive they sent
      // 13 MB a frame, 2.4 GB a dive, still queued when the battle's first frames waited behind it.)
      const at = performance.now() / 1000;
      if (worldDue) woodsStale = true;
      // (Near the dive's end, one choice from where it lands, and none after: the battle, its camera where the dive's
      // ends, then finds its woods chosen; chosen by both, the hand-over's frames queued 28 MB of buffers at once.)
      if (woodsFinal === 'due') { model.tw.update(model.cam); woodsFinal = 'done'; woodsStale = false; } else if (woodsFinal === 'no' && woodsStale && (!worldDue || at - woodsAt >= WOODS_EVERY)) { model.tw.update(model.cam); woodsAt = at; woodsStale = worldDue; }
    }
    // (Once, the world laid in: the table's last quad in its last frame's format, made in the background.)
    if (canvasWarm && model) { canvasWarm = false; warmLastFrame(); }
    // (With the world laid in, any shader still unbuilt (one the warm-up could not reach) is built by the GPU's compiler
    // in the background, its object left out of the frames until then, never built inside a frame: three made 15 such
    // pipelines at once in the first frames, and the frames waited 1 to 3 s on them.)
    if (model) {
      const own = tablePipes.updateForRender;
      tablePipes.updateForRender = r => tablePipes.getForRender(r, lateBuilds);
      try { asTable(() => pipeline!.render()); } finally { tablePipes.updateForRender = own; }
      lateBuilds.length = 0;
    } else asTable(() => pipeline!.render());
    placeHits();
    if (arrived && now - movedAt >= moveS) { const a = arrived; arrived = null; a(); }
  };
  /** Each frame's time from the last drawn one, ms (the pictures' measure: the page's own pace, nothing waited for). */
  const paces: number[] = [];
  let lastAt = 0;
  // The graphics panel (G) and the stats overlay at the table (tableGraphics.ts): the picture's size put in at once;
  // the shadows and the occlusion, built with the room, kept for its next build; every setting handed to the battle's
  // view built behind the table.
  const gfx = tableGraphics({
    canvas,
    apply: r => { if (heldRung) return; rung = { ...rung, scale: r.scale, hiDpi: r.hiDpi }; takeSize(); resize(); },
    world: r => controls.graphics?.(r),
    paceMs: () => { const last = paces.slice(-30); return last.length ? last.reduce((a, b) => a + b, 0) / last.length : 0; },
    counts: () => ({ draws: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles }),
  });
  const loop = () => {
    if (!isDrawing) return;
    const n = performance.now();
    if (lastAt) { paces.push(n - lastAt); if (paces.length > 4000) paces.shift(); }
    lastAt = n;
    gfx.begin();
    void frame().then(() => { gfx.end(); requestAnimationFrame(loop); });
  };
  /** Draws again from its first frame: the renderer set for the table, the screen shown, the frames running; the far
   * tables built behind it. */
  const draw = async () => {
    const chosen = gfx.on();
    rung = heldRung ?? chosen;
    takeRenderer(); resize();
    root.style.display = '';
    isDrawing = true;
    await frame();
    requestAnimationFrame(loop);
  };
  /** Plays seat `k`'s unlocking: the camera out to the room, then pushed in on it while the lamp catches, the sheet comes
   * off, the paint sweeps and the board clears (the sound's cue on the page: `strike:unlock`); `then` after it. */
  const unlockBeat = (k: number, then?: () => void) => {
    // (Its relief and its table made first, where its chapter was never turned to.)
    if (!seatBuilt.has(k) || !tables[k]) { void ensureSeat(k).then(() => { if (tables[k]) unlockBeat(k, then); else then?.(); }); return; }
    if (!room) return;
    const r = room;
    view = 'room'; focused = null;
    moveTo(roomShot(r, seats.length, camera.aspect), ROOM_S, undefined, () => {
      r.unlock(k, now);
      // (Told with its beat, s from now, for Sound's cues: the padlock springs and lands, the lamp catches, the sheet is
      // pulled off, the paint sweeps, the board clears: room.ts UNLOCK.)
      dispatchEvent(new CustomEvent('strike:unlock', { detail: { chapter: seats[k]?.chapter?.id ?? null, beat: UNLOCK } }));
      // (Its chapter's table in place of the plaster relief once the paint has swept it (the same relief, in the same
      // place), what stands round the model rising in.)
      let isRevealed = false;
      moveTo(seatShot(r, k, true), UNLOCK.end, u => {
        if (isRevealed || u * UNLOCK.end < UNLOCK.board) return;
        isRevealed = true;
        r.reveal(k); tables[k]?.dressed(0); risingAt[k] = now;
      }, () => {
        seats = seats.map((q, j) => (j === k ? { ...q, state: 'open' } : q));
        room?.status(statusLines());
        view = 'seat';
        then?.();
      });
    });
  };

  await build();
  // Behind the loading screen, the room warmed as prepare() warms it (its first frames held the page about 1 s writing
  // its textures, then 0.7 s on the GPU): the break the owner allows at the page's load, none once it shows.
  await warmRoom();
  tell();
  jumpTo(tableView());
  Object.assign(hook, {
    pick, start, dive,
    room: () => { view = 'table'; focused = null; back(); },
    paces: () => paces.splice(0),
    seat: toSeat,
    unlock: (k: number) => unlockBeat(k),
    // (A result opening seat `k` rehearsed, its battle left out: the seat locked as takeOn locks it, made ready and the
    // room warmed as prepare() does behind the result, then its unlocking played as open() plays it.)
    afterResult: async (k: number) => {
      seats = seats.map((q, j) => (j === k ? { ...q, state: 'locked' } : q));
      await readyToOpen(k);
      await warmRoom();
      return performance.now();
    },
    project: (x: number, y: number) => { const v = s!.world(s!.relief.at(x, y, 0, s!.relief.mesh.scale.y * EXAGGERATION)).project(camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; },
    camera: () => ({ dist: camera.position.distanceTo(lookNow) / s!.relief.scale, el: Math.asin((camera.position.y - lookNow.y) / camera.position.distanceTo(lookNow)), fov: camera.fov, aspect: camera.aspect, ex: s!.relief.mesh.scale.y }),
    at: (sec: number | null) => { held = sec; },
    // (The checks' read-out of the world on the table (tools/diveShots.mjs): whether it is laid in.)
    ...({ model: () => ({ shown: !!model }) } as object),
    frames: async (n: number) => {
      let cpu = 0, worst = 0, gpuMs = 0, gpuN = 0;
      for (let k = 0; k < n; k++) {
        // (Not over the battle once the table has handed over.)
        if (!isDrawing) break;
        const a = performance.now();
        await frame();
        // (The GPU waited for: the frame's work done before its time is taken.)
        await (renderer.backend as unknown as { device: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device.queue.onSubmittedWorkDone();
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
  (window as unknown as { __tableShownAt?: number }).__tableShownAt ??= performance.now();
  hook.tree = () => ({ at: treeAt, grown: s?.tree?.grown() ?? 0, picked: treePicked ? `${treePicked.path}:${treePicked.k}` : null, refusedAt: s?.tree?.refusedAt() ?? NaN });
  hook.builtMs = Math.round(performance.now() - startedAt);
  hook.ready = true;

  /** The progress after a result taken on: every chapter's model, the chapter in focus, the seats. A chapter the result
   * opened is unlocked in the room, not found open: its seat built locked (its stars got of those needed now full),
   * then played open. Returns that chapter's seat (-1: none). (Twice over, prepare's then open's, the same.) */
  const takeOn = (o: Pick<TableOpening, 'models' | 'focus'>) => {
    const before = seats;
    all = o.models;
    at = Math.max(0, chapters.findIndex(c => c.id === o.focus));
    const fresh = seatsOf(chapters, all), opened = fresh.findIndex((q, k) => q.state === 'open' && before[k]?.state === 'locked');
    seats = fresh.map((q, k) => (k === opened ? { ...q, state: 'locked' } : q));
    return opened;
  };
  /** A prepare() still running (its build in slices): open() waits for it, so it never finds a half-built table (an
   * "again" pressed mid-rebuild read a scene not made yet: smoke:owner's "reading 'flags'"). */
  let preparing: Promise<void> | null = null;
  /** The table built behind the result, and one frame drawn (prepare). */
  const prepareNow = async (o: Pick<TableOpening, 'models' | 'focus'>) => {
    const opened = takeOn(o);
    if (!room) await build();
    await readyToOpen(opened);
    // The room drawn through its real chain into a target never shown, a few meshes a frame (Rendering's warmInSlices,
    // the battle world's way): its shaders made now, behind the result, not in open()'s first frames; in one draw, three's
    // node building held a frame 100 to 150 ms.
    await warmRoom();
  };
  /** The chapter a result opens (seat `opened`, -1 none) made ready behind the result: its table and its relief made
   * now, its shaders with the room's, so its unlocking plays at once (made only when its unlock was asked, a cold seat
   * held the unlock 2.4 s for Lübeck and 3.3 s for the Harz, frames to 600 ms, 2026-12-01). */
  const readyToOpen = async (opened: number) => { if (opened >= 0) await ensureSeat(opened); };
  /** The room's textures sent and its shaders made, a slice a frame, off the screen (prepare(), and the page's first
   * table behind the loading screen). */
  // (Declared as functions: the first table calls them before this point.)
  async function warmRoom(): Promise<void> {
    if (!room || !pipeline || !s) return;
    const scene = s, chain = pipeline;
    jumpTo(overview(camera.aspect, room.x(at)));
    scene.show(modelAt(), picked, now); scene.lamp('dark');
    // (Each texture's first upload one after another, not all inside the first draw: the page's first table spent
    // 664 ms of one frame writing them, the Architect measured.)
    await uploadInSlices(renderer, room.scene, undefined, [room.haze]);
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()), warm = new THREE.RenderTarget(size.x, size.y);
    try { await warmInSlices(room.scene, () => warmDraw(chain, warm)); } finally { warm.dispose(); }
    // (The GPU's own share of it, the pipelines' and uploads' last work, done before the table is shown.)
    await (renderer.backend as unknown as { device: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device.queue.onSubmittedWorkDone();
  }
  /** One warm draw of `chain` into `warm`: the renderer set as the table sets it (its tone mapping and shadows: each
   * render object's key holds them, and a draw with the battle's would be built again in open()) for this draw only, the
   * battle drawing behind the result between; its pipelines made off the main thread (three's async hook, as the look's
   * warm-up does), waited for. */
  async function warmDraw(chain: THREE.RenderPipeline, warm: THREE.RenderTarget): Promise<void> {
    const was = { tone: renderer.toneMapping, exposure: renderer.toneMappingExposure, shadows: renderer.shadowMap.enabled, target: renderer.getRenderTarget() };
    const r = renderer as unknown as { _pipelines: { updateForRender(o: unknown): void; getForRender(o: unknown, p: Promise<unknown>[] | null): void }; _nodes: { nodeFrame: { frameId: number } } };
    const pipes = r._pipelines, own = pipes.updateForRender, promises: Promise<unknown>[] = [];
    renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = GRADE.exposure; renderer.shadowMap.enabled = rung.shadows || rung.staticShadows;
    // (A pass draws once a node frame: moved on, so this draw is not skipped as the battle's frame's.)
    r._nodes.nodeFrame.frameId++;
    renderer.setRenderTarget(warm);
    pipes.updateForRender = o => pipes.getForRender(o, promises);
    try { chain.render(); } finally {
      pipes.updateForRender = own;
      renderer.setRenderTarget(was.target);
      renderer.toneMapping = was.tone; renderer.toneMappingExposure = was.exposure; renderer.shadowMap.enabled = was.shadows;
    }
    await Promise.all(promises);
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
      const opened = takeOn(o);
      if (!room) await build();
      busy = false; kept = null; view = 'table';
      const back = played && s!.flags.get(played) ? played : null;
      picked = back ?? modelAt().missions.find(t => t.isNext)?.id ?? picked;
      focused = picked;
      show(modelAt());
      tell();
      // From where the battle's camera ended, out to the mission's flag: the dive backwards.
      const scene = s!, next = o.next;
      jumpTo(onTable(scene, o.from, 1));
      // (The screen's time brought to now before the move starts: it only moves when a frame is drawn, and it stood where
      // the dive left it, so after the rebuild the pull-out counted as long over and its first frame was the flag's.)
      now = held ?? (performance.now() - t0) / 1000;
      scene.flatten(1, 0);
      const after = () => { if (opened >= 0) unlockBeat(opened, next ? () => { toSeat(at); start(next); } : undefined); else if (next) start(next); };
      moveTo(picked ? focusOf(scene, picked) : tableView(), DIVE_S, u => {
        scene.flatten(1 + (EXAGGERATION - 1) * ease(u / (1 - FLATTEN_FROM)), ease((u - FADE_TO) / (1 - FADE_TO)));
        // (The landing undone over the way up's first LANDING_S: the lamp's light back, the table's tilt-shift.)
        const up = ease(u / (LANDING_S / DIVE_S));
        LAMP.value = up;
        TABLE_BLUR.value = TILT.battle + (TILT.table - TILT.battle) * up;
      }, after);
      await draw();
      // (And started again once that first frame is drawn: what its drawing cost, its shaders made, is not the move's.)
      if (held === null) movedAt = (performance.now() - t0) / 1000;
    },
    dispose() {
      gfx.off();
      isDrawing = false;
      root.style.display = 'none';
      layer.replaceChildren(); hits = [];
      if (s) freeScene(s.group);
      if (room) { freeScene(room.scene); freeScene(room.haze); }
      pipeline?.dispose(); scenePass?.dispose();
      for (const q of passes) q.dispose();
      passes = [];
      lastFrame?.dispose(); lastFrame = null;
      tables = []; paints = []; risingAt = [];
      s = null; room = null; pipeline = null; scenePass = null; flatten = null; arrived = null;
    },
  };
  // A trip to the battle and back without the battle (the memory check's): the dive, the screen freed, opened again
  // from the dive's end; the ms the way back took to its first frame, and the renderer's counts after it.
  (hook as TableHook & { trip(id: string): Promise<unknown> }).trip = async (id: string) => {
    const h = await dive(id);
    if (!h) return null;
    played = id; leave();
    screen.dispose();
    const a = performance.now();
    await screen.open({ from: h.camera, models: all, focus: chapters[at]!.id });
    const mem = renderer.info.memory as { geometries: number; textures: number };
    return { backMs: Math.round(performance.now() - a), geometries: mem.geometries, textures: mem.textures };
  };
  // The rebuild behind the result measured (the one-page round trip's): the dive, the screen freed, prepare() run while the
  // page's frames are timed (none drawn by the table, as behind the result), then open(); its time and the longest gap.
  (hook as TableHook & { prepareTrip(id: string): Promise<unknown> }).prepareTrip = async (id: string) => {
    const h = await dive(id);
    if (!h) return null;
    played = id; leave();
    screen.dispose();
    const gaps: number[] = [];
    let last = performance.now(), on = true;
    const tick = (n: number) => { gaps.push(n - last); last = n; if (on) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const a = performance.now();
    await screen.prepare!({ models: all, focus: chapters[at]!.id });
    const prepareMs = Math.round(performance.now() - a);
    on = false;
    const b = performance.now();
    await screen.open({ from: h.camera, models: all, focus: chapters[at]!.id });
    return { prepareMs, worstGap: Math.round(Math.max(...gaps)), over25: gaps.filter(g => g > 25).length, frames: gaps.length, openMs: Math.round(performance.now() - b) };
  };
  return screen;
}
