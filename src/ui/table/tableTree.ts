/**
 * The upgrade tree's presses and focus on the chapter screen (a video game's map room of sand tables, tableScreen.ts):
 * a press on a unit's shelf stand grows its tree (again: drops it; an unowned unit's tree all locked, a second press
 * buys it), a press on a lens or the refit cap picks it and a second buys it, each hit area's sound said ahead for what
 * its press does next, and the rest of the table blurred round the tree up (treeFocus.ts). The tree's state (the stand
 * whose tree is up, the lens picked) is the table's own (tableScene.ts `treeState`): this file only reads it.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { ChapterModel } from '../../game/outerModel';
import type { TableControls } from '../../game/stage';
import type { createHitLayer } from './hitLayer';
import type { TableScene } from './tableScene';
import { isBuyable, isSame, neededFirst, pressOn, pressStand, type Pickable } from './treeLook';
import { FOCUS } from './treeFocus';
import { TABLE_BLUR, TILT } from './tableUniforms';

/** What the tree's presses read and call on the screen. */
interface TreeDeps {
  /** The full table in focus (null: none built). */
  scene(): TableScene | null;
  hitLayer: ReturnType<typeof createHitLayer>;
  camera: THREE.PerspectiveCamera;
  controls: Pick<TableControls, 'buy' | 'buyTree'>;
  /** The chapter at its table. */
  chapterId(): string;
  /** Shows a chapter's model the outer loop gave back (a purchase). */
  show(next: ChapterModel): void;
  /** Whether the camera is on a move (the tilt-shift is the move's then). */
  isBusy(): boolean;
  /** The checks' hook: the focus's frames and depths written in. */
  hook: { focus?: number[] };
}

/** The tree's presses and focus. */
interface TableTree {
  /** The stand whose tree is up (null: none). */
  at(): string | null;
  /** The lens or refit cap picked on the tree up (null: none). */
  picked(): Pickable | null;
  /** The tree of stand `offer` up (null: down), nothing picked. */
  up(offer: string | null): void;
  /** A press on a lens or the refit cap (its button). */
  pressLens(el: HTMLElement): void;
  /** A press on shelf stand `offer`. */
  pressStand(offer: string): void;
  /** Each tree and stand press's sound said again for what it does next. */
  sounds(): void;
  /** The focus's blur set for this frame round the tree up. */
  focus(): void;
}

/** A lens button's pick: its path and step (`data-lens="a:2"`). */
const pickOf = (lens: string): Pickable => { const [path, k] = lens.split(':'); return { path, k: Number(k) } as Pickable; };

/** The tree's presses and focus over the screen's `deps`. */
export function createTableTree(deps: TreeDeps): TableTree {
  const { hitLayer, camera, controls } = deps;
  const state = () => deps.scene()?.treeState() ?? { at: null, picked: null };
  /** The tree up now. */
  const treeNow = () => { const scene = deps.scene(), at = state().at; return at && scene ? scene.treeOf(at) : null; };
  /** Each lens press's sound for what it does next: buy (picked, payable), pick (payable), or refused. */
  const setLensSounds = () => {
    const v = treeNow(), picked = state().picked;
    for (const h of hitLayer.hits) {
      const lens = h.el.dataset.lens;
      if (!lens || !v) continue;
      const what = pickOf(lens);
      h.el.dataset.sound = !isBuyable(v, what) ? 'refused' : isSame(picked, what) ? 'buy' : 'tile';
    }
  };
  /** Each stand's sound for what a press does next: its tree up (tile), or, its unowned tree up, buying it (buy, or
   * refused when too dear). */
  const setStandSounds = () => {
    const scene = deps.scene(), at = state().at;
    for (const h of hitLayer.hits) {
      const id = h.el.dataset.offer, o = id ? scene?.standOf(id) : null;
      if (!id || !o) continue;
      h.el.dataset.sound = at === id && !o.isHad ? (o.canBuy ? 'buy' : 'refused') : 'tile';
    }
  };
  const up = (offer: string | null) => { deps.scene()?.treeUp(offer, null); setLensSounds(); setStandSounds(); };
  const pressLens = (el: HTMLElement) => {
    const scene = deps.scene(), v = treeNow(), what = pickOf(el.dataset.lens!);
    if (!scene || !v) return;
    // (Refused: the tree stays as it is, the pick too; the lens shakes and the lens to buy first pulses, the press's
    // sound the refused one: no words. The owner's bug of 2026-12-02.)
    if (!isBuyable(v, what)) { scene.tree?.refuse(what, neededFirst(v, what)); return; }
    const { at, picked } = scene.treeState(), r = pressOn(v, picked, what);
    const next = r.buy ? controls.buyTree?.(v.asset, r.buy, deps.chapterId()) ?? null : null;
    if (next) deps.show(next);
    scene.treeUp(at, r.picked);
    setLensSounds();
  };
  /** A press on a stand: its tree up (an unowned unit's all locked, its price at the foot); again, an owned unit's tree
   * down, an unowned unit bought (pick-then-confirm). */
  const pressShelf = (offer: string) => {
    const scene = deps.scene(), at = state().at, o = scene?.standOf(offer);
    const r = pressStand(offer, at, !!o?.isHad, !!scene?.treeOf(offer), !!o?.canBuy);
    if (r.up !== at) up(r.up);
    if (r.buy) { const next = controls.buy(offer, deps.chapterId()); if (next) deps.show(next); }
    setStandSounds();
  };
  const frameOf = frameMeasure(camera);
  /** The focus on the tree up (treeFocus.ts): its crown's and its stand's frames on the screen and its depth, the blur
   * as far in as the tree has grown. */
  const focus = () => {
    const scene = deps.scene(), grown = scene?.tree?.grown() ?? 0, stand = scene?.treeStand() ?? null;
    FOCUS.amount.value = stand ? grown : 0;
    // (The look's tilt-shift eased off while a tree is up: the tree rises into the frame's top, which it blurs; the
    // focus blurs the rest.)
    if (!deps.isBusy()) TABLE_BLUR.value = TILT.table * (1 - FOCUS.amount.value);
    if (!stand || !scene?.tree) return;
    // (The crown's frame, from the standard lens up, and the unit's: the stands beside it on the shelf stay out of both.)
    const crownFar = frameOf(scene.tree.crown, FOCUS.crown.value, scene.tree.crownBox), unitFar = frameOf(stand, FOCUS.unit.value);
    FOCUS.far.value = Math.max(crownFar, unitFar) + 0.03;
    // (For the pictures' checks: the focus's frames and depths.)
    deps.hook.focus = [...FOCUS.crown.value.toArray(), ...FOCUS.unit.value.toArray(), crownFar, unitFar];
  };
  return {
    at: () => state().at, picked: () => state().picked, up, pressLens, pressStand: pressShelf,
    sounds: () => { setStandSounds(); setLensSounds(); }, focus,
  };
}

/** The frame on the screen, as `camera` sees it, of box `b` (in `o`'s frame; none: `o`'s world bounds) written into
 * `into` (x0, y0, x1, y1 from the top left, 0 to 1), returning its farthest view depth, m. */
function frameMeasure(camera: THREE.PerspectiveCamera): (o: THREE.Object3D, into: THREE.Vector4, b?: THREE.Box3) => number {
  const focusBox = new THREE.Box3(), corner = new THREE.Vector3(), inView = new THREE.Vector3();
  return (o, into, b) => {
    if (!b) focusBox.setFromObject(o);
    const box = b ?? focusBox;
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0, far = 0;
    for (let k = 0; k < 8; k++) {
      corner.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z);
      if (b) corner.applyMatrix4(o.matrixWorld);
      far = Math.max(far, -inView.copy(corner).applyMatrix4(camera.matrixWorldInverse).z);
      corner.project(camera);
      const u = (corner.x + 1) / 2, v = (1 - corner.y) / 2;
      x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
    }
    into.set(x0, y0, x1, y1);
    return far;
  };
}
