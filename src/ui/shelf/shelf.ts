/**
 * The unit shelf (a video game; the owner's design of 2026-11-28, bottom-left, about 15 % of the view's height): the
 * player's units as desk models on a wooden shelf held in front of the camera, as the stopwatch is (its own scene and
 * narrow camera drawn into a picture of its own, shown on a flat card in the view's overlay). It replaces the asset
 * tray (src/ui/assets.ts): the same `rebuild` and `update` from the panels' model (src/game/hudModel.ts).
 *
 * - **Picking:** a press on a unit's stand or its number key (1–6). The picked aircraft lifts off its stand and holds
 *   above it, banking and bobbing; the picked gun raises its barrel.
 * - **Away** (its strike on the way, its aircraft still in the world, or bought and on its way): the stand empty, its
 *   ring filling white. **Reloading** (back, the rules' rearm): the model on its stand,
 *   its ring filling amber, its stores coming back one by one. **Rounds:** the pips on the stand's front, lit for each
 *   left. **Damaged:** smoke from the model. **Lost:** the stand dark, a black band across it, no model.
 *
 * No sentence anywhere (docs/HOUSE-RULES.md 0b). Drawing only: the rules decide.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, texture, toneMapping } from 'three/tsl';
import type { AssetSpec } from '../../rules/battle';
import type { AssetView } from '../../game/hudModel';
import { deskModel } from '../table/deskModel';
import { isHudAway } from '../feedback';
import type { StarView } from '../../game/starView';
import { drawPicture, isGunOf, modelOf, painted, partsOf, SEAT, setRing, SHELF, SHELF_W, shelfScene, standX, type Stand } from './shelfScene';
import { moneyEnd, starsEnd } from './shelfEnds';
import type { StoreItem, StoreView } from './shelfStore';
import { storeUi } from './storeUi';

/** Where the shelf stands on the screen: its height as a share of the view's, its width over its height, its margins
 * from the left and bottom edges, px. */
const PLACE = { share: 0.15, aspect: (SHELF_W + 0.09) / 0.4267, left: 6, bottom: 2, depth: 1 } as const;
/** The picked aircraft's hold over its stand: how high, m; its bank, rad; its bob, m and per second. */
const HOLD = { up: 0.08, bank: -0.26, bob: 0.006, rate: 1.3 } as const;

/** The shelf as loaded on a renderer: its scene, camera, picture, card and stands (loadShelf). */
export type ShelfModel = Awaited<ReturnType<typeof loadShelf>>;

/** The shelf on `renderer`: its scene and stands, its own camera, its picture and the card that shows it. */
export async function loadShelf(renderer: THREE.WebGPURenderer) {
  const { scene, stands, money, stars, shelf, standsFile } = await shelfScene(renderer);
  const ends = { money: moneyEnd(money, shelf), stars: starsEnd(stars, shelf) };
  const camera = new THREE.PerspectiveCamera(9.6, PLACE.aspect, 0.1, 20);
  camera.position.set(0, 1.45, 2.14); camera.lookAt(0, 0.075, 0); camera.updateMatrixWorld();
  const picture = new THREE.RenderTarget(64, 64, { samples: 4, type: THREE.HalfFloatType, depthBuffer: true });
  const plane = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0);
  const uvs = plane.getAttribute('uv') as THREE.BufferAttribute;
  // (A WebGPU target's rows run from its top: the card reads it upside down unless its v is turned over.)
  for (let k = 0; k < uvs.count; k++) uvs.setY(k, 1 - uvs.getY(k));
  // (Tone-mapped on the card: a render into a target is linear, and the shelf wants the room's filmic warmth.)
  const cardMat = new THREE.MeshBasicNodeMaterial({ transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false });
  const shot = texture(picture.texture);
  cardMat.colorNode = toneMapping(THREE.ACESFilmicToneMapping, float(1), shot.rgb);
  cardMat.opacityNode = shot.a;
  const card = new THREE.Mesh(plane, cardMat);
  card.renderOrder = 9;
  // (In front of the overlay's camera until it is placed: the view's warm-up draws it there, so it must not be culled.)
  card.position.set(-0.15, -0.15, -1); card.scale.setScalar(0.3);
  const group = new THREE.Group(); group.add(card);
  const model = { scene, stands, ends, files: { shelf, standsFile, env: scene.environment! }, camera, picture, card, group, renderer };
  // Its pipelines built here, behind the table, not on the battle's first frame.
  await renderer.compileAsync(scene, camera).catch(() => undefined);
  drawShelf(model);
  return model;
}

/** The unit shelf's model on each renderer, made once a page. */
const SHELVES = new WeakMap<object, Promise<ShelfModel>>();
/** The unit shelf's model on `renderer`, made once a page: loaded behind the table with the world (src/render/look/
 * lookWorld.ts), so its pipelines are built there, not in the dive (its 92 materials and their shadows compiled after the
 * Start press: the battle's start gate's 60 to 150 ms frames, Rendering measured, 2026-11-29). */
export function sharedShelf(renderer: THREE.WebGPURenderer): Promise<ShelfModel> {
  let m = SHELVES.get(renderer);
  if (!m) { m = loadShelf(renderer); SHELVES.set(renderer, m); m.catch(() => SHELVES.delete(renderer)); }
  return m;
}

/** The desk models of `assets` (the game's roster) dressed on the shelf once each, drawn (their shadows too) and taken
 * off again, behind the table: their materials built there, not in the dive (a battle's starting fleet compiled after
 * the Start press, its models' 30 materials and their shadows, Rendering measured, 2026-11-29). Later clones of the same
 * models reuse what was built. */
export async function warmStands(m: ShelfModel, assets: readonly AssetSpec[]): Promise<void> {
  const ids = [...new Map(assets.flatMap(a => { const id = modelOf(a); return id ? [[`${id} ${isGunOf(a)}`, { id, isGun: isGunOf(a) }] as const] : []; })).values()];
  const models = (await Promise.all(ids.map(({ id, isGun }) => deskModel(id, SHELF.pitch * (isGun ? 0.95 : SHELF.unit)).catch(() => null)))).filter((g): g is THREE.Group => !!g);
  models.forEach((g, k) => { g.position.set(standX(k % 6), 0, 0); m.scene.add(g); });
  // (Everything shown for the warm draw, as the world's warm-up does (warmUp.ts): a stand's air and gun parts, its
  // ring and pips, hidden until a unit stands there, were built only in the dive. Put back after.)
  const hidden: THREE.Object3D[] = [];
  m.scene.traverse(o => { if (!(o as THREE.Light).isLight && !o.visible) { o.visible = true; hidden.push(o); } });
  // (Its picture at the size the battle gives it (unitShelf's place): a picture sized again in the battle drew the
  // shelf's every material into a new target, each built once more after the Start press.)
  const dpr = devicePixelRatio || 1, h = Math.round(PLACE.share * innerHeight), w = Math.round(h * PLACE.aspect);
  m.picture.setSize(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)));
  try {
    await m.renderer.compileAsync(m.scene, m.camera).catch(() => undefined);
    drawShelf(m);
  } finally {
    for (const o of hidden) o.visible = false;
    for (const g of models) m.scene.remove(g);
  }
  drawShelf(m);
}

/** The shelf drawn into its picture by its own camera. */
const drawShelf = (m: ShelfModel): void => drawPicture(m.renderer, m.picture, m.scene, m.camera);

/** A soft smoke trail (hidden until its unit is damaged). */
function smokeOf(): THREE.Group {
  const tex = painted(64, 64, g => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(110,106,98,.95)'); gr.addColorStop(1, 'rgba(110,106,98,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
  const g = new THREE.Group();
  for (let j = 0; j < 8; j++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.85 - j * 0.08 })); s.position.set(-0.016 * j, 0.024 * j, -0.01 * j); s.scale.setScalar(0.032 + j * 0.013); g.add(s); }
  g.visible = false;
  return g;
}

/** What one stand shows: its unit's model (loaded), its stores (shown back one by one), its smoke. */
interface Slot { id: string; unit: THREE.Group | null; stores: THREE.Object3D[]; smoke: THREE.Group; isGun: boolean; ringKey: string; firstIn: number; isBuilt: boolean }

/** The shelf `model` in `host`: `pick(k)` called with the asset's index when its stand or key is pressed; an empty
 * stand opens the store of `shop` (src/ui/shelf/storeUi.ts), `buy(id)` called for an item bought. Returns how to place
 * it in a view's overlay, follow the fleet, show each frame's panels, and free it. */
export function unitShelf(model: ShelfModel, host: HTMLElement, first: readonly AssetSpec[], pick: (k: number) => void, shop: { items: readonly StoreItem[]; buy: (id: string) => void; onOpen?: (isOpen: boolean) => void }, signal: AbortSignal) {
  host.className = 'shelf';
  // (The shelf's width over its height, for what stands beside it: the stores' cap, src/ui/tray.css.)
  document.documentElement.style.setProperty('--shelf-aspect', PLACE.aspect.toFixed(3));
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2';
  const { stands, card, camera: own, picture } = model;
  let camera: THREE.PerspectiveCamera | null = null, assets = first, isStale = true, placedW = 0, placedH = 0, away = isHudAway() ? 1 : 0;
  const rect = { left: 0, top: 0, w: 0, h: 0 };
  const slots: Slot[] = stands.map(() => ({ id: '', unit: null, stores: [], smoke: smokeOf(), isGun: false, ringKey: '', firstIn: 0, isBuilt: false }));
  slots.forEach((s, k) => { s.smoke.position.set(standX(k) - 0.02, SEAT.air + 0.06, -0.12); model.scene.add(s.smoke); });
  // The presses: a block over the shelf (none reaches the map), a button over each stand; the number keys.
  const block = host.appendChild(document.createElement('div'));
  block.style.cssText = 'position:absolute;pointer-events:auto';
  block.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
  const buttons = stands.map((_, k) => {
    const b = host.appendChild(Object.assign(document.createElement('button'), { tabIndex: -1 }));
    b.style.cssText = 'position:absolute;pointer-events:auto;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none';
    b.dataset.stand = String(k);
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (k < assets.length) pick(k); else store.toggle(); });
    return b;
  });
  // The store, from an empty stand (or R while one is empty).
  const store = storeUi(model.renderer, model.files, shop.items, shop.buy, host, signal, shop.onOpen);
  model.group.add(store.card);
  addEventListener('keydown', e => { if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && assets.length < stands.length) store.toggle(); }, { signal });
  addEventListener('keydown', e => { const k = Number(e.key) - 1; if (k >= 0 && k < Math.min(assets.length, stands.length)) pick(k); }, { signal });
  const v = new THREE.Vector3();
  /** The shelf placed: its picture sized to its box in the screen's pixels, its card at the bottom left, the presses. */
  const place = () => {
    if (!camera) return;
    const dpr = devicePixelRatio || 1, h = Math.round(PLACE.share * innerHeight), w = Math.round(h * PLACE.aspect);
    Object.assign(rect, { left: PLACE.left, top: innerHeight - PLACE.bottom - h, w, h });
    const pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
    if (picture.width !== pw || picture.height !== ph) { picture.setSize(pw, ph); isStale = true; }
    Object.assign(block.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${w}px`, height: `${h}px` });
    stands.forEach((_, k) => {
      v.set(standX(k), SEAT.air, -0.02).project(own);
      const x = rect.left + ((v.x + 1) / 2) * w, y = rect.top + ((1 - v.y) / 2) * h, side = (SHELF.pitch / SHELF_W) * w;
      Object.assign(buttons[k]!.style, { left: `${x - side / 2}px`, top: `${rect.top}px`, width: `${side}px`, height: `${h}px` });
      void y;
    });
  };
  /** The card where the shelf stands now, `drop` px below its place (as the HUD comes and goes), in the overlay
   * camera's frame (its origin, looking down −Z), through the camera's own aspect. */
  const placeCard = (drop: number) => put(card, rect.left, rect.top + drop, rect.w, rect.h);
  /** Card `c` over the screen's box (`left`, `top`, `w`, `h`), px, in the overlay camera's frame (its origin, looking
   * down -Z), through the camera's own aspect. */
  function put(c: THREE.Object3D, left: number, top: number, w: number, h: number): void {
    if (!camera) return;
    const viewH = 2 * PLACE.depth * Math.tan((camera.fov * Math.PI) / 360), ky = viewH / Math.max(1, innerHeight), kx = (viewH * camera.aspect) / Math.max(1, innerWidth);
    c.position.set((left - innerWidth / 2) * kx, (innerHeight / 2 - top - h) * ky, -PLACE.depth);
    c.scale.set(w * kx, h * ky, 1);
  }
  /** The stands made to follow `list`: each asset on its stand in order, its desk model loaded once. */
  const rebuild = (list: readonly AssetSpec[]) => {
    assets = list;
    slots.forEach((s, k) => {
      const a = list[k];
      if (s.id === (a?.id ?? '')) return;
      if (s.unit) { model.scene.remove(s.unit); s.unit = null; }
      Object.assign(s, { id: a?.id ?? '', stores: [], ringKey: '', firstIn: 0, isBuilt: false });
      const id = a ? modelOf(a) : undefined;
      if (!a) return;
      // (Its tag: the callsign the marks write, an aircraft's whole name, a battery's first word; its key number.)
      void stands[k]!.label(a.pass ? a.name : a.name.split(' ')[0]!, k + 1).then(() => { isStale = true; });
      if (!id) return;
      s.isGun = isGunOf(a);
      void deskModel(id, SHELF.pitch * (s.isGun ? 0.95 : SHELF.unit)).then(g => {
        if (!g || s.id !== a.id || signal.aborted) return;
        s.unit = g; g.traverse(o => { if (/^(mk20|mk82|m117|agm|tow_|shell_)/.test(o.name)) s.stores.push(o); });
        // (Shown once its pipelines are built, in the background: never a frame's stall for a new model.)
        g.visible = false; model.scene.add(g);
        void model.renderer.compileAsync(model.scene, own).catch(() => undefined).then(() => { s.isBuilt = true; isStale = true; });
      });
    });
    isStale = true;
  };
  rebuild(first);
  let shown = '';
  return {
    /** Places the shelf in a view's overlay (its camera; the card in its scene). */
    attach(overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera }) { camera = overlay.camera; if (!model.group.parent) overlay.scene.add(model.group); placedW = 0; },
    rebuild,
    /** Each stand's look for this frame, and the money's and the stars' ends, from the panels' model: no words. */
    update(views: readonly AssetView[], purse: { money: number; stars: readonly StarView[]; shop: readonly StoreView[] }) {
      const now = performance.now() / 1000;
      let key = '', isMoving = model.ends.money.show(purse.money, now);
      isMoving = model.ends.stars.show(purse.stars, now) || isMoving;
      slots.forEach((s, k) => { isMoving = show(s, stands[k]!, k, views[k], now) || isMoving; key += `${s.ringKey}|`; });
      // Away while the HUD is away (the dive not landed): the shelf below the screen's edge, rising as it lands.
      const was = away;
      away = Math.min(1, Math.max(0, away + (isHudAway() ? 0.05 : -0.05)));
      if (camera && (innerWidth !== placedW || innerHeight !== placedH || away !== was)) { placedW = innerWidth; placedH = innerHeight; place(); placeCard(away * away * (rect.h + PLACE.bottom + 4)); }
      if (isStale || isMoving || key !== shown) { shown = key; isStale = false; drawShelf(model); }
      if (camera) store.update(purse.shop, assets.length < stands.length, { ...rect, drop: away * away * (rect.h + PLACE.bottom + 4), put });
    },
    /** Takes it out of the overlay and empties the host (the model stays for the page's next battle). */
    dispose() { store.dispose(); model.group.removeFromParent(); host.replaceChildren(); slots.forEach(s => { if (s.unit) model.scene.remove(s.unit); s.smoke.removeFromParent(); }); },
  };

  /** Stand `st` (slot `s`, index `k`) for asset view `a` at time `now`; whether it moves (the picked bob). */
  function show(s: Slot, st: Stand, k: number, a: AssetView | undefined, now: number): boolean {
    const unit = s.unit, state = a?.state.kind ?? 'idle', p = partsOf(st, s.isGun);
    // An empty bay: its recess only (room to buy); a stand, the aircraft's or the gun's, for a unit that exists.
    st.air.group.visible = !!a && !s.isGun; st.gun.group.visible = !!a && s.isGun; st.socket.visible = !a; st.tag.visible = !!a;
    let ring = 0, kind: 'away' | 'reload' = 'away', onStand = !!a && state !== 'down' && !(a.state.kind === 'ready' && a.state.isAway), storesShown = 1;
    if (a?.state.kind === 'inbound') { s.firstIn = Math.max(s.firstIn, a.state.inS); ring = 1 - a.state.inS / Math.max(1e-6, s.firstIn); onStand = false; } else s.firstIn = 0;
    // (Away exactly while its aircraft is in the world; on its stand only for the real rearm: the rules' own phases.)
    if (a?.state.kind === 'rearming') {
      if (a.state.phase === 'returning') { ring = a.state.done; onStand = false; } else { kind = 'reload'; ring = a.state.done; storesShown = ring; }
    }
    if (a?.state.kind === 'arriving') { ring = a.state.done; onStand = false; }
    const ringKey = `${Math.round(ring * 64)}${kind}${state}${a?.isPicked ? 'p' : ''}${a?.weapon.rounds ?? 0}${onStand ? 's' : ''}${a ? '' : 'x'}`;
    if (ringKey !== s.ringKey) {
      setRing(p, ring, kind);
      const lost = state === 'down';
      p.band.visible = lost; if (p.rod) p.rod.visible = !lost;
      p.wood.forEach(w => w.color.copy(w.userData.base as THREE.Color).multiplyScalar(lost ? 0.13 : 1));
      const rounds = a?.weapon.rounds ?? 0, most = Math.max(rounds, a?.weapon.spec.rounds ?? rounds);
      p.pips.forEach((q, j) => { q.visible = !lost && j < Math.min(6, most); const m = q.material as THREE.MeshStandardMaterial; m.emissive.set(j < rounds ? 0xffc870 : 0x000000); m.emissiveIntensity = j < rounds ? 1.6 : 0; });
      // (A gun's rack: its shells back one by one as it reloads, none once it is lost.)
      const shells = Math.ceil(storesShown * p.shells.length);
      p.shells.forEach((q, j) => { q.visible = !lost && j < shells; });
      s.ringKey = ringKey;
    }
    if (unit) {
      unit.visible = onStand && s.isBuilt;
      const n = Math.ceil(storesShown * s.stores.length);
      s.stores.forEach((o, j) => { o.visible = j < n; });
      const picked = !!a?.isPicked && state === 'ready', bob = picked && !s.isGun ? Math.sin(now * HOLD.rate * Math.PI * 2) * HOLD.bob : 0;
      unit.position.set(standX(k), (s.isGun ? SEAT.gun : SEAT.air) + (picked && !s.isGun ? HOLD.up + bob : 0), -0.02);
      unit.rotation.set(0.08, -0.45, picked && !s.isGun ? HOLD.bank : 0.12);
      if (s.isGun) { const g = unit.getObjectByName('gun'); if (g) g.rotation.x = picked ? -0.4 : 0; }
      s.smoke.visible = onStand && !!a?.hp && a.hp.now < a.hp.max;
      return picked && !s.isGun;
    }
    return false;
  }
}
