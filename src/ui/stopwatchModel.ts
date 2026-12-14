/**
 * The battle stopwatch's model (a video game's HUD; src/ui/stopwatch.ts): 3D MODELS' 1950s stopwatch loaded once per
 * page and dressed (its chrome's reflection, its dials' paintings, its glass's blending), set in a scene of its own
 * before a narrow camera of its own, drawn into a picture that a flat card in the view's overlay shows, and the
 * picture's drawing (`drawPicture`). Where the watch stands and what it does are src/ui/stopwatch.ts's.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createGltfLoader, ktx2Loader } from '../render/core/ktx2';
import { nextFrame, warmInSlices } from '../render/core/warmUp';
import { loadTableKit, paint, type Painted } from './table/tableArt';
import { drawDial, drawSub } from './stopwatchDial';
import { watchLook } from './stopwatchLook';
import { WATCH_PLACE } from './stopwatchPlace';

/** The model's file (3D MODELS': assets/props/stopwatch, packed). */
const MODEL = new URL('../../packed/props/stopwatch.glb', import.meta.url).href;
/** The watch's own camera (the owner's note of 2026-11-28: the overlay's wide camera stretched it into an oval in its
 * corner): narrow, looking straight at it, its field of view in degrees; the picture's multisampling (a clean rim). */
const OWN = { fov: 18, samples: 4 } as const;

/** The watch under the map room's projector alone (src/ui/projectorLight.ts): its studio reflection and the dials' own
 * light kept at these shares (the room is dark), and a warm key from the lens: its colour (the room's lamp's), its
 * strength, and how far the light comes down onto the watch's face from above its camera (rad: the battle camera's
 * usual tilt, the lens straight above the table). */
const PROJECTOR_KEY = { env: 0.6, emissive: 0.5, color: 0xfff6ea, power: 2, downRad: 0.75 } as const;

/** The dials' paintings' sizes, px. */
const DIAL_PX = 768, SUB_PX = 384;

/** The parts that are pressed: the crown and the three pushers (the model's node names), by what they do. */
export const PARTS = { crown: 'crown', faster: 'pusher_right_top', slower: 'pusher_right_bottom', menu: 'pusher_left' } as const;
/** A part that is pressed, by what it does. */
export type Part = keyof typeof PARTS;

/** The model's measures (its root's extras, m): the parts' travel when pressed. */
interface Extras { pressTravel: number }

/** The stopwatch's model as loaded on each renderer: once per page (it was loaded and painted again for every battle,
 * about 350 ms off each, the Architect measured); a battle's end only takes it out of the overlay. */
const loaded = new WeakMap<THREE.WebGPURenderer, Promise<StopwatchModel>>();

/** The stopwatch's model on `renderer`, loaded once per page (buildStopwatch) and kept for every battle: called behind
 * the table, it is ready before the dive. A load that failed is tried again on the next call. */
export function loadStopwatch(renderer: THREE.WebGPURenderer): Promise<StopwatchModel> {
  let model = loaded.get(renderer);
  if (!model) {
    model = buildStopwatch(renderer);
    loaded.set(renderer, model);
    model.catch(() => loaded.delete(renderer));
  }
  return model;
}

/** The stopwatch's model, loaded and dressed on `renderer` (its dials' paintings made, the first painted), before the
 * battle's view is made: handed to the view (its overlay's parts), so the view's warm-up draws it in its real chain,
 * its pipelines and textures built before play (Rendering's way: compiling it later cost the battle's first frame
 * 105 to 184 ms). */
async function buildStopwatch(renderer: THREE.WebGPURenderer) {
  await loadTableKit();
  // (The page's KTX2 loader made here too: the stand-in view, unlike the look, never makes it.)
  ktx2Loader(renderer);
  const gltf = await createGltfLoader().loadAsync(MODEL), root = gltf.scene, extras = (root.getObjectByName('stopwatch')?.userData ?? root.userData) as Partial<Extras>;
  const travel = extras.pressTravel ?? 0.0015;
  const node = (n: string) => root.getObjectByName(n)!;
  // The chrome reflects a room (its own map: nothing else in the overlay is lit by it).
  const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  // (Lit by its reflection map alone: a light added to the overlay would change every lit overlay material's key.)
  root.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.isMeshStandardMaterial) { m.envMap = env; m.envMapIntensity = 1.1; } });
  const dial: Painted = paint(DIAL_PX, DIAL_PX, p => p.fill('#ddd')), subArt: Painted = paint(SUB_PX, SUB_PX, p => p.fill('#ddd'));
  for (const [name, art, glare] of [['dial', dial, 0.7], ['subdial', subArt, 0.7]] as const) {
    const m = (node(name) as THREE.Mesh).material as THREE.MeshStandardMaterial;
    // (glTF's UVs read an image top down: no flip, as its own textures.)
    art.texture.flipY = false;
    // (The paper's own light a little, so its printing reads without a lamp on it.)
    m.map = art.texture; m.color.set(0xffffff); m.envMapIntensity = glare; m.emissiveMap = art.texture; m.emissive.set(0xffffff); m.emissiveIntensity = 0.5; m.needsUpdate = true;
  }
  ((node('crystal') as THREE.Mesh).material as THREE.MeshStandardMaterial).envMapIntensity = 0.35;
  // (Each material's reflection and own light as dressed: the projector's light tones them down, lightWatchBy.)
  const bases: { m: THREE.MeshStandardMaterial; env: number; emissive: number }[] = [];
  root.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.isMeshStandardMaterial && !bases.some(b => b.m === m)) bases.push({ m, env: m.envMapIntensity, emissive: m.emissiveIntensity }); });
  // (Its glass blended over the dial without thinning the picture's coverage: plain blending lowered the alpha under it
  // to about 0.8, and the world and the marks showed through the face.)
  root.traverse(o => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (!m?.transparent) return;
    Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  });
  const main = node('hand_main'), subHand = node('hand_sub'), parts = Object.fromEntries(Object.entries(PARTS).map(([k, n]) => [k, node(n)])) as Record<Part, THREE.Object3D>;
  const rest = new Map(Object.values(parts).map(o => [o, o.position.clone()]));
  // The watch in its own scene, before its own narrow camera looking straight at it: drawn into a picture of its own
  // (multisampled: a clean rim), which a flat card in the overlay shows in the screen's corner. A card square to the
  // overlay camera keeps its picture's shape wherever it stands, so the face stays round.
  const own = new THREE.Scene(), turn = new THREE.Group();
  turn.rotation.set(WATCH_PLACE.tilt, WATCH_PLACE.turn, WATCH_PLACE.roll);
  turn.add(root); own.add(turn);
  // (The projector's light on it, off by day: lightWatchBy.)
  const key = new THREE.DirectionalLight(PROJECTOR_KEY.color, 0);
  key.position.set(0, Math.cos(PROJECTOR_KEY.downRad), Math.sin(PROJECTOR_KEY.downRad));
  own.add(key);
  const box = new THREE.Box3().setFromObject(turn), size = box.getSize(new THREE.Vector3());
  turn.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-1);
  const half = Math.tan((OWN.fov * Math.PI) / 360), dist = size.y / 2 / half + size.z / 2;
  const camera = new THREE.PerspectiveCamera(OWN.fov, size.x / size.y, dist / 10, dist * 10);
  camera.position.set(0, 0, dist);
  // (Its frame fitted to the box at the box's front, where the bow and the pushers stand.)
  camera.fov = (2 * Math.atan(size.y / 2 / (dist - size.z / 2)) * 180) / Math.PI; camera.updateProjectionMatrix();
  const picture = new THREE.RenderTarget(64, 64, { samples: OWN.samples, type: THREE.HalfFloatType, depthBuffer: true });
  // The card: its pivot at its top middle, the bow (it swings on it as it comes down).
  const plane = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
  // (A WebGPU target's rows run from its top: the card reads it upside down unless its v is turned over.)
  const uvs = plane.getAttribute('uv') as THREE.BufferAttribute;
  for (let k = 0; k < uvs.count; k++) uvs.setY(k, 1 - uvs.getY(k));
  const card = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: picture.texture, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false }));
  card.renderOrder = 10;
  // (In front of the overlay's camera until it is placed: the view's warm-up draws it, so it must not be culled.)
  const group = new THREE.Group();
  group.add(card); card.position.set(0, 0, -WATCH_PLACE.depth); card.scale.setScalar(0.3);
  // (Its work spread over the page's frames, as the chooser comes up behind it: the dials painted a frame apart, its
  // materials built a few meshes a frame (warmInSlices) before the whole is drawn. Done at once, built and drawn in one
  // task, it held one of the chooser's frames 120-220 ms on the 3070 at preset 5 (2026-12-09).)
  const look0 = watchLook(0, 1, false, false, { wave: 0, next: null });
  await nextFrame();
  dial.redraw(p => drawDial(p, look0));
  await nextFrame();
  subArt.redraw(p => drawSub(p, look0));
  const model = { group, card, own, camera, picture, aspect: size.x / size.y, renderer, dial, subArt, main, subHand, parts, rest, travel, env, lamp: { key, bases, isOn: false } };
  // Drawn once here, behind the table, at its size on this screen (placeWatch): its pipelines and its targets are made
  // before the battle (drawn first at the battle's landing, it cost that frame about 34 ms).
  const hPx = Math.round(WATCH_PLACE.share * innerHeight), dpr = devicePixelRatio || 1;
  picture.setSize(Math.max(1, Math.round(hPx * model.aspect * dpr)), Math.max(1, Math.round(hPx * dpr)));
  await warmInSlices(own, async () => { drawPicture(model); });
  drawPicture(model);
  return model;
}

/** The watch drawn into its picture by its own camera (the renderer's target, clear colour and shadows put back after). */
export function drawPicture(m: { own: THREE.Scene; camera: THREE.Camera; picture: THREE.RenderTarget; renderer: THREE.WebGPURenderer }): void {
  const r = m.renderer, was = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
  // (Shadows off while it is drawn: its materials are keyed by the renderer's shadow setting, which the table and the
  // battle set differently, and every one of them was built again on the battle's first frame, about 35 ms.)
  const shadows = r.shadowMap.enabled;
  r.shadowMap.enabled = false;
  r.setRenderTarget(m.picture);
  r.setClearColor(0x000000, 0);
  r.clear();
  r.render(m.own, m.camera);
  r.setRenderTarget(was);
  r.setClearColor(clear, alpha);
  r.shadowMap.enabled = shadows;
}

/** The stopwatch's model as loaded (loadStopwatch). */
export type StopwatchModel = Awaited<ReturnType<typeof buildStopwatch>>;

/** The watch lit as the battle is: by the map room's projector alone (`projector`: its reflection and dials' own light
 * toned down, the lens's warm key on) or by day (as dressed). Its picture is drawn again by the caller. */
export function lightWatchBy(model: Pick<StopwatchModel, 'lamp'>, projector: boolean): void {
  for (const b of model.lamp.bases) { b.m.envMapIntensity = b.env * (projector ? PROJECTOR_KEY.env : 1); b.m.emissiveIntensity = b.emissive * (projector ? PROJECTOR_KEY.emissive : 1); }
  model.lamp.key.intensity = projector ? PROJECTOR_KEY.power : 0;
  model.lamp.isOn = projector;
}
