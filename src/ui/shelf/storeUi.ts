/**
 * The store's presses and placing (a video game; its look is src/ui/shelf/shelfStore.ts): opened by a press on an
 * empty stand of the shelf (or R while one is empty), it rises from behind the shelf above its left end; plain buttons
 * laid over its bays take the presses (the sound's `data-sound`, the checks' `data-store`); while it is open a press
 * anywhere else closes it and reaches nothing else. Escape closes it; so does the last empty stand filling.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { drawPicture, SHELF } from './shelfScene';
import { riseOf, seat, showBay, STORE, storeCard, storeScene, type StoreItem, type StoreView } from './shelfStore';

/** Where the shelf's card stands now, px, and how to put a card at a box of the screen in the view's overlay. */
export interface ShelfPlace { left: number; top: number; w: number; h: number; drop: number; put(card: THREE.Object3D, left: number, top: number, w: number, h: number): void }

/** The store for `items` on `renderer`, from 3D Models' files (`shelf`, `standsFile`) lit by `env`, its presses in
 * `host`: `buy(id)` called for a press on an item that can be bought. */
export function storeUi(renderer: THREE.WebGPURenderer, files: { shelf: THREE.Object3D; standsFile: THREE.Group; env: THREE.Texture }, items: readonly StoreItem[], buy: (id: string) => void, host: HTMLElement, signal: AbortSignal, onOpen: (isOpen: boolean) => void = () => {}) {
  const { scene, bays, width } = storeScene(items, files.shelf, files.standsFile, files.env);
  // (At the shelf's own scale: the shelf's camera's view, as high at its target, over the store's width.)
  const high = 2 * new THREE.Vector3(0, 1.45, 2.14).distanceTo(new THREE.Vector3(0, 0.075, 0)) * Math.tan((9.6 * Math.PI) / 360);
  const aspect = (width + 2 * STORE.margin) / high, { camera, picture, card } = storeCard(aspect);
  let isOpen = false, rise = 0, last = 0, isStale = true, shown = '';
  bays.forEach(b => { void seat(b, renderer, scene, camera).then(() => { isStale = true; }); });
  const views = new Map<string, StoreView>();
  // A press anywhere else while it is open: closes it, reaching nothing (laid under the shelf's own presses).
  const away = host.insertBefore(document.createElement('div'), host.firstChild);
  away.style.cssText = 'position:absolute;inset:0;pointer-events:auto;display:none';
  away.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); toggle(false); });
  const buttons = bays.map(b => {
    const el = host.appendChild(Object.assign(document.createElement('button'), { tabIndex: -1 }));
    el.style.cssText = 'position:absolute;pointer-events:auto;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none;display:none';
    el.dataset.store = b.item.id; el.dataset.sound = 'buy';
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      const v = views.get(b.item.id);
      b.pressAt = performance.now() / 1000; b.isRefused = !v?.isAffordable;
      if (!b.isRefused) buy(b.item.id);
    });
    return el;
  });
  // (Escape closes the store only: taken first, before the pause panel's and the watch's own Escape.)
  addEventListener('keydown', e => { if (e.code === 'Escape' && isOpen) { toggle(false); e.stopImmediatePropagation(); } }, { signal, capture: true });
  /** Opens or closes it (`on`, or the other way). */
  function toggle(on = !isOpen): void { if (on !== isOpen) onOpen(on); isOpen = on; isStale = true; }
  const v = new THREE.Vector3();
  return {
    card, toggle,
    /** Whether it is open. */
    isOpen: () => isOpen,
    /** It for this frame: the money's views of the shop `shop`, whether a stand is empty `hasRoom`, the shelf's place
     * `at`; its picture drawn when anything changed. */
    update(shop: readonly StoreView[], hasRoom: boolean, at: ShelfPlace): void {
      const now = performance.now() / 1000, dt = Math.min(0.1, now - (last || now));
      last = now;
      if (isOpen && !hasRoom) toggle(false);
      for (const s of shop) views.set(s.id, s);
      // (A bay that can't be bought sounds the refusal when pressed, not the buy latch: the audit of 2026-12-02, row 19.)
      buttons.forEach((el, k) => { const sound = views.get(bays[k]!.item.id)?.isAffordable ? 'buy' : 'refused'; if (el.dataset.sound !== sound) el.dataset.sound = sound; });
      const was = rise;
      rise = Math.min(1, Math.max(0, rise + (isOpen ? dt : -dt) / STORE.riseS));
      // (Larger than the shelf: sunk behind it, risen to stand on its top edge.)
      const shareUp = riseOf(rise), h = Math.round(at.h * STORE.scale), w = Math.round(h * aspect), top = at.top + at.drop - shareUp * (h - STORE.overlap * at.h);
      card.visible = rise > 0;
      if (card.visible) at.put(card, at.left, top, w, h);
      const dpr = devicePixelRatio || 1, pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
      if (picture.width !== pw || picture.height !== ph) { picture.setSize(pw, ph); isStale = true; }
      away.style.display = isOpen ? 'block' : 'none';
      let isMoving = rise !== was;
      bays.forEach((b, k) => {
        isMoving = showBay(b, views.get(b.item.id), now, dt) || isMoving;
        v.set(b.x, 0.06, -0.02).project(camera);
        const x = at.left + ((v.x + 1) / 2) * w, side = (SHELF.pitch / (width + 2 * STORE.margin)) * w;
        Object.assign(buttons[k]!.style, { display: isOpen && rise === 1 ? 'block' : 'none', left: `${x - side / 2}px`, top: `${top}px`, width: `${side}px`, height: `${h * 0.8}px` });
      });
      const key = bays.map(b => b.look).join();
      if (card.visible && (isStale || isMoving || key !== shown)) { shown = key; isStale = false; drawPicture(renderer, picture, scene, camera); }
    },
    /** Takes its presses out of the page. */
    dispose() { away.remove(); buttons.forEach(b => b.remove()); card.removeFromParent(); },
  };
}
