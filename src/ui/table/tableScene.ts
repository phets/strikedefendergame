/**
 * The sand table's model (a video game's chapter screen; the owner's pick of 2026-11-27, concept A): the chapter's
 * real ground as a painted relief model on its table, with its flags, plates, start key and depot. One group, set on
 * its table's frame in the map room (room.ts, which holds the frames, the lamps and the room itself).
 *
 * - The missions: pennant flags stuck in the model where each comes in (blue once open, cerise the one picked, in a
 *   ring of light; grey with a padlock while locked), its number, name and stars on the pennant. The picked one's
 *   enemy roads to the position are red yarn with small tanks creeping along them; the position a blue block.
 * - A plate at the left: the place and its year, the funds on display glass, the chapter's stars and its gate.
 * - A plate at the right: the mission picked, its three stars said (lamp, pictogram, name, target).
 * - The start key: a large square push-button at the right front, ringed in cerise, the mission's number on a tag.
 * - The upgrade tree (treeStand.ts): an owned unit's tree of brass stems and glass lenses grown up out of its model on
 *   the shelf (`treeUp`), dropped back into it.
 * - The depot: a felt shelf along the near edge, a desk model of each unit type turning on its stand (shelfUnits.ts), its tag in front
 *   (its price in dark ink; red and the model dimmed when too dear; a green tick and the walnut stand's ring inlay gold once bought).
 *
 * Everything shown comes from the chapter's model (src/game/outerModel.ts) and its missions' files; `show` draws a new
 * model over the same things. Pure picture: the screen (tableScreen.ts) owns the camera, the controls and the time.
 *
 * @module
 */
import { FAN, fanOut } from './flagFan';
import * as THREE from 'three/webgpu';
import type { ChapterModel, MissionTile, OfferTile } from '../../game/outerModel';
import { openingCamera } from '../../game/opening';
import type { CameraState } from '../../render/view';
import { deskModel, loaded } from './deskModel';
import { MODEL_OF } from '../../render/units/modelIds';
import { positionsOf, routesOf, type Balance } from '../../rules/battle';
import type { Chapter } from '../../rules/chapter';
import { missionBalance, type Mission } from '../../rules/mission';
import { roadGraph } from '../../rules/roadGraph';
import type { Road } from '../../area/area';
import { box, face, FACE, hasGlyph, INK, legend, paint, pushButton, type Painted, type Pen } from './tableArt';
import { EXAGGERATION, makeRelief, nextFrame, type Relief } from './relief';
import { buildTreeStand, type TreeStand } from './treeStand';
import { stepsOf, type Pickable } from './treeLook';
import { shelfUnits } from './shelfUnits';
import { aimParts, movingOf, spinParts, type Moving } from '../shelf/shelf';
import { AIM, FLY, holdPose, pose, REST } from '../shelf/shelfMotion';
import type { TreeView } from '../../rules/trees';

/** The table top's height and size, m; the relief's width and its middle's place on the table (z, toward the viewer). */
export const TABLE = { top: 0.9, w: 3.7, d: 2.3, relief: 2.1, reliefZ: -0.36 } as const;
/** The start key's size and place (x, z) on the table, m. */
export const START_KEY = { size: 0.19, x: 1.28, z: 0.5 } as const;
/** The shelf's middle (z), and the room its stands share along it (x from, x to), m: eight units (the owner,
 * 2026-11-30), centred in the frame, kept in from its sides so each one's upgrade tree rises above it on screen. */
const SHELF = { z: 0.74, x0: -1.02, x1: 0.74 } as const;
/** The guns' models by battery (the cards' own: src/render/cards/portraits.ts). */
const PIECE_OF: Readonly<Record<string, string>> = { light: 'm102', heavy: 'm110' };

/** A mission's flag: its group (in the relief's frame), its pennant's painting, its pennant's middle (for the hit
 * area), its scale, and its roads to the position (in the relief's frame). */
interface Flag { tile: MissionTile; group: THREE.Group; pennant: Painted; knob: THREE.Mesh; hit: THREE.Object3D; s: number; roads: THREE.CatmullRomCurve3[]; camera: CameraState | null }
/** An offer on the shelf: its tile, the turning stand, its model, its stand's ring inlay, its tag and its lamp; when it was bought. */
interface Shelved { tile: OfferTile; spin: THREE.Group; unit: THREE.Group | null; isPair: boolean; ring: THREE.MeshStandardMaterial; tag: Painted; lamp: THREE.Mesh; hit: THREE.Object3D; boughtAt: number; isGun: boolean; seat: number; parts: Moving | null; hold: number }

/** The sand table's model, built: its group (to set on a table's frame), the relief, and what the screen reads and
 * moves. */
export interface TableScene {
  group: THREE.Group; relief: Relief; table: THREE.Group;
  flags: Map<string, Flag>; shelf: Map<string, Shelved>; start: { group: THREE.Group; hit: THREE.Object3D };
  /** The upgrade tree (treeStand.ts; null when no unit has a tree). */
  tree: TreeStand | null;
  /** Grows the tree of the unit on shelf stand `offer` out of its model (null: the tree drops back), `picked` picked
   * (pick-then-confirm, treeLook.ts). */
  treeUp(offer: string | null, picked: Pickable | null): void;
  /** The tree of the unit on shelf stand `offer` (null: none, the stand's unit has no tree). */
  treeOf(offer: string): TreeView | null;
  /** Shelf stand `offer`'s tile (its offer, or its unit's own stand: shelfUnits.ts); null: no such stand. */
  standOf(offer: string): OfferTile | null;
  /** The stand whose tree is up and its turning group (its model), for the focus's frame; null with no tree up. */
  treeStand(): THREE.Object3D | null;
  /** The status plate and the mission plate's places, for the camera. */
  plates: { status: THREE.Object3D; mission: THREE.Object3D };
  /** Draws model `m` with mission `picked` picked (null: none), at time `t`, s. */
  show(m: ChapterModel, picked: string | null, t: number): void;
  /** Moves what moves at time `t`, s. */
  update(t: number): void;
  /** Sets the relief's heights to `ex` times the real (EXAGGERATION as built; 1 at the end of the dive, the battle's),
   * the flags, the yarn and the marks faded out below `fade` (0 to 1). */
  flatten(ex: number, fade: number): void;
  /** The world place of a point of the relief's frame. */
  world(v: THREE.Vector3): THREE.Vector3;
  /** The start key's lamp (its ring): dark while the picked mission's world is built, lit once it is ready, blinking
   * while a press is kept for it, the faster the nearer the world is to ready (`ready`, 0 to 1). */
  lamp(state: StartLamp, ready?: number): void;
  /** Rises what stands on the table round the model in, `u` from 0 (none) to 1 (all, as built): a chapter unlocked. */
  dressed(u: number): void;
}

/** The start key's lamp: its world not ready, ready, or a press kept until it is. */
export type StartLamp = 'dark' | 'lit' | 'blink';

/** The start lamp's colours: lit (cerise, the picked mission's), and dark (an unlit bulb). */
const LAMP_LIT = new THREE.Color(2.2, 0.35, 0.9), LAMP_DARK = new THREE.Color(0.1, 0.07, 0.08);
/** How often a kept press blinks the lamp, Hz: `slow` with the world's build just begun, quickening to `fast` as it
 * nears ready; from `near` ready on, its light `brighter` times as bright. */
const BLINK_HZ = { slow: 1, fast: 5, near: 0.85, brighter: 1.7 } as const;

/** Each area's road graph and each mission's routes on it, made once a page (src/rules/roadGraph.ts, battle.ts). */
const GRAPHS = new Map<string, ReturnType<typeof roadGraph>>(), ROUTES = new Map<string, ReturnType<typeof routesOf>>();

/** The walnut stands, the battle shelf's own (3D models' packed/props/stands.glb): the owner's "wood everywhere". */
const STANDS = new URL('../../../packed/props/stands.glb', import.meta.url).href;
/** The held pose of the unit whose upgrade tree is up (the battle shelf's pick, shelfMotion.ts holdPose). */
const HELD = pose();
/** The ring inlay's colours on a depot stand: near-black enamel, gold once the offer is bought. */
const RING = { open: 0x0f0f0e, had: 0xa8842e } as const;

/** A walnut stand for the depot, an aircraft's (with its short rod) or a gun's, standing on y = 0: the battle's parts
 * (the ammunition pips, the mourning band, the gun's shell rack) hidden; its ring inlay given a material of its own (the
 * table's, freed with it), to turn gold once bought. `seat`: the height its model stands at. */
async function depotStand(isGun: boolean): Promise<{ stand: THREE.Object3D; ring: THREE.MeshStandardMaterial; seat: number }> {
  const stand = (await loaded(STANDS)).getObjectByName(isGun ? 'stand_gun' : 'stand_air')!.clone(true);
  stand.position.set(0, 0, 0);
  // (Both stands' parts share their names in the file; three's loader makes the second's unique, "ring_1", "pip_2_1".)
  const part = (name: string) => stand.children.find(o => o.name === name || o.name.startsWith(`${name}_`) && /^\d+$/.test(o.name.slice(name.length + 1)))!;
  stand.traverse(o => {
    if (/^(pip_\d|band|rack|shell_\d)(_\d+)?$/.test(o.name)) o.visible = false;
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  const inlay = part('ring') as THREE.Mesh, ring = (inlay.material as THREE.MeshStandardMaterial).clone();
  // (Kept where the table's freeing finds the copies it made of a model file's materials: tableScreen.ts `freeScene`.)
  inlay.material = ring; (inlay.userData as { dark?: THREE.Material }).dark = ring;
  return { stand, ring, seat: part('seat').position.y };
}

/** The model, the unit's short name, what an upgrade adds (a pictogram's name, or "+1"), and the unit type (its asset
 * row's id: its upgrade tree's) of offer `o`. */
function offerLook(o: OfferTile): { model?: string; name: string; adds: string; unit: string } {
  const unit = o.asset ?? o.id.split('-').find(w => MODEL_OF[w] || PIECE_OF[w]) ?? o.id;
  const model = MODEL_OF[unit] ?? PIECE_OF[unit];
  if (o.kind !== 'upgrade') return { ...(model ? { model } : {}), name: o.id.replace(/-/g, ' ').toUpperCase(), adds: '', unit };
  return { ...(model ? { model } : {}), name: unit.toUpperCase(), adds: o.picto === 'aircraft' ? '+1' : hasGlyph(o.picto ?? '') ? o.picto! : 'upgrade', unit };
}

/** The shelf's stands of model `m`: one per unit type (shelfUnits.ts). */
const standsOf = (m: ChapterModel): OfferTile[] => shelfUnits(m.offers, o => offerLook(o).unit, u => !!(MODEL_OF[u] ?? PIECE_OF[u]));

/** The wingman's place behind its lead in a pair on one stand (an extra aircraft, "+1"), as shares of the models'
 * length: back (the models' noses are toward -z), to the side and a little lower, in echelon; and the pair's heading
 * on the shelf (rad), rocked a little either way (`rock`) instead of turning, so the two always stand side by side. */
const ECHELON = { back: 0.5, side: 0.62, down: 0.12, heading: 0.9, rock: 0.3 } as const;

/** The enamel plate leaning on a stand's front with an upgrade's sign: the tag's paper in a dark rim, its ink. */
function drawBadge(p: Pen, sign: string): void {
  p.rect(0, 0, p.w, p.h, '#26251f', p.w * 0.12);
  p.rect(p.w * 0.08, p.h * 0.08, p.w * 0.84, p.h * 0.84, '#efe7cc', p.w * 0.08);
  p.glyph(sign, p.w / 2, p.h / 2, p.w * 0.66, INK.dark);
}

/** A pennant's painting: its number, its name, its stars; on blue, cerise or grey, a padlock while locked. */
function drawPennant(p: Pen, t: MissionTile, picked: boolean): void {
  const ground = !t.isOpen ? '#6d6c63' : picked ? INK.cerise : INK.blue, ink = '#fbf6e6', h = p.h;
  p.ground(ground, 0.12, t.n + 3);
  p.text(`${t.n}`, h * 0.12, h * 0.52, h * 0.78, ink, FACE.num);
  p.text(t.name === `${t.n}` ? '' : t.name.toUpperCase(), h * 0.64, h * 0.31, h * 0.4, ink, FACE.name, 'left', { most: p.w - h * 0.74 });
  if (!t.isOpen) p.glyph('lock', h * 0.98, h * 0.73, h * 0.36, ink);
  else t.stars.forEach((s, k) => p.star(h * 0.82 + k * h * 0.44, h * 0.73, h * 0.17, s, picked ? '#fff3b0' : INK.gold, ink));
}

/** The status plate: the place and its year, the funds' glass, the chapter's stars with its gate. `funds` the figure
 * the glass shows now (it counts toward the model's). */
function drawStatus(p: Pen, m: ChapterModel, place: string, funds: number): void {
  p.ground('#4c5136', 0.1, 9);
  p.text(place, 52, 112, 150, INK.light, FACE.name, 'left', { most: 600 });
  if (m.year) p.text(`${m.year}`, p.w - 52, 118, 96, INK.light, FACE.num, 'right');
  p.line(40, 214, p.w - 40, 214, 'rgba(0,0,0,.4)', 4);
  p.rect(52, 250, p.w - 104, 220, '#07100c', 18);
  p.g.strokeStyle = '#1e2118'; p.g.lineWidth = 10; p.g.strokeRect(52, 250, p.w - 104, 220);
  p.glyph('currency', 150, 360, 130, INK.phos, 14);
  p.text(`${funds}`, p.w - 90, 366, 190, INK.phos, FACE.num, 'right', { glow: 16 });
  p.line(40, 510, p.w - 40, 510, 'rgba(0,0,0,.4)', 4);
  // Every star the chapter has to give, in rows of six; after the gate's count a red bar and a padlock (none once the
  // next chapter is open).
  const per = 6, gateShown = m.gate < m.slots && !m.next?.isOpen, at = (k: number) => [96 + (k % per) * 100, 610 + Math.floor(k / per) * 120] as const;
  for (let k = 0; k < m.slots; k++) { const [x, y] = at(k); p.star(x, y, 42, k < m.stars, INK.gold, 'rgba(235,230,208,.55)'); }
  if (gateShown) { const [x, y] = at(m.gate); p.line(x - 50, y - 52, x - 50, y + 52, INK.red, 10); p.glyph('lock', x - 50, y - 82, 46, INK.red); }
  p.text(`${m.stars}/${m.next ? m.next.need : m.slots}`, p.w - 48, 668, 112, INK.light, FACE.num, 'right', { most: 300 });
}

/** The mission plate: the mission's number, name and stars on paper, its three stars said below (lamp lit once got). */
function drawMission(p: Pen, t: MissionTile | undefined): void {
  p.ground('#4c5136', 0.1, 5);
  if (!t) return;
  p.rect(40, 36, p.w - 80, 190, '#d9d0b4', 10);
  p.text(`${t.n}`, 62, 132, 150, INK.dark, FACE.num);
  p.text(t.name === `${t.n}` ? '' : t.name.toUpperCase(), 170, 92, 76, INK.dark, FACE.name, 'left', { most: p.w - 230 });
  t.stars.forEach((s, k) => p.star(196 + k * 80, 172, 28, s, '#b8860b', INK.dark));
  p.line(40, 262, p.w - 40, 262, 'rgba(0,0,0,.4)', 4);
  t.starViews.slice(0, 3).forEach((v, k) => {
    const y = 290 + 170 * (k + 0.5), picto = hasGlyph(v.picto) ? v.picto : hasGlyph(`cond-${v.picto}`) ? `cond-${v.picto}` : 'cond-position';
    p.lamp(94, y, 29, v.state === 'failed' ? INK.red : INK.phos, v.state !== 'open');
    p.glyph(picto, 206, y, 120, INK.light);
    p.text(v.label, 290, y + 4, 78, INK.light, FACE.name, 'left', { most: 330 });
    p.text(v.target, p.w - 56, y + 4, 74, INK.light, FACE.num, 'right', { most: 300 });
  });
}

/** An offer's tag: its name, its price, and what an upgrade adds large under the name (its sign, or +1); red when too
 * dear; a green tick once bought. */
function drawTag(p: Pen, o: OfferTile, k: number): void {
  const look = offerLook(o), ink = o.isHad || o.canBuy ? INK.dark : INK.red;
  p.ground('#e3d9bc', 0.08, k + 11);
  p.text(look.name, 22, 62, 78, INK.dark, FACE.name, 'left', { most: 520 });
  if (look.adds === '+1') p.text('+1', 30, 176, 118, INK.dark, FACE.num); else if (look.adds) p.glyph(look.adds, 94, 140, 128, INK.dark);
  if (o.isHad) { p.glyph('tick', p.w - 84, 132, 120, INK.green); p.g.strokeStyle = INK.green; p.g.lineWidth = 9; p.g.beginPath(); p.g.arc(p.w - 84, 130, 66, 0, 7); p.g.stroke(); }
  else p.text(`${o.price}`, p.w - 24, 142, 118, ink, FACE.num, 'right');
}

/** A plate standing on the table: olive metal with thickness, leaning back on a prop, its painted face (and what
 * shines on it). */
function standingPlate(w: number, h: number, lit: THREE.Texture, glow?: THREE.Texture): THREE.Group {
  const g = new THREE.Group(), body = box(w, h, 0.028, 0x4c5136, { rough: 0.7, metal: 0.25, r: 0.008 });
  const front = face(w * 0.96, h * 0.96, lit), prop = box(0.03, h * 0.8, 0.03, 0x2a2c22);
  body.position.y = front.position.y = h / 2;
  front.position.z = 0.0145;
  prop.position.set(0, h * 0.38, -0.11); prop.rotation.x = 0.45;
  g.add(body, front, prop);
  if (glow) { const shine = face(w * 0.96, h * 0.96, glow, 1.1); shine.position.set(0, h / 2, 0.0155); g.add(shine); }
  return g;
}

/** Each mission's balance in chapter `c` (its positions, entries), by the mission's id. */
function balancesOf(c: Chapter, missions: Readonly<Record<string, Mission>>, b: Balance): Map<string, Balance> {
  return new Map(c.missions.flatMap(id => (missions[id] ? [[id, missionBalance(b, missions[id]!, [], c.offers)] as const] : [])));
}
/** The places a chapter's relief must hold: its missions' entries and positions (m, the area's frame). */
const placesOf = (balances: Map<string, Balance>): [number, number][] => [...balances.values()].flatMap(q => [...q.entries, ...positionsOf(q).map(p => [p.x, p.y] as [number, number])]);
/** The places chapter `c`'s relief must hold (the map room's far tables cut theirs round the same). */
export const chapterPlaces = (c: Chapter, missions: Readonly<Record<string, Mission>>, b: Balance): [number, number][] => placesOf(balancesOf(c, missions, b));

/** The sand table of chapter `c` (its missions in `missions`, the table `b` they are laid over) drawn first with
 * model `m`. */
export async function buildTable(c: Chapter, missions: Readonly<Record<string, Mission>>, b: Balance, m: ChapterModel): Promise<TableScene> {
  // (Everything the table shows goes into one group: `scene` below is that group.)
  const scene = new THREE.Group();
  const balances = balancesOf(c, missions, b), places = placesOf(balances);
  const relief = await makeRelief(c.area, places, TABLE.relief, 0x5a5548), table = new THREE.Group();
  table.position.set(0, TABLE.top + 0.03, TABLE.reliefZ);
  const plinth = box(TABLE.relief + 0.08, 0.03, relief.d + 0.08, 0x1d1c19, { r: 0.006 });
  plinth.position.set(0, TABLE.top + 0.015, TABLE.reliefZ);
  table.add(relief.mesh);
  scene.add(plinth, table);
  // (The area's road graph and each mission's routes made once a page and kept: they took about 0.4 s in one piece,
  // which held the page's frames while the table was built again behind the result.)
  const graph = GRAPHS.get(c.area) ?? GRAPHS.set(c.area, roadGraph(relief.roads as unknown as Road[])).get(c.area)!;

  // The flags, and each mission's roads and opening camera.
  const flags = new Map<string, Flag>();
  // Where each stands: on the model, kept a pennant's width inside its edge (a site at the cut's edge, as SURF's on the
  // shore, stood half off it); how each stands: fanned out so every name reads (flagFan.ts).
  const sites = m.missions.flatMap(t => {
    const q = balances.get(t.id), at = t.entry ?? q?.entries[0];
    if (!at) return [];
    const where = relief.at(at[0], at[1]), inside = relief.w / 2 - 0.05, deep = relief.d / 2 - 0.04;
    where.x = Math.max(-inside, Math.min(inside, where.x)); where.z = Math.max(-deep, Math.min(deep, where.z));
    return [{ t, q, where }];
  });
  const stances = fanOut(sites.map(({ where }) => ({ x: where.x, z: where.z })));
  for (const [k, { t, q, where }] of sites.entries()) {
    const routes = q ? ROUTES.get(t.id) ?? ROUTES.set(t.id, routesOf(graph, q)).get(t.id)! : [], { side: sd, level } = stances[k]!;
    const h = FAN.pole + level * FAN.step;
    const s = 1, group = new THREE.Group(), pennant = paint(512, 190, p => drawPennant(p, t, false));
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, h, 6), new THREE.MeshStandardMaterial({ color: 0x1a1a18, roughness: 0.5 }));
    pole.position.y = h / 2; pole.castShadow = true;
    const cloth = face(0.26, 0.096, pennant.texture);
    (cloth.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    cloth.castShadow = true; cloth.position.set(sd * 0.134, h - 0.05, 0);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), new THREE.MeshStandardMaterial({ color: 0x1f6fd0, roughness: 0.35 }));
    knob.position.y = h;
    const hit = new THREE.Object3D(); hit.position.set(sd * 0.134, h - 0.05, 0);
    group.add(pole, cloth, knob, hit);
    group.position.copy(where);
    table.add(group);
    const roads = routes.map(r => new THREE.CatmullRomCurve3(r.pts.filter((_, k) => k % 2 === 0 || k === r.pts.length - 1).map(([x, y]) => relief.at(x, y, 0.006)), false, 'centripetal'));
    const camera = q && routes.length ? openingCamera(q, routes, missions[t.id]?.look?.camera) : null;
    flags.set(t.id, { tile: t, group, pennant, knob, hit, s, roads, camera });
  }
  await nextFrame();
  // The picked mission's ring, the position held, the yarn and the tanks (moved to the picked mission by `show`).
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.0045, 6, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.35, 0.9), toneMapped: false }));
  ring.rotation.x = Math.PI / 2;
  // (No light of its own: every chapter's table stands in the room at once, and a light more or less made three build
  // every material in the room again.)
  const fort = box(0.045, 0.03, 0.045, 0x1f6fd0, { rough: 0.5 }), homeRing = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.003, 6, 32), new THREE.MeshStandardMaterial({ color: 0x2a7fe6, roughness: 0.6, emissive: 0x1f6fd0, emissiveIntensity: 0.6 }));
  homeRing.rotation.x = Math.PI / 2;
  const yarn = new THREE.Group(), tanks: { tank: THREE.Group; k: number; phase: number }[] = [];
  table.add(ring, fort, homeRing, yarn);
  const t72 = await loadEnemy();
  for (let n = 0; n < 12 && t72; n++) { const copy = t72.clone(true); copy.visible = false; table.add(copy); tanks.push({ tank: copy, k: n % 4, phase: Math.floor(n / 4) * 0.06 + (n % 4) * 0.017 }); }

  await nextFrame();
  // The plates and the start key.
  const status = paint(1024, 826, p => drawStatus(p, m, m.name, m.currency)), missionArt = paint(1024, 826, p => drawMission(p, undefined));
  const statusPlate = standingPlate(0.62, 0.5, status.texture), missionPlate = standingPlate(0.62, 0.5, missionArt.texture);
  statusPlate.position.set(-1.5, TABLE.top, -0.4); statusPlate.rotation.set(-0.18, 0.5, 0, 'YXZ');
  missionPlate.position.set(1.5, TABLE.top, -0.4); missionPlate.rotation.set(-0.18, -0.5, 0, 'YXZ');
  const keyTag = paint(128, 128, p => p.rect(6, 6, 116, 116, '#e6dcc0', 12));
  const go = pushButton(START_KEY.size, legend('play', INK.light), 0x45484e), goRing = new THREE.Mesh(new THREE.TorusGeometry(START_KEY.size * 0.92, 0.006, 6, 48), new THREE.MeshBasicMaterial({ color: LAMP_DARK.clone(), toneMapped: false }));
  go.position.set(START_KEY.x, TABLE.top, START_KEY.z); go.rotation.y = -0.35;
  goRing.rotation.x = Math.PI / 2; goRing.position.set(START_KEY.x, TABLE.top + 0.005, START_KEY.z);
  const tagFace = face(0.09, 0.09, keyTag.texture);
  tagFace.rotation.set(-Math.PI / 2, 0, -0.35); tagFace.position.set(START_KEY.x - 0.17, TABLE.top + 0.004, START_KEY.z + 0.16);
  const goHit = new THREE.Object3D(); goHit.position.set(START_KEY.x, TABLE.top + 0.06, START_KEY.z);
  scene.add(statusPlate, missionPlate, go, goRing, tagFace, goHit);
  /** What stands on the table round the model (risen in by `dressed` when its chapter is unlocked), in the order it rises. */
  const dressing: THREE.Object3D[] = [statusPlate, missionPlate, go, tagFace];

  await nextFrame();
  // The depot's shelf.
  const felt = box(SHELF.x1 - SHELF.x0 + 0.2, 0.024, 0.52, 0x1e2a20, { rough: 1, r: 0.006 });
  felt.position.set((SHELF.x0 + SHELF.x1) / 2, TABLE.top + 0.012, SHELF.z);
  scene.add(felt);
  dressing.push(felt);
  // (One stand per unit type (shelfUnits.ts), not per offer.)
  const stands = standsOf(m), shelf = new Map<string, Shelved>(), n = stands.length, gap = Math.min(0.36, (SHELF.x1 - SHELF.x0) / Math.max(1, n - 1)), from = (SHELF.x0 + SHELF.x1) / 2 - (gap * (n - 1)) / 2;
  for (let k = 0; k < n; k++) {
    if (k) await nextFrame();
    const o = stands[k]!, x = from + k * gap, y = TABLE.top + 0.024, look = offerLook(o), isGun = !!look.model?.startsWith('m1');
    const { stand: base, ring, seat } = await depotStand(isGun);
    base.position.set(x, y, SHELF.z - 0.06);
    // (Another aircraft, "+1", stands as a pair, each the same size: smaller, one would read as farther or a lesser type.)
    const isPair = look.adds === '+1', length = (look.model === 'b52' ? Math.min(0.34, gap * 0.98) : isGun ? 0.17 : Math.min(0.27, gap * 0.82)) * (isPair ? 0.72 : 1);
    const unit = look.model ? await deskModel(look.model, length).catch(() => null) : null, spin = new THREE.Group();
    spin.position.set(x, y, SHELF.z - 0.06);
    const wing = unit && isPair ? await deskModel(look.model!, length).catch(() => null) : null;
    if (unit && wing) {
      for (const c of [...unit.children]) { c.position.x -= ECHELON.side * length / 2; c.position.z -= ECHELON.back * length / 2; }
      wing.position.set(ECHELON.side * length / 2, -ECHELON.down * length, ECHELON.back * length / 2);
      unit.add(wing);
    }
    if (unit) { unit.position.y = seat; unit.rotation.order = 'YXZ'; unit.rotation.x = isGun ? 0 : 0.12; spin.add(unit); }
    const tag = paint(580, 200, p => drawTag(p, o, k)), card = box(Math.min(0.26, gap * 0.9), 0.09, 0.008, 0xd9d0b4, { rough: 0.95, r: 0.003 }), art = face(Math.min(0.252, gap * 0.87), 0.083, tag.texture);
    art.position.z = 0.0045; card.add(art);
    card.position.set(x, y + 0.03, SHELF.z + 0.15); card.rotation.x = -1.05;
    // An upgrade's sign (not another aircraft's: the pair says it) on an enamel plate leaning on the stand's front.
    if (look.adds && look.adds !== '+1') {
      const badge = face(0.064, 0.064, paint(160, 160, p => drawBadge(p, look.adds)).texture);
      badge.position.set(x, y + 0.03, SHELF.z - 0.06 + 0.082); badge.rotation.x = -0.8;
      // (No shadow on it: under a model's shadow the paper read as a dark plate.)
      badge.receiveShadow = false;
      scene.add(badge); dressing.push(badge);
    }
    const lampMesh = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.4, 0.6), toneMapped: false }));
    lampMesh.position.set(x + 0.045, y + 0.016, SHELF.z - 0.03);
    const hit = new THREE.Object3D(); hit.position.set(x, y + 0.1, SHELF.z);
    scene.add(base, spin, card, lampMesh, hit);
    dressing.push(base, spin, card, lampMesh);
    shelf.set(o.id, { tile: o, spin, unit, isPair: !!wing, ring, tag, lamp: lampMesh, hit, boughtAt: -1, isGun, seat, parts: unit ? movingOf(unit) : null, hold: 0 });
  }

  await nextFrame();
  // The upgrade tree, grown out of a stand's model when its stand is pressed.
  const tree = m.trees.length ? buildTreeStand(stepsOf(m.trees)) : null;
  // (The unit whose tree is up: picked as on the battle shelf (an aircraft lifts off and flies in place, a gun aims:
  // the owner, 2026-11-30, "it must animate like when it is selected in battle"), a warm ring of light round its
  // stand's foot, so it is plain which unit owns the tree.)
  const glow = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.0045, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.6, 0.6), toneMapped: false }));
  glow.rotation.x = Math.PI / 2; glow.visible = false;
  if (tree) scene.add(tree.group, glow);
  let treeAt: string | null = null, treePicked: Pickable | null = null, lastModel = m;
  const treeOf = (offer: string, model: ChapterModel) => { const o = standsOf(model).find(q => q.id === offer); return o ? model.trees.find(v => v.asset === offerLook(o).unit) ?? null : null; };
  const modelTop = new THREE.Box3(), top = new THREE.Vector3();
  /** The tree shown for model `next`: up out of its stand's model top (the table's frame), or dropped. */
  const showTree = (next: ChapterModel) => {
    const st = treeAt ? shelf.get(treeAt) : undefined, v = treeAt ? treeOf(treeAt, next) : null;
    if (!st || !v) { tree?.show(null, null, null); return; }
    modelTop.setFromObject(st.unit ?? st.spin);
    // (Measured as it stands now, less how far it is held up, plus the hold's lift: its top once picked.)
    const raised = st.unit ? st.unit.position.y - st.seat : 0;
    top.set((modelTop.min.x + modelTop.max.x) / 2, modelTop.max.y - raised + (st.isGun ? 0 : FLY.up), (modelTop.min.z + modelTop.max.z) / 2);
    scene.worldToLocal(top);
    tree?.show(v, top, treePicked);
  };

  let picked: string | null = null, startedAt = 0, lampState: StartLamp = 'dark', lampReady = 0, blinkPhase = 0, lastT = NaN, rise = 1;
  const risen = (k: number) => { const u = Math.min(1, Math.max(0, rise * 1.6 - k * 0.035)); return Math.max(0.001, 1 - (1 - u) ** 3); };
  /** What each painting last showed: painted again only when that changes (show() runs on every opening; each painting
   * is a grain pass and an upload, about 0.1 s in all, which held the way back's first frame). */
  const shown = new Map<string, string>();
  const once = (name: string, what: unknown, paint: () => void) => { const key = JSON.stringify(what); if (shown.get(name) !== key) { shown.set(name, key); paint(); } };
  /** A model dimmed (too dear: its materials swapped for darkened copies) or put back. */
  const dim = (unit: THREE.Group | null, on: boolean) => unit?.traverse(o => {
    const mesh = o as THREE.Mesh, kept = mesh.userData as { lit?: THREE.Material; dark?: THREE.Material };
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    kept.lit ??= mesh.material;
    if (on && !kept.dark) { const d = kept.lit.clone() as THREE.MeshStandardMaterial; if (d.color) d.color.multiplyScalar(0.12); kept.dark = d; }
    mesh.material = on ? kept.dark! : kept.lit;
  });
  const w3 = new THREE.Vector3(), p3 = new THREE.Vector3(), q3 = new THREE.Vector3();
  let heldAt = NaN;
  /** Stand `s`'s unit picked (`on`: its tree up) or let go, at `t` s, `dt` since the last frame: an aircraft lifts off
   * and flies in place, its propellers turning; a gun traverses and raises its barrel (the battle shelf's pick,
   * shelfMotion.ts and shelf.ts, shared). */
  const hold = (s: Shelved, on: boolean, t: number, dt: number) => {
    if (!s.unit || !s.parts || (!on && s.hold === 0)) return;
    s.hold = Math.min(1, Math.max(0, s.hold + (on ? dt : -dt) / (s.isGun ? AIM.s : FLY.liftS)));
    if (s.isGun) { aimParts(s.parts, s.hold); return; }
    holdPose(s.hold, t, HELD);
    s.unit.position.y = s.seat + HELD.y;
    s.unit.rotation.set(0.12 + HELD.pitch - REST.pitch, HELD.yaw - REST.yaw, HELD.roll - REST.roll);
    spinParts(s.parts, dt * s.hold);
  };
  const self: TableScene = {
    group: scene, relief, table, flags, shelf, start: { group: go, hit: goHit }, plates: { status: statusPlate, mission: missionPlate }, tree,
    treeUp(offer, pickedNode) { treeAt = offer; treePicked = pickedNode; showTree(lastModel); },
    treeOf: offer => treeOf(offer, lastModel),
    standOf: offer => standsOf(lastModel).find(q => q.id === offer) ?? null,
    treeStand: () => (treeAt && tree && tree.grown() > 0 ? shelf.get(treeAt)?.spin ?? null : null),
    show(next, pick, t) {
      picked = pick; lastModel = next;
      showTree(next);
      for (const tile of next.missions) {
        const f = flags.get(tile.id);
        if (!f) continue;
        f.tile = tile;
        const isPicked = tile.id === pick;
        f.s = isPicked ? 1.35 : 1;
        f.group.scale.setScalar(f.s);
        once(`flag ${tile.id}`, [tile, isPicked], () => f.pennant.redraw(p => drawPennant(p, tile, isPicked)));
        (f.knob.material as THREE.MeshStandardMaterial).color.set(!tile.isOpen ? 0x6d6c63 : isPicked ? INK.cerise : INK.blue);
      }
      const f = pick ? flags.get(pick) : undefined, q = pick ? balances.get(pick) : undefined;
      ring.visible = fort.visible = homeRing.visible = !!f;
      // (The last pick's yarn freed, not only taken off: a pick makes its own.)
      for (const tube of yarn.children as THREE.Mesh[]) { tube.geometry.dispose(); (tube.material as THREE.Material).dispose(); }
      yarn.clear();
      if (f && q) {
        ring.position.copy(f.group.position).y += 0.006;
        const home = q.position;
        fort.position.copy(relief.at(home.x, home.y, 0.022)); homeRing.position.copy(relief.at(home.x, home.y, 0.01));
        for (const road of f.roads) { const tube = new THREE.Mesh(new THREE.TubeGeometry(road, 120, 0.0032, 5), new THREE.MeshStandardMaterial({ color: 0xb3261f, roughness: 0.9 })); tube.castShadow = true; yarn.add(tube); }
        startedAt = t;
      }
      once('status', [next.name, next.year, next.currency, next.stars, next.slots, next.gate, next.next], () => status.redraw(p => drawStatus(p, next, next.name, next.currency)));
      const pickedTile = next.missions.find(x => x.id === pick);
      once('mission', [pickedTile], () => missionArt.redraw(p => drawMission(p, pickedTile)));
      const tile = next.missions.find(x => x.id === pick);
      once('key', [tile?.n], () => keyTag.redraw(p => { p.rect(6, 6, 116, 116, '#e6dcc0', 12); if (tile) p.text(`${tile.n}`, 64, 68, 86, INK.dark, FACE.num, 'center'); }));
      go.visible = goRing.visible = !!tile;
      standsOf(next).forEach((o, k) => {
        const s = shelf.get(o.id);
        if (!s) return;
        if (o.isHad && !s.tile.isHad) s.boughtAt = t;
        s.tile = o;
        once(`tag ${o.id}`, [o], () => s.tag.redraw(p => drawTag(p, o, k)));
        s.ring.color.set(o.isHad ? RING.had : RING.open);
        s.lamp.visible = o.isHad;
        dim(s.unit, !o.isHad && !o.canBuy);
      });
    },
    update(t) {
      ring.scale.setScalar((1 + 0.08 * Math.sin(t * 3)) * risen(2));
      // (The blink's phase run on at the rate of the moment, so a quickening never jumps.)
      const dt = Number.isNaN(lastT) ? 0 : Math.min(0.25, Math.max(0, t - lastT));
      lastT = t;
      blinkPhase = (blinkPhase + dt * (BLINK_HZ.slow + (BLINK_HZ.fast - BLINK_HZ.slow) * lampReady * lampReady)) % 1;
      const isOn = lampState === 'lit' || (lampState === 'blink' && blinkPhase < 0.5);
      // (Nearly ready, a kept press's lamp a step brighter: the last stretch.)
      (goRing.material as THREE.MeshBasicMaterial).color.copy(isOn ? LAMP_LIT : LAMP_DARK).multiplyScalar(isOn && lampState === 'blink' && lampReady >= BLINK_HZ.near ? BLINK_HZ.brighter : 1);
      goRing.scale.setScalar((lampState === 'lit' ? 1 + 0.04 * Math.sin(t * 3) : 1) * risen(2));
      const f = picked ? flags.get(picked) : undefined;
      tanks.forEach(s => {
        const road = f?.roads[s.k];
        s.tank.visible = !!road;
        if (!road) return;
        const u = (((t - startedAt) / 24 + s.phase) % 0.7 + 0.7) % 0.7;
        road.getPointAt(u, p3); road.getPointAt(Math.min(1, u + 0.01), q3);
        s.tank.position.copy(p3);
        s.tank.lookAt(w3.copy(p3).multiplyScalar(2).sub(q3).add(table.position));
      });
      tree?.update(t);
      const grown = tree?.grown() ?? 0, up = treeAt ? shelf.get(treeAt) : undefined;
      glow.visible = !!up && grown > 0.01;
      if (up) { glow.position.set(up.spin.position.x, TABLE.top + 0.026, up.spin.position.z); glow.scale.setScalar(0.6 + 0.4 * grown); }
      const dt = Number.isNaN(heldAt) ? 0 : Math.min(0.1, Math.max(0, t - heldAt));
      heldAt = t;
      for (const [, s] of shelf) {
        s.spin.rotation.y = s.isPair ? ECHELON.heading + ECHELON.rock * Math.sin(t * ((Math.PI * 2) / 14)) : 2.4 + s.spin.position.x * 1.6 + t * ((Math.PI * 2) / 14);
        const since = t - s.boughtAt;
        s.spin.position.y = TABLE.top + 0.024 + (s.boughtAt >= 0 && since < 0.5 ? Math.sin((since / 0.5) * Math.PI) * 0.06 : 0);
        hold(s, s === up, t, dt);
      }
    },
    flatten(ex, fade) {
      relief.mesh.scale.y = ex / EXAGGERATION;
      const shown = fade > 0.02;
      for (const [, f] of flags) { f.group.visible = shown; f.group.scale.setScalar(f.s * Math.max(0.02, fade)); }
      yarn.visible = ring.visible = homeRing.visible = fort.visible = shown && !!picked;
      for (const s of tanks) s.tank.scale.setScalar(Math.max(0.02, fade));
    },
    dressed(u) {
      rise = Math.min(1, Math.max(0, u));
      dressing.forEach((o, k) => o.scale.setScalar(risen(k)));
      let k = 3;
      for (const [, f] of flags) f.group.scale.setScalar(f.s * risen(k++));
    },
    world: v => table.localToWorld(v.clone()),
    lamp: (state, ready = 0) => { if (state === 'blink' && lampState !== 'blink') blinkPhase = 0; lampState = state; lampReady = Math.min(1, Math.max(0, ready)); },
  };
  self.show(m, null, 0);
  return self;
}

/** The enemy's tank for the yarn (the T-72, the waves' own), 5 cm long. */
async function loadEnemy(): Promise<THREE.Group | null> {
  const url = Object.values(import.meta.glob<string>('../../../packed/vehicles/t72.glb', { query: '?url', import: 'default', eager: true }))[0];
  if (!url) return null;
  const root = (await loaded(url)).clone(true), g = new THREE.Group();
  for (const name of ['middle', 'far']) { const l = root.getObjectByName(name); if (l) l.visible = false; }
  root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  const b = new THREE.Box3().setFromObject(root), size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), k = 0.05 / Math.max(size.x, size.z);
  root.position.set(-c.x * k, -b.min.y * k, -c.z * k); root.scale.setScalar(k);
  g.add(root);
  return g;
}
