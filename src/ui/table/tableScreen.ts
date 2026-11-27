/**
 * The chapter screen as a sand table (a video game; the owner's pick of 2026-11-27): the table's scene
 * (tableScene.ts) drawn on the page's one renderer (src/game/gpu.ts), under the look's own grade
 * (src/render/look/grade.ts), with its camera and its controls. One page from the table to the battle and back (the
 * one-page plan, src/game/stage.ts): nothing here loads a page.
 *
 * - The camera opens over the whole table and drifts; a press on a flag picks its mission and eases the camera to it
 *   (the mission plate shows its stars); Escape, or a press beside everything, goes back over the table. Each pick, and
 *   the suggested mission once at the opening, is told to the outer loop (`controls.pick`), which builds its world.
 * - The start key's lamp says whether the picked mission's world is ready: dark while it is built, lit once it is. The
 *   start key, a second press on the picked flag, Enter or Space, or a mission's number key starts it: at once when
 *   its world is ready; else the press is kept (the lamp blinks) and the start follows the moment it is, never a wait
 *   half-way. The camera dives into the model and ends at the battle's opening camera (src/game/opening.ts), the
 *   heights easing from the model's raise to the real ground's over the last part (agreed with Rendering); its last
 *   frame drawn into a render target, the hand-over goes to the battle in memory (`controls.play`).
 * - After the battle (`open`): the table built again if it was freed, its camera starts where the battle's ended and
 *   pulls out to the mission's flag; with `next`, it then starts that mission (Retry, Next: the lead's ruling).
 * - A press on a desk model buys its offer (when the funds allow).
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
import { pass } from 'three/tsl';
import type { Gpu } from '../../game/gpu';
import type { ChapterModel } from '../../game/outerModel';
import type { Handover, TableControls, TableOpening, TableScreen } from '../../game/stage';
import type { CameraState } from '../../render/view';
import { GRADE, graded } from '../../render/look/grade';
import { ktx2Loader } from '../../render/look/ktx2';
import { RUNGS } from '../../render/look/quality';
import type { Balance } from '../../rules/battle';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import { EXAGGERATION } from './relief';
import { loadTableKit } from './tableArt';
import { buildTable, TABLE, type StartLamp, type TableScene } from './tableScene';

/** A view of the camera: where it stands, what it looks at, its field of view (deg). */
interface Shot { pos: THREE.Vector3; look: THREE.Vector3; fov: number }

/** How long the camera takes to a mission and back over the table, and the dive, s; the dive's share in which the
 * heights ease to the real ground's, and in which the flags fade. */
const MOVE_S = 1.1, DIVE_S = 1.8, FLATTEN_FROM = 0.6, FADE_TO = 0.5;
/** The battle's field of view (src/render/view.ts), deg. */
const BATTLE_FOV = 35;
/** The hit areas' sizes round each thing's middle, m on the table: a flag's pennant, an offer's model, the start key. */
const HIT_M = { flag: 0.12, offer: 0.15, start: 0.17 } as const;

/** The screen's hook for the pictures and the measures. */
interface TableHook {
  ready: boolean; builtMs?: number; rung: number; lamp: StartLamp;
  pick(id: string | null): void; start(id: string): void; dive(id: string): Promise<Handover | null>;
  frames(n: number): Promise<{ cpuMs: number; worstMs: number; gpuMs: number | null }>; at(s: number): void;
  project(x: number, y: number): { x: number; y: number }; camera(): { dist: number; el: number; fov: number; aspect: number; ex: number };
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

/** The view over the whole table (the shelf along the frame's bottom, the plates at its sides). */
function overview(aspect: number): Shot {
  // (A narrower screen stands back, so the plates stay in.)
  const back = Math.max(1, 1.78 / aspect);
  return { pos: new THREE.Vector3(-0.08, 0.95 + 1.45 * back, 0.4 + 2.5 * back), look: new THREE.Vector3(-0.08, TABLE.top, -0.02), fov: 40 };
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

/** Frees what `scene` holds on the GPU: its geometries, materials and their textures. */
function freeScene(scene: THREE.Scene): void {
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
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) textures.add(v);
      mat.dispose();
    }
  });
  for (const t of textures) t.dispose();
  // (Emptied too: whatever still holds the scene object then holds nothing heavy.)
  scene.clear();
}

/** The sand table in `host`, drawn on the page's `gpu`, for chapter `c` (its missions, the table `b` they are laid
 * over), showing model `m`; `controls` what its picks and presses call. */
export async function tableScreen(host: HTMLElement, c: Chapter, missions: Readonly<Record<string, Mission>>, b: Balance, m: ChapterModel, controls: TableControls, gpu: Gpu): Promise<TableScreen> {
  const hook: TableHook = { ready: false, rung: 0, lamp: 'dark', pick: () => {}, start: () => {}, dive: async () => null, frames: async () => ({ cpuMs: 0, worstMs: 0, gpuMs: null }), at: () => {}, project: () => ({ x: 0, y: 0 }), camera: () => ({ dist: 0, el: 0, fov: 0, aspect: 1, ex: 1 }) };
  (window as unknown as { __table: TableHook }).__table = hook;
  const startedAt = performance.now(), { renderer, canvas } = gpu;
  const root = host.appendChild(Object.assign(document.createElement('div'), { className: 'table-screen' }));
  // (Over the page's canvas, see-through: the picture is the canvas's; only the hit areas are this screen's.)
  // (Its own layer, so the page's canvas, added to the page whenever it is made, never covers the presses.)
  root.style.cssText = 'position:fixed;inset:0;overflow:hidden;z-index:1';
  if (!canvas.style.position) canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  const query = new URLSearchParams(location.search), timing = query.has('timing');
  const info = (renderer.backend as unknown as { device?: { adapterInfo?: { vendor?: string; isFallbackAdapter?: boolean } } }).device?.adapterInfo;
  const rungAt = query.has('rung') ? Math.min(RUNGS.length - 1, Math.max(0, Number(query.get('rung')) || 0)) : info?.isFallbackAdapter || /intel/i.test(info?.vendor ?? '') ? 4 : 0, rung = RUNGS[rungAt]!;
  hook.rung = rungAt;
  /** The renderer set for the table (each screen sets its own when it starts drawing: src/game/gpu.ts). */
  const takeRenderer = () => {
    renderer.setPixelRatio(rung.scale * (rung.hiDpi ? devicePixelRatio : 1));
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = GRADE.exposure;
    renderer.shadowMap.enabled = rung.shadows || rung.staticShadows;
  };
  takeRenderer();
  ktx2Loader(renderer);
  await loadTableKit();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.008, 40);

  // The hit areas over the picture (made again with each build of the scene).
  const layer = root.appendChild(Object.assign(document.createElement('div'), { className: 'table-hits' }));
  layer.style.cssText = 'position:absolute;inset:0';
  let hits: { el: HTMLButtonElement; at: THREE.Object3D; size: number }[] = [];
  const hitOver = (at: THREE.Object3D, size: number, data: Record<string, string>) => {
    const el = layer.appendChild(document.createElement('button'));
    el.style.cssText = 'position:absolute;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none';
    Object.assign(el.dataset, data);
    hits.push({ el, at, size });
    return el;
  };

  // The scene and its post chain: built now, freed after a dive (`dispose`), built again for `open`.
  let s: TableScene | null = null, scenePass: ReturnType<typeof pass> | null = null, pipeline: THREE.RenderPipeline | null = null;
  const build = async () => {
    s = await buildTable(c, missions, b, model, renderer.shadowMap.enabled);
    scenePass = pass(s.scene, camera, { samples: rung.scale >= 0.6 ? 4 : 0 });
    pipeline = new THREE.RenderPipeline(renderer);
    // The look's grade over the table; MSAA where the rung draws near full size.
    pipeline.outputNode = graded(scenePass.getTextureNode('output').rgb) as THREE.Node;
    layer.replaceChildren(); hits = [];
    for (const [id, f] of s.flags) hitOver(f.hit, HIT_M.flag, { mission: id, sound: 'tile' });
    for (const [id] of s.shelf) hitOver(s.shelf.get(id)!.hit, HIT_M.offer, { offer: id, sound: 'buy' });
    hitOver(s.start.hit, HIT_M.start, { smoke: 'start', sound: 'tile' });
  };
  const resize = () => { if (!isDrawing) return; renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize);

  // The camera: from one view to the next, eased; a slow drift once there. `arrived` is called once a move has ended.
  let model = m, picked: string | null = m.missions.find(t => t.isNext)?.id ?? null, focused: string | null = null, told: string | null = null;
  let from: Shot = overview(camera.aspect), to: Shot = from, movedAt = 0, moveS = MOVE_S, now = 0, busy = false, isDrawing = false;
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
    const u = ease((now - movedAt) / moveS), drift = u >= 1 && !busy ? 0.012 : 0;
    camera.position.lerpVectors(from.pos, to.pos, u);
    camera.position.x += Math.sin(now * 0.31) * drift; camera.position.y += Math.sin(now * 0.23 + 1) * drift * 0.5;
    lookNow.lerpVectors(from.look, to.look, u);
    camera.lookAt(lookNow);
    camera.fov = from.fov + (to.fov - from.fov) * u;
    camera.updateProjectionMatrix();
    flatten?.(Math.min(1, (now - movedAt) / moveS));
  };
  const w3 = new THREE.Vector3();
  const placeHits = () => {
    const perPx = (p: THREE.Vector3) => (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.distanceTo(p)) / innerHeight;
    for (const h of hits) {
      h.at.getWorldPosition(w3);
      const side = h.size / perPx(w3), p = w3.clone().project(camera), shown = !busy && p.z < 1 && h.at.parent?.visible !== false;
      h.el.style.display = shown ? '' : 'none';
      h.el.style.left = `${((p.x + 1) / 2) * innerWidth - side / 2}px`; h.el.style.top = `${((1 - p.y) / 2) * innerHeight - side / 2}px`;
      h.el.style.width = h.el.style.height = `${side}px`;
    }
  };

  // What the presses do.
  /** Tells the outer loop the picked mission (its world built from then), once for each change. */
  const tell = () => { if (picked && picked !== told) { told = picked; controls.pick(picked); } };
  const pick = (id: string | null) => {
    if (!s) return;
    const t = id ? model.missions.find(q => q.id === id && q.isOpen) : undefined;
    picked = t?.id ?? picked;
    focused = t?.id ?? null;
    if (kept && kept !== picked) kept = null;
    s.show(model, picked, now);
    tell();
    moveTo(t ? focusOf(s, t.id) : overview(camera.aspect));
  };
  /** Dives into mission `id`'s model: the hand-over once the camera is at the battle's opening camera, its last frame
   * drawn into a render target. */
  const dive = (id: string) => new Promise<Handover | null>(done => {
    const f = s?.flags.get(id), t = model.missions.find(q => q.id === id && q.isOpen);
    if (!s || !f?.camera || !t || busy) { done(null); return; }
    const scene = s;
    busy = true; picked = id; kept = null;
    scene.show(model, id, now);
    moveTo(onTable(scene, f.camera, 1), DIVE_S, u => scene.flatten(EXAGGERATION + (1 - EXAGGERATION) * ease((u - FLATTEN_FROM) / (1 - FLATTEN_FROM)), 1 - ease(u / FADE_TO)), () => {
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
  const leave = () => { isDrawing = false; root.style.display = 'none'; };
  const play = async (id: string) => {
    const h = await dive(id);
    if (!h) return;
    played = id;
    leave();
    controls.play(id, h);
  };
  /** Starts mission `id`: at once when its world is ready; else its press kept (the lamp blinks) until it is. */
  const start = (id: string) => {
    const t = model.missions.find(q => q.id === id && q.isOpen);
    if (!s || busy || !t) return;
    if (picked !== id) pick(id);
    if (controls.isReady(id)) { void play(id); return; }
    kept = id;
    controls.whenReady(id).then(() => { if (kept === id && isDrawing && !busy) void play(id); }, () => { if (kept === id) kept = null; });
  };
  root.addEventListener('click', e => {
    const at = (e.target as Element).closest<HTMLElement>('[data-mission],[data-offer],[data-smoke="start"]');
    if (busy) return;
    if (!at) { focused = null; kept = null; moveTo(overview(camera.aspect)); return; }
    if (at.dataset.mission) { if (at.dataset.mission === focused) start(focused); else pick(at.dataset.mission); }
    else if (at.dataset.offer) { const next = controls.buy(at.dataset.offer); if (next) show(next); }
    else if (picked) start(picked);
  });
  const onKey = (e: KeyboardEvent) => {
    if (!isDrawing || busy || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (e.key === 'Escape') { focused = null; kept = null; moveTo(overview(camera.aspect)); }
    else if ((e.key === 'Enter' || e.key === ' ') && picked) { e.preventDefault(); start(picked); }
    else { const t = model.missions[Number(e.key) - 1]; if (t?.isOpen) start(t.id); }
  };
  addEventListener('keydown', onKey);
  const show = (next: ChapterModel) => {
    model = next;
    s?.show(model, picked, now);
    for (const h of hits) if (h.el.dataset.offer) h.el.dataset.sound = next.offers.find(o => o.id === h.el.dataset.offer)?.canBuy ? 'buy' : 'refused';
  };

  // The frames.
  const t0 = performance.now();
  let held: number | null = null;
  const lampNow = (): StartLamp => kept ? 'blink' : picked && controls.isReady(picked) ? 'lit' : 'dark';
  const frame = async () => {
    if (!s || !pipeline) return;
    now = held ?? (performance.now() - t0) / 1000;
    place();
    hook.lamp = lampNow();
    s.lamp(hook.lamp);
    s.update(now);
    pipeline.render();
    placeHits();
    if (arrived && now - movedAt >= moveS) { const a = arrived; arrived = null; a(); }
  };
  const loop = () => { if (!isDrawing) return; void frame().then(() => requestAnimationFrame(loop)); };
  /** Draws again from its first frame: the renderer set for the table, the screen shown, the frames running. */
  const draw = async () => {
    takeRenderer(); resize();
    root.style.display = '';
    isDrawing = true;
    await frame();
    requestAnimationFrame(loop);
  };

  await build();
  show(m);
  tell();
  jumpTo(overview(camera.aspect));
  Object.assign(hook, {
    pick, start, dive,
    project: (x: number, y: number) => { const v = s!.world(s!.relief.at(x, y, 0, s!.relief.mesh.scale.y * EXAGGERATION)).project(camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; },
    camera: () => ({ dist: camera.position.distanceTo(lookNow) / s!.relief.scale, el: Math.asin((camera.position.y - lookNow.y) / camera.position.distanceTo(lookNow)), fov: camera.fov, aspect: camera.aspect, ex: s!.relief.mesh.scale.y }),
    at: (sec: number) => { held = sec; },
    frames: async (n: number) => {
      let cpu = 0, worst = 0, gpuMs = 0, gpuN = 0;
      for (let k = 0; k < n; k++) {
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
  // Drawn: the look's loading screen (look/game.html) goes only now, so the page is never a black void while the table
  // is built; and the checks' hook is set (tools/smokeOwner.mjs looks for a drawn screen).
  document.getElementById('loading')?.remove();
  root.dataset.smoke = 'chapter';
  hook.builtMs = Math.round(performance.now() - startedAt);
  hook.ready = true;

  const screen: TableScreen = {
    show,
    async open(o: TableOpening) {
      // (One chapter's table for now: its own model; the map room, after, shows every chapter's and moves to `focus`.)
      model = o.models[c.id] ?? model;
      if (!s) await build();
      busy = false; kept = null;
      const back = played && s!.flags.get(played) ? played : null;
      picked = back ?? model.missions.find(t => t.isNext)?.id ?? picked;
      focused = picked;
      show(model);
      tell();
      // From where the battle's camera ended, out to the mission's flag: the dive backwards.
      const scene = s!;
      jumpTo(onTable(scene, o.from, 1));
      scene.flatten(1, 0);
      const next = o.next;
      moveTo(picked ? focusOf(scene, picked) : overview(camera.aspect), DIVE_S, u => scene.flatten(1 + (EXAGGERATION - 1) * ease(u / (1 - FLATTEN_FROM)), ease((u - FADE_TO) / (1 - FADE_TO))), next ? () => start(next) : undefined);
      await draw();
    },
    dispose() {
      isDrawing = false;
      root.style.display = 'none';
      layer.replaceChildren(); hits = [];
      if (s) freeScene(s.scene);
      pipeline?.dispose(); scenePass?.dispose();
      lastFrame?.dispose(); lastFrame = null;
      s = null; pipeline = null; scenePass = null; flatten = null; arrived = null;
    },
  };
  // A trip to the battle and back without the battle (the memory check's): the dive, the table freed, opened again from
  // the dive's end; the ms the way back took to its first frame, and the renderer's counts after it.
  (hook as TableHook & { trip(id: string): Promise<unknown> }).trip = async (id: string) => {
    const h = await dive(id);
    if (!h) return null;
    played = id; leave();
    screen.dispose();
    const a = performance.now();
    await screen.open({ from: h.camera, models: { [c.id]: model }, focus: c.id });
    const mem = renderer.info.memory as { geometries: number; textures: number };
    return { backMs: Math.round(performance.now() - a), geometries: mem.geometries, textures: mem.textures, heapMb: Math.round(((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1e6) };
  };
  return screen;
}
