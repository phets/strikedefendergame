/**
 * The look's village (a video game; a world part, worldPart.ts): the patch's houses with their street sides, yards'
 * drives and hedges, a place's summit or landmark set standing in for the map's buildings, the landmarks' falls, the
 * houses the battle brings down (collapse.ts) and the farm and village kits' props (props.ts).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { paced } from '../../core/paced';
import { createGltfLoader } from '../../core/ktx2';
import { textFlag } from '../../core/flags';
import { REACH as FAR_REACH, farHeight } from '../../ground/farGround';
import { footprintsAround, footprintsIn, footprintsOf, townOf, createVillage } from '../../houses/village';
import { placeFile } from '../../core/patchFiles';
import { isInBox } from '../../../area/patchBox';
import { collapseLook, createHouseCollapses, type HouseCollapses } from '../../destruction/collapse';
import { propPlanInPieces } from '../../props/propPlan';
import { fromWater } from '../../ground/riverWater';
import { driveRibbons } from '../../houses/driveRibbons';
import { drivesOf, openHedges } from '../../houses/drives';
import { createProps as propsLayer, type Props } from '../../props/props';
import { summit } from '../../houses/summit';
import { isReplaced, landmarkSet } from '../../houses/landmarkSet';
import { AREA_SPECIALS } from '../../areaSpecials';
import { atDamFoot, DAM_MODEL_ON, onDamCrest } from '../../dam/damModel';
import { createLandmarkFalls, landmarksOver, type Fallable, type LandmarkFalls } from '../../destruction/landmarkFall';
import { landmarkBakes } from '../../destruction/landmarkBakes';
import { KIT } from '../../destruction/ruinPlan';
import { hedgesInPieces } from '../../houses/gardens';
import { borderGround, borderPlaces, controlStrip, loadBorderCourse } from '../../props/borderCourse';
import type { LoosePuff } from '../../units/smoke';
import { bytesOf } from './patchData';
import type { WorldPart } from './worldPart';

/** How long the scene's build waits for the collapses' bakes and warm-up, ms (about 1.3 s on the 5080). */
const COLLAPSE_WAIT_MS = 8000;
/** The houses' baked collapses, seven archetypes in three variants each (assets/destruction/house-collapse, packed by
 * tools/bake/pack.ts). */
const COLLAPSE_DIR = new URL('../../../../packed/destruction/archetypes', import.meta.url).href;
/** The props' kits (assets/props, packed by tools/bake/pack.ts), each by its literal name: so the one-file build's
 * check (tools/packedNames.mjs) refuses a packed/ without one, as it did not the border's (#603), which the owner's
 * file then fetched from disk and failed. */
const PROPS_KITS = {
  farm: new URL('../../../../packed/props/farm_kit.glb', import.meta.url).href,
  village: new URL('../../../../packed/props/village_kit.glb', import.meta.url).href,
  garden: new URL('../../../../packed/props/garden_kit.glb', import.meta.url).href,
  border: new URL('../../../../packed/props/border_kit.glb', import.meta.url).href,
};
/** hedges.bin's runs (each its count, then its points' x, y, z) as their points, m. */
const hedgeRuns = (bin: Float32Array): [number, number][][] => {
  const out: [number, number][][] = [];
  for (let k = 0; k < bin.length;) { const n = bin[k++]!, run: [number, number][] = []; for (let j = 0; j < n; j++, k += 3) run.push([bin[k]!, bin[k + 1]!]); out.push(run); }
  return out;
};
/** (`?props=0`: no props, for the measures.) */
const OFF_PROPS = textFlag('props') === '0';
/** The rubble kit a fallen landmark's ruin is heaped from (assets/destruction/rubble-kit, packed by tools/bake/pack.ts). */
const RUBBLE_KIT = new URL('../../../../packed/destruction/rubble_kit.glb', import.meta.url).href;
/** The landmarks' own collapses (landmarkBakes.ts). */
const LANDMARK_DIR = new URL('../../../../packed/destruction/landmarks', import.meta.url).href;

/** The village as the scene hands it on. */
export interface Village {
  /** The drawn roof's highest point (three's y, m) of the house at (x, y), or null off the houses. */
  roofTopAt(x: number, y: number): number | null;
  /** A building of the area's left out of the picture or put back; false when the patch does not draw it. */
  hideHouse(index: number, isHidden: boolean): boolean;
  /** A building's damage stages drawn: its soot and its fire's heat, 0 to 1; false when the patch does not draw it. */
  damageHouse(index: number, soot: number, heat: number): boolean;
  /** A building's middle (m) and its drawn roof's top over the ground there, m; null when the patch does not draw it. */
  houseAt(index: number): { x: number; y: number; roof: number } | null;
  /** The houses the battle has brought down; null when the collapses did not load. */
  readonly collapses: HouseCollapses | null;
  /** The farm and village kits' props. */
  readonly props: Props | null;
  /** The box its houses stand in (m, the area's frame): the patch's, grown to take in the buildings beyond it that join
   * the battle; null for the patch's own. */
  readonly within: { x0: number; y0: number; w: number; h: number } | null;
  /** The area package's buildings, kept for their outlines. */
  readonly buildings: { bin: Float32Array; json: { offsets: number[]; base: number[]; top: number[] } } | undefined;
  /** The landmarks' falls moved to `now` (the battle's wall clock, s): their dust's puffs. */
  landmarkDust(now: number): LoosePuff[];
  /** The landmark standing in place of building `index` felled at the battle's time `t`, s (false if none). */
  fellLandmark(index: number, t: number): boolean;
  /** Every landmark standing again (a new battle). */
  standLandmarks(): void;
}

/** No village (a step without houses). */
export function noVillage(): Village {
  return { roofTopAt: () => null, hideHouse: () => false, damageHouse: () => false, houseAt: () => null, collapses: null, props: null, within: null, buildings: undefined, landmarkDust: () => [], fellLandmark: () => false, standLandmarks: () => undefined };
}

/** How far off the patch its edges' bake is read no more, m, and the road edge's distance given beyond it: none near. */
const OFF_EDGES = 100;

/** The buildings beyond `box` (by their index in the area's) that place `at`'s battles can destroy: its patch's rows of
 * the area's structures.json (tools/bake/structures.ts) whose middle lies off the patch; none if it has no file. */
async function joinedBeyond(at: { area: string; patch: string }, box: { x0: number; y0: number; w: number; h: number }): Promise<Set<number>> {
  let url: string;
  try { url = placeFile(at, 'structures.json'); } catch { return new Set(); }
  const rows = (await (await fetch(url)).json() as { patches: Record<string, [number, number, number, number, number][]> }).patches[at.patch] ?? [];
  return new Set(rows.filter(([x, y]) => !isInBox(box, x, y)).map(r => r[4]));
}

/** Box `box` grown to take in every point of `extra`'s rings; null when there are none. */
function grownBy(box: { x0: number; y0: number; w: number; h: number }, extra: readonly { ring: ArrayLike<number> }[]): { x0: number; y0: number; w: number; h: number } | null {
  if (!extra.length) return null;
  let x0 = box.x0, y0 = box.y0, x1 = box.x0 + box.w, y1 = box.y0 + box.h;
  for (const f of extra) for (let k = 0; k < f.ring.length; k += 2) { x0 = Math.min(x0, f.ring[k]!); x1 = Math.max(x1, f.ring[k]!); y0 = Math.min(y0, f.ring[k + 1]!); y1 = Math.max(y1, f.ring[k + 1]!); }
  return { x0, y0, w: x1 - x0, h: y1 - y0 };
}

/** The village as a world part. */
export const villagePart: WorldPart = {
  name: 'village',
  isIn: s => !!s.houses,
  stage: () => 'houses',
  async build({ renderer, s, at, p, urls, grid, bilinear, scene, reach, parts, info, world }) {
    const houseMats = world.houseMats;
    // (The drawn roofs' tops: none until the houses are built.)
    let roofTopAt: (x: number, y: number) => number | null = () => null;
    /** The landmarks' falls (landmarkFall.ts), when the patch has a landmark. */
    let falls: LandmarkFalls | null = null, lastTime = 0;
    /** The landmark standing in place of each building of the area the village leaves out, by the building's index. */
    const landmarkOf = new Map<number, string>();
    let hideHouse: (index: number, isHidden: boolean) => boolean = () => false;
    let damageHouse: (index: number, soot: number, heat: number) => boolean = () => false;
    let houseAt: (index: number) => { x: number; y: number; roof: number } | null = () => null;
    let collapses: HouseCollapses | null = null;
    /** The farm and village kits' props (props.ts), with the houses. */
    let props: Props | null = null;
    // The distance to the nearest road's edge (edges.bin R − G, tenths of a metre), for the houses' street sides.
    const eb = await bytesOf(urls.edges), en = p.weights.nx, eny = p.weights.ny, es = p.weights.step;
    const roadEdge = (x: number, y: number) => {
      // (Well off the patch, its edges' bake has nothing: no road's edge near, as the far villages' houses are drawn. A
      // house of the patch's at its edge reads its edge's cells as before.)
      if (!isInBox({ x0: p.box.x0 - OFF_EDGES, y0: p.box.y0 - OFF_EDGES, w: p.box.w + 2 * OFF_EDGES, h: p.box.h + 2 * OFF_EDGES }, x, y)) return OFF_EDGES;
      const i = Math.min(en - 1, Math.max(0, Math.round((x - p.box.x0) / es))), j = Math.min(eny - 1, Math.max(0, Math.round((y - p.box.y0) / es))), k = 4 * (j * en + i);
      return (eb[k]! - eb[k + 1]!) / 10;
    };
    const town = townOf(at.patch, (p as { oldTown?: { x: number; y: number } }).oldTown);
    // A patch's summit (the Brocken's station of 1985, summit.ts): the map's buildings inside its wall left out, its own
    // structures drawn in their place. (Left out with a warning if its model does not load: the map's houses stand.)
    const own = AREA_SPECIALS[at.patch], top = own?.summit ? await summit(new URL(`../../../../packed/${own.summit.file}`, import.meta.url).href, own.summit).catch(e => { console.warn(`the summit did not load, the map's houses drawn: ${String(e)}`); return null; }) : null;
    // A patch's landmarks from one model (Sankt Andreasberg's church and bell tower, landmarkSet.ts): the map's buildings
    // they stand on left out. (Left out with a warning if the model does not load: the map's houses stand.)
    const set = own?.landmarks ? await landmarkSet(new URL(`../../../../packed/${own.landmarks.file}`, import.meta.url).href, own.landmarks).catch(e => { console.warn(`the patch's landmarks did not load, the map's houses drawn: ${String(e)}`); return null; }) : null;
    const middleOf = (r: ArrayLike<number>) => { let x = 0, y = 0; for (let k = 0; k < r.length; k += 2) { x += r[k]!; y += r[k + 1]!; } return { x: (2 * x) / r.length, y: (2 * y) / r.length }; };
    // (A rules building a summit's structure stands over (#423's radomes under the GRU's domes) is that structure's: not
    // drawn as a house inside it, where its fall would leave it standing; it falls with the structure.)
    const under = new Map<number, string>();
    // (A patch's dam: the map's buildings on its crest and at its foot, its intake and valve houses, are the dam model's:
    // src/render/dam/damModel.ts.)
    const damCrest = own?.dam && DAM_MODEL_ON ? own.dam.crest : null, valve = damCrest ? own?.dam?.valve ?? null : null;
    // (A patch's buildings that did not stand in 1985, areaSpecials.ts `notBuilt`: not drawn.)
    const notBuilt = new Set(own?.notBuilt ?? []);
    const fpAll = footprintsIn(new Float32Array((await bytesOf(urls.buildingsBin)).buffer), (await (await fetch(urls.buildingsJson)).json()) as { offsets: number[]; base: number[]; top: number[] }, p.box, bilinear, town).filter(f => {
      if (f.index !== undefined && notBuilt.has(f.index)) return false;
      if (damCrest) { const c = middleOf(f.ring); if (onDamCrest(damCrest, c.x, c.y) || (valve && atDamFoot(valve, c.x, c.y))) return false; }
      if (!top) return true;
      const c = middleOf(f.ring), over = top.standingOver(c.x, c.y);
      if (over && f.index !== undefined) under.set(f.index, `summit:${over}`);
      return !over && !top.inside(c.x, c.y);
    });
    // (Each landmark's footprint: the map's building it stands in place of, its ruin's outline when it falls.)
    const replaced = new Map((set?.marks ?? []).map(m => [m.name, fpAll.find(f => isReplaced(f.ring, [m]))]));
    const fp = fpAll.filter(f => !set || !isReplaced(f.ring, set.marks));
    // With the far ground, the villages round the patch too (on its heights).
    const farAt = farHeight(grid, p, bilinear), json = (await (await fetch(urls.buildingsJson)).json()) as { offsets: number[]; base: number[]; top: number[] };
    // (The area package's buildings, kept for their outlines: a nest's house wears its kit.)
    const buildings = { bin: new Float32Array((await bytesOf(urls.buildingsBin)).buffer), json };
    // The buildings beyond the patch a battle on it can destroy (structures.json, tools/bake/structures.ts: BORDER's
    // farm, area B): drawn with the patch's houses, on the far ground's heights (farHeight is the patch's own on it), so
    // their damage stages and their collapse show as any house's; left out of the far villages.
    const joined = await joinedBeyond(at, p.box);
    const fpNear = [...fp, ...footprintsOf(buildings.bin, json, joined, farAt)];
    const beyond = s.far ? { footprints: footprintsAround(new Float32Array((await bytesOf(urls.buildingsBin)).buffer), json, { x: p.box.x0 + p.box.w / 2, y: p.box.y0 + p.box.h / 2, reach: Math.min(reach, FAR_REACH) }, p.box, farAt, joined), groundAt: farAt } : undefined;
    await s.step?.();
    const v = await createVillage(renderer, fpNear, { trim: new URL('../../../../assets/houses/trim.json', import.meta.url).href, packed: new URL('../../../../packed', import.meta.url).href }, joined.size ? farAt : bilinear, roadEdge, beyond, town, s.step);
    // The yards' drives to the roads, and the hedges opened where a drive, a road or a farm track crosses them (drives.ts).
    const drives = drivesOf(fp, roadEdge), hedgeBin = openHedges(new Float32Array((await bytesOf(urls.hedges)).buffer), drives, roadEdge);
    const hg = await paced(hedgesInPieces(hedgeBin), s.step);
    await s.step?.();
    const summitGroup = top ? top.place(bilinear) : null;
    if (summitGroup) v.group.add(summitGroup);
    const setPlaced = set ? set.place(bilinear) : null;
    if (setPlaced) v.group.add(setPlaced.group);
    const ringOf = (r: ArrayLike<number>) => Array.from({ length: r.length / 2 }, (_, k) => [r[2 * k]!, r[2 * k + 1]!] as [number, number]);
    // (The rubble kit, a fallen landmark's ruin and a big house's heap heaped from; without it, mounds alone, warned.)
    const kit = await createGltfLoader().loadAsync(RUBBLE_KIT).then(g => KIT.map(name => (g.scene.getObjectByName(name) as THREE.Mesh | undefined)?.geometry ?? (g.scene.getObjectByName(name)?.getObjectsByProperty('isMesh', true)[0] as THREE.Mesh | undefined)?.geometry).filter((q): q is THREE.BufferGeometry => !!q)).then(k => (k.length === KIT.length ? k : undefined)).catch(e => { console.warn(`the rubble kit did not load, the ruins left bare: ${String(e)}`); return undefined; });
    // The landmarks' falls (landmarkFall.ts; their own collapses where 3D Models baked one, landmarkBakes.ts): the
    // village's landmark (Geisa's church, its footprint the town's ring), each of the summit's structures (by its box) and
    // a patch's set (Sankt Andreasberg's). The battle fells them (lookView.ts); `window.__landmarks` fells one too.
    const mark = v.group.getObjectByName('landmark'), ring = town.landmark?.ring.map(([dx, dy]) => [town.landmark!.x + dx, town.landmark!.y + dy] as [number, number]);
    const fallable: Fallable[] = [...(mark ? [{ name: 'church', object: mark, ...(ring ? { ring } : {}) }] : []), ...(summitGroup?.children ?? []).filter(o => o.name && o.name !== 'wall' && !(o as THREE.InstancedMesh).isInstancedMesh).map(o => ({ name: `summit:${o.name}`, object: o })), ...(setPlaced?.placed ?? []).map(q => { const r = replaced.get(q.name); return { name: q.name, object: q.object, ...(r ? { ring: ringOf(r.ring) } : {}) }; })];
    if (fallable.length) {
      // (Their ruins heaped from the rubble kit loaded above; a mound alone if it did not load.)
      const core = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.36, 0.33, 0.3), roughness: 0.95, metalness: 0 });
      falls = createLandmarkFalls(fallable, bilinear, kit, { make: g => landmarkBakes(at.patch, LANDMARK_DIR, fallable, g, core), core });
      scene.add(falls.group);
      const f = falls;
      (globalThis as unknown as { __landmarks: unknown }).__landmarks = { names: f.names, fall: (name: string) => f.fall(name, lastTime), at: (t: number | null) => f.at(t), over: () => [...landmarkOf] };
      // (Each building of the area the village leaves out, a landmark standing in its place, is that landmark's: the
      // nearest of them, within 80 m. The rules' fallen name buildings by their index.)
      const kept = new Set(fp.flatMap(f2 => (f2.index === undefined ? [] : [f2.index]))), spots = fallable.map(q => { const w = new THREE.Vector3(); q.object.updateMatrixWorld(true); q.object.getWorldPosition(w); return { name: q.name, x: w.x, y: -w.z }; });
      for (const [k, n] of landmarksOver(buildings.json.offsets, buildings.bin, kept, spots, p.box)) landmarkOf.set(k, n);
      for (const [k, n] of under) if (fallable.some(q => q.name === n)) landmarkOf.set(k, n);
    }
    scene.add(v.group, hg, driveRibbons(drives, bilinear));
    parts.houses = [v.group];
    // The pieces the lowest rung leaves out (quality.ts): the wall-foot kit and the chimneys.
    parts.wallfoot = v.group.children.filter(o => o.name === 'wallfoot' || o.name === 'chimneys');
    // Each house mesh's material and its plain twin (houseMaterial.ts), for the picture settings.
    v.group.traverse(o => { const m = o as THREE.Mesh, mt = m.material as THREE.Material | undefined; if (m.isMesh && mt?.userData.plain) houseMats.push({ mesh: m, full: mt, plain: mt.userData.plain as THREE.Material }); });
    parts.hedges = [hg];
    Object.assign(info, { houses: v.counts, houseTriangles: v.triangles });
    roofTopAt = v.roofTopAt;
    hideHouse = v.hide;
    // The houses the battle brings down: the near village's, by their index in the area's buildings (their bakes loaded
    // behind the start; the houses stand, with a warning, if they do not load).
    const byIndex = new Map(fpNear.filter(f => f.index !== undefined).map(f => [f.index!, f]));
    const nearAt = joined.size ? farAt : bilinear;
    damageHouse = v.damage;
    // (A house's middle and its roof's top over the ground, worked out once a house.)
    const middles = new Map<number, { x: number; y: number; roof: number } | null>();
    houseAt = k => {
      if (middles.has(k)) return middles.get(k)!;
      const f = byIndex.get(k);
      let at: { x: number; y: number; roof: number } | null = null;
      if (f) {
        let x = 0, y = 0;
        const n = f.ring.length / 2;
        for (let j = 0; j < f.ring.length; j += 2) { x += f.ring[j]!; y += f.ring[j + 1]!; }
        x /= n; y /= n;
        const top = v.roofTopAt(x, y), ground = nearAt(x, y);
        at = { x, y, roof: top === null ? Math.max(3, f.top - f.base) : Math.max(0, top - ground) };
      }
      middles.set(k, at);
      return at;
    };
    collapses = createHouseCollapses(COLLAPSE_DIR, collapseLook(v.trim, v.sheet, kit), k => byIndex.get(k) ?? null, v.hide, nearAt, v.paintOf);
    // The farm and village kits at their real densities (propPlan.ts): from the patch's fields, roads, houses and
    // gardens, the same every battle.
    if (!OFF_PROPS) {
      const fb = await bytesOf(urls.fields), pb = await bytesOf(urls.plots), cell = (x: number, y: number) => 4 * (Math.min(eny - 1, Math.max(0, Math.round((y - p.box.y0) / es))) * en + Math.min(en - 1, Math.max(0, Math.round((x - p.box.x0) / es))));
      const pf = (p as unknown as { fields: { step: number; nx: number; ny: number; list: number[][]; edgeUnit?: number } }).fields;
      // (The area's roads touching the patch only: the area has some eighteen thousand.)
      const inBox = ([x, y]: [number, number]) => x >= p.box.x0 && y >= p.box.y0 && x <= p.box.x0 + p.box.w && y <= p.box.y0 + p.box.h;
      const roads = ((await (await fetch(urls.network)).json()) as { roads: { pts: [number, number][]; width?: number }[] }).roads.filter(r => r.pts.some(inBox));
      // (In pieces, a house at a time, within the frame's budget: at once it was one frame of 130 ms behind the chooser.)
      const plan = await paced(propPlanInPieces({
        houses: fp.filter(f => f.index !== undefined).map(f => ({ index: f.index!, ring: f.ring, isBarn: v.paintOf(f.index!)?.wall === 'wall_barn_boards' })),
        fields: { x0: p.box.x0, y0: p.box.y0, step: pf.step, n: pf.nx, ny: pf.ny, cells: fb, list: pf.list, edgeUnit: pf.edgeUnit ?? 1 },
        roadAt: roadEdge, houseAt: (x, y) => eb[cell(x, y) + 3]! / 10 - 12.8, plotAt: (x, y) => pb[cell(x, y)]!, roads,
        hedges: hedgeRuns(hedgeBin), drives,
      }), s.step);
      // (A table's border, areaSpecials.ts `border`: the kit's pieces with the props, the farm's props kept off its
      // ground, and its control strip; left out with a warning if its course does not load.)
      const course = own?.border ? await loadBorderCourse(own.border) : null;
      const onBorder = course ? borderGround(course, course.strip.width / 2 + 6) : null;
      // (None in a river's water or on its bank's edge, where the bake's courses run: a village's place-name sign and its
      // telephone box stood in the Ulster at Geisa's town bridge, laid by the road before the channel was the course's.)
      const rivers = p.rivers?.list ?? [], dry = rivers.length ? plan.filter(q => fromWater(rivers, q.x, q.y) > 2.5) : plan;
      const all = course ? [...dry.filter(q => !onBorder!(q.x, q.y)), ...borderPlaces(course)] : dry;
      if (course) scene.add(controlStrip(course, bilinear));
      props = propsLayer(all, PROPS_KITS, bilinear);
      scene.add(props.group);
      Object.assign(info, { props: all.length });
    }
    scene.add(collapses.group);
    // (The bakes loaded and their warm-up stood in the scene before the build ends, so the view's warm-up behind the table
    // builds their pipelines with the world's: at most COLLAPSE_WAIT_MS.)
    await Promise.race([collapses.ready, new Promise(done => setTimeout(done, COLLAPSE_WAIT_MS))]);
    // (`?hideHouses=12,40`: those buildings left out from the start, the check of the hide.)
    for (const k of (textFlag('hideHouses') ?? '').split(',').filter(Boolean)) hideHouse(Number(k), true);
    world.village = {
      roofTopAt: (x, y) => roofTopAt(x, y), hideHouse: (index, isHidden) => hideHouse(index, isHidden), damageHouse: (index, soot, heat) => damageHouse(index, soot, heat), houseAt: index => houseAt(index),
      collapses, props, buildings, within: grownBy(p.box, fpNear.slice(fp.length)),
      landmarkDust: now => { lastTime = now; return falls?.update(now) ?? []; },
      fellLandmark: (index, t) => { const n = landmarkOf.get(index); return n ? (falls?.fall(n, t) ?? false) : false; },
      standLandmarks: () => falls?.stand(),
    };
  },
};
