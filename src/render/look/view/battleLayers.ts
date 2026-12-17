/**
 * The battle's layers over the world (a video game; lookView.ts draws them): what the rules' snapshot shows each frame,
 * the units, their marks, fire and smoke, the explosions and debris, the aircraft and what flies, the posts, the
 * bridges, the houses' damage. Each is a `BattleLayer` in one list, in the order a frame updates them; a new layer is
 * its own file plus one entry here.
 *
 * The order matters, and is this:
 * 1. the guns before the explosions (a gun pass's lines start the gun hits), the explosions and the debris before the
 *    camera's shake (they set it), the shake before everything drawn facing the camera;
 * 2. our fire before the units (a raised launcher), the units before the panels on their decks;
 * 3. the posts, the anti-aircraft guns' fire, then the effects gathered from them all (`FrameBus.extra`);
 * 4. the houses' collapses and damage before the flames and the smoke (their fires, dust and roof smoke); a dam's wear
 *    and flood after the explosions (their particles' time);
 * 5. the smoke after everything that leaves puffs (`FrameBus.loose`); the aircraft before what flies; the ground marks
 *    and the woods' scorch last.
 *
 * What layers hand each other within a frame goes through the `FrameBus`: arrays emptied and filled again each frame
 * (no allocation a frame).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { LAND, type Area } from '../../../area/area';
import type { FallenPose, PickHandlers, PositionPose, Snapshot, UnitPose, Xyz } from '../../view';
import type { StagePose } from '../../../contract/snapshot';
import type { HeightFn, MetresPerPx } from '../../types';
import type { Rung } from '../../core/quality';
import type { createLookScene } from '../lookScene';
import { createHouseStages } from '../../destruction/houseStages';
import { createHouseFlames, type FirePoint } from '../../units/houseFlames';
import { createLookUnits } from '../../units/lookUnits';
import { ktx2Loader } from '../../core/ktx2';
import { createGroundMarks } from '../../units/groundMarks';
import { createSmoke, type LoosePuff, type Signal } from '../../units/smoke';
import type { HurtCuts } from '../../units/hurtSmoke';
import { createCommandPost } from '../../units/commandPost';
import { createAaFire } from '../../units/aaFire';
import { createUnitFire } from '../../units/unitFire';
import { createFlightFx, type FxExtra } from '../../units/flightFx';
import { createBridgeSpans } from '../../destruction/bridgeSpans';
import { paintRoad } from '../../ground/hardEdges';
import { createPontoonBridges } from '../../units/pontoons';
import { createCrossingBridges } from '../../bridges/crossingBridges';
import { createBooms } from '../../units/explosions/booms';
import { setFxSun } from '../../units/explosions/gpuFx';
import { blastSheets } from '../../units/explosions/blasts';
import { createDebris } from '../../units/debris';
import { createGunFire } from '../../units/gunFire';
import { createRecognitionPanels } from '../../units/recognitionPanels';
import { createNestKits } from '../../units/nestKits';
import { createPreparedPositions } from '../../units/preparedPositions';
import { createAircraftLayer } from '../../standin/aircraft';
import { createLookAircraft } from '../../units/lookAircraft';
import { createBlobShadows } from '../../units/blobShadows';
import { createStaticSun } from '../staticSun';
import { createAircraftWindowHost } from './aircraftWindowHost';
import { hasFlag, textFlag } from '../../core/flags';
import { AREA_SPECIALS } from '../../areaSpecials';
import { createFloodLayer } from '../../flood/floodLayer';
import { DAM_MODEL_ON, loadDamModel } from '../../dam/damModel';
import balance from '../../../balance.json';

/** Whether the player's position is drawn in the world (`?post=0` leaves it out: its cost measured against none). */
const SHOW_POST = textFlag('post') !== '0';
/** Whether the anti-aircraft guns' fire is drawn (`?aafire=0` leaves it out: its cost measured against none). */
const SHOW_AA_FIRE = textFlag('aafire') !== '0';
/** `?scorchOff`: the woods' scorch never stamped (its cost measured apart from the bursts'). */
const SCORCH_OFF = hasFlag('scorchOff');
/** No building brought down (a snapshot without its fallen). */
const NO_FALLEN: readonly FallenPose[] = [];
/** No building damaged (a snapshot without its stages). */
const NO_STAGED: readonly StagePose[] = [];
/** No house burning in its own flames. */
const NO_FIRES: readonly FirePoint[] = [];

/** The look's scene the layers stand in. */
type LookScene = Awaited<ReturnType<typeof createLookScene>>;

/** What the layers hand each other within a frame, emptied and filled again each frame. */
interface FrameBus {
  /** The enemy's units (ours are marked by their panels). */
  theirs: readonly UnitPose[];
  /** The rounds, sparks, trails and flashes gathered for what flies (flightFx.ts). */
  readonly extra: { rounds: FxExtra['rounds'][number][]; sparks: FxExtra['sparks'][number][]; trails: FxExtra['trails'][number][]; flashes: FxExtra['flashes'][number][] };
  /** The loose puffs gathered for the smoke (smoke.ts). */
  readonly loose: LoosePuff[];
  /** The posts' tracer this frame. */
  readonly postFire: { from: Xyz; to: Xyz }[];
  /** The posts' and the damaged houses' smoke this frame. */
  readonly postSignals: Signal[];
  /** The houses' fires and the strikes' ground fires, one layer of flames. */
  readonly allFires: FirePoint[];
}

/** A frame as the layers see it. */
interface LayerFrame {
  /** The rules' snapshot drawn. */
  readonly s: Snapshot;
  /** The camera the frame is drawn with (placed, and shaken once the explosions have set the shake). */
  readonly camera: THREE.PerspectiveCamera;
  /** Metres a pixel by the frame's camera. */
  readonly metresPerPx: MetresPerPx;
  /** What the layers hand each other. */
  readonly bus: FrameBus;
}

/** One of the battle's layers. */
export interface BattleLayer {
  /** Its name, for the measures. */
  readonly name: string;
  /** Moved to the frame's snapshot. */
  update(f: LayerFrame): void;
  /** Started again (a new battle on this world: its clock back at 0, the same ids again). */
  restart?(): void;
  /** The picture's settings put in (quality.ts). */
  setQuality?(r: Rung): void;
  /** Freed with the view. */
  dispose?(): void;
}

/** What the layers are built over. */
interface LayerContext {
  readonly renderer: THREE.WebGPURenderer;
  readonly canvas: HTMLCanvasElement;
  readonly area: Area;
  readonly look: LookScene;
  readonly camera: THREE.PerspectiveCamera;
  /** The drawn ground, and over a pontoon bridge its deck. */
  readonly heightAt: HeightFn;
  /** The drawn ground alone. */
  readonly groundAt: HeightFn;
  /** The player's positions known at the start (their posts built with the view). */
  readonly positions: readonly PositionPose[];
  /** The page's measures (window.__look). */
  readonly report: Record<string, unknown>;
  /** The pontoons' decks handed to `heightAt`. */
  setDeckAt(deckAt: (x: number, y: number) => number | null): void;
  /** A build stage's time kept for the measures. */
  mark(stage: string): void;
  /** Throws when the build is stopped. */
  checkAborted(): void;
  /** The last frame's GPU time, ms (the explosion bench's). */
  gpuMs(): number | null;
  /** The page's pick handlers (the aircraft window's clicks). */
  picks(): PickHandlers | null;
  /** The camera shaken by the explosions' `shakePx` (at 720 p) and zoomed by their `punch`, for snapshot `s`. */
  shake(shakePx: number, punch: number, s: Snapshot): void;
}

/** The battle's layers built over `c`, in update order, and the pieces the view itself reads. */
export async function createBattleLayers(c: LayerContext) {
  const { scene } = c.look, { look, heightAt, area, report } = c;
  // The anti-aircraft vehicles (the balance table's types with an `aa`): their highlight their own colour.
  const antiAir = new Set(Object.entries((balance as unknown as { types: Record<string, { aa?: unknown }> }).types).filter(([, t]) => t.aa).map(([k]) => k));
  const isAntiAir = (type: string) => antiAir.has(type);
  // (Each file named whole, so the build finds and bundles it.)
  const vehicleUrls: Record<string, string> = { t72: new URL('../../../../packed/vehicles/t72.glb', import.meta.url).href, zsu23_4: new URL('../../../../packed/vehicles/zsu23_4.glb', import.meta.url).href, sa9: new URL('../../../../packed/vehicles/sa9.glb', import.meta.url).href, pt76: new URL('../../../../packed/vehicles/pt76.glb', import.meta.url).href, btr60: new URL('../../../../packed/vehicles/btr60.glb', import.meta.url).href, btr80: new URL('../../../../packed/vehicles/btr80.glb', import.meta.url).href, bmp2: new URL('../../../../packed/vehicles/bmp2.glb', import.meta.url).href, m1: new URL('../../../../packed/vehicles/m1.glb', import.meta.url).href, m3: new URL('../../../../packed/vehicles/m3.glb', import.meta.url).href, uaz: new URL('../../../../packed/vehicles/uaz.glb', import.meta.url).href };
  // (Each vehicle's damage mask, where 3D Models made one: soot, scorch and holes on the hurt and the wrecks.)
  const masks = import.meta.glob<string>('../../../../packed/vehicles/*_damage.ktx2', { query: '?url', import: 'default', eager: true });
  const maskOf = (f: string) => { const url = masks[`../../../../packed/vehicles/${f}_damage.ktx2`]; return url ? ktx2Loader(c.renderer).loadAsync(url) : Promise.resolve(null); };
  const units = await createLookUnits(scene, f => vehicleUrls[f], heightAt, isAntiAir, maskOf);
  c.mark('units');
  c.checkAborted();
  // (The marks read the water below, isWater, when they draw: a hit there leaves no scorch.)
  const marks = createGroundMarks(scene, heightAt, isAntiAir, (x, y) => isWater(x, y)), smokes = createSmoke(scene, heightAt, look.sun, (balance as { column: { hurt?: HurtCuts } }).column.hurt);
  // The anti-aircraft guns' fire: short bursts at rest, the muzzle and flak while they fire at an aircraft (aaFire.ts;
  // their reach is a line the projector throws, src/ui/reachLines.ts).
  const aaFire = createAaFire();
  // Our ground units' fire (TOW streaks, the tank's flash and tracer), and the effects of both gathered for flightFx.ts
  // and smoke.ts.
  const fire = createUnitFire();
  // The houses' damage stages short of their fall: soot, fire in the windows, smoke from the roof (houseStages.ts).
  // (The smoke from a staged house's roof hole, and no glow of its own where its flames burn: houseFlames.ts.)
  const opening = (k: number) => { const o = look.collapses?.openingOf(k); return o ? { x: o.x, y: o.y, roof: Math.max(0, o.z - heightAt(o.x, o.y)) } : null; };
  const houseDamage = createHouseStages({ damage: (k, soot, heat) => look.damageHouse(k, soot, heat), houseAt: k => opening(k) ?? look.houseAt(k), hasFlames: k => !!look.collapses?.openingOf(k) });
  const sheets = await blastSheets(c.renderer), flames = createHouseFlames(scene, sheets.flame);
  // The patch's dam, its wear, breach and flood (src/render/flood/), where the patch has one (areaSpecials.ts).
  const box = look.patch.box, drawnDam = Object.values(AREA_SPECIALS).map(a => a.dam).find(d => !!d && d.crest.every(([x, y]) => x > box.x0 && y > box.y0 && x < box.x0 + box.w && y < box.y0 + box.h));
  // (Its model, 3D Models': the stand-in wall where it does not load, or with ?damModel=0, to compare.)
  const damModel = drawnDam && DAM_MODEL_ON ? await loadDamModel(new URL('../../../../packed/landmarks/ecker_dam.glb', import.meta.url).href).catch((e: unknown) => { console.warn(`the dam's model did not load, the stand-in wall drawn: ${String(e)}`); return null; }) : null;
  const flood = drawnDam ? createFloodLayer(scene, c.groundAt, { ...drawnDam, model: damModel }, sheets.smoke, { box, isLake: (x, y) => area.classAt(x, y) === LAND.lake }) : null;
  /** The buildings fallen, by index (made again only when the snapshot's list changes). */
  let fallenFor: readonly FallenPose[] | null = null;
  const fallenSet = new Set<number>(), eyeAt = { x: 0, y: 0 };
  // A gun pass's muzzle flash and rounds (the A-10's dive: src/game/drawnPass.ts).
  const guns = createGunFire();
  const bus: FrameBus = { theirs: [], extra: { rounds: [], sparks: [], trails: [], flashes: [] }, loose: [], postFire: [], postSignals: [], allFires: [] };
  // Ours marked for the pilots: recognition panels at the empty prepared positions and on our vehicles' decks.
  const panels = createRecognitionPanels(scene, heightAt);
  // (The enemy's nests' kits: src/render/units/nestKits.ts.)
  const nestKits = await createNestKits(scene, heightAt, (x, y) => look.roofTopAt(x, y)).catch(e => { console.error(e); return null; });
  // The prepared positions themselves (3D MODELS' scrape, at each spot, empty or filled).
  const preparedSpots = await createPreparedPositions(scene, new URL('../../../../packed/positions/position.glb', import.meta.url).href, heightAt);
  // The player's positions as defended places (their roadblocks where the roads cross their edges), one each by id:
  // those known at the start made with the view (and built before the shaders are), any other on its first draw.
  const posts = new Map<string, ReturnType<typeof createCommandPost>>();
  const postOf = (id: string) => { let p = posts.get(id); if (!p) posts.set(id, p = createCommandPost(scene, heightAt, area.roads)); return p; };
  for (const p of c.positions) postOf(p.id);
  /** The posts moved to the frame: their tracer and smoke gathered from each into the bus. */
  const updatePosts = (positions: readonly PositionPose[], units: readonly UnitPose[], t: number, metresPerPx: MetresPerPx) => {
    bus.postFire.length = bus.postSignals.length = 0;
    for (const p of positions) postOf(p.id);
    for (const [id, post] of posts) {
      post.update(SHOW_POST ? positions.find(p => p.id === id && !p.isUnmarked) : undefined, units, t, metresPerPx);
      bus.postFire.push(...post.fire);
      bus.postSignals.push(...post.signals);
    }
  };
  /** How many of the battle's fallen buildings the landmarks have been told of. */
  let landmarksSeen = 0;
  // The aircraft: the stand-in's arrowhead, drop line and shadow, on the drawn ground, where a type has no model (on
  // layer 1: the main camera's only, so the aircraft's window shows the model, not the arrowhead).
  const planes = createAircraftLayer(scene, 1, true), flightEffects = createFlightFx(scene, heightAt, 1);
  // The explosions (booms.ts, explosions/): their flash, fireball, sparks, chunks, earth, columns and the camera's shake;
  // their baked sheets loaded first, so the warm-up builds their pipelines with them.
  // (Water by the area's land classes, the rules' own grid: a blast or a piece there makes spray or sinks, never burns.)
  const isWater = (x: number, y: number) => { const k = area.classAt(x, y); return k === LAND.lake || k === LAND.sea || k === LAND.pond; };
  // (`?slick=always`: every vehicle knocked out at the water spills a burning slick, for pictures; petrolSlick.ts.)
  const booms = createBooms(scene, heightAt, sheets, isWater, textFlag('slick') === 'always' ? 1 : undefined);
  // The battle's destructible bridges as structures, standing or fallen (bridgeSpans.ts), the road paint under their decks
  // left out (hardEdges.ts).
  const spans = createBridgeSpans(scene, new URL('../../../../packed/landmarks', import.meta.url).href, paintRoad);
  // The battle's crossings made for the game, as pontoon bridges on the water (pontoons.ts): a lake's or the sea's, or a
  // river's (the area's rivers, narrower than the land grid's cells: a front's crossing over the Ulster).
  const pontoons = createPontoonBridges(scene, c.groundAt, (x, y) => isWater(x, y) || isInRiver(area.rivers, x, y));
  // (A crossing over one of the patch's river courses is a fixed bridge instead (crossingBridges.ts), and the world's
  // road bridges' decks are ridden too (riverPart.ts).)
  const crossingBridges = createCrossingBridges(scene, c.groundAt, look.patch.rivers?.list ?? []);
  c.setDeckAt((x, y) => pontoons.deckAt(x, y) ?? crossingBridges.deckAt(x, y) ?? look.deckAt(x, y));
  // (The blasts' baked cards turned to the scene's own sun: gpuFx.ts fxSunTurn.)
  setFxSun(look.sun);
  // (The explosion bench, ?fxbench=1, dev only: src/dev/fxlab/bench.ts; no build carries it.)
  const bench = import.meta.env.DEV && hasFlag('fxbench') ? (await import('../../../dev/fxlab/bench')).createFxBench(heightAt, () => c.gpuMs()) : null;
  // Debris thrown by kills and big blasts, and now and then a chunk at the camera (src/render/units/debris.ts).
  // (The near miss thrown in the game now that its chunk is a real wreck part; `?nearmiss=0` turns it off. Its parts
  // loaded before the warm-up, so their shader is built behind the loading screen.)
  const debris = createDebris(scene, heightAt, textFlag('nearmiss') !== '0', undefined, isWater);
  await debris.ready;
  // The attack aircraft in the world by their packed models, in place of the arrowhead (main camera only: the window's
  // camera draws its own). Every packed aircraft model, by its id (packed/aircraft/<id>.glb): a type without one keeps
  // the arrowhead.
  const aircraftUrls = Object.fromEntries(Object.entries(import.meta.glob<string>('../../../../packed/aircraft/*.glb', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.glb$/g, ''), url]));
  const aircraft3d = await createLookAircraft(scene, aircraftUrls, 1, look.sun);
  c.mark('aircraft');
  // The laptop's rungs' shadows: the sun's drawn once over the patch, the vehicles' as ovals (quality.ts staticShadows).
  const staticShadows = createStaticSun(scene, look.sun, look.patch.box, heightAt), blobShadows = createBlobShadows(scene, heightAt, new THREE.Vector3().subVectors(look.sun.position, look.sun.target.position).normalize());
  c.camera.layers.enable(1);
  // The attack aircraft's window (a trial, aircraftWindowHost.ts), in a build that asks for it.
  const aircraftWindow = await createAircraftWindowHost(c.renderer, c.canvas, look, c.camera, heightAt, () => c.picks());

  const list: BattleLayer[] = [
    { name: 'guns', update: f => guns.update(f.s.aircraft, f.s.clock.time, f.metresPerPx), restart: () => guns.restart() },
    { name: 'booms', update: f => booms.update(f.s.marks, f.s.units, f.s.clock.time, f.camera, f.s.clock.isPaused, guns.starts()), setQuality: r => booms.setLevel(r.standInsOnly ? 'least' : r.liteGround ? 'lite' : 'full'), dispose: () => booms.dispose() },
    { name: 'debris', update: f => debris.update(f.s.marks, f.s.units, f.s.clock.time, f.camera, f.s.clock.isPaused), setQuality: r => debris.setLevel(r.standInsOnly ? 'least' : r.liteGround ? 'lite' : 'full'), dispose: () => debris.dispose() },
    // (After the explosions, which set the particles' time.)
    ...(flood ? [{ name: 'flood', update: (f: LayerFrame) => flood.update(f.s.dam, f.s.marks, f.s.clock.time), dispose: () => flood.dispose() }] : []),
    // (The shake by the view's height, 720 p its measure; the punch a zoom of up to 2 %.)
    { name: 'shake', update: f => c.shake(booms.shake(), booms.punch(), f.s) },
    { name: 'unit fire', update: f => fire.update(f.s.unitShots ?? [], f.s.clock.time), restart: () => fire.restart() },
    { name: 'units', update: f => units.update(f.s.units, f.metresPerPx, f.s.clock.time, fire.isRaised, fire.recoilOf), setQuality: r => units.setCastShadow(!r.staticShadows), dispose: () => units.dispose() },
    { name: 'panels', update: f => panels.update(f.s.prepared ?? [], f.s.units, f.metresPerPx, units.deckOf) },
    {
      name: 'nests',
      update: f => {
        nestKits?.update(f.s.nests ?? [], f.s.clock.time, f.metresPerPx);
        report.nestKits = { ...(nestKits?.group.userData.report ?? {}), loaded: !!nestKits, inScene: !!nestKits?.group.parent };
      },
    },
    { name: 'prepared positions', update: f => preparedSpots.update(f.s.prepared ?? [], f.metresPerPx) },
    { name: 'blob shadows', update: f => blobShadows.update(f.s.units), setQuality: r => blobShadows.setOn(r.staticShadows), dispose: () => blobShadows.dispose() },
    {
      // The enemy's units, for their finding rings (ground marks); ours are marked by their panel. No pin over them (the
      // owner, 2026-12-10: "Remove the icon above the enemy units and the vertical dropline").
      name: 'theirs',
      update: f => { f.bus.theirs = f.s.units.some(u => u.side === 'ours') ? f.s.units.filter(u => u.side !== 'ours') : f.s.units; },
    },
    { name: 'posts', update: f => updatePosts(f.s.positions ?? [], f.s.units, f.s.clock.time, f.metresPerPx) },
    { name: 'anti-aircraft fire', update: f => aaFire.update(SHOW_AA_FIRE ? f.s.aa ?? [] : [], f.s.aircraft, f.s.clock.time, f.metresPerPx) },
    {
      // (The arrays reused, emptied and filled again, so a frame allocates none.)
      name: 'gathered effects',
      update: ({ bus: { extra } }) => { for (const k of ['rounds', 'sparks', 'trails', 'flashes'] as const) { (extra[k] as unknown[]).length = 0; (extra[k] as unknown[]).push(...aaFire.extra[k], ...fire.extra[k], ...booms.extra[k], ...guns.extra[k]); } },
    },
    {
      // The houses brought down: hidden, their collapses played from their fall, their dust with the smoke; the props
      // wrecked where the bursts have landed by now; the bridges and pontoons; the houses' damage stages.
      name: 'structures',
      update: ({ s, camera, bus }) => {
        look.collapses?.sync(s.fallen ?? NO_FALLEN, s.clock.time, camera.position, s.staged ?? NO_STAGED);
        look.props?.update(s.marks, s.clock.time, s.fenceBreaks);
        spans.sync(s.bridges, s.bridgesDown, s.clock.time);
        pontoons.sync(crossingBridges.sync(s.crossings), s.clock.time);
        if (s.fallen !== fallenFor) { fallenFor = s.fallen ?? null; fallenSet.clear(); for (const f of s.fallen ?? NO_FALLEN) fallenSet.add(f.index); }
        eyeAt.x = camera.position.x; eyeAt.y = -camera.position.z;
        houseDamage.sync(s.staged ?? NO_STAGED, fallenSet, s.clock.time, eyeAt);
        // (Their smoke with the posts': the list is made afresh each frame by the posts.)
        for (const sg of houseDamage.signals) bus.postSignals.push(sg);
      },
      dispose: () => pontoons.dispose(),
    },
    {
      // (The houses' fires and the strikes' ground fires, one layer of flames.)
      name: 'flames',
      update: ({ camera, bus: { allFires } }) => {
        allFires.length = 0;
        for (const f of look.collapses?.fires ?? NO_FIRES) allFires.push(f);
        for (const f of booms.fires) allFires.push(f);
        flames.update(allFires, performance.now() / 1000, camera);
      },
    },
    {
      // (The landmarks the rules have felled, at their time; all standing again for a new battle.)
      name: 'landmarks',
      update: ({ s }) => {
        const fallenNow = s.fallen ?? NO_FALLEN;
        if (fallenNow.length < landmarksSeen) look.standLandmarks();
        for (let k = Math.min(landmarksSeen, fallenNow.length); k < fallenNow.length; k++) look.fellLandmark(fallenNow[k]!.index, fallenNow[k]!.t);
        landmarksSeen = fallenNow.length;
      },
    },
    {
      name: 'smoke',
      update: ({ s, camera, bus: { loose, postSignals } }) => {
        loose.length = 0;
        loose.push(...aaFire.puffs, ...fire.puffs, ...booms.puffs, ...debris.puffs, ...(nestKits?.dust ?? []), ...(look.collapses?.dust ?? []), ...look.landmarkDust(s.clock.time));
        smokes.update(s.marks, s.clock.time, camera, s.units, postSignals, loose, s.smokes ?? []);
        // (For the checks: the smoke screens standing, and the first one's centre.)
        report.screens = s.smokes?.length ? [s.smokes.length, Math.round(s.smokes[0]!.x), Math.round(s.smokes[0]!.y), s.smokes[0]!.t] : 0;
      },
      restart: () => smokes.restart(),
      setQuality: r => smokes.setQuality({ lights: r.fireLights, shadows: r.smokeShadows }),
      dispose: () => smokes.dispose(),
    },
    { name: 'arrowheads', update: f => planes.update(f.s.aircraft, f.metresPerPx, heightAt, aircraft3d.hasModel), dispose: () => planes.dispose() },
    { name: 'aircraft', update: f => aircraft3d.update(f.s, f.metresPerPx), setQuality: r => { aircraft3d.setCastShadow(!r.staticShadows); aircraft3d.setShowOff(r.showOff); }, dispose: () => aircraft3d.dispose() },
    // (The roadblocks' tracer drawn as the guns' fire; the anti-aircraft's searching rounds and ranging trails added.)
    { name: 'what flies', update: ({ s, camera, metresPerPx, bus }) => flightEffects.update(bus.postFire.length ? { ...s, aaGuns: [...s.aaGuns, ...bus.postFire] } : s, camera, metresPerPx, bus.extra), restart: () => flightEffects.restart(), dispose: () => flightEffects.dispose() },
    ...(aircraftWindow ? [aircraftWindow.layer] : []),
    // (No sphere of a flash: the explosions draw theirs.)
    { name: 'ground marks', update: f => marks.update(f.bus.theirs, [], f.s.marks, f.s.clock.time, f.metresPerPx), dispose: () => marks.dispose() },
    // (The woods scorched by the landed bursts: the picture only, from the same record, so a replay draws the same.)
    { name: 'scorch', update: f => { if (!SCORCH_OFF) look.scorch?.sync(f.s.marks); } },
  ];
  return {
    list,
    bus,
    /** The explosions (their exposure dip for the picture's mood). */
    boom: booms,
    /** The vehicles' oval shadows (shown on the sand table). */
    blobs: blobShadows,
    /** The sun's shadows drawn once (the laptop's rungs and the sand table). */
    still: staticShadows,
    /** The explosion bench (dev only), or null. */
    bench,
    /** The posts moved to the start's positions (built before the shaders are). */
    updatePosts,
    /** The aircraft's window (a trial), drawn after each frame, or null. */
    win: aircraftWindow,
  };
}

/** Whether (x, y) lies within one of the rivers `rivers` (their lines and widths, m: the area's water.json). */
function isInRiver(rivers: Area['rivers'], x: number, y: number): boolean {
  for (const r of rivers) for (let i = 1; i < r.pts.length; i++) {
    const [x0, y0] = r.pts[i - 1]!, [x1, y1] = r.pts[i]!, dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(x0 + dx * t - x, y0 + dy * t - y) <= r.width / 2) return true;
  }
  return false;
}
