/**
 * The page (a video game, step B): WebGPU required (else a plain page says so); the area loaded and its roads made a
 * graph; the picture made (src/render/view.ts); the battle stepped at the clock's fixed step in real time with pause
 * (P) and speed ([ and ]); columns drive the real roads from the entries to the position, drawn on the ground
 * (src/ui/position.ts); the player orders the asset by press and drag (src/ui/order.ts). No instruction text: the
 * world and the cursor say it (docs/HOUSE-RULES.md 0b).
 *
 * @module
 */
import balanceTable from './balance.json';
import { frameSteps, newClock, nextSpeed } from './rules/clock';
import { approachOf, isLost, isReady, newBattle, orderStrike, numberOf, routesOf, speedOf, step, vehiclePlace, vehiclesIn, type AssetSpec, type Balance } from './rules/battle';
import { assetList, type AssetState } from './ui/assets';
import { balancePanel, loadKept } from './ui/balancePanel';
import { roadGraph } from './rules/roadGraph';
import { positionSvg } from './ui/position';
import { loadArea } from './game/loadArea';
import { createView, type CameraState } from './render/view';
import { listenCamera } from './ui/camera';
import { listenOrders } from './ui/order';

/** The balance table (docs/HOUSE-RULES.md 3). */
const BALANCE = structuredClone(balanceTable) as unknown as Balance;
// The table as changed in this browser with F2 (src/ui/balancePanel.ts), laid over the shipped one.
loadKept(BALANCE as unknown as Record<string, unknown>);

/** What the smoke check reads and does (window.__strike). */
declare global {
  interface Window {
    __strike?: {
      pick(k: number): void;
      time(): number; isPaused(): boolean; backend(): string; frames(): number; kills(): number; isReady(): boolean; hold(): number; inside(): number;
      /** Puts the camera over the first column's lead, or over the position from `dist` m. */
      lookAtLead(): void;
      lookAtPosition(dist: number): void;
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
  const battle = newBattle(routesOf(roadGraph(area.roads), BALANCE), BALANCE, 1985);
  const pos = BALANCE.position;
  /** The asset picked (its card glows; the cursor ring is its): the first at the start. */
  let picked = 0;
  const asset = (): AssetSpec => BALANCE.assets[picked]!;
  const canvas = document.body.appendChild(document.createElement('canvas'));
  const view = await createView(area, canvas);
  // The camera opens on the first column's entry, close, looking down its road toward the position.
  const entry = battle.routes[0]!.pts[0]!;
  const camera: CameraState = { at: { x: entry[0], y: entry[1] }, az: Math.atan2(pos.x - entry[0], pos.y - entry[1]), el: 0.75, dist: 800 };
  const input = listenCamera(canvas, camera);
  const clock = newClock();
  const overlay = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'overlay' }));
  const hud = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'hud' }));
  const ground = { project: (p: { x: number; y: number; z: number }) => view.project(p), heightAt: (x: number, y: number) => area.heightAt(x, y), view: () => ({ w: innerWidth, h: innerHeight }) };
  const orders = listenOrders(canvas, {
    ...ground, groundAt: (x, y) => view.groundAt(x, y), metresPerPx: p => view.metresPerPx(p),
    readiness: () => readinessOf(asset()),
    readyIn: () => Math.max(0, (battle.readyAt[asset().id] ?? 0) - battle.time),
    approach: () => approachOf(asset()), order: (a, z) => { orderStrike(battle, asset(), a, z); },
    vehiclesIn: dt => vehiclesIn(battle, BALANCE, dt),
    pending: () => battle.strikes.map(k => ({ laid: k.laid, aims: k.aims, inS: k.at - battle.time })),
  }, asset);
  balancePanel(BALANCE as unknown as Record<string, unknown>, balanceTable);
  const list = assetList(document.body.appendChild(document.createElement('div')), BALANCE.assets, k => { picked = k; });
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyP') clock.isPaused = !clock.isPaused;
    if (e.code === 'BracketRight') clock.speed = nextSpeed(clock.speed, 1);
    if (e.code === 'BracketLeft') clock.speed = nextSpeed(clock.speed, -1);
  });
  window.addEventListener('resize', () => view.resize(innerWidth, innerHeight));

  /** How ready an asset is, 0 (just ordered) to 1 (ready). */
  const readinessOf = (a: AssetSpec) => (isReady(battle, a) ? 1 : battle.strikes.some(k => k.asset === a.id) ? 0 : Math.max(0, 1 - ((battle.readyAt[a.id] ?? 0) - battle.time) / a.rearm));
  /** An asset's state for its card. */
  const stateOf = (a: AssetSpec): AssetState => {
    if (isLost(battle)) return { kind: 'idle' };
    const landing = battle.strikes.find(k => k.asset === a.id);
    if (landing) return { kind: 'inbound', inS: landing.at - battle.time };
    return isReady(battle, a) ? { kind: 'ready' } : { kind: 'rearming', inS: (battle.readyAt[a.id] ?? 0) - battle.time, done: readinessOf(a) };
  };

  /** Every hit landed, with its ground height (kept, not made again each frame). */
  const marks: { x: number; y: number; z: number; t: number; radius: number }[] = [];
  let last = performance.now(), frames = 0;
  window.__strike = {
    time: () => clock.time, isPaused: () => clock.isPaused, backend: () => view.backend, frames: () => frames, kills: () => battle.kills, isReady: () => isReady(battle, asset()),
    pick: (k: number) => { picked = k; },
    hold: () => battle.hold, inside: () => battle.inside,
    aheadOfLead(seconds) {
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0);
      if (!lead) return null;
      // Drawn along the road over the column's place at the impact: 150 m either side of it.
      const d = lead.along + BALANCE.column.speed * seconds - 3 * BALANCE.column.gap;
      const p = vehiclePlace(battle, { ...lead, along: d - 150 }), q = vehiclePlace(battle, { ...lead, along: d + 150 });
      return { a: view.project({ ...p, z: area.heightAt(p.x, p.y) }), b: view.project({ ...q, z: area.heightAt(q.x, q.y) }) };
    },
    lookAtPosition(dist) { camera.at = { x: pos.x, y: pos.y }; camera.dist = dist; },
    lookAtLead() {
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0);
      if (lead) { const p = vehiclePlace(battle, lead); camera.at = { x: p.x, y: p.y }; }
    },
  };
  const frame = (now: number) => {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    // The battle stops where it is lost: the position fallen, the clock held.
    if (isLost(battle)) clock.isPaused = true;
    const n = frameSteps(clock, dt);
    for (let k = 0; k < n; k++) step(battle, BALANCE);
    input.keyPan(dt);
    const units = battle.vehicles.filter(v => v.along >= 0).map(v => { const p = vehiclePlace(battle, v); return { id: v.id, type: BALANCE.column.type, x: p.x, y: p.y, z: area.heightAt(p.x, p.y), heading: p.heading, turret: 0, gun: 0, speed: speedOf(battle, BALANCE, v), number: numberOf(v), health: v.hp / BALANCE.column.hp, body: BALANCE.column.body }; });
    const bursts = battle.bursts.filter(b => battle.time - b.t < 3).map(b => ({ ...b, z: area.heightAt(b.x, b.y) }));
    if (battle.bursts.length !== marks.length) for (const b of battle.bursts.slice(marks.length)) marks.push({ ...b, z: area.heightAt(b.x, b.y) });
    view.draw({ clock: { time: battle.time, speed: clock.speed, isPaused: clock.isPaused }, camera, units, bursts, marks });
    overlay.innerHTML = `<svg>${positionSvg(ground, { x: pos.x, y: pos.y, radius: pos.radius, hold: battle.hold / pos.hold, inside: battle.inside, time: battle.time })}${orders.draw()}</svg>`;
    list.update(picked, BALANCE.assets.map(stateOf));
    hud.textContent = `${mmss(battle.time)}${isLost(battle) ? ' · LOST' : clock.isPaused ? ' · PAUSED' : ''} · ×${clock.speed} · knocked out ${battle.kills}`;
    frames++;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch(e => { document.body.textContent = `The game could not start: ${String(e)}`; console.error(e); });
