/**
 * The page (step A): WebGPU required (else a plain page says so), the area loaded, the picture made (src/render/view.ts), the battle stepped at the clock's fixed
 * step in real time with pause (P) and speed ([ and ]); columns drive the area's first road; the player orders the
 * one asset by click and drag (src/ui/order.ts); one line of text says its state.
 *
 * @module
 */
import balanceTable from './balance.json';
import { frameSteps, newClock, nextSpeed } from './rules/clock';
import { approachOf, isReady, newBattle, orderStrike, step, vehiclePlace, type Balance } from './rules/battle';
import { routeOf } from './rules/road';
import { loadArea } from './game/loadArea';
import { createView, type CameraState } from './render/view';
import { listenCamera } from './ui/camera';
import { listenOrders } from './ui/order';

/** The balance table (docs/HOUSE-RULES.md 3). */
const BALANCE = balanceTable as Balance;

/** What the smoke check reads and does (window.__strike). */
declare global {
  interface Window {
    __strike?: {
      time(): number; isPaused(): boolean; backend(): string; frames(): number; kills(): number; isReady(): boolean;
      /** The screen points of a drawing over the first column's lead where it will be in `seconds`: its press and its
       * release (for the smoke's drag). */
      aheadOfLead(seconds: number): { a: { x: number; y: number }; b: { x: number; y: number } } | null;
    };
  }
}

/** Whether this browser can draw with WebGPU: the API, and an adapter for this machine's graphics. */
async function hasWebGpu(): Promise<boolean> {
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  try { return !!(await gpu?.requestAdapter()); } catch { return false; }
}

/** The page shown where WebGPU is missing. */
function showNoWebGpu(): void {
  document.body.innerHTML = '<div class="nogpu"><h1>This game needs WebGPU</h1><p>Open it in Chrome or Edge, up to date, on a computer whose graphics support WebGPU.</p></div>';
}

/** Minutes and seconds. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

async function start(): Promise<void> {
  // WebGPU is required (the owner's choice of 2026-11-25): no fallback renderer, a plain page where it is missing.
  if (!(await hasWebGpu())) { showNoWebGpu(); return; }
  const area = await loadArea();
  const road = area.roads[0];
  if (!road) throw new Error('the area has no road for the column');
  const battle = newBattle(routeOf(road.pts), BALANCE, 1985);
  const canvas = document.body.appendChild(document.createElement('canvas'));
  const view = await createView(area, canvas);
  const start0 = road.pts[Math.floor(road.pts.length / 3)]!;
  const camera: CameraState = { at: { x: start0[0], y: start0[1] }, az: Math.PI / 2, el: 0.85, dist: 2600 };
  const input = listenCamera(canvas, camera);
  const clock = newClock();
  const overlay = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'overlay' }));
  const hud = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'hud' }));
  const orders = listenOrders(canvas, {
    groundAt: (x, y) => view.groundAt(x, y), project: p => view.project(p), metresPerPx: p => view.metresPerPx(p), heightAt: (x, y) => area.heightAt(x, y),
    readiness: () => (isReady(battle) ? 1 : battle.strikes.length ? 0 : 1 - (battle.readyAt - battle.time) / BALANCE.asset.rearm),
    approach: () => approachOf(BALANCE), order: (a, z) => orderStrike(battle, BALANCE, a, z),
    pending: () => battle.strikes.map(k => ({ laid: k.laid, aims: k.aims, inS: k.at - battle.time })),
  }, BALANCE);
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyP') clock.isPaused = !clock.isPaused;
    if (e.code === 'BracketRight') clock.speed = nextSpeed(clock.speed, 1);
    if (e.code === 'BracketLeft') clock.speed = nextSpeed(clock.speed, -1);
  });
  window.addEventListener('resize', () => view.resize(innerWidth, innerHeight));

  /** The asset's state in one line: its name and weapon, then READY, its strike's countdown, or REARMING (no
   * instruction text: the ring under the cursor says what a press does, src/ui/order.ts). */
  const assetLine = () => {
    const a = BALANCE.asset, landing = battle.strikes[0], name = `${a.name} · ${a.weapon}`;
    if (landing) return `${name} · ${mmss(landing.at - battle.time)}`;
    if (!isReady(battle)) return `${name} · REARMING ${mmss(battle.readyAt - battle.time)}`;
    return `${name} · READY`;
  };

  /** Every hit landed, with its ground height (kept, not made again each frame). */
  const marks: { x: number; y: number; z: number; t: number }[] = [];
  let last = performance.now(), frames = 0;
  window.__strike = {
    time: () => clock.time, isPaused: () => clock.isPaused, backend: () => view.backend, frames: () => frames, kills: () => battle.kills, isReady: () => isReady(battle),
    aheadOfLead(seconds) {
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0);
      if (!lead) return null;
      // Drawn along the road over the column's place at the impact: 150 m either side of it.
      const d = lead.along + BALANCE.column.speed * seconds - 3 * BALANCE.column.gap;
      const p = vehiclePlace(battle, { ...lead, along: d - 150 }), q = vehiclePlace(battle, { ...lead, along: d + 150 });
      return { a: view.project({ ...p, z: area.heightAt(p.x, p.y) }), b: view.project({ ...q, z: area.heightAt(q.x, q.y) }) };
    },
  };
  const frame = (now: number) => {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    const n = frameSteps(clock, dt);
    for (let k = 0; k < n; k++) step(battle, BALANCE);
    input.keyPan(dt);
    const units = battle.vehicles.filter(v => v.along >= 0).map(v => { const p = vehiclePlace(battle, v); return { id: v.id, x: p.x, y: p.y, z: area.heightAt(p.x, p.y), heading: p.heading, isOut: v.hp <= 0 }; });
    const bursts = battle.bursts.filter(b => battle.time - b.t < 3).map(b => ({ ...b, z: area.heightAt(b.x, b.y) }));
    if (battle.bursts.length !== marks.length) for (const b of battle.bursts.slice(marks.length)) marks.push({ ...b, z: area.heightAt(b.x, b.y) });
    view.draw({ clock: { time: battle.time, speed: clock.speed, isPaused: clock.isPaused }, camera, units, bursts, marks });
    overlay.innerHTML = `<svg>${orders.draw()}</svg>`;
    hud.textContent = `${assetLine()}\n${mmss(battle.time)}${clock.isPaused ? ' · PAUSED' : ''} · ×${clock.speed} · knocked out ${battle.kills} · got through ${battle.through}`;
    frames++;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch(e => { document.body.textContent = `The game could not start: ${String(e)}`; console.error(e); });
