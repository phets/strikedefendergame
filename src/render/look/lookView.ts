/**
 * The game drawn on the look (the joint scope with the Architect, approved by the lead): `createLookView(area, canvas)`
 * gives the game's View (src/render/view.ts) over the look's scene (lookScene.ts: the patch round Geisa, its trees,
 * houses and near ground, under the day's light), so the game's code is unchanged and picks this view by a flag.
 *
 * - **Vehicles** (src/render/units/lookUnits.ts): the T-72 by each UnitPose, draped on the drawn ground.
 * - **Rings, scorch marks, bursts** (src/render/units/groundMarks.ts): in the world, on the ground, soft-edged.
 * - **Aircraft** (src/render/standin/aircraft.ts, until the A-10's model): an arrowhead, its drop line and shadow.
 * - **What flies** (src/render/units/flightFx.ts): missiles and their trails, contrails, tracks, tracer, flashes.
 * - **Picking** (`groundAt`): the camera's ray marched over the drawn ground (the patch's heights; the area's grid
 *   outside it), so an order lands where the ground is drawn, not on the stand-in's.
 * - **`project`, `metresPerPx`** as the stand-in view's, with this view's camera.
 *
 * Rendering decides nothing: the rules' x and y are drawn as they are; only heights come from the drawn ground.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import type { Area } from '../../area/area';
import type { CameraState, PickHandlers, Snapshot, View } from '../view';
import { ktx2Loader } from './ktx2';
import { lookScene } from './lookScene';
import { lookUnits } from '../units/lookUnits';
import { groundMarks } from '../units/groundMarks';
import { unitMarkers } from '../units/unitMarkers';
import { smoke } from '../units/smoke';
import { aircraftLayer } from '../standin/aircraft';
import { flightFx } from '../units/flightFx';
import { aircraftWindow } from '../cards/aircraftWindow';
import type { HudModel } from '../../game/hudModel';
import balance from '../../balance.json';

/** How far the picking ray is marched, m, its first step, m, and how finely the hit is refined, m. */
const PICK: { far: number; step: number; fine: number } = { far: 12000, step: 2, fine: 0.05 };
/** The camera's least height over the ground under it, m (the stand-in view's). */
const CLEARANCE = 20;

/** A small extra view (a picture-in-picture: a second camera on a subject, drawn into a texture the page frames):
 * draws the scene from `camera` into `target` and returns its GPU time, ms (null where timestamps are missing). */
export type Inset = (camera: THREE.Camera, target: THREE.RenderTarget) => Promise<number | null>;

/** The look's view of the game over `area`, drawing into `canvas`. */
export async function createLookView(area: Area, canvas: HTMLCanvasElement): Promise<View & { inset: Inset; gpuMs(): number | null }> {
  // No MSAA: the day's post chain antialiases (TRAA) and its ambient occlusion reads the depth.
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, trackTimestamp: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight, false);
  renderer.toneMapping = THREE.AgXToneMapping;
  await renderer.init();
  if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) throw new Error('WebGPU is required');
  ktx2Loader(renderer);
  // The whole play area's trees (the patch's own, and stand-ins beyond it): the woods round the patch hide its edge.
  const look = await lookScene(renderer, { fields: true, edges: true, day: true, area: true, near: true, houses: true, far: true });
  const { scene, camera: cam, patch } = look;
  const inPatch = (x: number, y: number) => x >= patch.box.x0 && y >= patch.box.y0 && x <= patch.box.x0 + patch.box.size && y <= patch.box.y0 + patch.box.size;
  /** The drawn ground's height: the patch's surface on it, the area's grid round it. */
  const heightAt = (x: number, y: number) => (inPatch(x, y) ? look.surfaceAt(x, y) : area.heightAt(x, y));
  // The anti-aircraft vehicles (the balance table's types with an `aa`): their highlight their own colour.
  const antiAir = new Set(Object.entries((balance as unknown as { types: Record<string, { aa?: unknown }> }).types).filter(([, t]) => t.aa).map(([k]) => k));
  const isAntiAir = (type: string) => antiAir.has(type);
  const units = await lookUnits(scene, new URL('../../../packed/vehicles/t72.glb', import.meta.url).href, heightAt, isAntiAir);
  const marks = groundMarks(scene, heightAt, isAntiAir), markers = unitMarkers(scene, heightAt, isAntiAir), smokes = smoke(scene, heightAt);
  // The aircraft: the stand-in's arrowhead, drop line and shadow, on the drawn ground, until 3D MODELS' A-10 (on layer
  // 1: the main camera's only, so the aircraft's window shows the model, not the arrowhead).
  const planes = aircraftLayer(scene, 1), fx = flightFx(scene, heightAt, 1);
  cam.layers.enable(1);
  // The attack aircraft's window (a trial: src/render/cards/aircraftWindow.ts), when its model is packed.
  const centre = { x: patch.box.x0 + patch.box.size / 2, y: patch.box.y0 + patch.box.size / 2 };
  // (A trial, on only in a build that asks for it, VITE_LOOK_WINDOW=1, so a commit is one game whatever is on disk;
  // that build needs the model packed, packed/aircraft, until 3D MODELS' A-10 is on main.)
  const a10 = import.meta.env.VITE_LOOK_WINDOW !== '1' ? {} : import.meta.glob<string>(['../../../packed/aircraft/a10.glb', '../../../packed/aircraft/a10_damage.ktx2'], { query: '?url', import: 'default', eager: true });
  const model = Object.entries(a10).find(([k]) => k.endsWith('.glb'))?.[1], damage = Object.entries(a10).find(([k]) => k.endsWith('.ktx2'))?.[1];
  if (import.meta.env.VITE_LOOK_WINDOW === '1' && !(model && damage)) throw new Error('VITE_LOOK_WINDOW=1: the aircraft window needs packed/aircraft/a10.glb and a10_damage.ktx2');
  const win = model && damage ? await aircraftWindow(renderer, scene, look.overlay, cam, look.inset, centre, heightAt, { model, damage }).catch(() => null) : null;
  let picks: PickHandlers | null = null, winAsset = -1;
  const toNdc = (ev: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: ((ev.clientX - r.left) / r.width) * 2 - 1, y: -((ev.clientY - r.top) / r.height) * 2 + 1 }; };
  // Over the pane the pointer is the window's: the map's ground cursor (its ring, its weapon plate) is told the pointer
  // has left, and the moves over the pane do not reach it (taken first, in the capture phase).
  let wasOverPane = false;
  const onMove = (ev: PointerEvent) => {
    if (!win) return;
    win.point(toNdc(ev));
    const isOverPane = win.isOver();
    if (isOverPane && !wasOverPane) canvas.dispatchEvent(new PointerEvent('pointerleave'));
    wasOverPane = isOverPane;
    if (isOverPane && ev.target === canvas) ev.stopPropagation();
  };
  // A press on the pane is the window's: kept from the map's orders (taken first, in the capture phase).
  const onDown = (ev: PointerEvent) => {
    if (!win?.isOver()) return;
    ev.stopPropagation();
    ev.preventDefault();
    const what = win.clickTarget(), hud = lastHud;
    if (!what || !hud || winAsset < 0 || !picks) return;
    if ('weapon' in what) { const j = hud.assets[winAsset]!.spec.weapons.findIndex(w => w.id === what.weapon); if (j >= 0) picks.pickWeapon(winAsset, j); }
    else picks.pickAsset(winAsset);
  };
  if (win) { addEventListener('pointermove', onMove, true); addEventListener('pointerdown', onDown, true); addEventListener('click', e => { if (win.isOver()) e.stopPropagation(); }, true); }
  let lastHud: HudModel | undefined;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), v = new THREE.Vector3(), w = new THREE.Vector3();
  const perPx = (x: number, y: number, z: number) => (2 * Math.tan((cam.fov * Math.PI) / 360) * cam.position.distanceTo(w.set(x, z, -y))) / Math.max(1, canvas.clientHeight);
  let inFlight = false, lastGpu: number | null = null;

  /** The camera placed where the state says, kept above the drawn ground. */
  const place = (s: CameraState) => {
    const z = heightAt(s.at.x, s.at.y), h = Math.cos(s.el) * s.dist;
    const x = s.at.x - Math.sin(s.az) * h, y = s.at.y - Math.cos(s.az) * h;
    cam.position.set(x, Math.max(z + Math.sin(s.el) * s.dist, heightAt(x, y) + CLEARANCE), -y);
    cam.lookAt(s.at.x, z, -s.at.y);
    cam.updateMatrixWorld();
  };

  /** Where the ray from the camera through (px, py) first meets the drawn ground: marched, then halved down to PICK.fine. */
  const pick = (px: number, py: number) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const o = ray.ray.origin, d = ray.ray.direction, at = (t: number) => ({ x: o.x + d.x * t, y: -(o.z + d.z * t), z: o.y + d.y * t });
    const above = (t: number) => { const p = at(t); return p.z - heightAt(p.x, p.y); };
    let t0 = 0, t1 = PICK.step;
    while (t1 < PICK.far && above(t1) > 0) { t0 = t1; t1 += Math.max(PICK.step, t1 * 0.01); }
    if (t1 >= PICK.far) return null;
    while (t1 - t0 > PICK.fine) { const mid = (t0 + t1) / 2; if (above(mid) > 0) t0 = mid; else t1 = mid; }
    const p = at(t1);
    return { x: p.x, y: p.y, z: heightAt(p.x, p.y) };
  };

  const view: View & { inset: Inset; gpuMs(): number | null } = {
    /** The last frame's GPU time, ms (its passes' timestamps summed). */
    gpuMs: () => lastGpu,
    backend: 'webgpu',
    listen(on) { picks = on; },
    draw(s: Snapshot) {
      place(s.camera);
      units.update(s.units, perPx);
      markers.update(s.units, cam, perPx);
      smokes.update(s.marks, s.clock.time, cam);
      planes.update(s.aircraft, perPx, heightAt);
      fx.update(s, cam, perPx);
      if (win) {
        // The attack aircraft: the fleet's asset with a guided weapon (the trial's one window).
        lastHud = s.hud;
        winAsset = s.hud?.assets.findIndex(a => a.spec.weapons.some(w => w.guided)) ?? -1;
        if (winAsset >= 0) win.update(s, winAsset, cam.aspect);
      }
      marks.update(s.units, s.bursts, s.marks, s.clock.time, perPx);
      // One frame in flight at a time (the post chain renders asynchronously); a frame asked for meanwhile is skipped.
      if (inFlight) return;
      inFlight = true;
      void look.render().then(() => win?.renderPicture()).then(() => renderer.resolveTimestampsAsync('render')).then(ms => { lastGpu = typeof ms === 'number' ? ms : lastGpu; }).finally(() => { inFlight = false; });
    },
    resize(width, height) {
      renderer.setSize(width, height, false);
      cam.aspect = width / Math.max(1, height);
      cam.updateProjectionMatrix();
      look.overlay.camera.aspect = cam.aspect;
      look.overlay.camera.updateProjectionMatrix();
    },
    groundAt: pick,
    project(p) {
      const r = canvas.getBoundingClientRect();
      v.set(p.x, p.z, -p.y).project(cam);
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, isVisible: v.z < 1 && v.z > -1 };
    },
    metresPerPx: p => perPx(p.x, p.y, p.z),
    async inset(from, target) {
      await look.inset(from, target);
      const ms = await renderer.resolveTimestampsAsync('render');
      return typeof ms === 'number' ? ms : null;
    },
    dispose() {
      units.dispose();
      marks.dispose();
      markers.dispose();
      smokes.dispose();
      planes.dispose();
      win?.dispose();
      removeEventListener('pointermove', onMove, true);
      removeEventListener('pointerdown', onDown, true);
      fx.dispose();
      renderer.dispose();
    },
  };
  view.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
  return view;
}
