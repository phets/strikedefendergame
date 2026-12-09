/**
 * The sunken display case (a video game's chapter screen; the owner's pick "the sunken display case v5", 2026-12-09):
 * the depot as a dark-walnut case let into the table under the map, behind dark smoked museum glass. At its left end
 * the chapter card with its index tab; then a compartment per unit type, its model on a brass rod, its label on the
 * beam above. A small 2700 K bulb hangs in each compartment: lit for a unit owned; not drawn for the rest, whose model
 * is a faint silhouette in the dark. A locked compartment is filled with dim smoke.
 *
 * The case's own frame: x along it, y up its face from its nearest edge, z out of its face (its inside is behind
 * z = 0); `group` leans it back and is set with its nearest edge on the table top (caseLayout.ts).
 *
 * The light: each bulb is a spot light casting shadows, kept out of the room's own lights (hidden, so the renderer
 * never lists it: a purchase lights a bulb without one shader of the room changing). What stands inside the case is lit
 * by the room's lamp and the case's bulbs (`inside`); a compartment's lining by its own bulb alone, so the room's lamp
 * never leaks in at the joints. Every bulb is there from the start, dark until its unit is owned, and its shadows are
 * drawn only when asked (`shade`), not every frame.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { color, lights, texture } from 'three/tsl';
import { box, face } from './tableArt';
import { CARD_TAB, CHAPTER_CARD } from './chapterCard';
import { bayX, CASE, CASE_CARD_M, type CaseSize } from './caseLayout';
import { BRASS, BULB, brassRod, bulbKit, halo, litBulb, plank, smokeBox, smokedGlass, smokeKit, walnut, WARM, type BulbKit, type SmokeKit } from './caseMaterials';

/** The case's walnut: outside, inside, and a compartment's lining (its faint own glow a share of its colour). */
const WOOD = { out: { color: 0xb08a70, rough: 0.42, seed: 7 }, in: { color: 0x9a7a62, rough: 0.6, seed: 19 }, lining: { color: 0x9a7a62, rough: 0.6, seed: 23, glow: 0.02 } } as const;
/** A bulb's light: its power, cd; its reach, m; its cone's half angle, rad; its penumbra and decay; its shadow map's
 * side, px, biases and blur. */
const BULB_LIGHT = { power: 4.5, reach: 0.9, angle: 1.05, penumbra: 0.95, decay: 2, map: 512, bias: -0.0006, normalBias: 0.002, blur: 4 } as const;
/** A unit on its rod: the rod's height for a gun, m, and for an aircraft as a share of the compartment's height; the
 * model's longest side as a share of the compartment's width (a gun's, an aircraft's); how far it is turned from
 * facing the glass, rad; how far behind the compartment's middle it stands, m. */
export const SEAT = { gunRod: 0.12, airRod: 0.42, gun: 0.7, air: 0.82, turn: Math.PI - 0.6, back: 0.01 } as const;
/** A lit bulb's spill on the table before its compartment: its width as a share of the compartment's, its depth, m,
 * how far before the case's edge its middle lies, m, and its strength. */
const SPILL = { w: 1.5, d: 0.3, out: 0.07, strength: 0.16 } as const;
/** A label on the beam: its width as a share of the compartment's, its height as a share of the beam's. */
const LABEL = { w: 0.86, h: 0.74 } as const;
/** The paper of the chapter card and the manila of its index tab. */
const PAPER = { card: 0xd9d0b4, tab: 0x93703a } as const;

/** A unit for the case: its desk model (null: none), whether it is a gun (on a plate, a short rod) and its label. */
export interface CaseUnit { model: THREE.Group | null; isGun: boolean; label: THREE.Texture }

/** A compartment: its unit's group on the rod (its model inside), the hit area's place on its glass, and its states. */
export interface Bay {
  spin: THREE.Group; hit: THREE.Object3D;
  /** The point of the beam's top edge over its middle (the case's frame, m): where its unit's upgrade tree grows from. */
  top: THREE.Vector3;
  /** Its bulb lit (its unit owned) or dark. */
  light(on: boolean): void;
  /** Filled with dim smoke (locked) or clear. */
  lock(on: boolean): void;
}

/** The case, built. */
interface DisplayCase {
  group: THREE.Group; size: CaseSize; bays: Bay[];
  /** The chapter card's index tab (its hit area's place). */
  cardTab: THREE.Object3D;
  /** A warm ring of light round compartment `k`'s rod's foot, `grown` (0 to 1) of its size; null: none. */
  ring(k: number | null, grown?: number): void;
  /** The bulbs' shadows drawn again on the next frame (something inside moved). */
  shade(): void;
}

/** What the case's parts are made of, shared along it. */
interface Kit {
  size: CaseSize; body: THREE.Group; inside: THREE.LightsNode;
  /** The table's own frame at the case's nearest edge (level, not leaning): the bulbs' spill lies on it. */
  level: THREE.Group; spill: THREE.Material;
  out: THREE.Material; lit: THREE.Material; floor: THREE.Material; brass: THREE.Material; glass: THREE.Material;
  bulbs: BulbKit; smoke: SmokeKit; spots: THREE.SpotLight[];
  /** The models' materials already given the case's light, by their own. */
  relit: Map<THREE.Material, THREE.Material>;
}

/** The height of unit `u`'s rod, m. */
const rodOf = (u: CaseUnit): number => (u.isGun ? SEAT.gunRod : CASE.inside * SEAT.airRod);

/** A compartment's inside, in the case's frame: its floor's and ceiling's heights and its depth, m. */
const roomOf = (s: CaseSize) => ({ floorY: CASE.wall, ceilY: CASE.wall + CASE.inside, deep: s.d - CASE.back });

/** A bulb's light for the compartment whose middle is at `x`, aimed at the middle of the unit on a rod `rodH` m tall:
 * dark until lit, hidden from the room's own lights. */
function bulbLight(s: CaseSize, x: number, rodH: number): THREE.SpotLight {
  const { floorY, ceilY, deep } = roomOf(s), spot = new THREE.SpotLight(WARM, 0, BULB_LIGHT.reach, BULB_LIGHT.angle, BULB_LIGHT.penumbra, BULB_LIGHT.decay);
  spot.position.set(x, ceilY - BULB.drop, -0.035);
  spot.target.position.set(x, floorY + rodH * 0.55, -deep / 2 - 0.02);
  spot.castShadow = true; spot.shadow.mapSize.set(BULB_LIGHT.map, BULB_LIGHT.map); spot.shadow.bias = BULB_LIGHT.bias; spot.shadow.normalBias = BULB_LIGHT.normalBias; spot.shadow.radius = BULB_LIGHT.blur;
  spot.shadow.camera.near = 0.012; spot.shadow.camera.far = BULB_LIGHT.reach;
  spot.shadow.autoUpdate = false;
  spot.visible = false;
  return spot;
}

/** Model `model`'s materials swapped for copies lit by `kit.inside` (the room's lamp and the case's bulbs), each made
 * once and kept on its mesh for the table's freeing (sceneMemory.ts `freeScene`: `userData.dark`). */
function relight(model: THREE.Group, kit: Kit): void {
  model.traverse(o => {
    const mesh = o as THREE.Mesh, own = mesh.material as THREE.Material;
    if (!mesh.isMesh || Array.isArray(mesh.material) || !/^Mesh(Standard|Physical)(Node)?Material$/.test(own.type)) return;
    let copy = kit.relit.get(own);
    if (!copy) {
      const node = (own as THREE.NodeMaterial).isNodeMaterial ? (own.clone() as THREE.NodeMaterial) : own.type === 'MeshPhysicalMaterial' ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
      // (As three's own stand-in for a plain material is made, renderer.library.fromMaterial: its every value taken.)
      if (!(own as THREE.NodeMaterial).isNodeMaterial) for (const [key, v] of Object.entries(own)) if (!['uuid', 'type', '_listeners'].includes(key)) (node as unknown as Record<string, unknown>)[key] = v;
      node.lightsNode = kit.inside;
      kit.relit.set(own, copy = node);
    }
    mesh.material = copy; (mesh.userData as { dark?: THREE.Material }).dark = copy;
    mesh.receiveShadow = true;
  });
}

/** The case's shell in `kit.body`: its floor, label beam, back and ends, and the chapter card's plank. */
function shell(kit: Kit): void {
  const { size: s, body } = kit, t = CASE.wall, put = (m: THREE.Mesh, x: number, y: number, z: number) => { m.position.set(x, y, z); body.add(m); };
  put(plank(s.w, t, s.d, kit.floor), 0, t / 2, -s.d / 2);
  // (The beam a little deeper than the case: its back edge over the back's.)
  put(plank(s.w, CASE.beam, s.d + 0.04, kit.out), 0, s.h - CASE.beam / 2, -(s.d + 0.04) / 2);
  put(plank(s.w, s.h, CASE.back, kit.out), 0, s.h / 2, -s.d + CASE.back / 2);
  for (const side of [-1, 1]) put(plank(t, s.h, s.d, kit.lit), side * (s.w / 2 - t / 2), s.h / 2, -s.d / 2);
  // (The card's plank stops short of the first compartment's post: no two faces in one plane.)
  put(plank(CASE_CARD_M - t / 2, s.h, t * 1.6, kit.out), -s.w / 2 + (CASE_CARD_M - t / 2) / 2, s.h / 2, -t * 0.8);
}

/** The chapter card on its plank, `card` its painting, and its manila index tab standing up from behind its top edge
 * into the beam's height, `tab` its painting; returns the tab's hit area's place. */
function cardSection(kit: Kit, card: THREE.Texture, tab: THREE.Texture): THREE.Object3D {
  const { size: s, body } = kit, cw = CASE_CARD_M - 0.04, k = cw / CHAPTER_CARD.wM, ch = CHAPTER_CARD.hM * k, x = -s.w / 2 + CASE_CARD_M / 2, top = roomOf(s).ceilY + 0.005;
  const sheet = box(cw, ch, 0.003, PAPER.card, { rough: 0.95, r: 0.001 }), art = face(cw - 0.006, ch - 0.006, card);
  art.position.z = 0.0019; sheet.add(art);
  sheet.position.set(x, top - ch / 2, 0.0017);
  const tw = CARD_TAB.wM * k, th = CARD_TAB.hM * k, leaf = box(tw, th, 0.002, PAPER.tab, { rough: 0.85, r: 0.0008 }), tabArt = face(tw - 0.006, th - 0.012, tab), hit = new THREE.Object3D();
  tabArt.position.set(0, 0.003, 0.0013); leaf.add(tabArt, hit);
  // (Its foot tucked a centimetre behind the card's top edge.)
  leaf.position.set(x + CARD_TAB.xM * k, top + th / 2 - 0.01, 0.0011);
  body.add(sheet, leaf);
  return hit;
}

/** Compartment `k`'s wood and glass: the post on its left for the first, the post on its right, its pane, and its
 * lining (back and ceiling) lit by `spot` alone. */
function bayWood(kit: Kit, k: number, spot: THREE.SpotLight): void {
  const { size: s, body } = kit, t = CASE.wall, { floorY, ceilY, deep } = roomOf(s), x = bayX(s, k), midY = floorY + CASE.inside / 2, w = s.pitch - t;
  const put = (m: THREE.Mesh, px: number, py: number, pz: number) => { m.position.set(px, py, pz); body.add(m); return m; };
  for (const edge of k === 0 ? [-1, 1] : [1]) {
    put(plank(t, CASE.inside, deep - 0.008, kit.lit), x + (edge * s.pitch) / 2, midY, -(deep + 0.008) / 2);
    put(plank(t, CASE.inside, 0.008, kit.out), x + (edge * s.pitch) / 2, midY, -0.004).receiveShadow = false;
  }
  // (Drawn after everything behind it: the smoke, the bulb's halo.)
  put(new THREE.Mesh(new THREE.PlaneGeometry(w, CASE.inside), kit.glass), x, midY, -t * 0.4).renderOrder = 4;
  const map = walnut(WOOD.lining.seed), lining = new THREE.MeshStandardNodeMaterial({ map, color: WOOD.lining.color, roughness: WOOD.lining.rough });
  lining.emissiveNode = texture(map).rgb.mul(color(WOOD.lining.color)).mul(WOOD.lining.glow);
  lining.lightsNode = lights([spot]);
  put(new THREE.Mesh(new THREE.PlaneGeometry(w, CASE.inside), lining), x, midY, -deep + 0.0006).receiveShadow = true;
  put(new THREE.Mesh(new THREE.PlaneGeometry(w, deep), lining), x, ceilY - 0.0006, -deep / 2).rotation.x = Math.PI / 2;
}

/** Compartment `k` with unit `u`: its wood and glass, its rod and model, its bulb and light, its smoke and its label. */
function bay(kit: Kit, k: number, u: CaseUnit): Bay {
  const { size: s, body } = kit, { floorY, ceilY, deep } = roomOf(s), x = bayX(s, k), midY = floorY + CASE.inside / 2, rodH = rodOf(u), z = -deep / 2 - SEAT.back;
  const spot = kit.spots[k]!;
  bayWood(kit, k, spot);
  const rod = brassRod(rodH, u.isGun, kit.brass), spin = new THREE.Group(), lamp = litBulb(kit.bulbs), hit = new THREE.Object3D();
  rod.position.set(x, floorY, z);
  spin.position.set(x, floorY + rodH + (u.isGun ? 0.003 : 0), z); spin.rotation.y = SEAT.turn;
  if (u.model) { relight(u.model, kit); spin.add(u.model); }
  lamp.position.set(x, ceilY, -0.035); lamp.visible = false;
  hit.position.set(x, midY, 0);
  const paneZ = -CASE.wall * 0.4 - 0.006, smoke = smokeBox(kit.smoke, s.pitch - CASE.wall, CASE.inside, deep + paneZ, new THREE.Vector3(x, midY, paneZ - (deep + paneZ) / 2), k);
  smoke.visible = false;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(s.pitch * LABEL.w, CASE.beam * LABEL.h), new THREE.MeshStandardMaterial({ map: u.label, roughness: 0.9 }));
  label.position.set(x, ceilY + CASE.beam / 2, 0.0012); label.receiveShadow = true;
  body.add(rod, spin, lamp, hit, smoke, label, spot, spot.target);
  // (What of its light falls through the glass onto the table before it: a soft warm pool, laid on the wood.)
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(s.pitch * SPILL.w, SPILL.d), kit.spill);
  pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.0008, SPILL.out); pool.visible = false; pool.renderOrder = 1;
  kit.level.add(pool);
  return {
    spin, hit, top: new THREE.Vector3(x, s.h, -0.02),
    light(on) { lamp.visible = pool.visible = on; spot.intensity = on ? BULB_LIGHT.power : 0; if (on) spot.shadow.needsUpdate = true; },
    lock(on) { smoke.visible = on; },
  };
}

/** The case's materials and lights for `units` in a case of size `s`, the room's own lights `room` falling inside too. */
function kitOf(s: CaseSize, units: readonly CaseUnit[], room: readonly THREE.Light[]): Kit {
  const body = new THREE.Group(), spots = units.map((u, k) => bulbLight(s, bayX(s, k), rodOf(u)));
  const inside = lights([...room, ...spots]), wood = (o: { color: number; rough: number; seed: number }) => new THREE.MeshStandardNodeMaterial({ map: walnut(o.seed), color: o.color, roughness: o.rough });
  const lit = wood(WOOD.out), floor = wood(WOOD.in), brass = new THREE.MeshStandardNodeMaterial({ color: BRASS.color, metalness: BRASS.metal, roughness: BRASS.rough });
  for (const m of [lit, floor, brass]) m.lightsNode = inside;
  const spill = new THREE.MeshBasicMaterial({ map: halo(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(WARM).multiplyScalar(SPILL.strength) });
  return { size: s, body, inside, level: new THREE.Group(), spill, out: wood(WOOD.out), lit, floor, brass, glass: smokedGlass(), bulbs: bulbKit(), smoke: smokeKit(), spots, relit: new Map() };
}

/** The display case of size `s` for `units`, the chapter card's painting `art.card` and its tab's `art.tab`; `room`:
 * the room's own lights (its lamp, its fill), which fall inside the case too. */
export function buildCase(units: readonly CaseUnit[], s: CaseSize, art: { card: THREE.Texture; tab: THREE.Texture }, room: readonly THREE.Light[]): DisplayCase {
  const kit = kitOf(s, units, room), group = new THREE.Group(), { floorY, deep } = roomOf(s);
  group.rotation.x = -s.lean;
  kit.level.rotation.x = s.lean;
  group.add(kit.body, kit.level);
  shell(kit);
  const cardTab = cardSection(kit, art.card, art.tab);
  const bays = units.map((u, k) => bay(kit, k, u));
  const glow = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.0045, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.6, 0.6), toneMapped: false }));
  glow.rotation.x = Math.PI / 2; glow.visible = false;
  kit.body.add(glow);
  return {
    group, size: s, bays, cardTab,
    ring(k, grown = 1) {
      glow.visible = k !== null && grown > 0.01;
      if (k !== null) { glow.position.set(bayX(s, k), floorY + 0.003, -deep / 2 - SEAT.back); glow.scale.setScalar(0.6 + 0.4 * grown); }
    },
    shade() { for (const spot of kit.spots) if (spot.intensity > 0) spot.shadow.needsUpdate = true; },
  };
}
