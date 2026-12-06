/**
 * The aircraft's window (the owner's idea, a trial: "the aircraft cards as picture-in-picture displays of the aircraft
 * showing what it's doing. Hovering might rotate the aircraft model in such a way as to allow weapon selection. Any
 * frame that is overlayed on the 3d world should have a 3d appearance by being slanted/perspective"): one live view of
 * the attack aircraft from a chase camera, on a pane standing in the scene's perspective at the bottom of the screen.
 *
 * - **What it shows**: 3D MODELS' aircraft (packed/aircraft/a10.glb) in the world, on its own layer (only this camera
 *   sees it): circling over the rear of the map while ready; on its pass when ordered (the snapshot's pose); gone while
 *   rearming (the pane dims, a ring fills); falling when shot down. Its spent stores hidden, its damage through its mask.
 * - **The pane**: a slab with thickness and a soft shadow, tilted back, drawn over the finished frame (no haze or
 *   occlusion on it); it lags the main camera's turns a little (parallax); it turns to face the player when the
 *   aircraft is picked.
 * - **Hover**: the chase camera swings under the aircraft to show its load; the store under the pointer lights; a click
 *   picks that weapon (the store's `extras.weapon`), a click elsewhere on the pane picks the aircraft. No words; a
 *   number only for the cannon, whose rounds cannot be seen.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { atan, float, normalView, positionViewDirection, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { createGltfLoader, ktx2Loader } from '../core/ktx2';
import type { AircraftPose, Snapshot } from '../view';
import type { AssetView } from '../../game/hudModel';

/** The layer only the window's camera sees the aircraft on. */
const WINDOW_LAYER = 2;
/** The model's drawn size over the real aircraft's (the vehicles' and houses' 1.5). */
const SCALE = 1.5;
/** The pane: its share of the screen's height, its width over its height, its thickness, its tilt back (rad), its
 * distance in front of the camera (m), the render target's size (px). */
const PANE = { share: 0.22, aspect: 1.6, thick: 0.09, tilt: 0.62, depth: 4, px: [512, 320] as [number, number] } as const;
/** Ready: the circle it flies over the rear of the map (its middle offset from the patch's middle, radius, height
 * over the ground, period). */
const ORBIT = { north: 700, radius: 900, height: 450, period: 46 } as const;
/** The store nodes: their weapon in extras. */
type Store = { node: THREE.Object3D; weapon: string; round: number; mats: THREE.MeshStandardNodeMaterial[]; rest: THREE.Vector3; lift: number };

/** The window over the main `scene`, its pane in `overlay` (laid over the finished frame, with its own camera), drawn by
 * `renderer`; `camera` the world's (the pane lags its turns); `inset` renders the scene from a camera into a
 * target; `centre` the patch's middle (the rules' frame); `heightAt` the drawn ground. */
export async function createAircraftWindow(renderer: THREE.WebGPURenderer, scene: THREE.Scene, overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera }, camera: THREE.PerspectiveCamera, inset: (c: THREE.Camera, t: THREE.RenderTarget) => Promise<void>, centre: { x: number; y: number }, heightAt: (x: number, y: number) => number, urls: { model: string; damage: string }) {
  const gltf = await createGltfLoader().loadAsync(urls.model), damageMap = await ktx2Loader(renderer).loadAsync(urls.damage);
  const root = gltf.scene, near = root.getObjectByName('near')!;
  for (const name of ['middle', 'far']) { const o = root.getObjectByName(name); if (o) o.visible = false; }
  const damage = uniform(0), lit = new Map<THREE.Material, THREE.Node>();
  // The model's material with its damage (soot and scorch darken where the mask's value is under the damage; holes
  // black) and a light for a store under the pointer.
  const dressed = (src: THREE.MeshStandardMaterial, store: boolean): THREE.MeshStandardNodeMaterial => {
    const material = new THREE.MeshStandardNodeMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, aoMap: src.aoMap });
    const mask = texture(damageMap, uv()), base = texture(src.map!, uv());
    const soot = step(mask.g, damage).mul(0.6), scorch = step(mask.b, damage).mul(0.35), hole = step(mask.r, damage);
    material.colorNode = base.rgb.mul(float(1).sub(soot).mul(float(1).sub(scorch))).mul(float(1).sub(hole.mul(0.92)));
    // A store's light: a bright rim where its surface turns from the eye, and a glow (the one under the pointer
    // strongly, the picked weapon's softly, so the pick stays marked after the pointer leaves).
    if (store) { const glow = uniform(0); lit.set(material, glow); const rim = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(1.6); material.emissiveNode = vec3(1, 0.72, 0.3).mul(glow.mul(rim.mul(2.5).add(0.25))); }
    return material;
  };
  const stores: Store[] = [];
  near.traverse(o => {
    const weapon = (o.userData as { weapon?: string }).weapon;
    if (weapon) stores.push({ node: o, weapon, round: (o.userData as { round?: number }).round ?? 1, mats: [], rest: o.position.clone(), lift: 0 });
  });
  near.traverse(o => {
    o.layers.set(WINDOW_LAYER);
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = false;
    const s = stores.find(q => q.node === m || q.node.getObjectById(m.id));
    if ((m.material as THREE.Material).name === 'a10_muzzle_flash') { m.visible = false; return; }
    m.material = dressed(m.material as THREE.MeshStandardMaterial, !!s);
    if (s) s.mats.push(m.material as THREE.MeshStandardNodeMaterial);
  });
  root.scale.setScalar(SCALE);
  scene.add(root);
  // A soft fill from below and in front, on the window's layer (only its camera's), as strong as the camera has swung
  // under: seen from below against the sky the load was a black silhouette.
  const fill = new THREE.DirectionalLight(0xfff2e0, 0);
  fill.layers.set(WINDOW_LAYER);
  fill.target = root;
  scene.add(fill);

  // The chase camera and its picture.
  const chase = new THREE.PerspectiveCamera(32, PANE.aspect, 2, 30000);
  chase.layers.enable(WINDOW_LAYER);
  const target = new THREE.RenderTarget(PANE.px[0], PANE.px[1], { type: THREE.HalfFloatType, samples: 4 });
  // The pane, over the finished frame: its face the picture (dimmed, with a ring filling, while rearming), its edges
  // dark metal, its shadow a soft dark round behind.
  const dim = uniform(0), ring = uniform(0), under = uniform(0);
  const face = new THREE.MeshBasicNodeMaterial({ depthTest: false, fog: false });
  const d = uv().sub(0.5).mul(vec2(PANE.aspect, 1)), r = d.length(), arc = atan(d.y, d.x).div(Math.PI * 2).add(0.5);
  const isRing = step(0.2, r).mul(step(r, 0.24)).mul(step(arc, ring)).mul(dim.greaterThan(0).select(float(1), float(0)));
  // (The render target's rows run the other way from the canvas's.)
  const pic = texture(target.texture, vec2(uv().x, float(1).sub(uv().y))).rgb;
  // From below, the bright sky darkened (the load reads against it); a dark bezel round the picture.
  const sky = smoothstep(0.35, 0.9, pic.dot(vec3(0.3, 0.55, 0.15))).mul(under).mul(0.6);
  const bez = vec2(uv().x.min(float(1).sub(uv().x)).mul(PANE.aspect), uv().y.min(float(1).sub(uv().y))), inner = smoothstep(0.025, 0.04, bez.x.min(bez.y));
  face.colorNode = pic.mul(float(1).sub(sky)).mul(float(1).sub(dim.mul(0.75))).add(vec3(1, 0.75, 0.35).mul(isRing)).mul(inner.mul(0.92).add(0.08));
  const edge = new THREE.MeshBasicNodeMaterial({ color: 0x1c1f22, depthTest: false, fog: false });
  // (Its origin on its bottom edge: it stands on the screen's bottom and tilts back from there.)
  const slab = new THREE.Mesh(new THREE.BoxGeometry(PANE.aspect, 1, PANE.thick).translate(0, 0.5, 0), [edge, edge, edge, edge, face, edge]);
  const shadowMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false });
  shadowMaterial.colorNode = vec3(0, 0, 0);
  // A contact shadow on the scene under its foot: dark at the edge it stands on, fading behind it.
  shadowMaterial.opacityNode = float(1).sub(uv().sub(vec2(0.5, 0.75)).mul(vec2(2, 2.6)).length()).clamp(0, 1).pow(1.2).mul(0.7);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(PANE.aspect * 1.25, 0.7), shadowMaterial);
  // The cannon's rounds: a digit on a small plate (the one number on the pane).
  const digits = digitTexture(), plateMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, fog: false });
  const digit = uniform(0);
  const cell = texture(digits, uv().mul(vec2(0.1, 1)).add(vec2(digit.mul(0.1), 0)));
  plateMaterial.colorNode = cell.rgb;
  plateMaterial.opacityNode = cell.a;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.2), plateMaterial);
  plate.position.set(PANE.aspect / 2 - 0.12, 0.14, 0.05);
  slab.add(plate);
  const pane = new THREE.Group();
  // (Lying on the ground's plane at its foot, behind it.)
  shadow.position.set(0.04, 0.02, -0.12);
  shadow.rotation.x = -1.2;
  pane.add(shadow, slab);
  for (const o of [shadow, slab, plate]) o.renderOrder = o === shadow ? 50 : 51;
  overlay.scene.add(pane);

  // The pointer over the pane: its place on the picture, and the store under it.
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector2();
  let pointer: { x: number; y: number } | null = null, over: Store | null = null, isOver = false;
  const lag = new THREE.Vector2(), drag = new THREE.Vector2(), lastQ = new THREE.Quaternion().copy(camera.quaternion);
  let swing = 0, face0 = 0, grow = 0, view: AssetView | null = null, wasPose: AircraftPose | null = null, gone = 0;
  const q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), back = new THREE.Vector3(), up2 = new THREE.Vector3(), look = new THREE.Vector3(), corner = new THREE.Vector3();

  /** The pane placed in front of `camera`, tilted, lagging its turns. */
  const placePane = (canvasAspect: number) => {
    const oc = overlay.camera, h = 2 * PANE.depth * Math.tan((oc.fov * Math.PI) / 360), w = h * canvasAspect, size = PANE.share * h;
    // The camera's turn since the last frame drags the pane a little (and it springs back).
    q.copy(lastQ).invert().multiply(camera.quaternion);
    e.setFromQuaternion(q);
    lag.multiplyScalar(0.86).add(drag.set(e.y, -e.x).multiplyScalar(PANE.depth * 0.6));
    lastQ.copy(camera.quaternion);
    // (Picked it turns to face the player; hovered it also grows: the aircraft is nearly always the one picked.)
    face0 += ((view?.isPicked || isOver ? 1 : 0) - face0) * 0.15;
    grow += ((isOver ? 1 : 0) - grow) * 0.15;
    // (In the overlay camera's frame: the origin, looking down −Z.)
    // (Right of the bottom's middle: the game's cards stand at the left, its next-wave chip in the middle.)
    // (Low and to the side: a press on it is the window's, so it keeps clear of where passes are drawn.)
    // (At the left, standing above the game's cards (their row's top about 22 % of the height up), its left edge a
    // little in from the screen's: the right and the middle are where the columns come in and passes are drawn.)
    pane.position.set(-w / 2 + size * (1 + 0.3 * grow) * (PANE.aspect / 2 + 0.2) + lag.x, -h / 2 + h * 0.255 + lag.y, -PANE.depth);
    pane.quaternion.setFromEuler(e.set(-PANE.tilt * (1 - face0), 0.22 * (1 - face0), 0));
    pane.scale.setScalar(size * (1 + 0.06 * face0 + 0.3 * grow));
    pane.updateMatrixWorld(true);
  };

  /** The aircraft placed: on its pass (the snapshot's pose), else circling over the rear of the map. */
  const placeModel = (pose: AircraftPose | null, time: number) => {
    let x: number, y: number, z: number, heading: number, bank: number;
    if (pose) {
      ({ x, y, z, heading } = pose);
      const turn = wasPose ? Math.atan2(Math.sin(pose.heading - wasPose.heading), Math.cos(pose.heading - wasPose.heading)) : 0;
      bank = THREE.MathUtils.clamp(turn * 25, -1, 1);
      // Falling: nose down.
      if (pose.health <= 0) bank = 0.9;
    } else {
      const a = (time / ORBIT.period) * Math.PI * 2, cx = centre.x, cy = centre.y + ORBIT.north;
      x = cx + Math.sin(a) * ORBIT.radius; y = cy + Math.cos(a) * ORBIT.radius;
      z = heightAt(x, y) + ORBIT.height; heading = a + Math.PI / 2; bank = 0.45;
    }
    const pitch = pose && pose.health <= 0 ? -0.7 : 0;
    root.position.set(x, z, -y);
    root.quaternion.setFromEuler(e.set(pitch, -heading, -bank, 'YXZ'));
    root.updateMatrixWorld(true);
    // The chase camera: behind and above, swung under the aircraft while the pointer is over the pane.
    swing += ((isOver ? 1 : 0) - swing) * 0.12;
    const L = 16.26 * SCALE;
    // (From below and a little to the side and ahead: the load seen whole, the sun reaching some of it.)
    back.set(THREE.MathUtils.lerp(0, L * 0.35, swing), THREE.MathUtils.lerp(L * 0.35, -L * 0.8, swing), THREE.MathUtils.lerp(L * 1.9, L * 0.25, swing)).applyQuaternion(root.quaternion);
    fill.position.copy(root.position).add(up2.set(0, -L * 3, -L * 2).applyQuaternion(root.quaternion));
    fill.intensity = 3.2 * swing;
    under.value = swing;
    chase.position.copy(root.position).add(back);
    // (Rolling only part way with the bank: a horizon tipped all the way was hard to read.)
    chase.up.set(0, 1, 0).lerp(up2.set(0, 1, 0).applyQuaternion(root.quaternion), 0.35).normalize();
    chase.lookAt(look.copy(root.position));
    chase.updateMatrixWorld();
    wasPose = pose;
  };

  return {
    /** The window's state for this frame from the snapshot: the asset `k` of the hud. */
    update(s: Snapshot, k: number, canvasAspect: number) {
      view = s.hud?.assets[k] ?? null;
      const id = view?.spec.id, state = view?.state.kind;
      const pose = s.aircraft.find(a => a.asset === id) ?? null;
      gone = state === 'rearming' || state === 'arriving' || (state === 'down' && !pose) ? 1 : 0;
      dim.value = gone;
      ring.value = view && (view.state.kind === 'rearming' || view.state.kind === 'arriving') ? view.state.done : 0;
      damage.value = view?.hp ? 1 - view.hp.now / Math.max(1, view.hp.max) : 0;
      // Its stores: only its one weapon's, and those while it has at least their round left (the gun always).
      const w = view && view.weapon.spec.id !== 'gau8' ? view.weapon : null;
      for (const st of stores) st.node.visible = st.weapon === 'gau8' || (!!w && st.weapon === w.spec.id && w.rounds >= st.round);
      const gun = view?.weapon.spec.id === 'gau8' ? view.weapon : undefined;
      digit.value = Math.min(9, gun?.rounds ?? 0);
      plate.visible = !!gun;
      root.visible = !gone;
      placeModel(pose ?? null, s.clock.time);
      placePane(canvasAspect);
      // The store under the pointer.
      over = null;
      isOver = false;
      if (pointer) {
        ndc.set(pointer.x, pointer.y);
        ray.setFromCamera(ndc, overlay.camera);
        const h = ray.intersectObject(slab, false)[0];
        if (h?.uv && typeof h.faceIndex === 'number' && Math.floor(h.faceIndex / 2) === 4) {
          isOver = true;
          hit.set(h.uv.x * 2 - 1, h.uv.y * 2 - 1);
          ray.setFromCamera(hit, chase);
          ray.layers.set(WINDOW_LAYER);
          const sh = ray.intersectObject(near, true).find(i => i.object.visible);
          over = sh ? stores.find(st => st.node === sh.object || st.node.getObjectById(sh.object.id)) ?? null : null;
          ray.layers.set(0);
        }
      }
      // The store under the pointer lit strongly and lifted toward the camera; its weapon's stores lit softly.
      const picked = view?.weapon.spec.id;
      for (const st of stores) {
        const g = st === over ? 1.6 : st.weapon === picked ? 0.45 : 0;
        for (const mt of st.mats) { const u = lit.get(mt) as unknown as { value: number } | undefined; if (u) u.value = g; }
        st.lift += ((st === over ? 1 : 0) - st.lift) * 0.25;
        st.node.position.copy(st.rest).add(up2.set(0, -0.35 * st.lift, 0));
      }
    },
    /** Renders the chase camera's picture (after the main frame). */
    async renderPicture() {
      if (!gone) await inset(chase, target);
    },
    /** Draws the pane over the finished frame. */
    /** The pointer moved to `ndc` (−1..1), or left (null). */
    point(at: { x: number; y: number } | null) { pointer = at; },
    /** The pane's box on the screen (−1..1 each way, y up): round its slab's corners as the overlay camera sees them. */
    box() {
      const bb = slab.geometry.boundingBox ?? (slab.geometry.computeBoundingBox(), slab.geometry.boundingBox!);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k < 8; k++) {
        corner.set(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, k & 4 ? bb.max.z : bb.min.z).applyMatrix4(slab.matrixWorld).project(overlay.camera);
        x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x); y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y);
      }
      return { x0: Math.max(-1, x0), y0: Math.max(-1, y0), x1: Math.min(1, x1), y1: Math.min(1, y1) };
    },
    /** Whether the pointer is over the pane (a press there is the window's, not the map's). */
    isOver: () => isOver,
    /** What a click on the pane picks: the store's weapon under the pointer, else the aircraft. */
    clickTarget: (): { weapon: string } | { asset: true } | null => (isOver ? (over ? { weapon: over.weapon } : { asset: true }) : null),
    dispose() { scene.remove(root); overlay.scene.remove(pane); target.dispose(); digits.dispose(); },
  };
}

/** The digits 0–9 in a row, white on a dark round plate, for the cannon's rounds. */
function digitTexture(): THREE.CanvasTexture {
  const S = 64, cv = document.createElement('canvas');
  cv.width = S * 10;
  cv.height = S * 1.25;
  const g = cv.getContext('2d')!;
  for (let k = 0; k < 10; k++) {
    g.fillStyle = 'rgba(14,16,18,0.85)';
    g.beginPath();
    g.arc(k * S + S / 2, cv.height / 2, S * 0.46, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffd9a0';
    g.font = `bold ${S * 0.72}px monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(k), k * S + S / 2, cv.height / 2 + 2);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
