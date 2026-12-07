/**
 * The sand table's model (a video game's chapter screen): the chapter's
 * real ground as a painted relief model on its table, with its flags, plates, start key and depot. One group, set on
 * its table's frame in the map room (room.ts, which holds the frames, the lamps and the room itself).
 *
 * - The missions: pennant flags stuck in the model where each comes in (blue once open, cerise the one picked, in a
 *   ring of light; grey with a padlock while locked), its number, name and stars on the pennant. The picked one's
 *   enemy roads to the position are red yarn with small tanks creeping along them; the position a blue block.
 * - The chapter card at the shelf's left end (chapterCard.ts): the chapter's name, its stars in one row with the gate
 *   to the next chapter, the money in the prices' face and ink.
 * - A plate at the right: the mission picked, its three stars said (lamp, pictogram, name, target).
 * - The start key: a large square push-button at the right front, ringed in cerise, the mission's number on a tag.
 * - The upgrade tree (treeStand.ts): an owned unit's tree of brass stems and glass lenses grown up out of its model on
 *   the shelf (`treeUp`), dropped back into it.
 * - The depot: a felt shelf along the near edge, a desk model of each unit type turning on its stand (the chapter's
 *   start, then its shop's), its tag in front
 *   (its price in dark ink; red and the model dimmed when too dear; a green tick and the walnut stand's ring inlay gold once bought).
 *
 * Everything shown comes from the chapter's model (src/game/outerModel.ts) and its missions' files; `show` draws a new
 * model over the same things. Pure picture: the screen (tableScreen.ts) owns the camera, the controls and the time.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { ChapterModel, OfferTile } from '../../game/outerModel';
import { deskModel } from './deskModel';
import type { Balance } from '../../rules/spec';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import { roadGraph } from '../../rules/roadGraph';
import type { Road } from '../../area/area';
import { box, face, TYPEFACE, INK, legend, paint, pushButton } from './tableArt';
import { EXAGGERATION, makeRelief, waitNextFrame, type Relief } from './relief';
import { buildTreeStand, type TreeStand } from './treeStand';
import { lockedView, stepsOf, type Pickable } from './treeLook';
import { movingOf } from '../shelf/unitParts';
import { FLY } from '../shelf/shelfMotion';
import type { TreeView } from '../../rules/trees';
import { BLINK_HZ, START_LAMP_DARK, START_LAMP_LIT, START_KEY, type StartLamp } from './startKey';
import { balancesOf, GRAPHS, placesOf } from './chapterPlaces';
import { drawMission, standingPlate } from './tablePlates';
import { CHAPTER_CARD, drawChapterCard } from './chapterCard';
import { drawPennant, plantFlags, type Flag } from './tableFlags';
import { layYarn } from './tableYarn';
import { depotStand, dim, drawOfferTag, hold, offerLook, RING, SHELF, standsOf, TAG, type Shelved } from './tableShelf';

/** The names the table's other files and checks take from here (startKey.ts, chapterPlaces.ts). */
export type { StartLamp } from './startKey';
export { chapterPlaces } from './chapterPlaces';

/** The table top's height and size; the relief's width and its middle's place on the table (z, toward the viewer). All m. */
export const TABLE = { top: 0.9, w: 3.7, d: 2.3, relief: 2.7, reliefZ: -0.42 } as const;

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
  /** The tree's state, this table's own: the stand whose tree is up (null: none) and the lens picked on it. */
  treeState(): { at: string | null; picked: Pickable | null };
  /** Shelf stand `offer`'s tile (its offer, or its unit's own stand: shelfUnits.ts); null: no such stand. */
  standOf(offer: string): OfferTile | null;
  /** The stand whose tree is up and its turning group (its model), for the focus's frame; null with no tree up. */
  treeStand(): THREE.Object3D | null;
  /** The mission plate's place, for the camera. */
  plates: { mission: THREE.Object3D };
  /** Draws model `m` with mission `picked` picked (null: none), at time `t`, s. */
  show(m: ChapterModel, picked: string | null, t: number): void;
  /** Moves what moves at time `t`, s. */
  update(t: number): void;
  /** Sets the relief's heights to `exaggeration` times the real (EXAGGERATION as built; 1 at the end of the dive, the battle's),
   * the flags, the yarn and the marks faded out below `fade` (0 to 1). */
  flatten(exaggeration: number, fade: number): void;
  /** The world place of a point of the relief's frame. */
  world(v: THREE.Vector3): THREE.Vector3;
  /** The start key's lamp (its ring): dark while the picked mission's world is built, lit once it is ready, blinking
   * while a press is kept for it, the faster the nearer the world is to ready (`ready`, 0 to 1). */
  lamp(state: StartLamp, ready?: number): void;
  /** Rises what stands on the table round the model in, `u` from 0 (none) to 1 (all, as built): a chapter unlocked. */
  dressed(u: number): void;
}

/** The sand table of chapter `c` (its missions in `missions`, the table `balance` they are laid over) drawn first with
 * model `m`. */
export async function buildTable(c: Chapter, missions: Readonly<Record<string, Mission>>, balance: Balance, m: ChapterModel): Promise<TableScene> {
  // (Everything the table shows goes into one group: `scene` below is that group.)
  const scene = new THREE.Group();
  const balances = balancesOf(c, missions, balance), places = placesOf(balances);
  const relief = await makeRelief(c.area, places, TABLE.relief, 0x5a5548), table = new THREE.Group();
  table.position.set(0, TABLE.top + 0.03, TABLE.reliefZ);
  const plinth = box(TABLE.relief + 0.08, 0.03, relief.d + 0.08, 0x1d1c19, { r: 0.006 });
  plinth.position.set(0, TABLE.top + 0.015, TABLE.reliefZ);
  table.add(relief.mesh);
  scene.add(plinth, table);
  // (The area's road graph and each mission's routes made once a page and kept: made in one piece, about 0.4 s, they
  // hold the page's frames while the table is built again behind the result.)
  const graph = GRAPHS.get(c.area) ?? GRAPHS.set(c.area, roadGraph(relief.roads as unknown as Road[])).get(c.area)!;

  // The flags, and each mission's roads and opening camera.
  const flags = plantFlags(m, balances, relief, graph, table, missions);
  await waitNextFrame();
  // The picked mission's ring, the position held, the yarn and the tanks (moved to the picked mission by `show`).
  const { ring, fort, homeRing, yarn, tanks } = await layYarn(table);

  await waitNextFrame();
  // The plates and the start key.
  const missionArt = paint(1024, 826, p => drawMission(p, undefined));
  const missionPlate = standingPlate(0.62, 0.5, missionArt.texture);
  missionPlate.position.set(1.62, TABLE.top, -0.22); missionPlate.rotation.set(-0.18, -0.55, 0, 'YXZ');
  const keyTag = paint(128, 128, p => p.rect(6, 6, 116, 116, '#e6dcc0', 12));
  const go = pushButton(START_KEY.size, legend('play', INK.light), 0x45484e), goRing = new THREE.Mesh(new THREE.TorusGeometry(START_KEY.size * 0.92, 0.006, 6, 48), new THREE.MeshBasicMaterial({ color: START_LAMP_DARK.clone(), toneMapped: false }));
  go.position.set(START_KEY.x, TABLE.top, START_KEY.z); go.rotation.y = -0.35;
  goRing.rotation.x = Math.PI / 2; goRing.position.set(START_KEY.x, TABLE.top + 0.005, START_KEY.z);
  const tagFace = face(0.09, 0.09, keyTag.texture);
  tagFace.rotation.set(-Math.PI / 2, 0, -0.35); tagFace.position.set(START_KEY.x - 0.17, TABLE.top + 0.004, START_KEY.z + 0.16);
  const goHit = new THREE.Object3D(); goHit.position.set(START_KEY.x, TABLE.top + 0.06, START_KEY.z);
  scene.add(missionPlate, go, goRing, tagFace, goHit);
  /** What stands on the table round the model (risen in by `dressed` when its chapter is unlocked), in the order it rises. */
  const dressing: THREE.Object3D[] = [missionPlate, go, tagFace];

  await waitNextFrame();
  // The depot's shelf, the chapter card at its left end.
  const felt = box(SHELF.x1 - SHELF.cardX + 0.2 + CHAPTER_CARD.wM / 2, 0.024, 0.52, 0x1e2a20, { rough: 1, r: 0.006 });
  felt.position.set((SHELF.cardX - CHAPTER_CARD.wM / 2 + SHELF.x1) / 2, TABLE.top + 0.012, SHELF.z);
  const chapterArt = paint(CHAPTER_CARD.w, CHAPTER_CARD.h, p => drawChapterCard(p, m));
  const chapterCard = box(CHAPTER_CARD.wM + 0.008, CHAPTER_CARD.hM + 0.008, TAG.depth, TAG.paper, { rough: TAG.rough, r: TAG.r }), chapterFace = face(CHAPTER_CARD.wM, CHAPTER_CARD.hM, chapterArt.texture);
  chapterFace.position.z = TAG.depth / 2 + 0.0005; chapterCard.add(chapterFace);
  // (A price tag's card, lean and shadow: its foot on the tags' foot line, the rest of it leaning back from there.)
  const tagFoot = { y: TABLE.top + 0.024 + TAG.lift - (TAG.h / 2) * Math.cos(TAG.tilt), z: SHELF.z + TAG.z + (TAG.h / 2) * Math.sin(TAG.tilt) };
  chapterCard.position.set(SHELF.cardX, tagFoot.y + (CHAPTER_CARD.hM / 2) * Math.cos(TAG.tilt), tagFoot.z - (CHAPTER_CARD.hM / 2) * Math.sin(TAG.tilt));
  chapterCard.rotation.x = -TAG.tilt;
  scene.add(felt, chapterCard);
  dressing.push(felt, chapterCard);
  // (One stand per unit type (shelfUnits.ts), not per offer.)
  const stands = standsOf(m), shelf = new Map<string, Shelved>(), n = stands.length, gap = Math.min(0.36, (SHELF.x1 - SHELF.x0) / Math.max(1, n - 1)), from = (SHELF.x0 + SHELF.x1) / 2 - (gap * (n - 1)) / 2;
  for (let k = 0; k < n; k++) {
    if (k) await waitNextFrame();
    const o = stands[k]!, x = from + k * gap, y = TABLE.top + 0.024, look = offerLook(o), isGun = !!look.model?.startsWith('m1');
    const { stand: base, ring, seat } = await depotStand(isGun);
    base.position.set(x, y, SHELF.z - 0.06);
    const length = look.model === 'b52' ? Math.min(0.34, gap * 0.98) : isGun ? 0.17 : Math.min(0.27, gap * 0.82);
    const unit = look.model ? await deskModel(look.model, length).catch(() => null) : null, spin = new THREE.Group();
    spin.position.set(x, y, SHELF.z - 0.06);
    if (unit) { unit.position.y = seat; unit.rotation.order = 'YXZ'; unit.rotation.x = isGun ? 0 : 0.12; spin.add(unit); }
    const tag = paint(580, 200, p => drawOfferTag(p, o, k)), card = box(Math.min(0.26, gap * 0.9), TAG.h, TAG.depth, TAG.paper, { rough: TAG.rough, r: TAG.r }), art = face(Math.min(0.252, gap * 0.87), TAG.h - 0.007, tag.texture);
    art.position.z = 0.0045; card.add(art);
    card.position.set(x, y + TAG.lift, SHELF.z + TAG.z); card.rotation.x = -TAG.tilt;
    const lampMesh = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.4, 0.6), toneMapped: false }));
    lampMesh.position.set(x + 0.045, y + 0.016, SHELF.z - 0.03);
    const hit = new THREE.Object3D(); hit.position.set(x, y + 0.1, SHELF.z);
    scene.add(base, spin, card, lampMesh, hit);
    dressing.push(base, spin, card, lampMesh);
    shelf.set(o.id, { tile: o, spin, unit, ring, tag, lamp: lampMesh, hit, boughtAt: -1, isGun, seat, parts: unit ? movingOf(unit) : null, hold: 0 });
  }

  await waitNextFrame();
  // The upgrade tree, grown out of a stand's model when its stand is pressed.
  const tree = m.trees.length ? buildTreeStand(stepsOf(m.trees)) : null;
  // (The unit whose tree is up: picked as on the battle shelf (an aircraft lifts off and flies in place, a gun aims,
  // as when it is picked in battle), a warm ring of light round its
  // stand's foot, so it is plain which unit owns the tree.)
  const glow = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.0045, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.6, 0.6), toneMapped: false }));
  glow.rotation.x = Math.PI / 2; glow.visible = false;
  if (tree) scene.add(tree.group, glow);
  let treeAt: string | null = null, treePicked: Pickable | null = null, lastModel = m;
  /** Stand `offer`'s tree in `model`: as the rules give it once the unit is owned, all locked before (lockedView). */
  const treeOf = (offer: string, model: ChapterModel) => {
    const o = standsOf(model).find(q => q.id === offer), v = o ? model.trees.find(q => q.asset === offerLook(o).unit) ?? null : null;
    return v && o && !o.isHad ? lockedView(v) : v;
  };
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
    const o = standsOf(next).find(q => q.id === treeAt);
    tree?.show(v, top, treePicked, o && !o.isHad ? { price: o.price, canPay: o.canBuy } : null);
  };

  let picked: string | null = null, startedAt = 0, lampState: StartLamp = 'dark', lampReady = 0, blinkPhase = 0, lastT = NaN, rise = 1;
  const risen = (k: number) => { const u = Math.min(1, Math.max(0, rise * 1.6 - k * 0.035)); return Math.max(0.001, 1 - (1 - u) ** 3); };
  /** What each painting last showed: painted again only when that changes (show() runs on every opening; each painting
   * is a grain pass and an upload, about 0.1 s in all, held in the way back's first frame). */
  const shown = new Map<string, string>();
  const once = (name: string, what: unknown, paint: () => void) => { const key = JSON.stringify(what); if (shown.get(name) !== key) { shown.set(name, key); paint(); } };
  const tmpLookAt = new THREE.Vector3(), tmpOnRoad = new THREE.Vector3(), tmpAhead = new THREE.Vector3();
  let heldAt = NaN;
  const self: TableScene = {
    group: scene, relief, table, flags, shelf, start: { group: go, hit: goHit }, plates: { mission: missionPlate }, tree,
    treeUp(offer, pickedNode) { treeAt = offer; treePicked = pickedNode; showTree(lastModel); },
    treeOf: offer => treeOf(offer, lastModel),
    treeState: () => ({ at: treeAt, picked: treePicked }),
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
        f.scale = isPicked ? 1.35 : 1;
        f.group.scale.setScalar(f.scale);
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
      once('chapter card', [next.name, next.currency, next.stars, next.slots, next.gate, next.next], () => chapterArt.redraw(p => drawChapterCard(p, next)));
      const pickedTile = next.missions.find(x => x.id === pick);
      once('mission', [pickedTile], () => missionArt.redraw(p => drawMission(p, pickedTile)));
      const tile = next.missions.find(x => x.id === pick);
      once('key', [tile?.n], () => keyTag.redraw(p => { p.rect(6, 6, 116, 116, '#e6dcc0', 12); if (tile) p.text(`${tile.n}`, 64, 68, 86, INK.dark, TYPEFACE.num, 'center'); }));
      go.visible = goRing.visible = !!tile;
      standsOf(next).forEach((o, k) => {
        const s = shelf.get(o.id);
        if (!s) return;
        if (o.isHad && !s.tile.isHad) s.boughtAt = t;
        s.tile = o;
        once(`tag ${o.id}`, [o], () => s.tag.redraw(p => drawOfferTag(p, o, k)));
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
      (goRing.material as THREE.MeshBasicMaterial).color.copy(isOn ? START_LAMP_LIT : START_LAMP_DARK).multiplyScalar(isOn && lampState === 'blink' && lampReady >= BLINK_HZ.near ? BLINK_HZ.brighter : 1);
      goRing.scale.setScalar((lampState === 'lit' ? 1 + 0.04 * Math.sin(t * 3) : 1) * risen(2));
      const f = picked ? flags.get(picked) : undefined;
      tanks.forEach(s => {
        const road = f?.roads[s.k];
        s.tank.visible = !!road;
        if (!road) return;
        const u = (((t - startedAt) / 24 + s.phase) % 0.7 + 0.7) % 0.7;
        road.getPointAt(u, tmpOnRoad); road.getPointAt(Math.min(1, u + 0.01), tmpAhead);
        s.tank.position.copy(tmpOnRoad);
        s.tank.lookAt(tmpLookAt.copy(tmpOnRoad).multiplyScalar(2).sub(tmpAhead).add(table.position));
      });
      tree?.update(t);
      const grown = tree?.grown() ?? 0, up = treeAt ? shelf.get(treeAt) : undefined;
      glow.visible = !!up && grown > 0.01;
      if (up) { glow.position.set(up.spin.position.x, TABLE.top + 0.026, up.spin.position.z); glow.scale.setScalar(0.6 + 0.4 * grown); }
      const heldDt = Number.isNaN(heldAt) ? 0 : Math.min(0.1, Math.max(0, t - heldAt));
      heldAt = t;
      for (const [, s] of shelf) {
        s.spin.rotation.y = 2.4 + s.spin.position.x * 1.6 + t * ((Math.PI * 2) / 14);
        const since = t - s.boughtAt;
        s.spin.position.y = TABLE.top + 0.024 + (s.boughtAt >= 0 && since < 0.5 ? Math.sin((since / 0.5) * Math.PI) * 0.06 : 0);
        hold(s, s === up, t, heldDt);
      }
    },
    flatten(exaggeration, fade) {
      relief.mesh.scale.y = exaggeration / EXAGGERATION;
      const shown = fade > 0.02;
      for (const [, f] of flags) { f.group.visible = shown; f.group.scale.setScalar(f.scale * Math.max(0.02, fade)); }
      yarn.visible = ring.visible = homeRing.visible = fort.visible = shown && !!picked;
      for (const s of tanks) s.tank.scale.setScalar(Math.max(0.02, fade));
    },
    dressed(u) {
      rise = Math.min(1, Math.max(0, u));
      dressing.forEach((o, k) => o.scale.setScalar(risen(k)));
      let k = 3;
      for (const [, f] of flags) f.group.scale.setScalar(f.scale * risen(k++));
    },
    world: v => table.localToWorld(v.clone()),
    lamp: (state, ready = 0) => { if (state === 'blink' && lampState !== 'blink') blinkPhase = 0; lampState = state; lampReady = Math.min(1, Math.max(0, ready)); },
  };
  self.show(m, null, 0);
  return self;
}
