/**
 * The store's presses and its leaf (a video game; its look is src/ui/shelf/shelfStore.ts, the leaf ruler.ts): opened
 * by a press on an empty slot of the ruler (or R while one is empty), the purchase leaf slides out from under the
 * ruler; plain buttons laid over its bays take the presses (the sound's `data-sound`, the checks' `data-store`); while
 * it is open a press anywhere else closes it and reaches nothing else. Escape closes it; so does the last empty slot
 * filling. A bought model is carried from its bay into the first empty slot, and the leaf slides back under.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { BED } from './foamBed';
import { CUT } from './cutOut';
import { standX } from './shelfScene';
import { storeKeys } from './shelfKeys';
import { bindKeys } from '../keymap';
import { baysOf, riseOf, seatUnit, showBay, STORE, type Bay, type StoreItem, type StoreView } from './shelfStore';
import { addHitButton } from '../hitButton';
import type { Leaf } from './ruler';

/** Where the ruler's picture stands now, px (its box and how far it has dropped as the HUD leaves). */
interface ShelfPlace { left: number; top: number; w: number; h: number; drop: number }
/** The ruler's scene as the store draws into it: its scene, camera, renderer and purchase leaf. */
interface RulerParts { scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGPURenderer; leaf: Leaf }

/** The store for `items` on the ruler `m`, its presses in `host`: `buy(id)` called for a press on an item that can be
 * bought; `slotFor()` the slot a bought unit goes to (the first empty one). */
export function createStoreUi(m: RulerParts, items: readonly StoreItem[], buy: (id: string) => void, slotFor: () => number, host: HTMLElement, signal: AbortSignal, onOpen: (isOpen: boolean) => void = () => {}) {
  const { leaf } = m, bays: Bay[] = baysOf(items, leaf.bayX);
  let isOpen = false, rise = 0, last = 0;
  /** A bought bay's model on its way into a slot: the bay, the slot, when it left. */
  let carry: { bay: Bay; slot: number; at: number } | null = null;
  bays.forEach(b => { void seatUnit(b, leaf.group, leaf.bayZ, m.renderer, m.scene, m.camera); });
  const views = new Map<string, StoreView>();
  // A press anywhere else while it is open: closes it, reaching nothing (laid under the ruler's own presses).
  const away = host.insertBefore(document.createElement('div'), host.firstChild);
  away.style.cssText = 'position:absolute;inset:0;pointer-events:auto;display:none';
  away.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); toggle(false); });
  const buttons = bays.map(b => addHitButton(host, { store: b.item.id, sound: 'buy' }, {
    extra: 'display:none',
    onPress: () => {
      const v = views.get(b.item.id);
      b.pressAt = performance.now() / 1000; b.isRefused = !v?.isAffordable;
      if (b.isRefused || carry) return;
      carry = { bay: b, slot: slotFor(), at: b.pressAt };
      buy(b.item.id);
    },
  }));
  // (Escape closes the store only: taken before the pause panel's and the watch's own Escape, src/ui/keymap.ts.)
  bindKeys('store', storeKeys({ isOpen: () => isOpen, close: () => toggle(false) }), signal);
  /** Opens or closes it (`on`, or the other way). */
  function toggle(on = !isOpen): void { if (on !== isOpen) onOpen(on); isOpen = on; }
  const v = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3();
  const prices = bays.map(b => ({ price: b.item.price, isShort: false, isGone: false }));
  /** Bay `b`'s (index `k`) press box over the ruler's picture at `at`, px. */
  const place = (b: Bay, k: number, at: ShelfPlace) => {
    v.set(b.x, 0.04, leaf.bayZ).applyMatrix4(leaf.group.matrixWorld).project(m.camera);
    const x = at.left + ((v.x + 1) / 2) * at.w, y = at.top + at.drop + ((1 - v.y) / 2) * at.h, side = 0.26 * at.h;
    Object.assign(buttons[k]!.style, { display: isOpen && rise === 1 && !carry ? 'block' : 'none', left: `${x - side * 0.75}px`, top: `${y - side * 0.6}px`, width: `${side * 1.5}px`, height: `${side * 1.2}px` });
  };
  return {
    toggle,
    /** Whether it is open. */
    isOpen: () => isOpen,
    /** It for this frame: the money's views of the shop `shop`, whether a slot is empty `hasRoom`, the ruler's place
     * `at`; whether anything of it moved (the ruler's picture drawn again then). */
    update(shop: readonly StoreView[], hasRoom: boolean, at: ShelfPlace): boolean {
      const now = performance.now() / 1000, dt = Math.min(0.1, now - (last || now));
      last = now;
      if (isOpen && !hasRoom && !carry) toggle(false);
      for (const s of shop) views.set(s.id, s);
      const was = rise;
      rise = Math.min(1, Math.max(0, rise + (isOpen ? dt : -dt) / STORE.riseS));
      leaf.pose(riseOf(rise));
      leaf.group.updateMatrixWorld(true);
      away.style.display = isOpen ? 'block' : 'none';
      let isMoving = rise !== was;
      bays.forEach((b, k) => {
        isMoving = showBay(b, views.get(b.item.id), now) || isMoving;
        const p = prices[k]!;
        p.isShort = b.look !== 'open'; p.isGone = carry?.bay === b;
        // (A model stands on the leaf only once it is out from under the ruler.)
        if (b.model && carry?.bay !== b) b.model.visible = leaf.isOut(leaf.bayZ + 0.1);
        place(b, k, at);
      });
      leaf.paint(prices);
      if (carry) isMoving = carried(now) || true;
      return isMoving;
    },
    /** Takes its presses out of the page. */
    dispose() { away.remove(); buttons.forEach(b => b.remove()); },
  };
  /** The bought model carried in an arc from its bay into its slot; at the end it goes back to its bay and the leaf
   * slides back under. Whether it still flies. */
  function carried(now: number): boolean {
    const c = carry!, g = c.bay.model, t = Math.min(1, (now - c.at - STORE.hopS * 0.5) / STORE.carryS);
    if (!g) { carry = null; return false; }
    if (t < 0) return true;
    const e = t * t * (3 - 2 * t);
    from.set(c.bay.x, 0, leaf.bayZ).applyMatrix4(leaf.group.matrixWorld);
    to.set(standX(c.slot), BED.top, CUT.z);
    g.position.lerpVectors(from, to, e).sub(leaf.group.position); g.position.y += Math.sin(Math.PI * e) * 0.16;
    if (t < 1) return true;
    g.position.set(c.bay.x, 0, leaf.bayZ); carry = null; toggle(false);
    return false;
  }
}
