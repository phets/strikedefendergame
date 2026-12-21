/**
 * The look view's trial page (look/lookgame.html): the game's own rules (src/rules) running on the Geisa patch, with
 * the position and entries of the joint scope (the church square; r5594 from the south and r15901 from the west, each
 * entry under the trees about 150 m inside the patch), drawn by the look view (lookView.ts) and flown with the game's
 * camera controls. A strike is ordered on the leading vehicle every few seconds, so bursts and marks are seen. A
 * development page: the balance here is the trial's, not the game's.
 *
 * `window.__look` reports as the look pages do (tools/look/measure.mjs): its views (over the square, over a column) and
 * frame times, and `extra(size)` draws one small extra view (a picture-in-picture) and times it.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import balanceTable from '../../balance.json';
import { loadArea } from '../../game/loadArea';
import { LAND } from '../../area/area';
import { roadGraph } from '../../rules/roadGraph';
import { isDown, isReady } from '../../rules/refusal';
import { newBattle, routesOf } from '../../rules/state';
import { tacticalNumberOf, speedOf, vehiclePlace } from '../../rules/vehicles';
import { orderStrike } from '../../rules/order';
import { stepBattle } from '../../rules/step';
import type { Balance } from '../../rules/spec';
import { flightAt } from '../../rules/air';
import { frameSteps, newClock } from '../../rules/clock';
import { listenCamera } from '../../ui/camera';
import { bindKeys } from '../../ui/keymap';
import type { CameraState, UnitPose, UnitShot } from '../../render/view';
import { startReport } from './report';
import { createLookView } from '../../render/look/lookView';
import { createAirSnapshot } from '../../game/airSnapshot';
import { createEgressTracker, flightPoseOf } from '../../game/egress';
import { hudModel } from '../../game/hudModel';

/** The joint scope's position and entries (the area's frame, m). */
const POSITION = { x: 705, y: -4459 }, ENTRIES: [number, number][] = [[603, -5218], [86, -3747]];
/** The hold shown at the position instead of the battle's (`?hold=0.4`: the post's pictures when hurt or nearly lost), or null. */
const HOLD = new URLSearchParams(location.search).has('hold') ? Number(new URLSearchParams(location.search).get('hold')) : null;
/** Test prepared positions for the pictures (`?prepared=1`): four spots (as balance.json's `spots`), two filled with
 * ours, two empty. */
const PREPARED = new URLSearchParams(location.search).has('prepared') ? [
  { id: 's1', x: 528, y: -4711, heading: 2.042, isEmpty: false },
  { id: 's2', x: 540, y: -5087, heading: -1.338, isEmpty: true },
  { id: 's3', x: 500, y: -4178, heading: -1.172, isEmpty: false },
  { id: 's4', x: 228, y: -3964, heading: 0.882, isEmpty: true },
] : [];
/** Ours in the filled test positions, as the game places them (on the spot, its heading): an M1 at s1, an M3 at s3. */
/** Wrecks for the pictures (`?wrecks=1`, 3D Models' wreck check): on the open ground east of the wood south of the post,
 * three M1s of ours and three T-72s in a row, each trio hurt (WRECKS.hurt left), burning (knocked out at WRECKS.burnsFrom
 * s, just before the pictures: its fire young) and burnt out (knocked out from the start, its fire long over). */
const WRECKS = new URLSearchParams(location.search).has('wrecks') ? { at: { x: 1030, y: -4950 }, gap: 22, hurt: 0.35, burnsFrom: 110 } : null;
const wrecksAt = (time: number): UnitPose[] => !WRECKS ? [] : (['m1', 't72'] as const).flatMap((type, side) => [0, 1, 2].map(k => {
  const health = k === 0 ? WRECKS.hurt : k === 1 ? (time < WRECKS.burnsFrom ? 1 : 0) : 0, x = WRECKS.at.x + (side * 3 + k - 2.5) * WRECKS.gap;
  return { id: `wreck-${type}-${k}`, type, x, y: WRECKS.at.y, z: 0, heading: 0.4 + k, turret: 0.3, gun: 0.03, speed: 0, number: 330 + k, health, body: 5.7, side: side ? 'theirs' as const : 'ours' as const };
}));
const OURS = PREPARED.length ? [{ type: 'm1', x: 528, y: -4711, heading: 2.042 }, { type: 'm3', x: 500, y: -4178, heading: -1.172 }] : [];

/** Two lines of tanks facing each other on GATE's ground (`?line=1`, the moving front's look, for the pictures): five
 * M1s of ours on the open ground east of the wood south of the post (LINE_AT) facing south, five T-72s 120 m beyond them facing north,
 * 40 m apart; each turret
 * laid on a tank across (crossing, so the traverse shows); one of each side hurt, one knocked out. `?linemove=<m/s>`
 * walks both lines forward (their tracks run). */
const LINE = new URLSearchParams(location.search).has('line');
/** Where our line's middle stands (the meadow and fields east of the wood south of the post, on GATE's ground). */
const LINE_AT = { x: 1030, y: -4950 };
/** `?noshots`: the lines stand without firing (the pictures of the models alone). */
const NO_SHOTS = new URLSearchParams(location.search).has('noshots');
const LINE_MOVE = Number(new URLSearchParams(location.search).get('linemove') ?? 0);
const lineOf = (side: 'ours' | 'theirs', time: number): UnitPose[] => {
  const isOurs = side === 'ours', y0 = LINE_AT.y - (isOurs ? 0 : 120), heading = isOurs ? Math.PI : 0;
  const walked = LINE_MOVE * time * (isOurs ? -1 : 1), health = isOurs ? [1, 1, 0.45, 1, 0] : [1, 0, 1, 0.5, 1];
  return [0, 1, 2, 3, 4].map(k => {
    const x = LINE_AT.x + (k - 2) * 40, y = y0 + walked, tx = LINE_AT.x + (2 - k) * 20, ty = LINE_AT.y - (isOurs ? 120 : 0);
    const bearing = Math.atan2(tx - x, ty - y);
    return { id: `line-${side}-${k}`, type: isOurs ? 'm1' : 't72', x, y, z: 0, heading, turret: health[k]! > 0 ? Math.atan2(Math.sin(bearing - heading), Math.cos(bearing - heading)) : 0.6, gun: health[k]! > 0 ? 0.02 : -0.05, speed: LINE_MOVE, number: (isOurs ? 210 : 310) + k, health: health[k]!, body: 5.7, side };
  });
};

/** One of each aircraft type parked in the air (`?fleet=1`, for the pictures): a row over the grass east of the square,
 * a row over the forest to its south-west, each by its model id. */
const FLEET = new URLSearchParams(location.search).has('fleet') ? (['a10', 'f16', 'f111', 'f4g', 'b52', 'ah1'] as const).flatMap((model, k) => [
  { id: `meadow-${model}`, model, x: 1150 + k * 70, y: -4669, heading: 1.2, health: 1 },
  { id: `woods-${model}`, model, x: 480 + k * 70, y: -4880, heading: 1.2, health: 1 },
]) : [];

/** Test shots of ours (`?prepared=1`, until the rules' shots are in the snapshot): every SHOT_EVERY s each of ours fires
 * at the nearest enemy within its reach, the M3 a TOW, the M1 its gun; each kept SHOT_KEEP s for the picture. */
const SHOT_EVERY = 6, SHOT_KEEP = 8, SHOT_REACH = 2000;
const shotLog: UnitShot[] = [];
const SHOT_AGE = new URLSearchParams(location.search).has('shotage') ? Number(new URLSearchParams(location.search).get('shotage')) : null;
const testShots = (units: readonly UnitPose[], time: number): readonly UnitShot[] => {
  if ((!OURS.length && !LINE) || NO_SHOTS) return [];
  // (`?shotage=<s>`: every one of ours caught that long after a shot, for the pictures.)
  if (SHOT_AGE !== null) return units.filter(u => u.side === 'ours').flatMap(u => { const foe = units.filter(v => v.side !== 'ours' && v.health > 0).sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0]; return foe ? [{ weapon: u.type === 'm3' ? 'tow' as const : 'gun' as const, from: { x: u.x, y: u.y, z: u.z }, to: { x: foe.x, y: foe.y, z: foe.z }, t: time - SHOT_AGE }] : []; });
  while (shotLog.length && time - shotLog[0]!.t > SHOT_KEEP) shotLog.shift();
  for (const u of units) {
    if (u.side !== 'ours' || u.health <= 0) continue;
    const last = shotLog.filter(sh => sh.from.x === u.x && sh.from.y === u.y).at(-1);
    if (last && time - last.t < SHOT_EVERY) continue;
    const foe = units.filter(v => v.side !== 'ours' && v.health > 0).sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0];
    if (!foe || Math.hypot(foe.x - u.x, foe.y - u.y) > SHOT_REACH) continue;
    shotLog.push({ weapon: u.type === 'm3' ? 'tow' : 'gun', from: { x: u.x, y: u.y, z: u.z }, to: { x: foe.x, y: foe.y, z: foe.z }, t: time });
  }
  return shotLog;
};

/** A strike on the leading vehicle every this many seconds of game time. */
const STRIKE_EVERY = 9;

async function start(): Promise<void> {
  const report = startReport();
  const balance = structuredClone(balanceTable) as unknown as Balance;
  Object.assign(balance.position, POSITION, { radius: 150 });
  balance.entries = ENTRIES;
  // The trial's bombers cool down quickly, so the pictures have hits to show.
  for (const a of balance.assets) a.cooldown = Math.min(a.cooldown, 20);
  // The patch's size: about 1.5 × life (a T-72 some 10.4 m long).
  balance.column.body = 5.7;
  balance.column.gap = 45;
  const area = await loadArea(), battle = newBattle(routesOf(roadGraph(area.roads), balance), balance, 1985);
  // (`?line=1`: two M1s more on the steepest open ground within 700 m of the line (grass or fields 20 m round), one
  // facing up the slope, one across it: their tracks on the ground there.)
  // (`&openr=<m>`: open that far round instead, on eight spokes, so a close picture of the slope has no wood in it.)
  const openR = Number(new URLSearchParams(location.search).get('openr') ?? 0);
  const spokes = openR ? [0.5, 1].flatMap(f => [0, 1, 2, 3, 4, 5, 6, 7].map(k => [Math.cos((k * Math.PI) / 4) * openR * f, Math.sin((k * Math.PI) / 4) * openR * f])) : [[20, 0], [-20, 0], [0, 20], [0, -20]];
  const isOpen = (x: number, y: number) => [[0, 0], ...spokes].every(([dx, dy]) => { const c = area.classAt(x + dx!, y + dy!); return c === LAND.grass || c === LAND.farm; });
  const slope = (x: number, y: number) => ({ dx: (area.heightAt(x + 4, y) - area.heightAt(x - 4, y)) / 8, dy: (area.heightAt(x, y + 4) - area.heightAt(x, y - 4)) / 8 });
  let steep = { x: LINE_AT.x, y: LINE_AT.y, g: 0, up: 0 };
  if (LINE) for (let x = LINE_AT.x - 700; x <= LINE_AT.x + 700; x += 10) for (let y = LINE_AT.y - 700; y <= LINE_AT.y + 700; y += 10) {
    const d = slope(x, y), g = Math.hypot(d.dx, d.dy);
    if (g > steep.g && isOpen(x, y)) steep = { x, y, g, up: Math.atan2(d.dx, d.dy) };
  }
  const onSlope: UnitPose[] = LINE ? [0, 1].map(k => ({ id: `slope-${k}`, type: 'm1', x: steep.x + (k ? Math.cos(steep.up) : 0) * 16, y: steep.y - (k ? Math.sin(steep.up) : 0) * 16, z: 0, heading: steep.up + (k ? Math.PI / 2 : 0), turret: 0, gun: 0, speed: 0, number: 290 + k, health: 1, body: 5.7, side: 'ours' as const })) : [];
  if (LINE) console.info(`line: the steepest ground at ${steep.x}, ${steep.y}, ${(Math.atan(steep.g) * 180 / Math.PI).toFixed(1)} degrees`);
  const canvas = document.body.appendChild(document.createElement('canvas'));
  canvas.style.cssText = 'display:block;width:100vw;height:100vh';
  const view = await createLookView(area, canvas, { timestamps: true, positions: [{ id: 'p0', x: balance.position.x, y: balance.position.y, radius: balance.position.radius, hold: 1, inside: 0 }] });
  const air = createAirSnapshot(area.heightAt), egress = createEgressTracker(area.heightAt);
  /** A view's camera that moves with something each frame (the `pass` view's aircraft), or none. */
  let follow: (() => void) | null = null;
  /** The asset picked (none: the aircraft's window stands slanted; the `facing` view picks it). */
  let pickedK = -1;
  const camera: CameraState = { at: { ...POSITION }, az: (20 * Math.PI) / 180, el: Math.PI / 4, dist: 424 };
  const input = listenCamera(canvas, camera), clock = newClock();
  addEventListener('resize', () => view.resize(innerWidth, innerHeight));
  bindKeys('trialPause', { down: e => { if (e.code === 'KeyP') clock.isPaused = !clock.isPaused; } });
  const marks: { x: number; y: number; z: number; t: number; radius: number }[] = [];
  let nextStrike = STRIKE_EVERY;
  /** The trial's striker: the first asset in the player's fleet (the money rules buy it; the rest are down). */
  const striker = () => balance.assets.find(a => battle.rounds[a.id] && !isDown(battle, a)) ?? balance.assets[0]!;
  const tick = (dtS: number) => {
    for (let k = frameSteps(clock, dtS); k > 0; k--) stepBattle(battle, balance);
    const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 30);
    const asset = striker();
    // (None while the lines or the wrecks stand, `?line=1`, `?wrecks=1`: the pictures are of the tanks.)
    if (lead && !LINE && !WRECKS && battle.time > nextStrike && isReady(battle, asset)) {
      const p = vehiclePlace(battle, lead), q = vehiclePlace(battle, { ...lead, along: lead.along + 120 });
      orderStrike(battle, asset, asset.weapon, { x: p.x, y: p.y }, { x: q.x, y: q.y });
      nextStrike = battle.time + STRIKE_EVERY;
    }
    follow?.();
    const units = battle.vehicles.filter(v => v.along >= 0).map(v => { const p = vehiclePlace(battle, v); return { id: v.id, type: v.type, x: p.x, y: p.y, z: area.heightAt(p.x, p.y), heading: p.heading, turret: 0, gun: 0, speed: speedOf(battle, balance, v), number: tacticalNumberOf(v), health: v.hp / (balance.types[v.type]?.hp ?? 100), body: balance.column.body, side: 'theirs' as 'ours' | 'theirs' }; });
    // (Ours, for the pictures.)
    if (LINE) for (const u of [...lineOf('ours', battle.time), ...lineOf('theirs', battle.time), ...onSlope]) units.push({ ...u, z: area.heightAt(u.x, u.y), side: u.side ?? 'theirs' });
    for (const u of wrecksAt(battle.time)) units.push({ ...u, z: area.heightAt(u.x, u.y), side: u.side ?? 'theirs' });
    OURS.forEach((o, k) => units.push({ id: `ours${k}`, type: o.type, x: o.x, y: o.y, z: area.heightAt(o.x, o.y), heading: o.heading, turret: 0, gun: 0, speed: 0, number: 900 + k, health: 1, body: balance.column.body, side: 'ours' as const }));
    const bursts = battle.bursts.filter(b => battle.time - b.t < 3).map(b => ({ ...b, z: area.heightAt(b.x, b.y) }));
    if (battle.bursts.length !== marks.length) for (const b of battle.bursts.slice(marks.length)) marks.push({ ...b, z: area.heightAt(b.x, b.y) });
    // The aircraft on their passes and leaving, as the game hands them (src/game/app.ts, src/game/egress.ts: a gun's dive,
    // a high bomber drawn low).
    const flown = [...egress.of(battle), ...battle.flights.map(f => flightPoseOf(battle, f, area.heightAt))];
    // (`?fleet=1`: one of each packed type parked in the air over meadow and over woods, for the pictures.)
    const aircraft = FLEET.length ? [...flown, ...FLEET.map(f => ({ ...f, z: area.heightAt(f.x, f.y) + 150, ground: area.heightAt(f.x, f.y) }))] : flown;
    const position = { id: 'p0', x: balance.position.x, y: balance.position.y, radius: balance.position.radius, hold: HOLD ?? Math.max(0, battle.hold / balance.position.hold), inside: HOLD === null ? battle.inside : 2 };
    view.draw({ clock: { time: battle.time, speed: clock.speed, isPaused: clock.isPaused }, camera, units, bursts, marks, aircraft, ...air.of(battle), positions: [position], prepared: PREPARED, unitShots: testShots(units, battle.time), hud: hudModel(battle, balance, { picked: pickedK, isDrawing: false, forecastLoss: null }, clock) });
    return units.length;
  };
  // While the extra view is timed, the page draws nothing else (the timestamps would mix the two).
  let last = performance.now(), timing = false;
  const frame = (now: number) => {
    const dtS = Math.min(0.25, (now - last) / 1000);
    last = now;
    input.keyPan(dtS);
    if (!timing) tick(dtS);
    requestAnimationFrame(frame);
  };
  // The measure's views: over the square from the play camera's 300 m; over the southern column as it comes in.
  /** The camera over the first running vehicle of `type` (the battle run on till they are in), tilted `el`, from `dist`. */
  const aaView = (type: string, el: number, dist: number) => {
    while (battle.time < 200 && !battle.vehicles.some(w => w.hp > 0 && w.along > 0 && w.type === type)) tick(0.25);
    const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && w.type === type), p = v ? vehiclePlace(battle, v) : { x: 603, y: -5000 };
    Object.assign(camera, { at: { x: p.x, y: p.y }, az: (40 * Math.PI) / 180, el, dist });
  };
  const views: Record<string, () => void> = {
    square: () => Object.assign(camera, { at: { ...POSITION }, az: (20 * Math.PI) / 180, el: Math.PI / 4, dist: 424 }),
    // A roadblock from close by (the south-east one, where the road crosses the position's edge).
    block: () => Object.assign(camera, { at: { x: 776, y: -4591 }, az: (200 * Math.PI) / 180, el: 0.5, dist: 120 }),
    // The position from steeply above (the play camera tilted down).
    postDown: () => Object.assign(camera, { at: { ...POSITION }, az: (20 * Math.PI) / 180, el: 1.25, dist: 600 }),
    // The anti-aircraft's reach (its projector line, src/ui/reachLines.ts) and its fire (aaFire.ts): the first gun from the play camera's distance, wider, and
    // from steeply above; the first launcher wide.
    gunPlay: () => aaView('zsu234', Math.PI / 4, 424),
    // The play camera looking at a gun's reach's edge (where a pass is drawn), 700 m north-east of it.
    gunEdge: () => { aaView('zsu234', Math.PI / 4, 424); camera.at = { x: camera.at.x + 495, y: camera.at.y + 495 }; },
    gunRing: () => aaView('zsu234', 1.3, 2600),
    gunReach: () => aaView('zsu234', 0.5, 1100),
    gunWide: () => aaView('zsu234', 0.45, 2200),
    gunDown: () => aaView('zsu234', 1.3, 1800),
    launchReach: () => aaView('sa9', 0.4, 3000),
    gunFar: () => aaView('zsu234', 0.9, 3200),
    // The position from 3 km (the least sizes stop growing: no blue wall).
    post3000: () => Object.assign(camera, { at: { ...POSITION }, az: (20 * Math.PI) / 180, el: 0.45, dist: 3000 }),
    // An empty test prepared position close by (`?prepared=1`), and ours in the filled one.
    spot: () => Object.assign(camera, { at: { x: 1213, y: -4669 }, az: (200 * Math.PI) / 180, el: 0.7, dist: 90 }),
    oursNear: () => Object.assign(camera, { at: { x: 528, y: -4711 }, az: (20 * Math.PI) / 180, el: 0.8, dist: 120 }),
    // A filled and an empty spot from the play camera and from 1,500 m (the M3's at pp4, the empty pp1 west of it).
    spots424: () => Object.assign(camera, { at: { x: 520, y: -4440 }, az: (20 * Math.PI) / 180, el: Math.PI / 4, dist: 424 }),
    spots1500: () => Object.assign(camera, { at: { x: 520, y: -4440 }, az: (20 * Math.PI) / 180, el: 0.5, dist: 1500 }),
    // Ours firing (`?prepared=1`): over the M3 and over the M1 from 600 m.
    m3Fire: () => Object.assign(camera, { at: { x: 500, y: -4178 }, az: (200 * Math.PI) / 180, el: 0.6, dist: 600 }),
    m1Fire: () => Object.assign(camera, { at: { x: 528, y: -4711 }, az: (200 * Math.PI) / 180, el: 0.6, dist: 600 }),
    m1Fire424: () => Object.assign(camera, { at: { x: 528, y: -4711 }, az: (200 * Math.PI) / 180, el: Math.PI / 4, dist: 424 }),
    m3Fire424: () => Object.assign(camera, { at: { x: 500, y: -4178 }, az: (200 * Math.PI) / 180, el: Math.PI / 4, dist: 424 }),
    m3Near: () => Object.assign(camera, { at: { x: 500, y: -4178 }, az: (200 * Math.PI) / 180, el: 0.7, dist: 90 }),
    // The parked fleet (`?fleet=1`) over meadow and over woods, from where each is at its least size on the screen.
    fleetMeadow: () => Object.assign(camera, { at: { x: 1290, y: -4669 }, az: (200 * Math.PI) / 180, el: 0.6, dist: 900 }),
    fleetClose: () => Object.assign(camera, { at: { x: 1500, y: -4669 }, az: (200 * Math.PI) / 180, el: 0.35, dist: 160 }),
    fleetWoods: () => Object.assign(camera, { at: { x: 620, y: -4880 }, az: (200 * Math.PI) / 180, el: 0.6, dist: 900 }),
    // The position from 1,500 m (the post must read there: commandPost.ts).
    post1500: () => Object.assign(camera, { at: { ...POSITION }, az: (20 * Math.PI) / 180, el: 0.5, dist: 1500 }),
    // A fresh hit for the smoke: a strike on the leading vehicle, the battle run until it lands and 2.5 s more.
    freshHit: () => {
      const before = battle.bursts.length, asset = striker(), lead = battle.vehicles.find(v => v.hp > 0 && v.along > 30);
      // (The trial's bomber is always ready, its rounds topped up: the rules count them.)
      battle.readyAt[asset.id] = 0;
      battle.rounds[asset.id] = { [asset.weapon.id]: 99 };
      if (lead) { const p = vehiclePlace(battle, lead), q = vehiclePlace(battle, { ...lead, along: lead.along + 120 }); orderStrike(battle, asset, asset.weapon, { x: p.x, y: p.y }, { x: q.x, y: q.y }); }
      // Run to 3 s before it lands: the measure's 4 s of frames then catch it a second old (its flash, its ring, young
      // smoke).
      const k = battle.strikes.at(-1);
      if (k) for (let t = 0; t < 60 && battle.time < k.at - 3; t += 0.25) tick(0.25);
      void before;
      const b = k?.impacts?.[0] ?? battle.bursts.at(-1) ?? { x: 603, y: -5100 };
      Object.assign(camera, { at: { x: b.x, y: b.y }, az: (10 * Math.PI) / 180, el: 0.55, dist: 360 });
    },
    // An explosion for the pictures (`?boom=<asset id>`, booms.ts): that asset's strike on the lead, the battle run to
    // half a second (`?boomlead=`) before it lands, the camera over its hits; the time it lands kept (window.__look.boomAt) and the
    // clock slowed by window.__look.speed(v), so a script catches the flash.
    boom: () => {
      const id = new URLSearchParams(location.search).get('boom') ?? 'hog', asset = balance.assets.find(a => a.id === id) ?? striker();
      // (Run until a vehicle is on the map to aim at.)
      for (let t = 0; t < 400 && !battle.vehicles.some(v => v.hp > 0 && v.along > 60); t++) tick(0.25);
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 60);
      battle.readyAt[asset.id] = 0;
      battle.rounds[asset.id] = { [asset.weapon.id]: 99 };
      // (Its hit points: an asset not in the trial's fleet counts as shot down without them.)
      battle.airHp[asset.id] = asset.pass?.hp ?? 100;
      if (lead) { const p = vehiclePlace(battle, lead), q = vehiclePlace(battle, { ...lead, along: lead.along + 160 }); orderStrike(battle, asset, asset.weapon, { x: p.x, y: p.y }, { x: q.x, y: q.y }); }
      const k = battle.strikes.at(-1);
      // (To half a second before it lands, or `?boomlead=` s: the A-10's dive, from its roll-in.)
      const leadS = Number(new URLSearchParams(location.search).get('boomlead') ?? 0.5);
      if (k) for (let t = 0; t < 200 && battle.time < k.at - leadS; t += 0.25) tick(0.25);
      const hits = k?.impacts ?? [], mid = hits.length ? { x: hits.reduce((a, h) => a + h.x, 0) / hits.length, y: hits.reduce((a, h) => a + h.y, 0) / hits.length } : { x: 603, y: -5100 };
      // (From the play distance, about 1,000 m, or `?boomdist=`.)
      Object.assign(camera, { at: mid, az: (10 * Math.PI) / 180, el: 0.6, dist: Number(new URLSearchParams(location.search).get('boomdist') ?? 1000) });
      Object.assign((window as unknown as { __look: Record<string, unknown> }).__look, { boomAt: k?.at ?? null, time: () => battle.time, speed: (v: number) => { clock.speed = v; } });
    },
    // A pass in flight: a strike ordered on the lead, the camera on the aircraft early in its pass.
    pass: () => {
      const asset = striker(), lead = battle.vehicles.find(v => v.hp > 0 && v.along > 30);
      battle.readyAt[asset.id] = 0;
      battle.rounds[asset.id] = { [asset.weapon.id]: 99 };
      if (lead) { const p = vehiclePlace(battle, lead), q = vehiclePlace(battle, { ...lead, along: lead.along + 120 }); orderStrike(battle, asset, asset.weapon, { x: p.x, y: p.y }, { x: q.x, y: q.y }); }
      const f = battle.flights.at(-1);
      // (The camera follows the aircraft through the measure's frames, from its left.)
      if (f) follow = () => { const a = flightAt(f, battle.time); Object.assign(camera, { at: { x: a.x, y: a.y }, az: f.heading - Math.PI / 2, el: Math.PI / 4, dist: 600 }); };
    },
    // A guided missile from the play view (300 m up, 45°): a strike with a guided weapon on the lead, the camera on the
    // missile while it flies (on the aircraft before), as a player would see it.
    missile: () => {
      const asset = balance.assets.find(a => a.weapon.guided && !a.weapon.guided.only) ?? striker(), lead = battle.vehicles.find(v => v.hp > 0 && v.along > 30);
      battle.readyAt[asset.id] = 0;
      battle.rounds[asset.id] = { [asset.weapon.id]: 99 };
      if (lead) { const p = vehiclePlace(battle, lead), q = vehiclePlace(battle, { ...lead, along: lead.along + 120 }); orderStrike(battle, asset, asset.weapon, { x: p.x, y: p.y }, { x: q.x, y: q.y }); }
      const f = battle.flights.at(-1);
      follow = () => { const m = battle.missiles.find(q => q.at), a = f ? flightAt(f, battle.time) : null, at = m?.at ?? a; if (at) Object.assign(camera, { at: { x: at.x, y: at.y }, az: (f?.heading ?? 0) - Math.PI / 2, el: Math.PI / 4, dist: 424 }); };
    },
    hits: () => { const b = battle.bursts.at(-1) ?? { x: 603, y: -5100 }; Object.assign(camera, { at: { x: b.x, y: b.y }, az: (10 * Math.PI) / 180, el: 0.7, dist: 260 }); },
    // The old town's street on the western route, by the bridge, from the play camera's 300 m.
    street300: () => Object.assign(camera, { at: { x: 690, y: -4300 }, az: (60 * Math.PI) / 180, el: Math.PI / 4, dist: 424 }),
    // Close and steep over a newer street, on the western column.
    ownerStreet: () => { const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0 && v.route === 1); const p = lead ? vehiclePlace(battle, lead) : { x: 300, y: -3900 }; Object.assign(camera, { at: { x: p.x, y: p.y }, az: (30 * Math.PI) / 180, el: 1.0, dist: 230 }); },
    column300: () => { const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0 && v.route === 1); const p = lead ? vehiclePlace(battle, lead) : { x: 300, y: -3900 }; Object.assign(camera, { at: { x: p.x, y: p.y }, az: (60 * Math.PI) / 180, el: Math.PI / 4, dist: 424 }); },
    column1500: () => { const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0 && v.route === 1); const p = lead ? vehiclePlace(battle, lead) : { x: 300, y: -3900 }; Object.assign(camera, { at: { x: p.x, y: p.y }, az: (60 * Math.PI) / 180, el: Math.PI / 4, dist: 2121 }); },
    // The worst case for the edge: the game's lowest tilt (0.2 rad) at its farthest (2 km), looking out over the west edge
    // from just inside the camera's box.
    shallow: () => Object.assign(camera, { at: { x: 60, y: -4300 }, az: (270 * Math.PI) / 180, el: 0.2, dist: 2000 }),
    shallowNorth: () => Object.assign(camera, { at: { x: 900, y: -3540 }, az: 0, el: 0.2, dist: 2000 }),
    // The lead's two edge views: the 1,500 m one over a column, and one looking straight out from 300 m over the south entry.
    south300: () => Object.assign(camera, { at: { x: 603, y: -5200 }, az: Math.PI, el: 0.35, dist: 424 }),
    column: () => { const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0 && v.route === 0); const p = lead ? vehiclePlace(battle, lead) : { x: 603, y: -5000 }; Object.assign(camera, { at: { x: p.x, y: p.y }, az: (10 * Math.PI) / 180, el: 0.6, dist: 300 }); },
    // The far ground's blend band: across the patch's west edge from 1,500 m (the patch's own ground on the right, the
    // far ground's on the left).
    band: () => Object.assign(camera, { at: { x: -100, y: -4400 }, az: 0, el: 0.55, dist: 1500 }),
    // The aircraft's window with the pointer over it (the chase camera under the aircraft, a store lit): the pointer
    // held on the pane's middle each frame.
    facing: () => { views.square!(); pickedK = 0; },
    hover: () => { views.square!(); follow = () => dispatchEvent(new PointerEvent('pointermove', { clientX: innerWidth * 0.16, clientY: innerHeight * 0.62 })); },
    // The column's anti-aircraft vehicles close (their own models: the ZSU's guns and turning dish, the SA-9's launcher):
    // the camera on the first running one, then the second kind.
    aa: () => { while (battle.time < 200) tick(0.25); const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && w.type === 'zsu234') ?? battle.vehicles.find(w => w.hp > 0 && w.along > 0 && w.type !== 't72'); const p = v ? vehiclePlace(battle, v) : { x: 603, y: -5000 }; Object.assign(camera, { at: { x: p.x, y: p.y }, az: (40 * Math.PI) / 180, el: 0.9, dist: 110 }); },
    aa2: () => { const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && w.type === 'sa9'); const p = v ? vehiclePlace(battle, v) : { x: 603, y: -5000 }; Object.assign(camera, { at: { x: p.x, y: p.y }, az: (40 * Math.PI) / 180, el: 0.9, dist: 110 }); },
    // A burning wreck close (the smoke effects pass: its oily column, its glow lighting what is near): the camera on the
    // vehicle knocked out last.
    wreck: () => { const v = [...battle.vehicles].reverse().find(w => w.hp <= 0 && w.along >= 0); const p = v ? vehiclePlace(battle, v) : { x: 603, y: -5000 }; Object.assign(camera, { at: { x: p.x, y: p.y }, az: (200 * Math.PI) / 180, el: 0.5, dist: 160 }); },
    // The near grass: low over the old town's gardens by the bridge (lawns short, the meadow beyond long).
    // Zoomed well out over the town, still: the rungs compared.
    wide: () => Object.assign(camera, { at: { x: 600, y: -4300 }, az: (60 * Math.PI) / 180, el: 0.7, dist: 1500 }),
    // Straight down from 700 m east of the town (the baked ground against the full one).
    down: () => Object.assign(camera, { at: { x: 1250, y: -4250 }, az: 0, el: 1.45, dist: 700 }),
    lawns: () => Object.assign(camera, { at: { x: 700, y: -4290 }, az: (60 * Math.PI) / 180, el: 0.28, dist: 14 }),
    verge: () => Object.assign(camera, { at: { x: 300, y: -3900 }, az: (60 * Math.PI) / 180, el: 0.25, dist: 14 }),
    // The tank levels: low along the southern column at the battle's 230 s (the near, middle and far levels down it).
    // The two lines (`?line=1`): close over ours (the near level), along both from the play camera, wide.
    lineMap: () => Object.assign(camera, { at: { x: LINE_AT.x, y: LINE_AT.y - 60 }, az: 0, el: 1.5, dist: 600 }),
    lineNear: () => Object.assign(camera, { at: { x: LINE_AT.x + 20, y: LINE_AT.y - 10 }, az: Math.PI + 0.6, el: 0.32, dist: 48 }),
    lineLow: () => Object.assign(camera, { at: { x: LINE_AT.x + 40, y: LINE_AT.y }, az: Math.PI / 2, el: 0.06, dist: 30 }),
    lineSlope: () => Object.assign(camera, { at: { x: steep.x, y: steep.y }, az: steep.up + Math.PI / 2, el: 0.5, dist: 70 }),
    // (The M1 across the slope, from behind and from its side, just past the near grass's reach: its tracks on the ground, hullOnGround.ts.)
    slopeBehind: () => Object.assign(camera, { at: { x: steep.x + Math.cos(steep.up) * 16, y: steep.y - Math.sin(steep.up) * 16 }, az: steep.up + Math.PI / 2, el: 0.28, dist: 68 }),
    slopeSide: () => Object.assign(camera, { at: { x: steep.x + Math.cos(steep.up) * 16, y: steep.y - Math.sin(steep.up) * 16 }, az: steep.up, el: 0.14, dist: 66 }),
    lineFoe: () => Object.assign(camera, { at: { x: LINE_AT.x + 20, y: LINE_AT.y - 110 }, az: 0.6, el: 0.32, dist: 48 }),
    lineSide: () => Object.assign(camera, { at: { x: LINE_AT.x, y: LINE_AT.y - 60 }, az: Math.PI / 2 + 0.25, el: 0.35, dist: 200 }),
    line424: () => Object.assign(camera, { at: { x: LINE_AT.x, y: LINE_AT.y - 60 }, az: Math.PI + 0.35, el: Math.PI / 4, dist: 424 }),
    line1000: () => Object.assign(camera, { at: { x: LINE_AT.x, y: LINE_AT.y - 60 }, az: Math.PI + 0.35, el: 0.6, dist: 1000 }),
    // The wrecks (`?wrecks=1`): the row from the play camera's tilt, close; each trio closer.
    wrecks: () => Object.assign(camera, { at: { ...WRECKS!.at }, az: 0.5, el: 0.55, dist: 110 }),
    wrecksOurs: () => Object.assign(camera, { at: { x: WRECKS!.at.x - 1.5 * WRECKS!.gap, y: WRECKS!.at.y }, az: 0.5, el: 0.5, dist: 60 }),
    wrecksTheirs: () => Object.assign(camera, { at: { x: WRECKS!.at.x + 1.5 * WRECKS!.gap, y: WRECKS!.at.y }, az: 0.5, el: 0.5, dist: 60 }),
    levels: () => { while (battle.time < 230) tick(0.25);
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0 && v.route === 0); const p = lead ? vehiclePlace(battle, lead) : { x: 603, y: -5000 }; Object.assign(camera, { at: { x: p.x, y: p.y }, az: Math.PI, el: 0.22, dist: 120 }); },
  };
  // Two minutes of the battle before the pictures, so both columns are in and strikes have landed.
  for (let t = 0; t < 120; t += 0.25) tick(0.25);
  Object.assign(report, {
    // (`?only=a,b` pictures only those views.)
    views: Object.keys(views).filter(v => !new URLSearchParams(location.search).get('only') || new URLSearchParams(location.search).get('only')!.split(',').includes(v)),
    setView: (v: string) => { follow = null; pickedK = -1; views[v]!(); },
    frames: async (count: number) => {
      const t0 = performance.now(), gpu: number[] = [];
      for (let k = 0; k < count; k++) { tick(1 / 60); await new Promise(r => requestAnimationFrame(r)); const g = view.gpuMs(); if (g !== null) gpu.push(g); }
      gpu.sort((a, b) => a - b);
      return { cpuMs: (performance.now() - t0) / count, gpuMs: gpu[gpu.length >> 1] ?? null, units: battle.vehicles.filter(v => v.along >= 0).length, bursts: battle.bursts.length, kills: battle.kills, strikes: battle.strikes.length, flights: battle.flights.length, missiles: battle.missiles.filter(m => m.at).length, guns: Object.keys(battle.gunsOn).length, time: battle.time, hold: battle.hold, firstBurst: battle.bursts[0] };
    },
    // One small extra view (a picture-in-picture of a vehicle, as the aircraft's will be) drawn `count` times: its GPU
    // time, ms, at `w` × `h` px.
    extra: async (count = 60, w = 384, h = 216) => {
      const target = new THREE.RenderTarget(w, h, { depthBuffer: true }), insetCamera = new THREE.PerspectiveCamera(30, w / h, 1, 3000);
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0), p = lead ? vehiclePlace(battle, lead) : POSITION;
      insetCamera.position.set(p.x + 40, area.heightAt(p.x, p.y) + 18, -(p.y - 40));
      insetCamera.lookAt(p.x, area.heightAt(p.x, p.y), -p.y);
      insetCamera.updateMatrixWorld();
      const times: number[] = [];
      timing = true;
      for (let k = 0; k < 4; k++) await new Promise(r => requestAnimationFrame(r));
      await view.inset(insetCamera, target);
      for (let k = 0; k < count; k++) { const ms = await view.inset(insetCamera, target); if (ms !== null) times.push(ms); }
      timing = false;
      target.dispose();
      times.sort((a, b) => a - b);
      return { w, h, medianMs: times[times.length >> 1] ?? null, n: times.length };
    },
    adapter: 'webgpu', shortfall: [], ready: true,
  });
  requestAnimationFrame(frame);
}

start().catch(e => { document.body.textContent = `The look view could not start: ${String(e)}`; console.error(e); window.__look = { ready: true, shortfall: [String(e)] }; });
