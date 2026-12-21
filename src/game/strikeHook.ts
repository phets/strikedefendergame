/**
 * The battle's test hook (a video game): `window.__strike` (its type: src/game/strikeHookTypes.ts), what the smoke
 * check and the shot tools (tools/*.mjs) read and do while a battle runs: the clock and the fleet read, the camera put
 * over a vehicle, a spot or a point, a drawing's screen points worked out, pictures staged (a building's damage, a
 * burst, smoke, a forecast loss, stars). Read-only for play: the player's game never calls it.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { hurtBuildings, stageBookOf } from '../rules/buildings';
import { rowOf } from '../rules/ground';
import { waveRouteOf } from '../rules/state';
import { orderStrike } from '../rules/order';
import { isDown, isReady } from '../rules/refusal';
import { isPickable, placeAfter, typeOf, vehiclePlace } from '../rules/vehicles';
import { chargeGapOf, chargesOf, positionsOf } from '../rules/spec';
import type { BattleMemos } from './battleMemos';
import { pickedAsset, type BattleCtx } from './battleCtx';
import { drawnFlight } from './drawnPass';
import { frontReportOf } from './frontReport';
import { isFlattened, isPush, sourceOfWave, zoneOf } from '../rules/frontSources';
import { isStanding } from '../rules/buildings';
import { pointOf } from '../rules/frontFrame';
import { FALL_S } from './egress';
import type { HudCue } from './hudCues';
import { hoverReachOf } from '../ui/hoverReach';
import { drawCensus } from '../render/core/drawCensus';
import { listEntriesUsed } from '../render/marks/markUpload';
import { LIST_ROW, LIST_ROWS } from '../render/marks/markLayout';
import { walkCensus } from '../render/core/walkCensus';
import { setSkipEmpty } from '../render/core/rendererInternals';
import { pileBatchMs, pileLodStats, pileProbe, pileSpots, setPileBatch, setPileLod } from '../render/destruction/settledBatch';
import { setFloodShown } from '../render/flood/floodLayer';
import { holdShelfDrawing, setCpuCut } from '../render/core/cpuCut';
import { matrixCensus, setHeld } from '../render/core/stillMatrices';
import type { StrikeHook } from './strikeHookTypes';
import { isObjectiveDone, threatenedOf, type ObjectivesPlan } from '../rules/objectives';

/** The battle's parts the hook reads besides its context: its memos, the HUD's motions, the
 * stopwatch, the last order released and the frames drawn so far. */
interface HookParts {
  memos: BattleMemos;
  motions: { play(cues: readonly HudCue[]): void };
  watch: { partsOnScreen(): Record<string, { x: number; y: number }> | null; setShown(on: boolean): void };
  lastOrder(): unknown;
  frames(): number;
  /** The mission's objectives on the map, where it names them. */
  objectives?: ObjectivesPlan;
}

/** The test hook of the battle `ctx`, with its `parts` (installed as window.__strike by the battle). */
export function createStrikeHook(ctx: BattleCtx, parts: HookParts): StrikeHook {
  const { battle, table, area, view, clock, camera, gpu, ui } = ctx, { memos } = parts;
  const asset = () => pickedAsset(ctx), weapon = () => asset().weapon;
  const pos = table.position;
  return {
    time: () => clock.time, isPaused: () => clock.isPaused, backend: () => view.backend, frames: () => parts.frames(), kills: () => battle.kills, isReady: () => isReady(battle, asset(), weapon()),
    pick: (k: number) => { ui.picked = k; },
    setMoney: n => { battle.money = n; },
    shootDown: k => { const a = battle.fleet[k]; if (a?.pass) battle.airHp[a.id] = 0; },
    buildingsNear: (x, y, n) => (table.structures ?? []).filter(st => !battle.fallen[st.index]).map(st => ({ index: st.index, x: st.x, y: st.y, reach: st.reach, d: Math.hypot(st.x - x, st.y - y) })).sort((p, q) => p.d - q.d).slice(0, n).map(({ index, x: sx, y: sy, reach }) => ({ index, x: sx, y: sy, reach })),
    bringDown: (x, y, radius) => hurtBuildings(table.structures, battle.wrecks, battle.fallen, battle.time, { x, y }, radius, Number.MAX_SAFE_INTEGER, 1),
    damageAround: (x, y, radius, left) => (table.structures ?? []).filter(st => !battle.fallen[st.index] && Math.hypot(st.x - x, st.y - y) < radius + st.reach).map(st => {
      hurtBuildings([st], battle.wrecks, battle.fallen, battle.time, { x, y }, radius, Math.max(0, st.hp * (1 - left) - (battle.wrecks[st.index] ?? 0)), 1, stageBookOf(battle));
      return st.index;
    }),
    staged: () => memos.stagedOf().map(p => ({ ...p })),
    sources: () => (table.front?.sources ?? []).map(z => {
      const zone = zoneOf(table, z), sent = Array.from({ length: battle.sent }, (_, k) => k).filter(k => table.waves && sourceOfWave(table.waves, k) === z.id);
      return { id: z.id, isFlattened: isFlattened(battle, z), halls: zone.map(st => ({ index: st.index, x: st.x, y: st.y, reach: st.reach, isStanding: isStanding(table.structures, battle.wrecks, st.index) })), sent, rolled: sent.filter(k => battle.vehicles.some(v => v.wave === k)) };
    }),
    fallen: () => memos.fallenOf(),
    landBurst: (x, y, radius) => { battle.bursts.push({ x, y, t: battle.time, radius }); },
    hurtVehicles: shares => battle.vehicles.filter(v => v.hp > 0 && v.along > 0).slice(0, shares.length).map((v, k) => { v.hp = Math.round(typeOf(table, v).hp * shares[k]!); const p = vehiclePlace(battle, v); return { x: p.x, y: p.y }; }),
    hurt: (k, share) => { const a = battle.fleet[k]; if (a?.pass) battle.airHp[a.id] = Math.max(1, Math.round(a.pass.hp * share)); },
    stageForecast: loss => { ui.stagedLoss = loss; },
    playCue: cue => parts.motions.play([cue]),
    stageStars: stars => { ui.stagedStars = stars; },
    stageObjectives: done => { ui.stagedObjectives = done; },
    objectives: () => (parts.objectives?.marks ?? []).map(o => { const isDone = isObjectiveDone(battle, o); return { name: o.name, tag: [o.tag[0], o.tag[1]] as [number, number], mid: [o.ring.reduce((a, p) => a + p[0], 0) / o.ring.length, o.ring.reduce((a, p) => a + p[1], 0) / o.ring.length] as [number, number], done: isDone, threatened: threatenedOf(battle, o, isDone, []) }; }),
    pushLineBack: (stretches, m) => { const line = battle.front?.line; if (line) for (const k of stretches) if (line[k] !== undefined) line[k] = Math.max(0, line[k]! - m); },
    money: () => battle.money,
    pickType: (template: string) => { const k = battle.fleet.findIndex(a => (a.template ?? a.id) === template && !isDown(battle, a)); if (k >= 0) ui.picked = k; return k >= 0; },
    forecastLoss: () => memos.forecast.value?.loss ?? null,
    airHp: id => battle.airHp[id] ?? 0,
    hold: () => battle.hold, inside: () => battle.inside,
    aheadOfLead(seconds = weapon().toImpact) {
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0);
      if (!lead) return null;
      // Drawn along the road over the column's place at the impact: 150 m either side of it.
      const d = lead.along + table.column.speed * seconds - 3 * table.column.gap;
      const p = vehiclePlace(battle, { ...lead, along: d - 150 }), q = vehiclePlace(battle, { ...lead, along: d + 150 });
      return { a: view.project({ ...p, z: area.heightAt(p.x, p.y) }), b: view.project({ ...q, z: area.heightAt(q.x, q.y) }) };
    },
    aaAt(type) {
      const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && typeOf(table, w).aa && (!type || w.type === type));
      if (!v) return null;
      const p = vehiclePlace(battle, v);
      return view.project({ ...p, z: area.heightAt(p.x, p.y) });
    },
    aaPlaces() { return battle.vehicles.filter(w => w.hp > 0 && w.along >= 0 && typeOf(table, w).aa).map(w => { const p = vehiclePlace(battle, w); return { type: w.type, x: p.x, y: p.y }; }); },
    aaFiring() { return Object.keys(battle.gunsOn); },
    overAa(seconds) {
      const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && typeOf(table, w).aa);
      if (!v) return null;
      camera.at = (({ x, y }) => ({ x, y }))(vehiclePlace(battle, v));
      const d = v.along + table.column.speed * seconds;
      const p = vehiclePlace(battle, { ...v, along: d + 200 }), q = vehiclePlace(battle, { ...v, along: d + 290 });
      return { a: view.project({ ...p, z: area.heightAt(p.x, p.y) }), b: view.project({ ...q, z: area.heightAt(q.x, q.y) }) };
    },
    lookAtPlane(dist) {
      const f = battle.flights[0], fall = battle.falls[battle.falls.length - 1], p = f ? drawnFlight(battle, f, battle.time, area.heightAt) : fall ? { x: fall.x + Math.sin(fall.heading) * fall.speed * 0.6 * Math.min(FALL_S, battle.time - fall.t), y: fall.y + Math.cos(fall.heading) * fall.speed * 0.6 * Math.min(FALL_S, battle.time - fall.t) } : null;
      if (!p) return false;
      camera.at = { x: p.x, y: p.y }; camera.dist = dist;
      return true;
    },
    lookAtPosition(dist) { camera.at = { x: pos.x, y: pos.y }; camera.dist = dist; },
    lookAtPoint(x, y, dist) { camera.at = { x, y }; camera.dist = dist; },
    lineOnScreen() { return battle.vehicles.filter(v => v.at && v.hp > 0).map(v => { const q = view.project({ x: v.at!.x, y: v.at!.y, z: area.heightAt(v.at!.x, v.at!.y) }); return q.isVisible ? { x: q.x, y: q.y } : null; }).filter(q => q !== null); },
    screenOf(x, y) { const q = view.project({ x, y, z: area.heightAt(x, y) }); return q.isVisible ? { x: q.x, y: q.y } : null; },
    setSpeed(speed) { clock.speed = speed; },
    lastOrder: parts.lastOrder,
    givePicks(template, n) { const fleet = battle.fleet.filter(q => (q.template ?? q.id) === template); for (const q of fleet) q.weapon = { ...q.weapon, picks: n }; return fleet.length > 0; },
    stageFleet(templates) {
      // (The fleet made `templates` in order: a unit kept where the fleet has one of the type, else one staged.)
      battle.fleet = templates.flatMap(template => {
        const had = battle.fleet.find(q => (q.template ?? q.id) === template), t = table.assets.find(q => q.id === template);
        if (had || !t) return had ? [had] : [];
        // (Its id as a second of its type is written, `<type>-<n>`: the shelf finds its model by it.)
        const a = { ...structuredClone(t), id: `${t.id}-9`, template: t.id };
        if (a.pass) battle.airHp[a.id] = a.pass.hp;
        battle.rounds[a.id] = { [a.weapon.id]: chargesOf(a) };
        return [a];
      });
      return battle.fleet.map(a => a.template ?? a.id);
    },
    stageCooldown(k, charges, phase, done) {
      const a = battle.fleet[k];
      if (!a) return false;
      battle.rounds[a.id] = { [a.weapon.id]: Math.min(chargesOf(a), Math.max(0, charges)) };
      // (The charge gap or the cooldown `done` run: its end that far ahead of the battle's time; ready: now.)
      const whole = phase === 'gap' ? chargeGapOf(a) : phase === 'cooldown' ? a.cooldown : 0;
      battle.readyAt[a.id] = battle.time + whole * (1 - Math.min(1, Math.max(0, done)));
      return true;
    },
    giveHover(template, seconds) {
      const t = table.assets.find(q => q.id === template);
      if (!t?.pass) return false;
      let a = battle.fleet.find(q => (q.template ?? q.id) === template);
      if (!a) { a = { ...structuredClone(t), id: `${t.id}-hover`, template: t.id }; battle.fleet.push(a); battle.airHp[a.id] = t.pass.hp; }
      a.pass = { ...a.pass!, hover: seconds };
      return true;
    },
    hoverReach: () => hoverReachOf(battle, asset(), weapon()),
    stageSmoke(x, y, radius, s) { (battle.smokes ??= []).push({ x, y, radius, t: battle.time, until: battle.time + s }); },
    markKinds() {
      const d = view.marks?.gpu.shapes.image.data as Float32Array | undefined, n: Record<string, number> = {};
      if (d) for (let k = 0; k < d.length; k += 20) { if (!d[k] && !d[k + 2] && !d[k + 3]) continue; n[d[k]!] = (n[d[k]!] ?? 0) + 1; }
      return n;
    },
    marksUse() { const m = view.marks; return m ? { left: m.left(), listUsed: listEntriesUsed(m.gpu), listRoom: LIST_ROW * LIST_ROWS } : null; },
    buyNow(id) { const a = table.assets.find(q => q.id === id); if (!a) return false; battle.arriving.push({ asset: a, at: battle.time }); return true; },
    breakPush: () => { const w = table.waves, f = battle.front; if (!w || !f) return; for (const v of battle.vehicles) if (v.hp > 0 && ((v.wave >= 0 && v.along >= 0 && !v.isTurned && isPush(w, v.wave)) || (v.at && v.stretch !== undefined && f.flow[v.stretch]! < 0))) v.hp = 0; },
    calledOffAt: () => battle.front?.calledOffAt ?? null,
    turnedVehicles: () => battle.vehicles.filter(v => v.hp > 0 && v.isTurned && v.along > 0).map(v => { const p = vehiclePlace(battle, v); return { x: p.x, y: p.y }; }),
    roadVehicles: () => battle.vehicles.filter(v => v.hp > 0 && v.along > 0 && !v.at).map(v => { const p = vehiclePlace(battle, v); return { x: p.x, y: p.y }; }),
    leadIn(seconds, aa) { const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && (!aa || !!typeOf(table, w).aa)); if (!v) return null; const p = placeAfter(battle, table, v, seconds); return { x: p.x, y: p.y }; },
    vehicleNow(id) { const v = battle.vehicles.find(w => w.id === id); if (!v || v.along < 0) return null; const p = vehiclePlace(battle, v); return { x: p.x, y: p.y }; },
    bendAhead(minDeg, within) {
      for (const v of battle.vehicles) {
        if (v.hp <= 0 || v.along <= 0 || v.at) continue;
        const r = battle.routes[v.route]!;
        for (let k = 1; k < r.pts.length - 1; k++) {
          const ahead = r.cum[k]! - v.along;
          if (ahead < 0) continue;
          if (ahead > within) break;
          const a = r.pts[k - 1]!, b = r.pts[k]!, c = r.pts[k + 1]!, turn = Math.abs(Math.atan2(Math.sin(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1])), Math.cos(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]))));
          if ((turn * 180) / Math.PI >= minDeg) return { x: b[0], y: b[1], ahead, id: v.id, turn: (turn * 180) / Math.PI };
        }
      }
      return null;
    },
    lookFrom(c) { Object.assign(camera, { at: { ...c.at }, az: c.az, el: c.el, dist: c.dist }); },
    cameraNow: () => ({ ...camera, at: { ...camera.at } }),
    standInsUpright: () => (view as { standInsUpright?: () => Promise<{ upright: number; flipped: number }[]> }).standInsUpright?.() ?? Promise.resolve([]),
    gpuMs: () => (view as { gpuMs?: () => number | null }).gpuMs?.() ?? null,
    gpuPasses: () => (view as { gpuPasses?: () => Record<string, number> }).gpuPasses?.() ?? {},
    waitGpu: () => (view as { waitGpu?: () => Promise<void> }).waitGpu?.() ?? Promise.resolve(),
    frameStats: () => view.graphics?.frameStats() ?? null,
    matrixCensus: () => { const world = (view as { table?: { scene: THREE.Object3D } }).table; return world ? matrixCensus(world.scene) : { objects: 0, autoMatrix: 0 }; },
    setSkipEmpty: on => setSkipEmpty(on),
    setPileBatch: on => setPileBatch(on),
    setPileLod: (on, near) => setPileLod(on, near),
    pileLodStats: () => pileLodStats(),
    pileBatchMs: () => pileBatchMs(),
    pileProbe: () => pileProbe(),
    pileSpots: () => pileSpots().map(c => ({ x: c.x, y: c.y, z: c.z })),
    setCpuCut: on => setCpuCut(on),
    holdShelfDrawing: on => holdShelfDrawing(on),
    drawCensus: frames => drawCensus(gpu.renderer, frames),
    walkCensus: async frames => { const world = (view as { table?: { scene: THREE.Object3D } }).table; return world ? walkCensus(gpu.renderer, world.scene, frames) : null; },
    setStillMatrices: on => { const world = (view as { table?: { scene: THREE.Object3D } }).table; if (world) setHeld(world.scene, on); },
    setGraphics: async change => { const g = view.graphics; if (g) await g.set({ ...g.get(), ...change }); },
    lookAtSpot(id, dist) { const sp = table.spots?.find(q => q.id === id); if (sp) camera.at = { x: sp.x, y: sp.y }; if (dist) camera.dist = dist; },
    entryAt() { const e = battle.routes[waveRouteOf(battle)]?.pts[0]; if (!e) return null; const q = view.project({ x: e[0], y: e[1], z: area.heightAt(e[0], e[1]) }); return q.isVisible ? { x: q.x, y: q.y } : null; },
    positionAt(k) { const p = positionsOf(table)[k]; if (!p) return null; const q = view.project({ x: p.x, y: p.y, z: area.heightAt(p.x, p.y) }); return q.isVisible ? { x: q.x, y: q.y } : null; },
    spotAt(id) { const sp = table.spots?.find(q => q.id === id); if (!sp) return null; const q = view.project({ x: sp.x, y: sp.y, z: area.heightAt(sp.x, sp.y) }); return q.isVisible ? { x: q.x, y: q.y } : null; },
    unitsPlaced: () => battle.units.length,
    unitShots: () => battle.unitShots.length,
    lastShot: () => { const q = battle.unitShots[battle.unitShots.length - 1], u = q && battle.units.find(w => w.id === q.unit); return q && u ? { weapon: rowOf(table, u).shot, age: battle.time - q.t } : null; },
    halted: () => battle.vehicles.filter(v => v.hp > 0 && v.isHalted).length,
    onMap: () => battle.vehicles.filter(v => v.hp > 0 && v.along > 0).length,
    census() {
      const ours = battle.front?.ours ?? [];
      let wrecks = 0, onRoads = 0;
      for (const v of battle.vehicles) { if (v.hp <= 0) wrecks++; else if (!v.at && v.along > 0) onRoads++; }
      for (const t of ours) if (t.hp <= 0) wrecks++;
      return { vehicles: battle.vehicles.length + ours.length, wrecks, onRoads, aircraft: battle.flights.length, teams: battle.units.length, bursts: battle.bursts.length };
    },
    front: () => frontReportOf(battle),
    penLines() {
      const f = battle.cfg.front, mid = frontReportOf(battle)?.mid;
      let border: { x: number; y: number } | null = null, best = Infinity;
      for (const line of mid ? area.border : []) for (const [x, y] of line) { const d = Math.hypot(x - mid!.x, y - mid!.y); if (d < best) { best = d; border = { x, y }; } }
      const z = f?.sources?.[0], source = z?.box ? { x: (z.box[0] + z.box[2]) / 2, y: (z.box[1] + z.box[3]) / 2 } : z?.at ? { x: z.at[0], y: z.at[1] } : null;
      const v = battle.vehicles.find(q => q.at && q.hp > 0), vehicle = v?.at ? { x: v.at.x, y: v.at.y } : null;
      return { rear: f ? pointOf(f, 0, 0) : null, border, source, vehicle };
    },
    coveredAt: () => { const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && !isPickable(battle, w)); if (!v) return null; const p = vehiclePlace(battle, v); return { x: p.x, y: p.y }; },
    strikeLead(template) {
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 60), t = table.assets.find(q => q.id === template);
      if (!lead || !t) return false;
      let a = battle.fleet.find(q => (q.template ?? q.id) === template);
      if (!a) { a = { ...structuredClone(t), id: `${t.id}-busy`, template: t.id }; battle.fleet.push(a); }
      if (a.pass) battle.airHp[a.id] = a.pass.hp;
      battle.readyAt[a.id] = 0;
      battle.rounds[a.id] = { [a.weapon.id]: 99 };
      const p = vehiclePlace(battle, lead), q = vehiclePlace(battle, { ...lead, along: lead.along + 160 });
      return orderStrike(battle, a, a.weapon, { x: p.x, y: p.y }, { x: q.x, y: q.y });
    },
    strikeLine(template, from, to) {
      const t = table.assets.find(q => q.id === template);
      if (!t) return false;
      let a = battle.fleet.find(q => (q.template ?? q.id) === template);
      if (!a) { a = { ...structuredClone(t), id: `${t.id}-line`, template: t.id }; battle.fleet.push(a); }
      if (a.pass) battle.airHp[a.id] = a.pass.hp;
      battle.readyAt[a.id] = 0;
      battle.rounds[a.id] = { [a.weapon.id]: 99 };
      return orderStrike(battle, a, a.weapon, from, to);
    },
    setFloodShown: on => setFloodShown(on),
    damNow: () => (table.dam ? { damage: Math.min(1, (battle.damDamage ?? 0) / table.dam.hp), breach: battle.breach ?? null } : null),
    fadeFrom(color, seconds) {
      if (!view.crossFade) return false;
      const rt = new THREE.RenderTarget(Math.max(1, gpu.canvas.width), Math.max(1, gpu.canvas.height)), r = gpu.renderer, was = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      // (Filled with the colour as the screen shows it, as the table's last frame is: its components unconverted.)
      r.setRenderTarget(rt); r.setClearColor(new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace), 1); r.clear(); r.setRenderTarget(was); r.setClearColor(clear, alpha);
      view.crossFade(rt, seconds);
      return true;
    },
    called: () => battle.called.length,
    watchParts: () => parts.watch.partsOnScreen(),
    watchShown: on => parts.watch.setShown(on),
    lookAtLead() {
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0);
      if (lead) { const p = vehiclePlace(battle, lead); camera.at = { x: p.x, y: p.y }; }
    },
  };
}
