/**
 * The unit shelf as the white folding ruler (a video game; the owner's pick of 2026-12-14, ruler.ts): the player's
 * units as desk models standing on its six slots, seen as the battle's camera sees the table, held in front of the
 * camera as the stopwatch is (its own scene and camera drawn into a picture of its own, shown on a flat card in the
 * view's overlay, at the bottom with room for the watch at its left), rebuilt and updated from the panels' model
 * (src/game/hudModel.ts). The money is the tally counter at its end (the mission's stars are not on it: the owner's
 * mock-up has none); the store its bottom leaf, sliding out from under it (storeUi.ts).
 *
 * - **Picking:** a press on a unit's slot or its number key (1–6): a straight black underline under its call sign on
 *   the ruler; the picked aircraft lifts off its pad and flies above it, swaying, its propellers turning or its engines
 *   glowing; the picked gun traverses and raises its barrel, and kicks back with a puff each time it fires
 *   (src/ui/shelf/shelfMotion.ts).
 * - **Sent and back:** an aircraft sent off climbs, banks and dives off the screen's bottom edge trailing; coming back
 *   it flies in from below, flares and settles on its pad.
 * - **Away** (its strike on the way, its aircraft still in the world, or bought and on its way): the pad empty.
 *   **Reloading** (back, the rules' rearm): the model on its pad, low and dim, its stores popping back one by one; ready
 *   again, it lifts a hair. **Charges and cooldown** (the rules' one cooldown, #648): felt-tip on a clear acetate flap
 *   over the pad (flap.ts): a black pip a charge (upgraded units only), filled while ready, a ring once spent; the pad
 *   hatched over in black grease pencil while the cooldown runs, wiped away from the left, the seconds left written in
 *   black felt-tip on a patch wiped clear; at its end the last hatching wiped off. **Damaged:** smoke from the model.
 *   **Lost:** the pad empty, black cloth tape across it, its call sign dimmed.
 *
 * No sentence anywhere (docs/HOUSE-RULES.md 0b). Drawing only: the rules decide.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, texture, toneMapping } from 'three/tsl';
import type { AssetSpec } from '../../rules/spec';
import type { AssetView } from '../../game/hudModel';
import { deskModel } from '../table/deskModel';
import { isHudAway } from '../feedback';
import type { StarView } from '../../game/starView';
import { drawPicture, isGunOf, lightShelfBy, modelOf, SHELF, shelfScene, standX } from './shelfScene';
import { RULER, RULER_D, tallyIn } from './ruler';
import { isProjectorLit } from '../projectorLight';
import { BED, layInCutOut } from './foamBed';
import { CUT } from './cutOut';
import { LABEL_PRINTS } from './dymo';
import { createShadowWatch } from '../../render/core/shadowWatch';
import { followCpuCut, isCpuCut, isShelfDrawnAlways } from '../../render/core/cpuCut';
import { mergeStill, stillMeshesOf } from './stillMerge';
import { preloadScorch, scorched, type ShelfPaint } from './scorch';
import type { RearmView } from '../../rules/rearm';
import type { CooldownView } from '../../rules/cooldown';
import { primerWarm, type StoreItem, type StoreView } from './shelfStore';
import { createStoreUi } from './storeUi';
import { shelfKeys } from './shelfKeys';
import { bindKeys } from '../keymap';
import { setFloor } from '../edgeChip';
import { warmInSlices } from '../../render/core/warmUp';
import { collectingPipelines } from '../../render/core/rendererInternals';
import { addHitButton, addPressBlock } from '../hitButton';
import { CARD_BOTTOM_LEFT, placeCardOnScreen, type ScreenRect } from '../overlayPlace';
import { movingOf, noParts, storesOf } from './unitParts';
import { mergeLevel, scaledMaterial } from '../../render/units/mergedStores';
import { dustRingOf, fireOf, flashCoreOf, glowOf, puffOf, smokeOf, SMOKES, trailOf } from './shelfFx';
import { moment, show, type Slot } from './slotShow';
import { SHELF_DRAWS, shelfDrawOf } from './shelfDraw';

/** The unit's parts as the shelf's checks find them (tests/shelfParts.test.ts). */
export { partOf, spinOf, storesOf } from './unitParts';

/** What the ruler's picture frames, m in its scene: its left and right ends (the tally counter past the ruler's), its
 * far edge (the purchase leaf open beyond the ruler) and its near edge. */
const FRAME = { left: RULER.left - 0.03, right: RULER.right + 0.27, far: RULER.far - RULER.sep - RULER_D - 0.02, near: RULER.near + 0.07 } as const;
/** The ruler's own camera (looking down on the table as the battle's does, 43 degrees, a long lens: near flat): its
 * pitch, rad, its lens, degrees, and how high the frame is at its target, m (the ruler's depth and the open leaf's,
 * foreshortened, and room for a model held up over its slot). */
const LENS = { pitch: 0.75, fov: 9.6, high: (FRAME.near - FRAME.far) * Math.sin(0.75) + 0.14 } as const;
/** Where the ruler's picture stands on the screen: its height as a share of the view's (the ruler at about the old
 * shelf's scale), its width over its height, its left margin as a share of the view's height (room for the watch at the
 * ruler's left), its bottom margin, px, and its card's depth in the overlay. */
const SHELF_PLACE = { share: LENS.high * 0.355, aspect: (FRAME.right - FRAME.left) / LENS.high, leftShare: 0.31, bottom: 2, depth: 1 } as const;

/** The shelf as loaded on a renderer: its scene, camera, picture, card and stands (loadShelf). */
export type ShelfModel = Awaited<ReturnType<typeof loadShelf>>;

/** A desk model dressed in its shelf paint (scorched), its textures and pipelines built: one of each kind the shelf may
 * be given in a battle, made behind the table. */
interface ReadyModel { g: THREE.Group; paint: ShelfPaint }

/** Each kind of `kinds` (the game's assets) as a desk model in its paint, keyed by model id: added to `scene` (at the
 * stands, all shown) for the shelf's warm-up to draw. */
/** Unit model `g`'s still meshes merged a material under its near detail (stillMerge.ts), once a model: all but its
 * moving parts (propellers, a gun's turret and barrel) and its stores. */
function mergeModel(g: THREE.Object3D): void {
  if (g.userData.isStillMerged) return;
  g.userData.isStillMerged = true;
  const parts = movingOf(g), root = g.getObjectByName('near') ?? g;
  const moving = [...parts.spin.map(q => q.o), parts.turret, parts.gun, parts.slide].filter((o): o is THREE.Object3D => !!o);
  // (A model that will not merge is drawn as it is: never a shelf left unloaded for it.)
  try { mergeStill(root, stillMeshesOf(root, [...moving, ...storesOf(g)])); } catch (e) { console.warn(`the shelf's model was left unmerged: ${String(e)}`); }
  // Its stores one mesh a material, each scaled about its own origin by the slot (slotShow.ts: hidden, or popping back
  // in a rearm), instead of a mesh each (a B-52's 24 bombs drew 24 times on its stand, and again for the shadows). An
  // aircraft's only: a gun's turret and barrel move.
  const stores = storesOf(g);
  g.userData.storeScales = [];
  if (!parts.turret && !parts.gun && stores.length) {
    try {
      const { meshes } = mergeLevel(root, stores, m => m.name.endsWith('muzzle_flash'), moving, true, true);
      g.userData.storeScales = meshes.map(m => { const own = scaledMaterial(m.material as THREE.Material); m.material = own.material; return own.scales; });
    } catch (e) { console.warn(`the shelf's model's stores were left unmerged: ${String(e)}`); }
  }
}

async function readyModels(kinds: readonly AssetSpec[], renderer: THREE.WebGPURenderer, scene: THREE.Scene): Promise<Map<string, ReadyModel>> {
  const ready = new Map<string, ReadyModel>();
  for (const a of kinds) {
    const id = modelOf(a);
    if (!id || ready.has(id)) continue;
    const g = await deskModel(id, SHELF.pitch * (isGunOf(a) ? 0.95 : SHELF.unit));
    if (g) layInCutOut(g);
    if (!g) continue;
    ready.set(id, { g, paint: await scorched(g, id, renderer) });
    mergeModel(g);
    g.position.set(standX(ready.size % SHELF.stands), BED.top, CUT.z);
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

/** The shelf's picture's size in the screen's pixels now, as the battle places it (mountUnitShelf's place). */
function pictureSize(): { w: number; h: number } {
  const dpr = devicePixelRatio || 1, h = Math.round(SHELF_PLACE.share * innerHeight), w = Math.round(h * SHELF_PLACE.aspect);
  return { w: Math.max(1, Math.round(w * dpr)), h: Math.max(1, Math.round(h * dpr)) };
}

/** The shelf on `renderer`: its scene and stands, its own camera, its picture and the card that shows it; `kinds`, the
 * game's assets, each made ready for a stand behind the table (readyModels). */
async function loadShelf(renderer: THREE.WebGPURenderer, kinds: readonly AssetSpec[] = []) {
  const { scene, stands, shelf, standsFile, leaf } = await shelfScene(renderer);
  // (The aircraft's damage masks read and sent now, behind the table: never at the battle's start.)
  await preloadScorch(renderer);
  // (Every kind a stand may be given in a battle, bought or arriving, made ready now: a new desk model's textures and
  // pipelines made in a battle, as a stand takes it, hold the battle's frames 45 to 61 ms.)
  const ready = await readyModels(kinds, renderer, scene);
  const ends = { money: tallyIn(scene) };
  const camera = new THREE.PerspectiveCamera(LENS.fov, SHELF_PLACE.aspect, 0.1, 40);
  const dist = LENS.high / (2 * Math.tan((LENS.fov * Math.PI) / 360)), at = new THREE.Vector3((FRAME.left + FRAME.right) / 2, 0.06, (FRAME.far + FRAME.near) / 2);
  camera.position.set(at.x, at.y + dist * Math.sin(LENS.pitch), at.z + dist * Math.cos(LENS.pitch)); camera.lookAt(at); camera.updateMatrixWorld();
  // (Its picture at the size the battle gives it (mountUnitShelf's place, pictureSize): a picture sized again in the battle draws
  // the shelf's every material into a new target, each built once more in the dive.)
  const size = pictureSize();
  const picture = new THREE.RenderTarget(size.w, size.h, { samples: 4, type: THREE.HalfFloatType, depthBuffer: true });
  const plane = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0);
  const uvs = plane.getAttribute('uv') as THREE.BufferAttribute;
  // (A WebGPU target's rows run from its top: the card reads it upside down unless its v is turned over.)
  for (let k = 0; k < uvs.count; k++) uvs.setY(k, 1 - uvs.getY(k));
  // (Tone-mapped on the card: a render into a target is linear, and the shelf wants the room's filmic warmth.)
  const cardMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false });
  const shot = texture(picture.texture);
  cardMaterial.colorNode = toneMapping(THREE.ACESFilmicToneMapping, float(1), shot.rgb);
  cardMaterial.opacityNode = shot.a;
  const card = new THREE.Mesh(plane, cardMaterial);
  card.renderOrder = 9;
  // (In front of the overlay's camera until it is placed: the view's warm-up draws it there, so it must not be culled.)
  card.position.set(-0.15, -0.15, -1); card.scale.setScalar(0.3);
  const group = new THREE.Group(); group.add(card);
  const model = { scene, stands, ends, leaf, files: { shelf, standsFile, env: scene.environment! }, camera, picture, card, group, renderer, ready };
  // Its pipelines built here, behind the table, not on the battle's first frame: the puffs' and the engines' glow's
  // with them, one of each shown for the build (every later one the same material: the same pipeline).
  // (A gun's shot's flash and its dust ring too: their own materials.)
  const warm = warmFx(scene);
  await renderer.compileAsync(scene, camera).catch(() => undefined);
  // (Drawn as the battle draws it, into its picture: the ready models, the stands' tags and their print, a batch a frame
  // (warmInSlices): drawn all at once, building its every material's nodes held the chooser's frame some 1.05 s on the
  // 3070 at preset 5, as the title came into focus (2026-12-09).)
  // (Each batch's pipelines made by the GPU's own compiler in the background (collectingPipelines), waited for before
  // the next: the compileAsync above builds them for the canvas's settings, not the picture's (its shadows, its tone
  // mapping), so the warm-up's draws made the real ones at once, and the GPU's process, compiling them, held the
  // table's first frames with the world laid in 100-155 ms each on the 3070 at preset 5 (2026-12-09).)
  await warmInSlices(scene, async () => { const made: Promise<unknown>[] = []; collectingPipelines(renderer, made, () => drawShelf(model)); return { wait: Promise.all(made) }; });
  for (const w of warm) { w.removeFromParent(); w.material.dispose(); }
  for (const r of ready.values()) { r.g.removeFromParent(); r.g.position.set(0, 0, 0); }
  drawShelf(model);
  return model;
}

/** One of each of the stands' effects' materials (a puff, an engine's glow, a flash's core, a dust ring) shown tiny on
 * the first stand in `scene`, for a warm-up's draw; the caller takes them out. */
function warmFx(scene: THREE.Scene): (THREE.Sprite | THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>)[] {
  // (And the store's primer, its kinds for sale's one material: built in the battle, the old store's 23 shaders held
  // geisa-1's first seconds, 262 ms on the 3070 at preset 5, 2026-12-09.)
  const warm = [puffOf(), glowOf(), flashCoreOf(), dustRingOf(), primerWarm() as unknown as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>];
  for (const w of warm) { w.visible = true; w.position.set(standX(0), BED.top + 0.05, 0); w.scale.setScalar(0.02); scene.add(w); }
  return warm;
}

/** The unit shelf's model on each renderer, made once a page. */
const SHELVES = new WeakMap<object, Promise<ShelfModel>>();
/** The unit shelf's model on `renderer` with `kinds` made ready (loadShelf), made once a page: loaded behind the table
 * with the world (src/render/look/lookWorld.ts), so its pipelines are built there, not in the dive (its materials and
 * their shadows compiled after the Start press make the battle's first frames 60 to 150 ms). */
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
  models.forEach((g, k) => { g.position.set(standX(k % SHELF.stands), BED.top, CUT.z); m.scene.add(g); });
  // (The stands' effects too, one of each material's kind: mountUnitShelf adds theirs only in the battle, so the glow's
  // pipeline for the picture was built on the battle's first frame, at once on the page's thread (C, 2026-12-14).)
  const fx = warmFx(m.scene);
  try { drawShelf(m); } finally {
    for (const o of hidden) o.visible = false;
    for (const g of models) { g.removeFromParent(); g.position.set(0, 0, 0); }
    for (const w of fx) { w.removeFromParent(); w.material.dispose(); }
  }
  drawShelf(m);
}

/** Each shelf's lamp and the watch on its shadow's casters (shadowWatch.ts, as the battle's sun has). */
const LAMPS = new WeakMap<ShelfModel, { lamp: THREE.SpotLight; watch: ReturnType<typeof createShadowWatch> } | null>();
/** The lamp's settings never change (the watch lists its casters again only when they do). */
const LAMP_SETTINGS = {};

/** The shelf drawn into its picture by its own camera; its lamp's shadow drawn again only when a caster on it has moved
 * or shown or hidden (C3, 2026-12-07: the shelf is drawn most frames of a busy wave, its rings filling, and its 2048
 * shadow map with it was about a third of its 1.8 ms; a ring's fill or a tag's print casts nothing new). */
function drawShelf(m: ShelfModel): void {
  if (!LAMPS.has(m)) { let lamp: THREE.SpotLight | null = null; m.scene.traverse(o => { if ((o as THREE.SpotLight).isSpotLight && o.castShadow) lamp = o as THREE.SpotLight; }); LAMPS.set(m, lamp ? { lamp, watch: createShadowWatch(m.scene, m.camera, lamp) } : null); }
  const held = LAMPS.get(m);
  if (held) { const isStill = held.watch.isStill(LAMP_SETTINGS) && isCpuCut(); held.lamp.shadow.autoUpdate = !isStill; }
  drawPicture(m.renderer, m.picture, m.scene, m.camera);
  SHELF_DRAWS.full++; SHELF_DRAWS.last = 'full';
}

/** The CPU ms of one whole draw of shelf `m`, `n` times in a row (the measures', tools/shelfRedraw.mjs; its lamp's
 * shadow held: three draws a shadow map once a frame at most). */
function timeDraws(m: ShelfModel, n: number): { full: number } {
  const t = performance.now();
  for (let k = 0; k < n; k++) drawShelf(m);
  return { full: +((performance.now() - t) / n).toFixed(3) };
}

/** The shelf `model` in `host`: `pick(k)` called with the asset's index when its stand or key is pressed; an empty
 * stand opens the store of `shop` (src/ui/shelf/storeUi.ts), `buy(id)` called for an item bought. Returns how to place
 * it in a view's overlay, follow the fleet, show each frame's panels, and free it. */
export function mountUnitShelf(model: ShelfModel, host: HTMLElement, first: readonly AssetSpec[], pick: (k: number) => void, shop: { items: readonly StoreItem[]; buy: (id: string) => void; onOpen?: (isOpen: boolean) => void }, signal: AbortSignal) {
  host.className = 'shelf';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2';
  const { stands, card, camera: own, picture } = model;
  /** How many bays are open: the rules' stands (BALANCE.fleet.stands), the shelf's at most. */
  let open = stands.length;
  let camera: THREE.PerspectiveCamera | null = null, assets = first, isStale = true, placedW = 0, placedH = 0, away = isHudAway() ? 1 : 0;
  const rect = { left: 0, top: 0, w: 0, h: 0 };
  const slots: Slot[] = stands.map(() => ({ id: '', unit: null, stores: [], storeScales: [], smoke: Array.from({ length: SMOKES }, smokeOf), points: [], paint: null, isGun: false, ringKey: '', flapKey: '', isBuilt: false, parts: noParts(), trail: trailOf(), glow: Array.from({ length: SMOKES }, glowOf), fire: fireOf(), m: moment() }));
  slots.forEach((s, k) => {
    for (const t of s.smoke) { t.position.set(standX(k) - 0.02, BED.top + 0.06, -0.12); model.scene.add(t); }
    model.scene.add(s.trail);
    for (const g of s.glow) { g.visible = false; model.scene.add(g); }
    model.scene.add(s.fire.glow, s.fire.core, ...s.fire.rings);
  });
  // The presses: a block over the ruler (none reaches the map), a button over each slot; the number keys.
  const block = addPressBlock(host);
  const buttons = stands.map((_, k) => addHitButton(host, { stand: String(k) }, { onPress: () => { if (k < assets.length) pick(k); else if (k < open) store.toggle(); } }));
  // The store, from an empty slot (or R while one is empty): the ruler's bottom leaf.
  const store = createStoreUi(model, shop.items, shop.buy, () => Math.min(assets.length, stands.length - 1), host, signal, shop.onOpen);
  bindKeys('shelf', shelfKeys({ canStore: () => assets.length < open, toggleStore: () => store.toggle(), count: () => Math.min(assets.length, stands.length), pick }), signal);
  const v = new THREE.Vector3(), box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  /** The screen's box, px, of the ruler's points (x, z) at its top, in its picture at `rect` (written into `box`). */
  const boxOf = (xs: readonly number[], zs: readonly number[]) => {
    box.x0 = box.y0 = Infinity; box.x1 = box.y1 = -Infinity;
    for (const x of xs) for (const z of zs) {
      v.set(x, BED.top, z).project(own);
      const sx = rect.left + ((v.x + 1) / 2) * rect.w, sy = rect.top + ((1 - v.y) / 2) * rect.h;
      box.x0 = Math.min(box.x0, sx); box.x1 = Math.max(box.x1, sx); box.y0 = Math.min(box.y0, sy); box.y1 = Math.max(box.y1, sy);
    }
    return box;
  };
  /** The ruler placed: its picture sized to its box in the screen's pixels, its card at the bottom (room for the watch
   * at its left), the presses over the ruler and its slots. */
  const place = () => {
    if (!camera) return;
    const h = Math.round(SHELF_PLACE.share * innerHeight), w = Math.round(h * SHELF_PLACE.aspect);
    Object.assign(rect, { left: Math.round(SHELF_PLACE.leftShare * innerHeight), top: innerHeight - SHELF_PLACE.bottom - h, w, h });
    const { w: pw, h: ph } = pictureSize();
    // (Kept at its size through a small change, the card scaling it: a target sized again is disposed (three's setSize)
    // and the shelf's every material built once more, as a window made fullscreen in the dive would. Made again only
    // past PICTURE_KEEP of its size either way.)
    if (isResized(picture, pw, ph)) { picture.setSize(pw, ph); isStale = true; }
    // (The block over the ruler and the counter at its end: the open leaf's presses are the store's.)
    const r = boxOf([RULER.left, RULER.right + 0.22], [RULER.far, RULER.near]);
    Object.assign(block.style, { left: `${r.x0}px`, top: `${r.y0 - 0.05 * h}px`, width: `${r.x1 - r.x0}px`, height: `${innerHeight - r.y0 + 0.05 * h}px` });
    stands.forEach((_, k) => {
      const b = boxOf([standX(k) - SHELF.pitch / 2, standX(k) + SHELF.pitch / 2], [RULER.far, RULER.near]);
      Object.assign(buttons[k]!.style, { left: `${b.x0}px`, top: `${b.y0 - 0.05 * h}px`, width: `${b.x1 - b.x0}px`, height: `${b.y1 - b.y0 + 0.05 * h}px` });
    });
  };
  /** The card where the shelf stands now, `drop` px below its place (as the HUD comes and goes), in the overlay
   * camera's frame (its origin, looking down −Z), through the camera's own aspect. */
  const placeCard = (drop: number) => put(card, rect.left, rect.top + drop, rect.w, rect.h);
  const putRect: ScreenRect = { left: 0, top: 0, w: 0, h: 0 };
  /** Card `c` over the screen's box (`left`, `top`, `w`, `h`), px, in the overlay camera's frame (its origin, looking
   * down -Z), through the camera's own aspect. */
  function put(c: THREE.Object3D, left: number, top: number, w: number, h: number): void {
    if (!camera) return;
    putRect.left = left; putRect.top = top; putRect.w = w; putRect.h = h;
    placeCardOnScreen(c, camera, putRect, SHELF_PLACE.depth, CARD_BOTTOM_LEFT);
  }
  /** The stands made to follow `list`: each asset on its stand in order, its desk model loaded once. */
  const rebuild = (list: readonly AssetSpec[]) => {
    assets = list;
    // (A built model leaving its stand goes back to the ready models, whole and lit, for its kind's next stand: an
    // aircraft lost and joined again, or the stands moved up one, was a new desk model built in the battle, 60 to 150
    // ms on the 3070, profile-1's hitches at 36.1, 44.1, 45.1 and 54.6 s. All given back before any is taken.)
    slots.forEach((s, k) => {
      if (s.id === (list[k]?.id ?? '') || !s.unit) return;
      const kind = s.unit.userData.shelfModel as string | undefined;
      model.scene.remove(s.unit);
      if (kind && s.isBuilt && s.paint && !model.ready.has(kind)) {
        for (const o of s.stores) if (o.userData.rest) o.scale.copy(o.userData.rest as THREE.Vector3);
        if (s.paint.damage) s.paint.damage.value = 0;
        s.paint.light.value = 1;
        s.unit.visible = true;
        model.ready.set(kind, { g: s.unit, paint: s.paint });
      }
      s.unit = null;
    });
    slots.forEach((s, k) => {
      const a = list[k];
      if (s.id === (a?.id ?? '')) return;
      Object.assign(s, { id: a?.id ?? '', stores: [], storeScales: [], points: [], paint: null, ringKey: '', flapKey: '', isBuilt: false, parts: noParts(), m: moment() });
      const id = a ? modelOf(a) : undefined;
      if (!a) return;
      // (Its tag: the callsign the marks write, an aircraft's whole name, a battery's first word; its key number.)
      stands[k]!.label(a.pass ? a.name : a.name.split(' ')[0]!, k + 1);
      if (!id) return;
      s.isGun = isGunOf(a);
      // (Its kind's ready model when one is left (loadShelf), shown at once: nothing built in the battle.)
      const pooled = model.ready.get(id);
      if (pooled) model.ready.delete(id);
      void (pooled ? Promise.resolve(pooled.g) : deskModel(id, SHELF.pitch * (s.isGun ? 0.95 : SHELF.unit)).then(d => { if (d) layInCutOut(d); return d; })).then(async g => {
        if (!g || s.id !== a.id || signal.aborted) { if (g && pooled) model.ready.set(id, pooled); return; }
        // (Its own paint, an aircraft's damage mask on it, before its pipelines are built.)
        const paint = pooled?.paint ?? await scorched(g, id, model.renderer);
        if (s.id !== a.id || signal.aborted) return;
        mergeModel(g);
        s.paint = paint; s.parts = movingOf(g);
        s.unit = g; g.rotation.order = 'YXZ'; g.userData.shelfModel = id;
        for (const o of storesOf(g)) { s.stores.push(o); o.userData.rest ??= o.scale.clone(); }
        s.storeScales = (g.userData.storeScales as number[][] | undefined) ?? [];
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
  (window as unknown as { __shelf?: unknown }).__shelf = { moments: () => slots.map(s => ({ id: s.id, isGun: s.isGun, flight: s.m.flight, isOn: s.m.wasOn, low: s.m.low, firedAt: s.m.firedAt, readyAt: s.m.readyAt, now: performance.now() / 1000, spins: s.parts.spin.length, stores: s.stores.length, storesShown: s.stores.filter(o => o.visible).length, flapKey: s.flapKey })), draws: () => ({ ...SHELF_DRAWS }), timeDraws: (n: number) => timeDraws(model, n) };
  let shown = '';
  // (The measures' switch changes what the shelf is drawn with: drawn again at once, cpuCut.ts.)
  followCpuCut(() => { isStale = true; });
  return {
    /** Places the shelf in a view's overlay (its camera; the card in its scene). */
    attach(overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera }) { camera = overlay.camera; if (!model.group.parent) overlay.scene.add(model.group); placedW = 0; },
    rebuild,
    /** Each stand's look for this frame, and the money's and the stars' ends, from the panels' model: no words. */
    update(views: readonly AssetView[], purse: { money: number; stars: readonly StarView[]; shop: readonly StoreView[]; turnarounds?: readonly (RearmView | undefined)[]; cooldowns?: readonly (CooldownView | undefined)[]; stands?: number }) {
      const now = performance.now() / 1000;
      // (The rules' stands, the shelf's at most: a bay past them closed, no recess, no store.)
      open = Math.min(stands.length, purse.stands ?? stands.length);
      // (A card's print, the money's, a star's or a tag's, lands a moment after its change: the whole shelf drawn then.)
      let key = `${LABEL_PRINTS.count}|`, isMoving = model.ends.money.show(purse.money, now);
      slots.forEach((s, k) => { isMoving = show(s, stands[k]!, k, views[k], purse.turnarounds?.[k], purse.cooldowns?.[k], k < open, now) || isMoving; key += `${s.ringKey}|`; });
      // Away while the HUD is away (the dive not landed): the shelf below the screen's edge, rising as it lands.
      const was = away;
      away = Math.min(1, Math.max(0, away + (isHudAway() ? 0.05 : -0.05)));
      if (camera && (innerWidth !== placedW || innerHeight !== placedH || away !== was)) { placedW = innerWidth; placedH = innerHeight; place(); const drop = away * away * (rect.h + SHELF_PLACE.bottom + 4); placeCard(drop);
        // (The edge chips stand on the shelf, never on its labels: edgeChip.ts.)
        setFloor('shelf', { left: rect.left, top: rect.top + drop, right: rect.left + rect.w, bottom: innerHeight }); }
      if (camera) isMoving = store.update(purse.shop, assets.length < open, { ...rect, drop: away * away * (rect.h + SHELF_PLACE.bottom + 4) }) || isMoving;
      // (Lit as the battle is: the OPTIONS' LIGHTING, switched live.)
      if (lightShelfBy(model.scene, isProjectorLit())) isStale = true;
      if (shelfDrawOf({ isStale, isMoving, isHeld: isShelfDrawnAlways(), key: `${LABEL_PRINTS.count}|${key}`, shown }) === 'full') { shown = `${LABEL_PRINTS.count}|${key}`; isStale = false; drawShelf(model); }
    },
    /** Takes it out of the overlay and empties the host (the model stays for the page's next battle). */
    dispose() { setFloor('shelf', null); store.dispose(); model.group.removeFromParent(); host.replaceChildren(); slots.forEach(s => { if (s.unit) model.scene.remove(s.unit); for (const t of [...s.smoke, s.trail, ...s.glow, s.fire.core, s.fire.glow, ...s.fire.rings]) t.removeFromParent(); }); },
  };
}
