/**
 * The game (a video game, step B): WebGPU required (else a plain page says so); the area loaded and its roads made a
 * graph; the picture made (src/render/view.ts); the battle stepped at the clock's fixed step in real time with pause
 * (P) and speed ([ and ]); columns drive the real roads from the entries to the position, drawn on the ground
 * (src/ui/position.ts); the player orders the asset by press and drag (src/ui/order.ts). No instruction text: the
 * world and the cursor say it (docs/HOUSE-RULES.md 0b).
 *
 * @module
 */
import balanceTable from '../balance.json';
import { frameSteps, newClock } from '../rules/clock';
import { clockPlate } from '../ui/clockPlate';
import { approachOf, guidedTarget, isLost, isReady, newBattle, orderStrike, forecastPass, isDown, weaponOf, buy, numberOf, routesOf, speedOf, step, typeOf, vehiclePlace, vehiclesIn, type AssetSpec, type Balance, type PassForecast, type WeaponSpec } from '../rules/battle';
import { layPattern } from '../rules/pattern';
import { assetList } from '../ui/assets';
import { hudModel, readiness } from './hudModel';
import { economyPanel, economySvg } from '../ui/economy';
import { threatSvg, TRAIL_S } from '../ui/threat';
import { flightAt, flightEnd, flightHeight } from '../rules/air';
import { balancePanel, loadKept } from '../ui/balancePanel';
import { roadGraph } from '../rules/roadGraph';
import { positionSvg } from '../ui/position';
import { loadArea } from './loadArea';
import { airSnapshot } from './airSnapshot';
import { egressTracker, flightPoseOf } from './egress';
import type { CameraState, View } from '../render/view';
import { listenCamera, type CameraLimits } from '../ui/camera';
import { listenOrders, PATH_STEP, type PassView } from '../ui/order';
import { chainOrders } from './chain';

/** The balance table (docs/HOUSE-RULES.md 3). */
const BALANCE = structuredClone(balanceTable) as unknown as Balance;
// The table as changed in this browser with F2 (src/ui/balancePanel.ts), laid over the shipped one.
loadKept(BALANCE as unknown as Record<string, unknown>);

/** What the smoke check reads and does (window.__strike). */
declare global {
  interface Window {
    __strike?: {
      pick(k: number): void;
      /** Sets the money (for the screenshots' runs) and reads it. */
      setMoney(n: number): void;
      money(): number;
      /** Picks the picked asset's weapon by its id. */
      pickWeapon(id: string): void;
      /** The hit points the pass drawn now would cost (the number shown), and an aircraft asset's hit points left. */
      forecastLoss(): number | null;
      airHp(id: string): number;
      /** The fleet (ids and templates), the asset picked, whether an asset is ready with weapon `w`, and the combined
       * strike's plan: the hit points each held drawing would cost its aircraft, in the order held. */
      fleet(): { id: string; template: string }[];
      picked(): string;
      readyWith(id: string, w: string): boolean;
      chainPlan(): { asset: string; loss: number }[];
      time(): number; isPaused(): boolean; backend(): string; frames(): number; kills(): number; isReady(): boolean; hold(): number; inside(): number;
      /** The screen points of a drawing along the road over the first anti-aircraft vehicle still running, where it
       * will be in `seconds` (for the smoke's low pass), or null. */
      overAa(seconds: number): { a: { x: number; y: number }; b: { x: number; y: number } } | null;
      /** The screen point of the first anti-aircraft vehicle still running (of `type` when given), or null. */
      aaAt(type?: string): { x: number; y: number } | null;
      /** Puts the camera over the first column's lead, or over the position from `dist` m. */
      lookAtLead(): void;
      lookAtPosition(dist: number): void;
      /** Puts the camera over the aircraft in the air, or the last one shot down; false when there is none. */
      lookAtPlane(dist: number): boolean;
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

/** How long an aircraft shot down is seen falling, s. */
const FALL_S = 4;

/** A pass's forecast as the order draws it (src/ui/order.ts PassView), for weapon `w`. */
function passView(f: PassForecast, w: WeaponSpec): PassView {
  const fl = f.flight, n = Math.ceil((fl.speed * (fl.endAt - fl.t0)) / PATH_STEP);
  const path = Array.from({ length: n + 1 }, (_, k) => flightAt(fl, fl.t0 + Math.min(k * PATH_STEP, fl.speed * (fl.endAt - fl.t0)) / fl.speed));
  return { from: fl.from, to: flightEnd(fl), heading: fl.heading, path, hot: f.hot, loss: f.loss, isDown: f.isDown, impactIn: f.impactAt - f.flight.t0, ...(w.guided ? { launch: flightAt(f.flight, f.flight.releaseAt) } : {}) };
}

/** Starts the game drawn by `makeView` (the stand-in, src/render/view.ts, or the look, src/render/look/lookView.ts),
 * its camera held to `limits`. A plain page says so where WebGPU is missing, or where the game cannot start. */
export function startGame(makeView: (area: Awaited<ReturnType<typeof loadArea>>, canvas: HTMLCanvasElement) => Promise<View>, limits: CameraLimits, mode: 'map' | 'look' = 'map'): void {
  // The look plays with its own figures laid over the table (src/balance.json look).
  if (mode === 'look') Object.assign(BALANCE.column, BALANCE.look?.column ?? {});
  start(makeView, limits, mode === 'look').catch(e => { document.body.textContent = `The game could not start: ${String(e)}`; console.error(e); });
}

async function start(makeView: (area: Awaited<ReturnType<typeof loadArea>>, canvas: HTMLCanvasElement) => Promise<View>, limits: CameraLimits, viewDrawsAir: boolean): Promise<void> {
  // viewDrawsAir: the look draws the air in the world itself (src/render/units/flightFx.ts, from the snapshot's missiles,
  // aaGuns and aaMissiles), so the overlay leaves those out there and keeps only the chip for an aircraft out of view.
  // WebGPU is required (the owner's choice of 2026-11-25): no fallback renderer, a plain page where it is missing.
  if (!(await hasWebGpu())) { showNoWebGpu(); return; }
  const area = await loadArea();
  const battle = newBattle(routesOf(roadGraph(area.roads), BALANCE), BALANCE, 1985);
  const pos = BALANCE.position;
  /** The asset picked (its card glows; the cursor ring is its): the first at the start. */
  let picked = 0;
  /** The cards: the fleet, then the assets on their way (not to be picked until they arrive). */
  const cardsOf = (): AssetSpec[] => [...battle.fleet, ...battle.arriving.map(r => r.asset)];
  const asset = (): AssetSpec => battle.fleet[picked] ?? battle.fleet[0] ?? BALANCE.assets[0]!;
  /** Each asset's weapon picked (its icon lit on the card), by asset id: the first at the start. */
  const weaponPick: Record<string, number> = {};
  const weapon = () => weaponOf(asset(), weaponPick[asset().id] ?? 0);
  /** Picks asset `k`; picked again, its next weapon that has rounds left (a cycle, no words). */
  const pickAsset = (k: number) => {
    const a = battle.fleet[k];
    if (!a || isDown(battle, a)) return;
    if (k === picked && a.weapons.length > 1) {
      for (let n = 1; n <= a.weapons.length; n++) { const j = ((weaponPick[a.id] ?? 0) + n) % a.weapons.length; if ((battle.rounds[a.id]?.[a.weapons[j]!.id] ?? 0) > 0) { weaponPick[a.id] = j; break; } }
    }
    picked = k;
  };
  const canvas = document.body.appendChild(document.createElement('canvas'));
  const view = await makeView(area, canvas);
  // The camera opens on the first column's entry, close, looking down its road toward the position.
  const entry = battle.routes[0]!.pts[0]!;
  const camera: CameraState = { at: { x: entry[0], y: entry[1] }, az: Math.atan2(pos.x - entry[0], pos.y - entry[1]), el: 0.75, dist: 800 };
  const input = listenCamera(canvas, camera, limits);
  const clock = newClock();
  const overlay = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'overlay' }));
  const status = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'hud' }));
  const ground = { project: (p: { x: number; y: number; z: number }) => view.project(p), heightAt: (x: number, y: number) => area.heightAt(x, y), view: () => ({ w: innerWidth, h: innerHeight }) };
  const orders = listenOrders(canvas, {
    ...ground, groundAt: (x, y) => view.groundAt(x, y), metresPerPx: p => view.metresPerPx(p),
    // An asset with a drawing held in the chain is not ready for another until the chain is sent.
    readiness: () => (chain.has(asset().id) ? 0 : readiness(battle, asset())),
    readyIn: () => Math.max(0, (battle.readyAt[asset().id] ?? 0) - battle.time),
    rounds: () => battle.rounds[asset().id]?.[weapon().id] ?? 0,
    approach: () => approachOf(asset()), order: (a, z) => { orderStrike(battle, asset(), weapon(), a, z); afterOrder(); },
    target: at => { if (!weapon().guided) return null; const v = guidedTarget(battle, at); if (!v) return null; const p = vehiclePlace(battle, v); return { x: p.x, y: p.y }; },
    vehiclesIn: dt => vehiclesIn(battle, BALANCE, dt),
    forecast: (a, z) => {
      // In a combined strike, the plan's forecast for the drawing in hand (it shares the fire with the held ones).
      if (chain.held().length) { const f = chain.plan({ start: a, end: z }).current; return f ? passView(f, weapon()) : null; }
      // The rules' own forecast (about a millisecond), for the exact drawing at the exact moment: a few metres can decide
      // whether a bomb silences a gun, so nothing is rounded. Worked out again only when either changes.
      const key = `${asset().id} ${weapon().id} ${a.x} ${a.y} ${z.x} ${z.y} ${battle.time}`;
      if (forecastCache.key !== key) {
        const f = forecastPass(battle, BALANCE, asset(), weapon(), a, z);
        forecastCache = { key, value: f ? passView(f, weapon()) : null };
      }
      return forecastCache.value;
    },
    pending: () => battle.strikes.map(k => ({ laid: k.laid, aims: k.aims, inS: k.at - battle.time })),
    hold: (a, z) => chain.hold(a, z),
    release: () => { if (chain.release()) afterOrder(); },
    drop: () => chain.drop(),
    isChaining: () => chain.held().length > 0,
    held: () => {
      const plan = orders.isDrawing() ? chain.last() : chain.plan();
      return chain.held().flatMap((h, k) => {
        const n = battle.fleet.findIndex(q => q.id === h.asset), a = battle.fleet[n], w = a?.weapons.find(q => q.id === h.weapon);
        if (!a || !w) return [];
        const v = w.guided ? guidedTarget(battle, h.start) : null, at = v ? vehiclePlace(battle, v) : null, f = plan.held[k];
        return [{ weapon: w, laid: layPattern(w.pattern, h.start, h.end, approachOf(a)), target: at ? { x: at.x, y: at.y } : null, label: String(n + 1), pass: f ? passView(f, w) : null }];
      });
    },
  }, weapon);
  balancePanel(BALANCE as unknown as Record<string, unknown>, balanceTable);
  let forecastCache: { key: string; value: ReturnType<Parameters<typeof listenOrders>[1]['forecast']> } = { key: '', value: null };
  const pickWeaponOf = (k: number, j: number) => { const a = battle.fleet[k]; if (!a) return; pickAsset(k); weaponPick[a.id] = j; picked = k; };
  /** The combined strike: drawings held while Shift is, sent together on its release (src/game/chain.ts). */
  const chain = chainOrders({ battle: () => battle, balance: BALANCE, asset, weapon, pick: (k, j) => { picked = k; const a = battle.fleet[k]; if (a) weaponPick[a.id] = j; } });
  const list = assetList(document.body.appendChild(document.createElement('div')), cardsOf(), pickAsset, pickWeaponOf);
  // The picture's own controls (the look view's aircraft window) pick as the cards do.
  view.listen?.({ pickAsset, pickWeapon: pickWeaponOf });
  /** The fleet's ids as the cards were last made: made again when it changes. */
  let cardsKey = '';
  const names = Object.fromEntries([...BALANCE.assets.map(a => [a.id, a.name.split(' ')[0]!]), ...BALANCE.assets.flatMap(a => a.weapons.map(w => [w.id, w.name]))]);
  const shop = economyPanel(document.body.appendChild(document.createElement('div')), BALANCE.shop ?? [], names, id => buy(battle, id));
  /** After an order: a weapon now empty gives way to the next that has rounds. */
  const afterOrder = () => { const a = asset(); if ((battle.rounds[a.id]?.[weapon().id] ?? 0) <= 0) { const j = a.weapons.findIndex(w => (battle.rounds[a.id]?.[w.id] ?? 0) > 0); if (j >= 0) weaponPick[a.id] = j; } };
  const plate = clockPlate(status, clock);
  window.addEventListener('resize', () => view.resize(innerWidth, innerHeight));

  /** Each missile's track as it flew (for its lingering smoke), and when it hit (for its flash), by its id. */
  const trails = new Map<string, { pts: { x: number; y: number; z: number; t: number }[]; ended: number | null }>();
  /** The missiles' tracks kept up: a point a frame while it flies, its end marked when it hits, gone 3 s after. */
  const keepTrails = () => {
    for (const m of battle.missiles) {
      if (!m.at) continue;
      let t = trails.get(m.id);
      if (!t) trails.set(m.id, t = { pts: [], ended: null });
      t.pts.push({ x: m.at.x, y: m.at.y, z: area.heightAt(m.at.x, m.at.y) + m.at.z, t: battle.time });
    }
    for (const [id, t] of trails) {
      if (t.ended === null && !battle.missiles.some(m => m.id === id)) t.ended = battle.time;
      t.pts = t.pts.filter(p => battle.time - p.t < TRAIL_S + 1);
      if (t.ended !== null && battle.time - t.ended > TRAIL_S) trails.delete(id);
    }
  };
  /** The threat to the aircraft for this frame, from the rules' own state (src/ui/threat.ts). */
  const threatOf = () => {
    const flightOf = (id: string) => battle.flights.find(f => f.id === id);
    const placed = (id: string) => { const f = flightOf(id); if (!f) return null; const p = flightAt(f, battle.time); return { to: p, toZ: area.heightAt(p.x, p.y) + flightHeight(f, battle.time) }; };
    return {
      aa: battle.vehicles.flatMap(v => { const aa = typeOf(BALANCE, v).aa; if (!aa || v.hp <= 0 || v.along < 0) return []; const p = vehiclePlace(battle, v); return [{ at: { x: p.x, y: p.y }, aa }]; }),
      tracers: viewDrawsAir ? [] : Object.entries(battle.gunsOn).flatMap(([vid, fid]) => { const v = battle.vehicles.find(w => w.id === vid), t = placed(fid); if (!v || !t) return []; const p = vehiclePlace(battle, v); return [{ from: { x: p.x, y: p.y }, ...t }]; }),
      missiles: viewDrawsAir ? [] : battle.shots.filter(m => battle.time - m.t < TRAIL_S).flatMap(m => { const f = flightOf(m.flight); const p = f ? flightAt(f, m.t) : null; return p && f ? [{ from: m.from, to: p, toZ: area.heightAt(p.x, p.y) + flightHeight(f, m.t), age: battle.time - m.t }] : []; }),
      smoke: viewDrawsAir ? [] : battle.flights.filter(f => (battle.airHp[f.asset] ?? 0) / (battle.fleet.find(a => a.id === f.asset)?.pass?.hp ?? 1) < 0.5).map(f => ({ track: Array.from({ length: 9 }, (_, k) => { const t = Math.max(f.t0, battle.time - k * 0.5), p = flightAt(f, t); return { x: p.x, y: p.y, z: area.heightAt(p.x, p.y) + flightHeight(f, t) - 5 }; }) })),
      drawingHeight: orders.isDrawing() ? asset().pass?.height ?? null : null,
      time: battle.time,
      planes: battle.flights.map(f => { const p = flightAt(f, battle.time); return { x: p.x, y: p.y, z: area.heightAt(p.x, p.y) + flightHeight(f, battle.time) }; }),
      view: { w: innerWidth, h: innerHeight },
      outgoing: viewDrawsAir ? [] : [...trails.values()].map(t => ({ track: t.pts.map(p => ({ x: p.x, y: p.y, z: p.z, age: battle.time - p.t })), head: t.ended === null ? t.pts[t.pts.length - 1]! : null, flash: t.ended !== null ? { ...t.pts[t.pts.length - 1]!, age: battle.time - t.ended } : null })),
    };
  };

  /** The combined strike's plan for the cards: each held asset's weapon and the hit points the plan would cost it. */
  const planOf = () => {
    const plan = orders.isDrawing() ? chain.last() : chain.plan();
    return Object.fromEntries(chain.held().flatMap((h, k) => { const f = plan.held[k]; return [[h.asset, { weapon: h.weapon, loss: f?.loss ?? 0 }]]; }));
  };
  /** The snapshot's air fields (the missiles, the guns' fire, the anti-aircraft missiles). */
  const air = airSnapshot(area.heightAt);
  /** The aircraft leaving after their passes (drawn only; src/game/egress.ts). */
  const egress = egressTracker(area.heightAt);
  /** Every hit landed, with its ground height (kept, not made again each frame). */
  const marks: { x: number; y: number; z: number; t: number; radius: number }[] = [];
  let last = performance.now(), frames = 0;
  window.__strike = {
    time: () => clock.time, isPaused: () => clock.isPaused, backend: () => view.backend, frames: () => frames, kills: () => battle.kills, isReady: () => isReady(battle, asset(), weapon()),
    pick: (k: number) => { picked = k; },
    setMoney: n => { battle.money = n; },
    money: () => battle.money,
    pickWeapon: (id: string) => { const j = asset().weapons.findIndex(w => w.id === id); if (j >= 0) weaponPick[asset().id] = j; },
    forecastLoss: () => forecastCache.value?.loss ?? null,
    airHp: id => battle.airHp[id] ?? 0,
    fleet: () => battle.fleet.map(a => ({ id: a.id, template: a.template ?? a.id })),
    picked: () => asset().id,
    readyWith: (id, w) => { const a = battle.fleet.find(q => q.id === id), x = a?.weapons.find(q => q.id === w); return !!a && !!x && isReady(battle, a, x); },
    chainPlan: () => { const plan = chain.plan(); return chain.held().map((h, k) => ({ asset: h.asset, loss: plan.held[k]?.loss ?? 0 })); },
    hold: () => battle.hold, inside: () => battle.inside,
    aheadOfLead(seconds) {
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0);
      if (!lead) return null;
      // Drawn along the road over the column's place at the impact: 150 m either side of it.
      const d = lead.along + BALANCE.column.speed * seconds - 3 * BALANCE.column.gap;
      const p = vehiclePlace(battle, { ...lead, along: d - 150 }), q = vehiclePlace(battle, { ...lead, along: d + 150 });
      return { a: view.project({ ...p, z: area.heightAt(p.x, p.y) }), b: view.project({ ...q, z: area.heightAt(q.x, q.y) }) };
    },
    aaAt(type) {
      const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && typeOf(BALANCE, w).aa && (!type || w.type === type));
      if (!v) return null;
      const p = vehiclePlace(battle, v);
      return view.project({ ...p, z: area.heightAt(p.x, p.y) });
    },
    overAa(seconds) {
      const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && typeOf(BALANCE, w).aa);
      if (!v) return null;
      const d = v.along + BALANCE.column.speed * seconds;
      const p = vehiclePlace(battle, { ...v, along: d + 200 }), q = vehiclePlace(battle, { ...v, along: d + 290 });
      // The camera over the drawing's middle, so the drawing sits mid-screen, clear of the HUD's panes.
      camera.at = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      return { a: view.project({ ...p, z: area.heightAt(p.x, p.y) }), b: view.project({ ...q, z: area.heightAt(q.x, q.y) }) };
    },
    lookAtPlane(dist) {
      const f = battle.flights[0], fall = battle.falls[battle.falls.length - 1], p = f ? flightAt(f, battle.time) : fall ? { x: fall.x + Math.sin(fall.heading) * fall.speed * 0.6 * Math.min(FALL_S, battle.time - fall.t), y: fall.y + Math.cos(fall.heading) * fall.speed * 0.6 * Math.min(FALL_S, battle.time - fall.t) } : null;
      if (!p) return false;
      camera.at = { x: p.x, y: p.y }; camera.dist = dist;
      return true;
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
    const units = battle.vehicles.filter(v => v.along >= 0).map(v => { const p = vehiclePlace(battle, v); return { id: v.id, type: v.type, x: p.x, y: p.y, z: area.heightAt(p.x, p.y), heading: p.heading, turret: 0, gun: 0, speed: speedOf(battle, BALANCE, v), number: numberOf(v), health: v.hp / typeOf(BALANCE, v).hp, body: BALANCE.column.body }; });
    const bursts = battle.bursts.filter(b => battle.time - b.t < 3).map(b => ({ ...b, z: area.heightAt(b.x, b.y) }));
    if (battle.bursts.length !== marks.length) for (const b of battle.bursts.slice(marks.length)) marks.push({ ...b, z: area.heightAt(b.x, b.y) });
    // An aircraft shot down falls for FALL_S, on along its heading, nose down to the ground (a plain shape for now).
    const falling = battle.falls.filter(f => battle.time - f.t < FALL_S).map((f, k) => {
      const age = battle.time - f.t, d = f.speed * 0.6 * age, x = f.x + Math.sin(f.heading) * d, y = f.y + Math.cos(f.heading) * d, g = area.heightAt(x, y);
      return { id: `fall${k}`, asset: f.asset, x, y, z: g + f.height * Math.max(0, 1 - (age / FALL_S) ** 2), ground: g, heading: f.heading, health: 0 };
    });
    const aircraft = [...falling, ...egress.of(battle), ...battle.flights.map(f => flightPoseOf(battle, f, area.heightAt))];
    const hud = hudModel(battle, BALANCE, { picked, weapon: weaponPick, isDrawing: orders.isDrawing(), forecastLoss: chain.held().length ? chain.last().current?.loss ?? null : forecastCache.value?.loss ?? null, plan: planOf() }, clock);
    view.draw({ clock: { time: battle.time, speed: clock.speed, isPaused: clock.isPaused }, camera, units, bursts, marks, aircraft, ...air.of(battle), hud });
    overlay.innerHTML = `<svg>${positionSvg(ground, { x: pos.x, y: pos.y, radius: pos.radius, hold: battle.hold / pos.hold, inside: battle.inside, time: battle.time })}${threatSvg(ground, threatOf())}${economySvg(ground, { time: battle.time, earned: battle.earned, next: hud.next, inPlay: hud.inPlay })}${orders.draw()}</svg>`;
    const cards = cardsOf(), key = cards.map(a => a.id).join(' ') + ` ${battle.arriving.length}`;
    if (key !== cardsKey) { cardsKey = key; list.rebuild(cards); if (picked >= battle.fleet.length) picked = 0; }
    list.update(hud.assets);
    shop.update(hud);
    keepTrails();
    // No words: the time, a pause sign, the speed.
    plate.update(battle.time, isLost(battle));
    frames++;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

