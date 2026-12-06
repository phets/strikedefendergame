/**
 * The attack aircraft's window in the battle (a video game; a trial: src/render/cards/aircraftWindow.ts), hosted as one
 * of the battle's layers: on only in a build that asks for it (VITE_LOOK_WINDOW=1, so a commit is one game whatever is
 * on disk), which needs the A-10's model and damage map packed (packed/aircraft).
 *
 * The pane's place on the screen is a page element, transparent, over the canvas (its box round the slanted slab, kept
 * up each frame): the pointer over it is the window's, so the map's ground cursor leaves and the map's orders never see
 * a press there, as with any panel of the page (and a check that keeps clear of the panels sees it).
 *
 * @module
 */

import type * as THREE from 'three/webgpu';
import type { PickHandlers } from '../../view';
import type { HudModel } from '../../../game/hudModel';
import type { HeightFn } from '../../types';
import type { createLookScene } from '../lookScene';
import type { BattleLayer } from './battleLayers';
import { createAircraftWindow } from '../../cards/aircraftWindow';

/** The window as a battle layer, its picture drawn after each frame, or null when the build has none. */
export async function createAircraftWindowHost(renderer: THREE.WebGPURenderer, canvas: HTMLCanvasElement, look: Awaited<ReturnType<typeof createLookScene>>, camera: THREE.PerspectiveCamera, heightAt: HeightFn, picks: () => PickHandlers | null): Promise<{ layer: BattleLayer; renderPicture(): Promise<void> | void } | null> {
  const box = look.patch.box, centre = { x: box.x0 + box.size / 2, y: box.y0 + box.size / 2 };
  const a10 = import.meta.env.VITE_LOOK_WINDOW !== '1' ? {} : import.meta.glob<string>(['../../../../packed/aircraft/a10.glb', '../../../../packed/aircraft/a10_damage.ktx2'], { query: '?url', import: 'default', eager: true });
  const model = Object.entries(a10).find(([k]) => k.endsWith('.glb'))?.[1], damage = Object.entries(a10).find(([k]) => k.endsWith('.ktx2'))?.[1];
  if (import.meta.env.VITE_LOOK_WINDOW === '1' && !(model && damage)) throw new Error('VITE_LOOK_WINDOW=1: the aircraft window needs packed/aircraft/a10.glb and a10_damage.ktx2');
  const aircraftWindow = model && damage ? await createAircraftWindow(renderer, look.scene, look.overlay, camera, look.inset, centre, heightAt, { model, damage }).catch(() => null) : null;
  if (!aircraftWindow) return null;
  let winAsset = -1, lastHud: HudModel | undefined;
  const toNdc = (ev: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: ((ev.clientX - r.left) / r.width) * 2 - 1, y: -((ev.clientY - r.top) / r.height) * 2 + 1 }; };
  const pointerPad = document.body.appendChild(document.createElement('div'));
  pointerPad.style.cssText = 'position: fixed; left: 0; top: 0; width: 0; height: 0; background: transparent;';
  pointerPad.addEventListener('pointermove', ev => aircraftWindow.point(toNdc(ev)));
  pointerPad.addEventListener('pointerleave', () => aircraftWindow.point(null));
  pointerPad.addEventListener('pointerdown', ev => {
    ev.preventDefault();
    aircraftWindow.point(toNdc(ev));
    const what = aircraftWindow.clickTarget(), hud = lastHud, on = picks();
    if (!what || !hud || winAsset < 0 || !on) return;
    on.pickAsset(winAsset);
  });
  return {
    layer: {
      name: 'aircraft window',
      update: ({ s }) => {
        // The attack aircraft: the fleet's first HOG, the A-10 the window's model is (the trial's one window).
        lastHud = s.hud;
        winAsset = s.hud?.assets.findIndex(a => (a.spec.template ?? a.spec.id) === 'hog' && a.state.kind !== 'down') ?? -1;
        if (winAsset >= 0) aircraftWindow.update(s, winAsset, camera.aspect);
        const b = aircraftWindow.box(), r = canvas.getBoundingClientRect();
        Object.assign(pointerPad.style, { left: `${r.left + ((b.x0 + 1) / 2) * r.width}px`, top: `${r.top + ((1 - b.y1) / 2) * r.height}px`, width: `${((b.x1 - b.x0) / 2) * r.width}px`, height: `${((b.y1 - b.y0) / 2) * r.height}px` });
      },
      dispose: () => { aircraftWindow.dispose(); pointerPad.remove(); },
    },
    renderPicture: () => aircraftWindow.renderPicture(),
  };
}
