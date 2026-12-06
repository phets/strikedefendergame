/**
 * The aircraft being hit beside the "!" (a video game; Gameplay's spec 5, the owner's design; the model and its clips by
 * 3D Models, packed/props/hitvignette.glb): while a pass is drawn under fire, the picked aircraft's own packed model
 * flies its clip in a small picture beside the "!": "hit" (1.2 s, looping) for a light, heavy or severe tier, "lost"
 * (1.6 s, once, held) when the forecast says it is shot down.
 *
 * - **How it is drawn** (the stopwatch's way, src/ui/stopwatch.ts): in a scene of its own, lit by its own lights, seen
 *   by the file's own camera `frame` (3:2, the aircraft filling 80 % of its width at its widest bank), into a small
 *   multisampled picture shown on a flat card in the view's overlay, over the world and under the watch.
 * - **Its tier** is the loss over the aircraft's remaining hit points: light under 25 %, heavy under 60, severe under
 *   100, lost at 100 or more; a tier changes only after holding TIER_HOLD_MS (the pointer on a boundary).
 * - **Where:** VIGNETTE.gap px to the right of the "!" (to its left where there is no room), its card VIGNETTE.h px tall
 *   at 1080 px of screen height.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { createGltfLoader, ktx2Loader } from '../render/core/ktx2';
import { CARD_MIDDLE, placeCardOnScreen, type ScreenRect } from './overlayPlace';

const FILE = new URL('../../packed/props/hitvignette.glb', import.meta.url).href;
/** An aircraft's packed model, by its model id. */
const aircraftFile = (id: string) => new URL(`../../packed/aircraft/${id}.glb`, import.meta.url).href;
/** The card: its height at 1080 px of screen height, its least, its gap from the "!", px; the margin it keeps inside the
 * screen; its picture's samples; its depth in the overlay camera's frame, m. */
const VIGNETTE = { h: 44, least: 34, gap: 10, margin: 24, samples: 4, depth: 1 } as const;
/** How long a new tier must hold before it shows, ms. */
const TIER_HOLD_MS = 150;

/** The forecast's tier for the aircraft. */
type Tier = 'light' | 'heavy' | 'severe' | 'lost';
/** The tier of a loss of `loss` hit points from `left` (Gameplay's spec 5). */
export const tierOf = (loss: number, left: number): Tier => { const r = loss / Math.max(1e-6, left); return r >= 1 ? 'lost' : r >= 0.6 ? 'severe' : r >= 0.25 ? 'heavy' : 'light'; };

/** The vignette's file as loaded, its aircraft dressed on demand. */
type HitVignetteFile = Awaited<ReturnType<typeof loadFile>>;
const files = new WeakMap<THREE.WebGPURenderer, Promise<HitVignetteFile>>();
/** The vignette's file loaded on `renderer` (once). */
export function loadHitVignette(renderer: THREE.WebGPURenderer): Promise<HitVignetteFile> {
  let f = files.get(renderer);
  if (!f) { f = loadFile(renderer); files.set(renderer, f); f.catch(() => files.delete(renderer)); }
  return f;
}

/** The file, its scene in a scene of its own with its lights, its picture and its card. */
async function loadFile(renderer: THREE.WebGPURenderer) {
  ktx2Loader(renderer);
  const gltf = await createGltfLoader().loadAsync(FILE), root = gltf.scene;
  const own = new THREE.Scene();
  own.add(new THREE.HemisphereLight(0xffffff, 0x556655, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(2, 4, 3);
  own.add(sun, root);
  let camera: THREE.PerspectiveCamera | null = null;
  root.traverse(o => { if ((o as THREE.PerspectiveCamera).isPerspectiveCamera) camera = o as THREE.PerspectiveCamera; });
  const frame = camera ?? new THREE.PerspectiveCamera(24, 1.5, 0.1, 50);
  const picture = new THREE.RenderTarget(96, 64, { samples: VIGNETTE.samples, type: THREE.HalfFloatType, depthBuffer: true });
  const plane = new THREE.PlaneGeometry(1, 1), uvs = plane.getAttribute('uv') as THREE.BufferAttribute;
  // (A WebGPU target's rows run from its top: the card reads it upside down unless its v is turned over.)
  for (let k = 0; k < uvs.count; k++) uvs.setY(k, 1 - uvs.getY(k));
  const card = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: picture.texture, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false }));
  // (Under the watch's card, 10: the watch goes over everything.)
  card.renderOrder = 9;
  const group = new THREE.Group();
  group.add(card);
  card.position.set(0, 0, -VIGNETTE.depth);
  card.scale.setScalar(0.05);
  const mixer = new THREE.AnimationMixer(root), clips = { hit: gltf.animations.find(a => a.name === 'hit'), lost: gltf.animations.find(a => a.name === 'lost') };
  const f = { renderer, own, root, frame, picture, card, group, mixer, clips, dressed: new Map<string, THREE.Object3D>() };
  // Drawn once here with the A-10 under its mount, before the battle: its pipelines built then, not at the first "!"
  // (the stopwatch's lesson: compiled in play it cost a frame 105 to 184 ms). The card goes through the view's warm-up.
  try { const plane = await dress(f, PREWARM); root.getObjectByName('mount')?.add(plane); drawPicture(f); plane.removeFromParent(); } catch { /* Dressed at the first "!". */ }
  return f;
}
/** The aircraft the vignette is drawn with before the battle (its pipelines built). */
const PREWARM = 'a10';

/** Aircraft `id`'s packed model dressed for the vignette: its near level only, its length 1 round its middle, under
 * `mount`; `puff_anchor` moved to its smoke_1 (3D Models' wiring, look/hitvignette.html). */
async function dress(f: Pick<HitVignetteFile, 'dressed'>, id: string): Promise<THREE.Object3D> {
  const known = f.dressed.get(id);
  if (known) return known;
  const plane = (await createGltfLoader().loadAsync(aircraftFile(id))).scene;
  plane.traverse(o => { if (/^(middle|far|muzzle_flash)$|_disc/.test(o.name)) o.visible = false; });
  const near = plane.getObjectByName('near') ?? plane, box = new THREE.Box3().setFromObject(near), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const k = 1 / Math.max(size.x, size.z, 1e-6);
  plane.scale.setScalar(k);
  plane.position.copy(mid).multiplyScalar(-k);
  plane.userData.smoke = plane.getObjectByName('smoke_1')?.position.clone().sub(mid).multiplyScalar(k) ?? null;
  f.dressed.set(id, plane);
  return plane;
}

/** The vignette in a view's overlay: where its card stands and what it shows, frame by frame. */
export function createHitVignette(f: HitVignetteFile) {
  let camera: THREE.PerspectiveCamera | null = null, shownId = '', loading = '', tier: Tier | null = null, wanted: Tier | null = null, wantedAt = 0, last = 0;
  let action: THREE.AnimationAction | null = null;
  const mount = f.root.getObjectByName('mount'), puff = f.root.getObjectByName('puff_anchor');
  /** Aircraft `id` put under the mount (its model loaded once). */
  const show = (id: string) => {
    if (id === shownId || id === loading) return;
    loading = id;
    void dress(f, id).then(plane => {
      if (loading !== id) return;
      for (const c of [...(mount?.children ?? [])]) if (c.userData.smoke !== undefined) mount!.remove(c);
      mount?.add(plane);
      if (puff && plane.userData.smoke) puff.position.copy(plane.userData.smoke as THREE.Vector3);
      shownId = id;
    }, () => { loading = ''; });
  };
  /** The clip for tier `t` playing: "lost" once and held, else "hit" looping. */
  const play = (t: Tier) => {
    const clip = t === 'lost' ? f.clips.lost : f.clips.hit;
    if (!clip) return;
    const next = f.mixer.clipAction(clip);
    if (next === action) return;
    action?.stop();
    next.reset();
    if (t === 'lost') { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true; } else next.setLoop(THREE.LoopRepeat, Infinity);
    next.play();
    action = next;
  };
  /** The vignette's box on the screen, CSS px, for its card (filled each frame). */
  const rect: ScreenRect = { left: 0, top: 0, w: 0, h: 0 };
  return {
    /** Its card put in the view's overlay (its camera). */
    attach(overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera }) { camera = overlay.camera; if (!f.group.parent) overlay.scene.add(f.group); },
    /** Takes its card out of the overlay. */
    dispose() { f.group.removeFromParent(); camera = null; },
    /** The card's box on the screen this frame (px), for the halo under it, or null when hidden. */
    box: null as null | { x: number; y: number; w: number; h: number },
    /** This frame: the picked aircraft's model id and the forecast's tier, and where the "!" stands (px), or nulls to
     * hide it; `now` the page's clock, ms. */
    update(model: string | null, next: Tier | null, at: { x: number; y: number } | null, now: number): void {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      // (A new tier shows once it has held TIER_HOLD_MS.)
      if (next !== wanted) { wanted = next; wantedAt = now; }
      if (wanted !== tier && now - wantedAt >= TIER_HOLD_MS) { tier = wanted; if (tier) play(tier); }
      const isShown = !!(camera && model && tier && at && shownId === model);
      if (model) show(model);
      f.card.visible = isShown;
      this.box = null;
      if (!isShown || !camera || !at) return;
      f.mixer.update(dt);
      const h = Math.max(VIGNETTE.least, (VIGNETTE.h * innerHeight) / 1080), w = h * f.frame.aspect;
      // (To the right of the "!", or its left where the screen ends; held inside the screen.)
      let x = at.x + VIGNETTE.gap + 20;
      if (x + w > innerWidth - VIGNETTE.margin) x = at.x - VIGNETTE.gap - 20 - w;
      const y = Math.min(innerHeight - VIGNETTE.margin - h, Math.max(VIGNETTE.margin, at.y - h / 2));
      this.box = { x, y, w, h };
      rect.left = x; rect.top = y; rect.w = w; rect.h = h;
      placeCardOnScreen(f.card, camera, rect, VIGNETTE.depth, CARD_MIDDLE);
      const dpr = devicePixelRatio || 1, pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
      if (f.picture.width !== pw || f.picture.height !== ph) f.picture.setSize(pw, ph);
      drawPicture(f);
    },
  };
}

/** The vignette drawn into its picture by its own camera (the renderer's target, clear colour and shadows put back). */
function drawPicture(f: Pick<HitVignetteFile, 'renderer' | 'picture' | 'own' | 'frame'>): void {
  const r = f.renderer, was = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), shadows = r.shadowMap.enabled;
  r.shadowMap.enabled = false;
  r.setRenderTarget(f.picture);
  r.setClearColor(0x000000, 0);
  r.clear();
  r.render(f.own, f.frame);
  r.setRenderTarget(was);
  r.setClearColor(clear, alpha);
  r.shadowMap.enabled = shadows;
}
