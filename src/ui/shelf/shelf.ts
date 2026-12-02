/**
 * The unit shelf (a video game; the owner's design of 2026-11-28, bottom-left, about 15 % of the view's height): the
 * player's units as desk models on a wooden shelf held in front of the camera, as the stopwatch is (its own scene and
 * narrow camera drawn into a picture of its own, shown on a flat card in the view's overlay). It replaces the asset
 * tray (src/ui/assets.ts): the same `rebuild` and `update` from the panels' model (src/game/hudModel.ts).
 *
 * - **Picking:** a press on a unit's stand or its number key (1–6). The picked aircraft lifts off its stand and flies
 *   above it, swaying, its propellers turning or its engines glowing; the picked gun traverses and raises its barrel,
 *   and kicks back with a puff each time it fires (src/ui/shelf/shelfMotion.ts).
 * - **Sent and back:** an aircraft sent off climbs, banks and dives off the screen's bottom edge trailing; coming back
 *   it flies in from below, flares and settles onto its rod.
 * - **Away** (its strike on the way, its aircraft still in the world, or bought and on its way): the stand empty, its
 *   ring filling white. **Reloading** (back, the rules' rearm): the model on its stand,
 *   its ring filling amber, sitting low and dim, its stores popping back one by one; at full its stand flashes brass and
 *   the model lifts a hair. **Rounds:** the pips on the stand's front, lit for each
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
import { damageOf, preloadScorch, scorched, type ShelfPaint } from './scorch';
import { AIM, decay, dustOf, ease, FIRE, flashOf, FLIGHT, FLY, flightPose, holdPose, kickOf, pose, RELOAD, type Pose } from './shelfMotion';
import { storesShown, type RearmView } from '../../rules/rearm';
import type { StoreItem, StoreView } from './shelfStore';
import { storeUi } from './storeUi';
import { warmUp } from '../../render/look/warmUp';

/** Where the shelf stands on the screen: its height as a share of the view's, its width over its height, its margins
 * from the left and bottom edges, px. */
const PLACE = { share: 0.15, aspect: (SHELF_W + 0.09) / 0.4267, left: 6, bottom: 2, depth: 1 } as const;

/** The shelf as loaded on a renderer: its scene, camera, picture, card and stands (loadShelf). */
export type ShelfModel = Awaited<ReturnType<typeof loadShelf>>;

/** A desk model dressed in its shelf paint (scorched), its textures and pipelines built: one of each kind the shelf may
 * be given in a battle, made behind the table. */
interface ReadyModel { g: THREE.Group; paint: ShelfPaint }

/** Each kind of `kinds` (the game's assets) as a desk model in its paint, keyed by model id: added to `scene` (at the
 * stands, all shown) for the shelf's warm-up to draw. */
async function readyModels(kinds: readonly AssetSpec[], renderer: THREE.WebGPURenderer, scene: THREE.Scene): Promise<Map<string, ReadyModel>> {
  const ready = new Map<string, ReadyModel>();
  for (const a of kinds) {
    const id = modelOf(a);
    if (!id || ready.has(id)) continue;
    const g = await deskModel(id, SHELF.pitch * (isGunOf(a) ? 0.95 : SHELF.unit));
    if (!g) continue;
    ready.set(id, { g, paint: await scorched(g, id, renderer) });
    g.position.set(standX(ready.size % SHELF.stands), isGunOf(a) ? SEAT.gun : SEAT.air, -0.02);
    scene.add(g);
  }
  return ready;
}

/** How far the shelf's place may change its size, as a share either way, before its picture is made again. */
const PICTURE_KEEP = 0.4;

/** Whether `picture` must be made again for a place of `w` × `h` px: only past PICTURE_KEEP of its size either way. */
export function isResized(picture: { width: number; height: number }, w: number, h: number): boolean {
  const f = h / Math.max(1, picture.height);
  return f > 1 + PICTURE_KEEP || f < 1 / (1 + PICTURE_KEEP) || Math.abs(w / Math.max(1, picture.width) - f) > 0.05;
}

/** The shelf's picture's size in the screen's pixels now, as the battle places it (unitShelf's place). */
function pictureSize(): { w: number; h: number } {
  const dpr = devicePixelRatio || 1, h = Math.round(PLACE.share * innerHeight), w = Math.round(h * PLACE.aspect);
  return { w: Math.max(1, Math.round(w * dpr)), h: Math.max(1, Math.round(h * dpr)) };
}

/** The shelf on `renderer`: its scene and stands, its own camera, its picture and the card that shows it; `kinds`, the
 * game's assets, each made ready for a stand behind the table (readyModels). */
export async function loadShelf(renderer: THREE.WebGPURenderer, kinds: readonly AssetSpec[] = []) {
  const { scene, stands, money, stars, shelf, standsFile } = await shelfScene(renderer);
  // (The aircraft's damage masks read and sent now, behind the table: never at the battle's start.)
  await preloadScorch(renderer);
  // (Every kind a stand may be given in a battle, bought or arriving, made ready now: a new desk model's textures and
  // pipelines made in a battle, as a stand took it, held the busy minute's frames 45 and 61 ms.)
  const ready = await readyModels(kinds, renderer, scene);
  const ends = { money: moneyEnd(money, shelf), stars: starsEnd(stars, shelf) };
  const camera = new THREE.PerspectiveCamera(9.6, PLACE.aspect, 0.1, 20);
  camera.position.set(0, 1.45, 2.14); camera.lookAt(0, 0.075, 0); camera.updateMatrixWorld();
  // (Its picture at the size the battle gives it (unitShelf's place, pictureSize): a picture sized again in the battle drew
  // the shelf's every material into a new target, each built once more in the dive, Rendering measured, 2026-12-02.)
  const size = pictureSize();
  const picture = new THREE.RenderTarget(size.w, size.h, { samples: 4, type: THREE.HalfFloatType, depthBuffer: true });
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
  const model = { scene, stands, ends, files: { shelf, standsFile, env: scene.environment! }, camera, picture, card, group, renderer, ready };
  // Its pipelines built here, behind the table, not on the battle's first frame: the puffs' and the engines' glow's
  // with them, one of each shown for the build (every later one the same material: the same pipeline).
  // (A gun's shot's flash and its dust ring too: their own materials.)
  const warm: (THREE.Sprite | THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>)[] = [puffOf(), glowOf(), flashCoreOf(), dustRingOf()];
  for (const w of warm) { w.position.set(standX(0), SEAT.air + 0.05, 0); w.scale.setScalar(0.02); scene.add(w); }
  await renderer.compileAsync(scene, camera).catch(() => undefined);
  // (Drawn as the battle draws it, into its picture, all shown: the ready models, the stands' tags and their print.)
  await warmUp(scene, async () => { drawShelf(model); });
  for (const w of warm) { w.removeFromParent(); w.material.dispose(); }
  for (const r of ready.values()) { r.g.removeFromParent(); r.g.position.set(0, 0, 0); }
  drawShelf(model);
  return model;
}

/** The unit shelf's model on each renderer, made once a page. */
const SHELVES = new WeakMap<object, Promise<ShelfModel>>();
/** The unit shelf's model on `renderer` with `kinds` made ready (loadShelf), made once a page: loaded behind the table
 * with the world (src/render/look/lookWorld.ts), so its pipelines are built there, not in the dive (its materials and
 * their shadows compiled after the Start press: the battle's start gate's 60 to 150 ms frames, Rendering measured,
 * 2026-11-29). */
export function sharedShelf(renderer: THREE.WebGPURenderer, kinds: readonly AssetSpec[] = []): Promise<ShelfModel> {
  let m = SHELVES.get(renderer);
  if (!m) { m = loadShelf(renderer, kinds); SHELVES.set(renderer, m); m.catch(() => SHELVES.delete(renderer)); }
  return m;
}

/** The shelves warmShelfDraw has drawn. */
const WARMED = new WeakSet<object>();

/** The shelf `m` drawn once into its picture with all it may show in a battle shown (every stand's parts, its ready
 * models on the stands), then put back: the world's warm-up calls it with the battle's renderer settings on
 * (lookView's warmDraws), so the dive builds none of the shelf's materials. */
export function warmShelfDraw(m: ShelfModel): void {
  // (Once a shelf: a later world, made ready behind the result while a battle's shelf has its models out, leaves it be.)
  if (WARMED.has(m)) return;
  WARMED.add(m);
  const hidden: THREE.Object3D[] = [], models = [...m.ready.values()].map(r => r.g);
  m.scene.traverse(o => { if (!(o as THREE.Light).isLight && !o.visible) { o.visible = true; hidden.push(o); } });
  models.forEach((g, k) => { g.position.set(standX(k % SHELF.stands), SEAT.air, -0.02); m.scene.add(g); });
  try { drawShelf(m); } finally {
    for (const o of hidden) o.visible = false;
    for (const g of models) { g.removeFromParent(); g.position.set(0, 0, 0); }
  }
  drawShelf(m);
}

/** The shelf drawn into its picture by its own camera. */
const drawShelf = (m: ShelfModel): void => drawPicture(m.renderer, m.picture, m.scene, m.camera);

/** A damaged unit's smoke trail: its puffs, the source first, rising back and up (hidden until its unit is hurt; dressed
 * for its damage by smokeFor). */
const PUFFS = 9;
/** A puff's soft round (white, tinted by its material). */
let puffTexture: THREE.Texture | null = null;

/** A soft puff (white, tinted by its material): smoke, a flight's trail, a gun's shot. */
function puffOf(): THREE.Sprite {
  puffTexture ??= painted(64, 64, g => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.85)'); gr.addColorStop(0.7, 'rgba(255,255,255,.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture, transparent: true, depthWrite: false }));
}
/** A jet's engine glow: a warm puff added to the light behind it. */
const glowOf = (): THREE.Sprite => { const g = puffOf(); g.material.blending = THREE.AdditiveBlending; g.material.color.set(0xff9a40); return g; };
/** A gun's muzzle flash: a white-hot core (over one: brighter than the lamp's light, the card's tone map rounds it). */
const flashCoreOf = (): THREE.Sprite => { const g = puffOf(); g.material.blending = THREE.AdditiveBlending; g.material.color.setRGB(3, 2.6, 1.9); return g; };

/** The dust ring's soft band (white, tinted by its material): clear in the middle, thickest near its edge. */
let ringTexture: THREE.Texture | null = null;
/** The geometry of a flat ring, unit radius, lying on the shelf (facing up). */
let ringPlane: THREE.PlaneGeometry | null = null;
/** A gun's shot's dust ring: a flat soft band blown out over its stand's base or the shelf round it (hidden). */
function dustRingOf(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  ringTexture ??= painted(128, 128, g => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 63); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.05)'); gr.addColorStop(0.78, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.9, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
  ringPlane ??= new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(ringPlane, new THREE.MeshBasicMaterial({ map: ringTexture, color: DUST, transparent: true, depthWrite: false }));
  ring.visible = false;
  return ring;
}
/** A gun's shot's flash and dust: the flash's core and glow, the rings on its base and on the shelf. */
interface Fire { core: THREE.Sprite; glow: THREE.Sprite; rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] }
const fireOf = (): Fire => { const glow = glowOf(); glow.material.color.set(0xffa040); const f = { core: flashCoreOf(), glow, rings: [dustRingOf(), dustRingOf()] }; f.core.visible = f.glow.visible = false; return f; };

/** A trail's puffs. */
const TRAIL = 8;
/** A trail's puffs, hidden: a flight's trail or a gun's shot. */
function trailOf(): THREE.Group {
  const g = new THREE.Group();
  for (let j = 0; j < TRAIL; j++) { const p = puffOf(); p.material.color.set(0xd6d2c8); g.add(p); }
  g.visible = false;
  return g;
}

/** A soft smoke trail (hidden until its unit is damaged). */
function smokeOf(): THREE.Group {
  const g = new THREE.Group();
  for (let j = 0; j < PUFFS; j++) {
    const p = puffOf();
    // (Drifting back and a little up from the source, a little off the line each: a trail, not a column; low, so it
    // stays inside the shelf's picture.)
    p.position.set(-0.024 * j, 0.009 * j + 0.003 * Math.sin(j * 2.1), -0.012 * j + 0.004 * Math.cos(j * 1.7));
    g.add(p);
  }
  g.visible = false;
  return g;
}

/** The smoke for damage `d` (0 to 1): light damage a thin light-grey trail; at half the hit points or worse, dense dark
 * grey, thick at the source and thinning as it rises, a black gout now and then (`gout`, the puff that is black now, or
 * -1). */
const SMOKE = { light: new THREE.Color(0xa8a49a), dark: new THREE.Color(0x38362f), black: new THREE.Color(0x121110) } as const;
function smokeFor(trail: THREE.Group, d: number, gout: number): void {
  const k = Math.min(1, Math.max(0, (d - 0.2) / 0.3));
  trail.children.forEach((o, j) => {
    const p = o as THREE.Sprite, m = p.material, fade = 1 - j / (PUFFS + 1), isGout = j === gout;
    m.color.copy(SMOKE.light).lerp(SMOKE.dark, k);
    if (isGout) m.color.copy(SMOKE.black);
    m.opacity = (isGout ? 0.95 : 0.55 + 0.4 * k) * fade;
    p.scale.setScalar((0.018 + j * (0.005 + 0.005 * k)) * (0.8 + 0.6 * k) * (isGout ? 1.3 : 1));
  });
}

/** The most smoke trails a damaged unit trails (its model's first smoke points: an engine each). */
const SMOKES = 2;

/** What one stand shows: its unit's model (loaded), its stores (shown back one by one), its smoke trails and the model's
 * smoke points they rise from (3D Models' `smoke_N` nodes, #269; none: one trail over the seat), its scorch's damage
 * (src/ui/shelf/scorch.ts; none for a gun). */
interface Slot { id: string; unit: THREE.Group | null; stores: THREE.Object3D[]; smoke: THREE.Group[]; points: THREE.Object3D[]; paint: ShelfPaint | null; isGun: boolean; ringKey: string; firstIn: number; isBuilt: boolean; parts: Moving; trail: THREE.Group; glow: THREE.Sprite[]; fire: Fire; m: Moment }

/** A model's moving parts (its near detail's, the one shown): propellers and rotors and the axis each turns on, a
 * gun's turret, its barrel's mount (`gun`, raised) and what slides back as it fires (3D Models' `barrel` with its
 * extras recoilBack and recoilM where the file has them, else the mount along its bore), its muzzle, their rests. */
export interface Moving { spin: { o: THREE.Object3D; axis: 'x' | 'y' }[]; turret: THREE.Object3D | null; gun: THREE.Object3D | null; slide: THREE.Object3D | null; back: THREE.Vector3; muzzle: THREE.Object3D | null; rest: { ry: number; rx: number; at: THREE.Vector3 } }
const noParts = (): Moving => ({ spin: [], turret: null, gun: null, slide: null, back: new THREE.Vector3(), muzzle: null, rest: { ry: 0, rx: 0, at: new THREE.Vector3() } });

/** A stand's moments, from the panels' model frame by frame: whether its unit was seen and on it, its flight off or
 * back and when it began, the picked hold's and the gun's aim's share, how low it sits, when it last fired and came
 * ready, its rounds and stores shown and when each popped back, its propellers' turn, whether its ring flashes. */
interface Moment { isSeen: boolean; wasOn: boolean; flight: 'launch' | 'back' | null; flightAt: number; hold: number; aim: number; low: number; lastAt: number; firedAt: number; readyAt: number; wasReload: boolean; rounds: number; shown: number; popAt: number[]; spun: number; isFlashing: boolean }
const moment = (): Moment => ({ isSeen: false, wasOn: false, flight: null, flightAt: 0, hold: 0, aim: 0, low: 0, lastAt: 0, firedAt: -9, readyAt: -9, wasReload: false, rounds: -1, shown: -1, popAt: [], spun: 0, isFlashing: false });

/** The part of `root` named `name`: as the file names it, or as three's loader made it unique (`gun_2`: the near detail's,
 * the file's levels each holding a 'turret', a 'gun', a 'barrel' and a 'muzzle'; looked for by the file's name alone,
 * none was found under 'near', and the gun on the shelf never traversed, raised, kicked or puffed). */
export function partOf(root: THREE.Object3D, name: string): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse(o => { if (!found && o !== root && o.name.replace(/_\d+$/, '') === name) found = o; });
  return found;
}

/** Model `g`'s near detail, the one shown (the desk model hides the others, src/ui/table/deskModel.ts), or `g`. */
const nearOf = (g: THREE.Object3D): THREE.Object3D => g.getObjectByName('near') ?? g;

/** A propeller's or a tail rotor's name (on x), a main rotor's (on y), each as the file names it or as three's loader
 * made it unique (the near detail's `prop_1_2`, `rotor_2`: matched by the file's names alone, no propeller or rotor on
 * the shelf ever turned). */
const SPIN = { x: /^(prop_\d|tail_rotor)(_\d+)?$/, y: /^rotor(_\d+)?$/ } as const;

/** The propellers and rotors under `root` and the axis each turns on. */
export function spinOf(root: THREE.Object3D): Moving['spin'] {
  const spin: Moving['spin'] = [];
  root.traverse(o => { if (SPIN.x.test(o.name)) spin.push({ o, axis: 'x' }); else if (SPIN.y.test(o.name)) spin.push({ o, axis: 'y' }); });
  return spin;
}

/** The stores model `g` shows, in its near detail only (every level carries its own copy; taken from the whole model,
 * the hidden middle detail's came first and a reload's first half popped back out of sight). */
export function storesOf(g: THREE.Object3D): THREE.Object3D[] {
  const stores: THREE.Object3D[] = [];
  nearOf(g).traverse(o => { if (/^(mk20|mk82|m117|agm|tow_|shell_)/.test(o.name)) stores.push(o); });
  return stores;
}

/** Model `g`'s moving parts (the battle shelf's, and the chapter table's unit at its upgrade tree's foot,
 * src/ui/table/tableScene.ts). */
export function movingOf(g: THREE.Object3D): Moving {
  const m = noParts(), root = nearOf(g);
  m.spin = spinOf(root);
  m.turret = partOf(root, 'turret'); m.gun = m.turret && partOf(m.turret, 'gun'); m.muzzle = m.gun && partOf(m.gun, 'muzzle');
  if (m.turret) m.rest.ry = m.turret.rotation.y;
  const barrel = m.gun && partOf(m.gun, 'barrel'), said = barrel?.userData as { recoilBack?: number[]; recoilM?: number } | undefined;
  if (barrel && said?.recoilBack && said.recoilM) { m.slide = barrel; m.back.fromArray(said.recoilBack).multiplyScalar(said.recoilM); }
  else if (m.gun && m.muzzle) { m.slide = m.gun; m.back.copy(m.muzzle.position).multiplyScalar(-AIM.kick); }
  if (m.gun) m.rest.rx = m.gun.rotation.x;
  if (m.slide) m.rest.at.copy(m.slide.position);
  return m;
}

/** The shelf `model` in `host`: `pick(k)` called with the asset's index when its stand or key is pressed; an empty
 * stand opens the store of `shop` (src/ui/shelf/storeUi.ts), `buy(id)` called for an item bought. Returns how to place
 * it in a view's overlay, follow the fleet, show each frame's panels, and free it. */
export function unitShelf(model: ShelfModel, host: HTMLElement, first: readonly AssetSpec[], pick: (k: number) => void, shop: { items: readonly StoreItem[]; buy: (id: string) => void; onOpen?: (isOpen: boolean) => void }, signal: AbortSignal) {
  host.className = 'shelf';
  // (The shelf's width over its height, for what stands beside it: the stores' cap, src/ui/tray.css.)
  document.documentElement.style.setProperty('--shelf-aspect', PLACE.aspect.toFixed(3));
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2';
  const { stands, card, camera: own, picture } = model;
  /** How many bays are open: the rules' stands (BALANCE.fleet.stands), the shelf's at most. */
  let open = stands.length;
  let camera: THREE.PerspectiveCamera | null = null, assets = first, isStale = true, placedW = 0, placedH = 0, away = isHudAway() ? 1 : 0;
  const rect = { left: 0, top: 0, w: 0, h: 0 };
  const slots: Slot[] = stands.map(() => ({ id: '', unit: null, stores: [], smoke: Array.from({ length: SMOKES }, smokeOf), points: [], paint: null, isGun: false, ringKey: '', firstIn: 0, isBuilt: false, parts: noParts(), trail: trailOf(), glow: Array.from({ length: SMOKES }, glowOf), fire: fireOf(), m: moment() }));
  slots.forEach((s, k) => {
    for (const t of s.smoke) { t.position.set(standX(k) - 0.02, SEAT.air + 0.06, -0.12); model.scene.add(t); }
    model.scene.add(s.trail);
    for (const g of s.glow) { g.visible = false; model.scene.add(g); }
    model.scene.add(s.fire.glow, s.fire.core, ...s.fire.rings);
  });
  // The presses: a block over the shelf (none reaches the map), a button over each stand; the number keys.
  const block = host.appendChild(document.createElement('div'));
  block.style.cssText = 'position:absolute;pointer-events:auto';
  block.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
  const buttons = stands.map((_, k) => {
    const b = host.appendChild(Object.assign(document.createElement('button'), { tabIndex: -1 }));
    b.style.cssText = 'position:absolute;pointer-events:auto;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none';
    b.dataset.stand = String(k);
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (k < assets.length) pick(k); else if (k < open) store.toggle(); });
    return b;
  });
  // The store, from an empty stand (or R while one is empty).
  const store = storeUi(model.renderer, model.files, shop.items, shop.buy, host, signal, shop.onOpen);
  model.group.add(store.card);
  addEventListener('keydown', e => { if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && assets.length < open) store.toggle(); }, { signal });
  addEventListener('keydown', e => { const k = Number(e.key) - 1; if (k >= 0 && k < Math.min(assets.length, stands.length)) pick(k); }, { signal });
  const v = new THREE.Vector3();
  /** The shelf placed: its picture sized to its box in the screen's pixels, its card at the bottom left, the presses. */
  const place = () => {
    if (!camera) return;
    const h = Math.round(PLACE.share * innerHeight), w = Math.round(h * PLACE.aspect);
    Object.assign(rect, { left: PLACE.left, top: innerHeight - PLACE.bottom - h, w, h });
    const { w: pw, h: ph } = pictureSize();
    // (Kept at its size through a small change, the card scaling it: a target sized again is disposed (three's setSize)
    // and the shelf's every material built once more, the owner's window made fullscreen in the dive, Rendering
    // measured, 2026-12-02. Made again only past PICTURE_KEEP of its size either way.)
    if (isResized(picture, pw, ph)) { picture.setSize(pw, ph); isStale = true; }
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
      Object.assign(s, { id: a?.id ?? '', stores: [], points: [], paint: null, ringKey: '', firstIn: 0, isBuilt: false, parts: noParts(), m: moment() });
      const id = a ? modelOf(a) : undefined;
      if (!a) return;
      // (Its tag: the callsign the marks write, an aircraft's whole name, a battery's first word; its key number.)
      void stands[k]!.label(a.pass ? a.name : a.name.split(' ')[0]!, k + 1).then(() => { isStale = true; });
      if (!id) return;
      s.isGun = isGunOf(a);
      // (Its kind's ready model when one is left (loadShelf), shown at once: nothing built in the battle.)
      const pooled = model.ready.get(id);
      if (pooled) model.ready.delete(id);
      void (pooled ? Promise.resolve(pooled.g) : deskModel(id, SHELF.pitch * (s.isGun ? 0.95 : SHELF.unit))).then(async g => {
        if (!g || s.id !== a.id || signal.aborted) { if (g && pooled) model.ready.set(id, pooled); return; }
        // (Its own paint, an aircraft's damage mask on it, before its pipelines are built.)
        const paint = pooled?.paint ?? await scorched(g, id, model.renderer);
        if (s.id !== a.id || signal.aborted) return;
        s.paint = paint; s.parts = movingOf(g);
        s.unit = g; g.rotation.order = 'YXZ';
        for (const o of storesOf(g)) { s.stores.push(o); o.userData.rest = o.scale.clone(); }
        // (Its smoke points, in their order: smoke_1 first.)
        s.points = []; g.traverse(o => { if (/^smoke_\d+$/.test(o.name)) s.points.push(o); });
        s.points.sort((p, q) => Number(p.name.slice(6)) - Number(q.name.slice(6))); s.points.length = Math.min(SMOKES, s.points.length);
        // (Shown once its pipelines are built, in the background: never a frame's stall for a new model.)
        // (Seen by the build as it is asked for, its scorched paint among it, then hidden until it is done.)
        model.scene.add(g);
        if (pooled) { s.isBuilt = true; isStale = true; return; }
        const built = model.renderer.compileAsync(model.scene, own).catch(() => undefined);
        g.visible = false;
        void built.then(() => { s.isBuilt = true; isStale = true; });
      });
    });
    isStale = true;
  };
  rebuild(first);
  // (For the checks' pictures, tools/shelfMotionShots.mjs: each stand's moments, read only.)
  (window as unknown as { __shelf?: unknown }).__shelf = { moments: () => slots.map(s => ({ id: s.id, isGun: s.isGun, flight: s.m.flight, isOn: s.m.wasOn, low: s.m.low, firedAt: s.m.firedAt, readyAt: s.m.readyAt, now: performance.now() / 1000, spins: s.parts.spin.length, stores: s.stores.length, storesShown: s.stores.filter(o => o.visible).length })) };
  let shown = '';
  return {
    /** Places the shelf in a view's overlay (its camera; the card in its scene). */
    attach(overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera }) { camera = overlay.camera; if (!model.group.parent) overlay.scene.add(model.group); placedW = 0; },
    rebuild,
    /** Each stand's look for this frame, and the money's and the stars' ends, from the panels' model: no words. */
    update(views: readonly AssetView[], purse: { money: number; stars: readonly StarView[]; shop: readonly StoreView[]; turnarounds?: readonly (RearmView | undefined)[]; stands?: number }) {
      const now = performance.now() / 1000;
      // (The rules' stands, the shelf's at most: a bay past them closed, no recess, no store.)
      open = Math.min(stands.length, purse.stands ?? stands.length);
      let key = '', isMoving = model.ends.money.show(purse.money, now);
      isMoving = model.ends.stars.show(purse.stars, now) || isMoving;
      slots.forEach((s, k) => { isMoving = show(s, stands[k]!, k, views[k], purse.turnarounds?.[k], k < open, now) || isMoving; key += `${s.ringKey}|`; });
      // Away while the HUD is away (the dive not landed): the shelf below the screen's edge, rising as it lands.
      const was = away;
      away = Math.min(1, Math.max(0, away + (isHudAway() ? 0.05 : -0.05)));
      if (camera && (innerWidth !== placedW || innerHeight !== placedH || away !== was)) { placedW = innerWidth; placedH = innerHeight; place(); placeCard(away * away * (rect.h + PLACE.bottom + 4)); }
      if (isStale || isMoving || key !== shown) { shown = key; isStale = false; drawShelf(model); }
      if (camera) store.update(purse.shop, assets.length < open, { ...rect, drop: away * away * (rect.h + PLACE.bottom + 4), put });
    },
    /** Takes it out of the overlay and empties the host (the model stays for the page's next battle). */
    dispose() { store.dispose(); model.group.removeFromParent(); host.replaceChildren(); slots.forEach(s => { if (s.unit) model.scene.remove(s.unit); for (const t of [...s.smoke, s.trail, ...s.glow, s.fire.core, s.fire.glow, ...s.fire.rings]) t.removeFromParent(); }); },
  };

  /** Stand `st` (slot `s`, index `k`) for asset view `a` and the rules' turnaround `t` at time `now`, its bay open or
   * closed (`isOpen`); whether it moves (a flight, the picked hold, a gun's aim or shot, a reload's pop or flash). */
  function show(s: Slot, st: Stand, k: number, a: AssetView | undefined, t: RearmView | undefined, isOpen: boolean, now: number): boolean {
    const unit = s.unit, state = a?.state.kind ?? 'idle', p = partsOf(st, s.isGun);
    // An empty bay: its recess only (room to buy); a stand, the aircraft's or the gun's, for a unit that exists.
    st.air.group.visible = !!a && !s.isGun; st.gun.group.visible = !!a && s.isGun; st.socket.visible = !a && isOpen; st.tag.visible = !!a;
    let ring = 0, kind: 'away' | 'reload' = 'away', onStand = !!a && state !== 'down' && !(a.state.kind === 'ready' && a.state.isAway), stored = 1;
    if (a?.state.kind === 'inbound') { s.firstIn = Math.max(s.firstIn, a.state.inS); ring = 1 - a.state.inS / Math.max(1e-6, s.firstIn); onStand = false; } else s.firstIn = 0;
    // (Away exactly while its aircraft is in the world; on its stand only for the real rearm: the rules' own phases.)
    if (a?.state.kind === 'rearming') {
      if (a.state.phase === 'returning') { ring = a.state.done; onStand = false; } else { kind = 'reload'; ring = a.state.done; stored = ring; }
    }
    if (a?.state.kind === 'arriving') { ring = a.state.done; onStand = false; }
    const hurt = damageOf(a?.hp), gout = hurt >= 0.5 ? Math.floor(now / 1.4) % 4 + 1 : -1, lost = state === 'down';
    // (A gun never leaves its stand: firing, its rounds in flight, reloading, it stays there.)
    const isHome = onStand || (s.isGun && !!a && !lost);
    if (s.paint?.damage) s.paint.damage.value = hurt;
    const ringKey = `${Math.round(ring * 64)}${kind}${state}${a?.isPicked ? 'p' : ''}${a?.weapon.rounds ?? 0}${onStand ? 's' : ''}${a ? '' : 'x'}${Math.round(hurt * 20)}g${gout}${isOpen ? '' : 'c'}${t ? storesShown(t, 24) : ''}`;
    if (ringKey !== s.ringKey) {
      setRing(p, ring, kind);
      p.band.visible = lost; if (p.rod) p.rod.visible = !lost;
      p.wood.forEach(w => w.color.copy(w.userData.base as THREE.Color).multiplyScalar(lost ? 0.13 : 1));
      const rounds = a?.weapon.rounds ?? 0, most = Math.max(rounds, a?.weapon.spec.rounds ?? rounds);
      p.pips.forEach((q, j) => { q.visible = !lost && j < Math.min(6, most); const m = q.material as THREE.MeshStandardMaterial; m.emissive.set(j < rounds ? 0xffc870 : 0x000000); m.emissiveIntensity = j < rounds ? 1.6 : 0; });
      s.ringKey = ringKey;
    }
    // (A gun's rack and an aircraft's stores: the rules' own count where they give it (rearm.ts storesShown), one back
    // each n-th of the rearm, each popping in as it seats; none once lost.)
    const shells = t ? storesShown(t, p.shells.length) : Math.ceil(stored * p.shells.length);
    if (!unit) { p.shells.forEach((q, j) => { q.visible = !lost && j < shells; }); return false; }
    const m = s.m, dt = Math.min(0.1, Math.max(0, now - m.lastAt)), picked = !!a?.isPicked && state === 'ready';
    m.lastAt = now;
    noticeFlight(s, onStand, lost, now);
    const n = t ? storesShown(t, s.stores.length) : Math.ceil(stored * s.stores.length), isReload = kind === 'reload' || m.wasReload;
    let isMoving = s.isGun ? pops(m, p.shells, shells, lost, isReload, now) : pops(m, s.stores, n, lost, isReload, now);
    if (s.isGun) s.stores.forEach((o, j) => { o.visible = j < n; });
    // (Reloading: low and dim, easing there once it has landed; ready again: the stand's flash, the lift.)
    if (m.flight) m.low = 0;
    else m.low = Math.min(1, Math.max(0, m.low + (kind === 'reload' && isHome ? dt : -dt) / 0.3));
    if (s.paint) s.paint.light.value = 1 - (1 - RELOAD.dim) * ease(m.low);
    if (m.wasReload && kind !== 'reload' && state === 'ready' && isHome) m.readyAt = now;
    m.wasReload = kind === 'reload';
    const since = now - m.readyAt, lift = since >= 0 && since < RELOAD.readyS ? Math.sin((Math.PI * since) / RELOAD.readyS) * RELOAD.lift : 0;
    isMoving = flash(s, p, since) || isMoving || (m.low > 0 && m.low < 1);
    // Its pose: a flight's, the picked hold's, or at rest.
    const P = POSE, seat = s.isGun ? SEAT.gun : SEAT.air;
    if (m.flight && !flightPose(m.flight, now - m.flightAt, P)) m.flight = null;
    if (!m.flight) {
      m.hold = s.isGun ? 0 : Math.min(1, Math.max(0, m.hold + ((picked ? dt : -dt) / FLY.liftS)));
      holdPose(m.hold, now, P);
    } else if (m.flight === 'launch') P.y += ease(m.hold) * FLY.up * (1 - ease((now - m.flightAt) / 0.3)); // (From the hold it was in.)
    unit.visible = s.isBuilt && (isHome || m.flight === 'launch');
    unit.position.set(standX(k) + P.x, seat + P.y - RELOAD.low * ease(m.low) + lift, -0.02 + P.z);
    unit.rotation.set(P.pitch, P.yaw, P.roll);
    isMoving = !!m.flight || (!s.isGun && m.hold > 0) || isMoving;
    if (s.isGun) isMoving = aimGun(s, picked, a?.weapon.rounds ?? 0, now, dt) || isMoving;
    else spin(s, dt);
    unit.updateMatrixWorld(true);
    trailFor(s, k, seat, now);
    fireFor(s, k, now);
    glowFor(s, now);
    // (Each smoke trail from one of the model's smoke points, where it is this frame: flying, swaying; one over the
    // seat when the model has none.)
    const isHurt = unit.visible && !!a?.hp && a.hp.now < a.hp.max;
    s.smoke.forEach((tr, j) => {
      const at = s.points[j];
      tr.visible = isHurt && (j < s.points.length || (j === 0 && !s.points.length));
      if (tr.visible && at) at.getWorldPosition(tr.position);
      if (tr.visible) smokeFor(tr, hurt, gout);
    });
    return isMoving;
  }
}

/** The pose written each frame (never one made a frame). */
const POSE: Pose = pose(), TRAIL_POSE: Pose = pose();
/** The ready flash's brass. */
const BRASS = new THREE.Color(0xd9a441);
/** A flight's trail and a gun's shot: light and darker grey. */
const TRAIL_SMOKE = 0xd6d2c8, GUN_SMOKE = 0x66625b;
/** A gun's shot's dust: the shelf's dust, a pale warm tan. */
const DUST = 0xc2b393;
/** A spare vector for the frame's sums. */
const V = new THREE.Vector3(), BORE = new THREE.Vector3();

/** Slot `s`'s flight noticed as its aircraft leaves its stand or comes back to it (`onStand`, at `now`): never for its
 * first sight (it was there, or on its way), a gun, or one lost (its flight cut short). */
function noticeFlight(s: Slot, onStand: boolean, lost: boolean, now: number): void {
  const m = s.m;
  if (lost) m.flight = null;
  if (!s.isBuilt || s.isGun) return;
  if (!m.isSeen) { m.isSeen = true; m.wasOn = onStand; return; }
  if (m.wasOn === onStand) return;
  m.wasOn = onStand;
  if (lost) return;
  m.flight = onStand ? 'back' : 'launch'; m.flightAt = now;
  if (onStand) m.hold = 0;
}

/** The parts `list` shown up to `n` (none once `lost`), those come back while reloading (`isReload`) popping in;
 * whether one still pops. */
function pops(m: Moment, list: readonly THREE.Object3D[], n: number, lost: boolean, isReload: boolean, now: number): boolean {
  // (Each seated with the rack's click, src/audio/audio.ts: one for those seated in the same frame.)
  if (m.shown >= 0 && isReload && n > m.shown) { for (let j = m.shown; j < n; j++) m.popAt[j] = now; dispatchEvent(new Event('strike:seat')); }
  m.shown = n;
  let isPopping = false;
  list.forEach((o, j) => {
    o.visible = !lost && j < n;
    const rest = (o.userData.rest ??= o.scale.clone()) as THREE.Vector3, b = decay(now - (m.popAt[j] ?? -9), RELOAD.popS);
    o.scale.copy(rest).multiplyScalar(1 + RELOAD.pop * b * (1 - b) * 4);
    isPopping = isPopping || b > 0;
  });
  return isPopping;
}

/** Stand parts `p`'s ring flashing brass `since` s after its unit came ready (the ring set again from its key once
 * done); whether it flashes. */
function flash(s: Slot, p: ReturnType<typeof partsOf>, since: number): boolean {
  const f = decay(since, RELOAD.readyS);
  if (f > 0) { p.fill.value = 1; p.tint.value.copy(BRASS).multiplyScalar(1 + RELOAD.flash * f); s.m.isFlashing = true; return true; }
  if (s.m.isFlashing) { s.m.isFlashing = false; s.ringKey = ''; }
  return false;
}

/** Slot `s`'s gun picked or not (`picked`) with `rounds` left, at `now` (`dt` s since the last frame): its turret
 * traversed and barrel raised as it is picked, kicked back as a round goes; whether it moves. */
function aimGun(s: Slot, picked: boolean, rounds: number, now: number, dt: number): boolean {
  const m = s.m, r = s.parts;
  m.aim = Math.min(1, Math.max(0, m.aim + (picked ? dt : -dt) / AIM.s));
  aimParts(r, m.aim);
  if (m.rounds >= 0 && rounds < m.rounds) m.firedAt = now;
  m.rounds = rounds;
  if (r.slide) {
    // (The barrel's own slide is in its mount's frame; the mount itself slides along its bore as raised.)
    V.copy(r.back); if (r.slide === r.gun) V.applyQuaternion(r.gun.quaternion);
    r.slide.position.copy(r.rest.at).addScaledVector(V, kickOf(now - m.firedAt));
  }
  return (m.aim > 0 && m.aim < 1) || now - m.firedAt < AIM.puffS;
}

/** Slot `s`'s propellers and rotors turned for `dt` s while it flies (held or on a flight). */
function spin(s: Slot, dt: number): void {
  if (!s.m.flight && s.m.hold <= 0) return;
  spinParts(s.parts, dt * (s.m.flight ? 1 : ease(s.m.hold)));
}

/** A gun's parts `r` aimed `share` of the way (0 at rest, 1 picked): its turret traversed, its barrel raised (the
 * battle shelf's pick, and the chapter table's unit at its upgrade tree's foot). */
export function aimParts(r: Moving, share: number): void {
  const e = ease(share);
  if (r.turret) r.turret.rotation.y = r.rest.ry + AIM.traverse * e;
  if (r.gun) r.gun.rotation.x = r.rest.rx + AIM.raise * e;
}

/** Parts `r`'s propellers and rotors turned for `dt` s at full speed (a held aircraft's, scaled by its hold). */
export function spinParts(r: Moving, dt: number): void {
  const d = dt * 31;
  for (const q of r.spin) { if (q.axis === 'x') q.o.rotateX(d); else q.o.rotateY(d); }
}

/** Slot `s`'s trail (stand `k`, its seat `seat` high) at `now`: a flight's behind it, a gun's shot's puff at its
 * muzzle, else hidden. */
function trailFor(s: Slot, k: number, seat: number, now: number): void {
  const m = s.m, tr = s.trail, age = now - m.firedAt;
  tr.visible = !!m.flight || (s.isGun && !!s.parts.muzzle && age < AIM.puffS);
  if (!tr.visible) return;
  if (m.flight) {
    const tt = now - m.flightAt, fade = m.flight === 'launch' ? ease((tt - 0.25) / 0.25) : 1 - ease((tt - FLIGHT.returnS + 0.45) / 0.4);
    tr.children.forEach((o, j) => {
      const q = o as THREE.Sprite, at = tt - (j + 1) * FLIGHT.trailS;
      q.visible = at > 0;
      if (!q.visible) return;
      flightPose(m.flight!, at, TRAIL_POSE);
      q.position.set(standX(k) + TRAIL_POSE.x, seat + TRAIL_POSE.y, -0.02 + TRAIL_POSE.z);
      q.material.color.set(TRAIL_SMOKE); q.material.opacity = 0.75 * (1 - j / (TRAIL + 2)) * fade; q.scale.setScalar(0.016 + 0.006 * j);
    });
    return;
  }
  boreOf(s.parts);
  const g = age / AIM.puffS, out = 1 - (1 - g) ** 5;
  tr.children.forEach((o, j) => {
    const q = o as THREE.Sprite, f = j / (TRAIL - 1);
    // (Blown out along the bore, the farther puffs farther and later grown, then drifting along the shelf and thinning.)
    q.visible = true;
    const size = (FIRE.puffFrom + (FIRE.puffTo - FIRE.puffFrom) * out) * (0.7 + 0.6 * f);
    q.position.copy(V).addScaledVector(BORE, FIRE.ahead * out * (0.25 + f));
    q.position.x -= FIRE.drift * g * (0.3 + f); q.position.y -= FIRE.hang * size;
    q.material.color.set(GUN_SMOKE); q.material.opacity = (1 - g) ** 1.2 * (1 - f * 0.35) * Math.min(1, age * 30);
    q.scale.setScalar(size);
  });
}

/** Moving parts `r`'s muzzle where it is this frame (into V) and its bore's way out (into BORE, unit). */
function boreOf(r: Moving): void {
  r.muzzle!.getWorldPosition(V);
  (r.slide ?? r.gun ?? r.muzzle!).getWorldPosition(BORE);
  BORE.subVectors(V, BORE);
  if (BORE.lengthSq() < 1e-12) BORE.set(0, 0, 1); else BORE.normalize();
}

/** Slot `s`'s shot (stand `k`) at `now`: the flash at its muzzle, the dust ring blown over its base and onto the shelf
 * round it; all hidden when it has not just fired. */
function fireFor(s: Slot, k: number, now: number): void {
  const f = s.fire, age = now - s.m.firedAt, flash = s.isGun && s.parts.muzzle && s.unit?.visible ? flashOf(age) : 0, dust = s.isGun && s.unit?.visible ? dustOf(age) : { out: 0, thick: 0 };
  f.core.visible = f.glow.visible = flash > 0;
  if (flash > 0) {
    boreOf(s.parts);
    const size = FIRE.flashTo + (FIRE.flashFrom - FIRE.flashTo) * flash;
    f.core.position.copy(V).addScaledVector(BORE, size * 0.35); f.core.scale.setScalar(size); f.core.material.opacity = flash;
    f.glow.position.copy(V).addScaledVector(BORE, size * 0.6); f.glow.scale.setScalar(size * FIRE.glow); f.glow.material.opacity = 0.8 * flash;
  }
  f.rings.forEach((r, j) => {
    r.visible = dust.thick > 0.01;
    if (!r.visible) return;
    const [from, to] = j === 0 ? FIRE.base : FIRE.shelf, rad = SHELF.base * (from + (to - from) * dust.out);
    r.position.set(standX(k), (j === 0 ? SEAT.gun : 0) + FIRE.dustY, -0.02);
    r.scale.setScalar(rad); r.material.opacity = (j === 0 ? 0.85 : 0.6) * dust.thick;
  });
}

/** Slot `s`'s engines glowing at its smoke points while a jet flies (no propeller or rotor to turn), at `now`. */
function glowFor(s: Slot, now: number): void {
  const m = s.m, k = s.isGun || s.parts.spin.length || !s.unit?.visible ? 0 : m.flight ? 1 : ease(m.hold);
  s.glow.forEach((g, j) => {
    const at = s.points[j];
    g.visible = k > 0 && !!at;
    if (!g.visible) return;
    at!.getWorldPosition(g.position);
    g.material.opacity = 0.75 * k * (0.85 + 0.15 * Math.sin(now * 31 + j * 2)); g.scale.setScalar(0.026);
  });
}
