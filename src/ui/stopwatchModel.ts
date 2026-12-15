/**
 * The battle watch's model (a video game's HUD; src/ui/stopwatch.ts): 3D MODELS' 1950s stopwatch loaded once per
 * page and dressed as the owner's 12-hour watch (2026-12-14): its chrome's reflection, its dial painted as a 12-hour
 * face (its sub-dial filled flush and painted as the face there), its own hands hidden for three black ones made here
 * (hour, minute, second), its glass's blending. The file itself is not changed. Set in a scene of its own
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
import { drawDial, drawSub, HOURS_FACE } from './stopwatchDial';
import leroyLettering from './fonts/leroy-lettering.woff?url';
import { WATCH_PLACE } from './stopwatchPlace';
import { outlineOf } from './watchOutline';
import { indexWithoutSleeve } from './watchSleeve';

/** The model's file (3D MODELS': assets/props/stopwatch, packed). */
const MODEL = new URL('../../packed/props/stopwatch.glb', import.meta.url).href;
/** The watch's own camera (the owner's note of 2026-11-28: the overlay's wide camera stretched it into an oval in its
 * corner): narrow, looking at it, its field of view in degrees (long: the watch lying tilted back is deep, and a wide
 * lens framed its near rim and its far bow unequally, leaving empty margins its presses covered); the picture's
 * multisampling (a clean rim). */
const OWN = { fov: 6, samples: 4 } as const;

/** The watch under the map room's projector alone (src/ui/projectorLight.ts): its studio reflection and the dials' own
 * light kept at these shares (the room is dark), and a warm key from the lens: its colour (the room's lamp's), its
 * strength, and how far the light comes down onto the watch's face from above its camera (rad: the battle camera's
 * usual tilt, the lens straight above the table). */
const PROJECTOR_KEY = { env: 0.6, emissive: 0.5, color: 0xfff6ea, power: 2, downRad: 0.75 } as const;

/** The dials' paintings' sizes, px. */
const DIAL_PX = 1024, SUB_PX = 256;
/** How far under the dial's face the filled sub-dial stays, m (its edge never fights the dial's). */
const FLUSH_GAP = 0.00001;

/** The parts that are pressed: the crown and two pushers (the model's node names), by what they do. */
export const PARTS = { crown: 'crown', faster: 'pusher_right_top', menu: 'pusher_left' } as const;
/** The model's pusher at four, hidden at load (the owner's review of mission 1, 2026-12-15: a pusher that did nothing
 * under the pointer is a dead control; the speed is one toggle, the pusher at two). */
export const HIDDEN_PUSHER = 'pusher_right_bottom';
/** A part that is pressed, by what it does. */
export type Part = keyof typeof PARTS;

/** The model's measures (its root's extras, m): the parts' travel when pressed. */
interface Extras { pressTravel: number }

/** The hands, m and as shares of the dial's radius: each one's length past the pivot, its tail behind it, its width at
 * the pivot, its height over the model's own hands' plane (the hour's lowest, the second's on top, all under the
 * glass); the hub's radius and height. Black (the owner, 2026-12-14: "make the clock hands black"). */
const HANDS = {
  hour: { len: 0.5, tail: 0.12, w: 0.075, z: -0.0004 },
  minute: { len: 0.8, tail: 0.14, w: 0.05, z: 0 },
  second: { len: 0.86, tail: 0.24, w: 0.016, z: 0.0004 },
  hub: { r: 0.045, z: 0.0007 },
  weight: 0.032,
  thick: 0.00018,
  colour: 0x050505,
} as const;
/** A hand, by what it shows. */
type Hand = 'hour' | 'minute' | 'second';

/** A hand's outline in the dial's plane (+Y its tip, the pivot at the origin), `R` the dial's radius, m: a slim lance
 * for the hour and the minute, a needle for the second (its counterweight a disc of its own, makeHands). */
function handShape(hand: Hand, R: number): THREE.Shape {
  const h = HANDS[hand], len = h.len * R, tail = h.tail * R, w = (h.w * R) / 2, s = new THREE.Shape();
  if (hand === 'second') return s.moveTo(-w, -tail).lineTo(w, -tail).lineTo(w * 0.6, len).lineTo(-w * 0.6, len).closePath() as THREE.Shape;
  return s.moveTo(0, -tail).lineTo(w * 0.7, -tail * 0.4).lineTo(w, 0).lineTo(w * 0.55, len * 0.86).lineTo(0, len).lineTo(-w * 0.55, len * 0.86).lineTo(-w, 0).lineTo(-w * 0.7, -tail * 0.4).closePath() as THREE.Shape;
}

/** The three black hands and their hub, made over the model's own hands' pivot (`at`, the root's frame), in the
 * root `root`; `R` the dial's radius, m. */
function makeHands(root: THREE.Object3D, at: THREE.Vector3, R: number, env: THREE.Texture): Record<Hand, THREE.Object3D> {
  // (Black under the glass: a matte paint with only a faint sheen, else the room's reflection greys them.)
  const material = new THREE.MeshStandardMaterial({ color: HANDS.colour, metalness: 0, roughness: 0.55, envMap: env, envMapIntensity: 0.12 });
  const extrude = { depth: HANDS.thick, bevelEnabled: false, curveSegments: 16 };
  const hands = {} as Record<Hand, THREE.Object3D>;
  for (const hand of ['hour', 'minute', 'second'] as const) {
    const pivot = new THREE.Group(), mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(handShape(hand, R), extrude), material);
    pivot.name = `hand_${hand}`; pivot.position.set(at.x, at.y, at.z + HANDS[hand].z);
    pivot.add(mesh); root.add(pivot); hands[hand] = pivot;
  }
  // (The second's counterweight: a disc on its tail.)
  const weight = new THREE.Mesh(new THREE.CylinderGeometry(HANDS.weight * R, HANDS.weight * R, HANDS.thick, 20), material);
  weight.rotation.x = Math.PI / 2; weight.position.set(0, -HANDS.second.tail * R * 0.7, HANDS.thick / 2); hands.second.add(weight);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(HANDS.hub.r * R, HANDS.hub.r * R, HANDS.thick * 2, 24), material);
  hub.rotation.x = Math.PI / 2; hub.position.set(at.x, at.y, at.z + HANDS.hub.z); root.add(hub);
  return hands;
}

/** The hours' face made ready (once a page; the briefings' own, src/ui/board/boardArt.ts, may have brought it). */
async function hoursFaceIn(): Promise<void> {
  if (![...document.fonts].some(f => f.family.replace(/["']/g, '') === HOURS_FACE && f.status === 'loaded')) document.fonts.add(await new FontFace(HOURS_FACE, `url(${leroyLettering})`).load());
  await document.fonts.load(`100px "${HOURS_FACE}"`, '0123456789');
}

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
  await Promise.all([loadTableKit(), hoursFaceIn()]);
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
    m.map = art.texture; m.color.set(0xffffff); m.envMapIntensity = glare; m.emissiveMap = art.texture; m.emissive.set(0xffffff); m.emissiveIntensity = 0.6; m.needsUpdate = true;
  }
  // The sub-dial's recess filled flush with the dial (its disc raised to the dial's face: the dial's hole is its size),
  // and the face's own disc painted on it (drawSub): one unbroken 12-hour face.
  const dialMesh = node('dial') as THREE.Mesh, subMesh = node('subdial') as THREE.Mesh;
  dialMesh.geometry.computeBoundingBox(); subMesh.geometry.computeBoundingBox();
  const dialBox = dialMesh.geometry.boundingBox!, subBox = subMesh.geometry.boundingBox!, dialR = dialBox.max.x;
  subMesh.position.z += dialBox.max.z - subBox.max.z - FLUSH_GAP;
  const subAt = { u: 0.5 + subMesh.position.x / (2 * dialR), v: 0.5 - subMesh.position.y / (2 * dialR), r: subBox.max.x / (2 * dialR) };
  // The model's stopwatch hands hidden, three black ones made over their pivot.
  const main = node('hand_main'), subHand = node('hand_sub');
  main.visible = false; subHand.visible = false;
  // (The pusher at four hidden, and its sleeve taken out of the case: no dead control on the watch; its frame and
  // outline are fitted to what is drawn.)
  const spare = node(HIDDEN_PUSHER), caseGeometry = (node('case') as THREE.Mesh).geometry;
  spare.visible = false;
  caseGeometry.setIndex(indexWithoutSleeve(caseGeometry.getAttribute('position'), caseGeometry.getIndex()!.array, spare.position));
  // (Their pivot: the model's hands' own, at the foot of the main hand's height; the root has no turn yet.)
  const pivot = main.position.clone().setZ(new THREE.Box3().setFromObject(main).min.z);
  const hands = makeHands(main.parent!, pivot, dialR, env);
  // (The glass adds only its reflection: its own white at its opacity laid a grey veil over the face, the black hands
  // and printing read 93 of 255.)
  const glass = (node('crystal') as THREE.Mesh).material as THREE.MeshStandardMaterial;
  glass.envMapIntensity = 0.35; glass.color.set(0x000000);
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
  const parts = Object.fromEntries(Object.entries(PARTS).map(([k, n]) => [k, node(n)])) as Record<Part, THREE.Object3D>;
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
  // (Framed on its shown meshes only: a hidden part, the old dial's countdown pieces, stretched the frame past the
  // watch, and the presses' box with it.)
  turn.updateMatrixWorld(true);
  const box = new THREE.Box3();
  turn.traverse(o => { let shown = (o as THREE.Mesh).isMesh === true; for (let q: THREE.Object3D | null = o; q && shown; q = q.parent) shown = q.visible; if (shown) box.expandByObject(o, true); });
  const size = box.getSize(new THREE.Vector3());
  turn.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-1);
  const half = Math.tan((OWN.fov * Math.PI) / 360), dist = size.y / 2 / half + size.z / 2;
  const camera = new THREE.PerspectiveCamera(OWN.fov, size.x / size.y, dist / 10, dist * 10);
  camera.position.set(0, 0, dist);
  // (Its frame fitted to the box at the box's front, where the bow and the pushers stand.)
  camera.fov = (2 * Math.atan(size.y / 2 / (dist - size.z / 2)) * 180) / Math.PI; camera.updateProjectionMatrix();
  // (Its outline on the picture, for the presses' block: a press off the drawn watch reaches the map; watchOutline.ts.)
  const outline = outlineOf(turn, camera);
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
  await nextFrame();
  dial.redraw(p => { drawDial(p, false); });
  await nextFrame();
  subArt.redraw(p => { drawSub(p, false, subAt, DIAL_PX); });
  const model = { group, card, own, camera, picture, aspect: size.x / size.y, renderer, dial, subArt, subAt, dialPx: DIAL_PX, hands, parts, rest, travel, outline, env, lamp: { key, bases, isOn: false } };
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
