/**
 * The chapter screen as a sand table (a video game; the owner's pick of 2026-11-27): the table's scene
 * (tableScene.ts) drawn by the game's renderer, under the look's own grade (src/render/look/grade.ts), with its
 * camera and its controls.
 *
 * - The camera opens over the whole table and drifts; a press on a flag picks its mission and eases the camera to it
 *   (the mission plate shows its stars); Escape, or a press beside everything, goes back over the table.
 * - The start key, a second press on the picked flag, Enter or Space, or a mission's number key starts it: the camera
 *   dives into the model and ends at the battle's opening camera (src/game/opening.ts), the heights easing from the
 *   model's raise to the real ground's over the last part (agreed with Rendering); then the hand-over is left
 *   (src/game/handover.ts) and the mission's page loads.
 * - Opened again after a mission (its hand-over left), the camera starts where that dive ended and pulls out.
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
import type { ChapterModel } from '../../game/outerModel';
import { clearHandover, handoverLeft, leaveHandover, type Handover } from '../../game/handover';
import type { CameraState } from '../../render/view';
import { GRADE, graded } from '../../render/look/grade';
import { ktx2Loader } from '../../render/look/ktx2';
import { RUNGS } from '../../render/look/quality';
import type { Balance } from '../../rules/battle';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import { EXAGGERATION } from './relief';
import { loadTableKit } from './tableArt';
import { buildTable, TABLE, type TableScene } from './tableScene';

/** A view of the camera: where it stands, what it looks at, its field of view (deg). */
interface Shot { pos: THREE.Vector3; look: THREE.Vector3; fov: number }

/** How long the camera takes to a mission and back over the table, and the dive, s; the dive's share in which the
 * heights ease to the real ground's, and in which the flags fade. */
const MOVE_S = 1.1, DIVE_S = 1.8, FLATTEN_FROM = 0.6, FADE_TO = 0.5;
/** The battle's field of view (src/render/view.ts), deg. */
const BATTLE_FOV = 35;
/** The hit areas' sizes round each thing's middle, m on the table: a flag's pennant, an offer's model, the start key. */
const HIT_M = { flag: 0.12, offer: 0.15, start: 0.17 } as const;

/** What the screen calls: a mission to play, an offer to buy (the new model back, or none when refused). */
export interface TableControls { play(id: string): void; buy(id: string): ChapterModel | null }

/** The screen's hook for the pictures and the measures. */
interface TableHook { ready: boolean; builtMs?: number; error?: string; rung: number; pick(id: string | null): void; dive(id: string): Promise<Handover | null>; frames(n: number): Promise<{ cpuMs: number; gpuMs: number | null }>; at(s: number): void }

/** Eases 0 to 1 (smoother step). */
const ease = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * v * (v * (6 * v - 15) + 10); };

/** The battle's opening camera `c` (the area's frame) as a camera on the table, the heights raised `ex` times. */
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

/** The sand table in `host`, for chapter `c` (its missions, the table `b` they are laid over), showing model `m`;
 * `controls` what its presses call. Returns how to show a new model. */
export async function tableScreen(host: HTMLElement, c: Chapter, missions: Readonly<Record<string, Mission>>, b: Balance, m: ChapterModel, controls: TableControls): Promise<{ show(m: ChapterModel): void }> {
  const hook: TableHook = { ready: false, rung: 0, pick: () => {}, dive: async () => null, frames: async () => ({ cpuMs: 0, gpuMs: null }), at: () => {} };
  (window as unknown as { __table: TableHook }).__table = hook;
  const startedAt = performance.now();
  const root = host.appendChild(Object.assign(document.createElement('div'), { className: 'table-screen' }));
  root.style.cssText = 'position:fixed;inset:0;background:#07080a;overflow:hidden';
  const canvas = root.appendChild(document.createElement('canvas'));
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  const query = new URLSearchParams(location.search), timing = query.has('timing');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, trackTimestamp: timing });
  await renderer.init();
  const info = (renderer.backend as unknown as { device?: { adapterInfo?: { vendor?: string; isFallbackAdapter?: boolean } } }).device?.adapterInfo;
  const rungAt = query.has('rung') ? Math.min(RUNGS.length - 1, Math.max(0, Number(query.get('rung')) || 0)) : info?.isFallbackAdapter || /intel/i.test(info?.vendor ?? '') ? 4 : 0, rung = RUNGS[rungAt]!;
  hook.rung = rungAt;
  renderer.setPixelRatio(rung.scale * (rung.hiDpi ? devicePixelRatio : 1));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = GRADE.exposure;
  renderer.shadowMap.enabled = rung.shadows || rung.staticShadows;
  ktx2Loader(renderer);
  await loadTableKit();
  const s = await buildTable(c, missions, b, m, renderer.shadowMap.enabled);
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.008, 40);
  // MOCK (mock/map-room only): the map room round the table, `?room`.
  let roomUpdate: ((t: number) => void) | null = null, roomShot: ((k: number | 'room') => Shot) | null = null, roomUnlock: ((k: number, t: number) => void) | null = null;
  if (query.has('room')) {
    const { addRoom, SPACING } = await import('../../mock/room/room'), { CHAPTERS } = await import('../../missions');
    const next = m.next, seats = [
      { chapter: c, name: m.name, n: 1, state: 'open' as const },
      ...CHAPTERS.slice(1).map((ch, k) => ({ chapter: ch, name: ch.name ?? ch.id.toUpperCase(), n: k + 2, state: (next?.isOpen ? 'open' : 'locked') as 'open' | 'locked', stars: m.stars, need: next?.need ?? 8 })),
      { name: '', n: CHAPTERS.length + 1, state: 'coming' as const }, { name: '', n: CHAPTERS.length + 2, state: 'coming' as const },
    ];
    const r = await addRoom(s.scene, seats, b, missions);
    roomUpdate = r.update; roomUnlock = r.unlock;
    camera.far = 70;
    const mid = (SPACING * (seats.length - 1)) / 2;
    roomShot = k => k === 'room' ? { pos: new THREE.Vector3(mid - 10.6, 4.3, 6.4), look: new THREE.Vector3(mid + 0.4, 1.0, -0.9), fov: 44 }
      : k > 0 ? { pos: new THREE.Vector3(k * SPACING - 0.1, 3.2, 4.0), look: new THREE.Vector3(k * SPACING, 1.45, -1.0), fov: 42 }
      : (() => { const o = overview(camera.aspect); o.pos.x += k * SPACING; o.look.x += k * SPACING; return o; })();
  }
  // The look's grade over the table; MSAA where the rung draws near full size.
  const scenePass = pass(s.scene, camera, { samples: rung.scale >= 0.6 ? 4 : 0 }), pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputNode = graded(scenePass.getTextureNode('output').rgb) as THREE.Node;
  const resize = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize);

  // The camera: from one view to the next, eased; a slow drift once there.
  let model = m, picked: string | null = m.missions.find(t => t.isNext)?.id ?? null, from: Shot = overview(camera.aspect), to: Shot = from, movedAt = 0, moveS = MOVE_S, now = 0, busy = false;
  let flatten: ((u: number) => void) | null = null, focused: string | null = null;
  const moveTo = (shot: Shot, seconds = MOVE_S, along?: (u: number) => void) => {
    from = { pos: camera.position.clone(), look: lookNow.clone(), fov: camera.fov };
    to = shot; movedAt = now; moveS = seconds; flatten = along ?? null;
  };
  const lookNow = new THREE.Vector3().copy(from.look);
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

  // The hit areas over the picture.
  const layer = root.appendChild(Object.assign(document.createElement('div'), { className: 'table-hits' }));
  layer.style.cssText = 'position:absolute;inset:0';
  const hits: { el: HTMLButtonElement; at: THREE.Object3D; size: number }[] = [];
  const hitOver = (at: THREE.Object3D, size: number, data: Record<string, string>) => {
    const el = layer.appendChild(document.createElement('button'));
    el.style.cssText = 'position:absolute;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none';
    Object.assign(el.dataset, data);
    hits.push({ el, at, size });
    return el;
  };
  for (const [id, f] of s.flags) hitOver(f.hit, HIT_M.flag, { mission: id, sound: 'tile' });
  for (const [id] of s.shelf) hitOver(s.shelf.get(id)!.hit, HIT_M.offer, { offer: id, sound: 'buy' });
  hitOver(s.start.hit, HIT_M.start, { smoke: 'start', sound: 'tile' });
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
  const pick = (id: string | null) => {
    const t = id ? model.missions.find(q => q.id === id && q.isOpen) : undefined;
    picked = t?.id ?? picked;
    focused = t?.id ?? null;
    s.show(model, picked, now);
    moveTo(t ? focusOf(s, t.id) : overview(camera.aspect));
  };
  const dive = (id: string) => new Promise<Handover | null>(done => {
    const f = s.flags.get(id), t = model.missions.find(q => q.id === id && q.isOpen);
    if (!f?.camera || !t || busy) { done(null); return; }
    busy = true; picked = id;
    s.show(model, id, now);
    const end = onTable(s, f.camera, 1);
    moveTo(end, DIVE_S, u => s.flatten(EXAGGERATION + (1 - EXAGGERATION) * ease((u - FLATTEN_FROM) / (1 - FLATTEN_FROM)), 1 - ease(u / FADE_TO)));
    setTimeout(() => {
      void pipeline.render();
      const h: Handover = { v: 1, mission: id, chapter: c.id, area: c.area, camera: f.camera!, frame: frameOf(canvas), time: Date.now() };
      leaveHandover(h);
      done(h);
    }, DIVE_S * 1000 + 60);
  });
  const play = async (id: string) => { const h = await dive(id); if (h) controls.play(id); };
  root.addEventListener('click', e => {
    const at = (e.target as Element).closest<HTMLElement>('[data-mission],[data-offer],[data-smoke="start"]');
    if (busy) return;
    if (!at) { focused = null; moveTo(overview(camera.aspect)); return; }
    if (at.dataset.mission) { if (at.dataset.mission === focused) void play(focused); else pick(at.dataset.mission); }
    else if (at.dataset.offer) { const next = controls.buy(at.dataset.offer); if (next) show(next); }
    else if (picked) void play(picked);
  });
  const onKey = (e: KeyboardEvent) => {
    if (!root.isConnected || busy || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (e.key === 'Escape') { focused = null; moveTo(overview(camera.aspect)); }
    else if ((e.key === 'Enter' || e.key === ' ') && picked) { e.preventDefault(); void play(picked); }
    else { const t = model.missions[Number(e.key) - 1]; if (t?.isOpen) void play(t.id); }
  };
  addEventListener('keydown', onKey);
  const show = (next: ChapterModel) => {
    model = next;
    s.show(model, picked, now);
    for (const h of hits) if (h.el.dataset.offer) h.el.dataset.sound = next.offers.find(o => o.id === h.el.dataset.offer)?.canBuy ? 'buy' : 'refused';
  };
  show(m);

  // Opened after a mission: from where its dive ended, out to its flag.
  const back = handoverLeft();
  const backFlag = back && back.chapter === c.id ? s.flags.get(back.mission) : undefined;
  if (back) clearHandover();
  if (backFlag?.camera) {
    picked = back!.mission; s.show(model, picked, 0);
    const end = onTable(s, backFlag.camera, 1);
    from = end; to = end; camera.position.copy(end.pos); lookNow.copy(end.look);
    s.flatten(1, 0);
    focused = picked;
    moveTo(focusOf(s, picked), DIVE_S, u => s.flatten(1 + (EXAGGERATION - 1) * ease(u / (1 - FLATTEN_FROM)), ease((u - FADE_TO) / (1 - FADE_TO))));
  }

  // The frames.
  const t0 = performance.now();
  let held: number | null = null;
  const frame = async () => {
    now = held ?? (performance.now() - t0) / 1000;
    place();
    s.update(now);
    roomUpdate?.(now);
    await pipeline.render();
    placeHits();
  };
  const loop = () => { if (!root.isConnected) { removeEventListener('keydown', onKey); removeEventListener('resize', resize); renderer.dispose(); return; } void frame().then(() => requestAnimationFrame(loop)); };
  Object.assign(hook, {
    pick, dive,
    room: (k: number | 'room', sec = 2.2) => { if (roomShot) moveTo(roomShot(k), sec); },
    unlock: (k: number) => roomUnlock?.(k, now),
    project: (x: number, y: number) => { const v = s.world(s.relief.at(x, y, 0, s.relief.mesh.scale.y * EXAGGERATION)).project(camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; },
    camera: () => ({ dist: camera.position.distanceTo(lookNow) / s.relief.scale, el: Math.asin((camera.position.y - lookNow.y) / camera.position.distanceTo(lookNow)), fov: camera.fov, aspect: camera.aspect, ex: s.relief.mesh.scale.y }),
    at: (sec: number) => { held = sec; },
    frames: async (n: number) => {
      let cpu = 0, gpu = 0, gpuN = 0;
      for (let k = 0; k < n; k++) {
        const a = performance.now();
        await frame();
        // (The GPU waited for: the frame's work done before its time is taken.)
        await (renderer.backend as unknown as { device: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device.queue.onSubmittedWorkDone();
        cpu += performance.now() - a;
        const ms = timing ? await renderer.resolveTimestampsAsync('render') : 0;
        if (typeof ms === 'number' && ms > 0) { gpu += ms; gpuN++; }
      }
      return { cpuMs: cpu / n, gpuMs: gpuN ? gpu / gpuN : null };
    },
  });
  await frame();
  // Drawn: the look's loading screen (look/game.html) goes only now, so the page is never a black void while the table
  // is built; and the checks' hook is set (tools/smokeOwner.mjs looks for a drawn screen).
  document.getElementById('loading')?.remove();
  root.dataset.smoke = 'chapter';
  hook.builtMs = Math.round(performance.now() - startedAt);
  hook.ready = true;
  requestAnimationFrame(loop);
  return { show };
}

/** The canvas's picture now as a small JPEG data URL (empty if the browser will not give it). */
function frameOf(canvas: HTMLCanvasElement): string {
  try {
    const w = 640, h = Math.round((640 * canvas.height) / Math.max(1, canvas.width)), small = Object.assign(document.createElement('canvas'), { width: w, height: h });
    small.getContext('2d')!.drawImage(canvas, 0, 0, w, h);
    return small.toDataURL('image/jpeg', 0.8);
  } catch { return ''; }
}
