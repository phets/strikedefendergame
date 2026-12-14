/**
 * The unit shelf's own scene (a video game; the owner's white folding ruler of 2026-12-14, ruler.ts): the ruler with
 * its six slots and its purchase leaf, lit by the room's lamp from above and the left; each slot's dressing: a clear acetate flap
 * over its pad with the unit's cooldown (flap.ts), a gun's shells standing at its front right, black cloth tape across
 * it when its unit is lost; its call sign and key number printed on the ruler. The stands file gives a gun's shells
 * only.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loaded } from '../table/deskModel';
import type { AssetSpec } from '../../rules/spec';
import { PIECE_OF, STAND_MODEL_OF } from '../../render/units/modelIds';
import { BED, PIP_ROW, PIP_SHAPE, tapeOf } from './foamBed';
import { CUT } from './cutOut';
import { bayFlaps, type Flap } from './flap';
import { rulerIn, type Leaf } from './ruler';

/** 3D Models' files: the shelf's modules and the stands. */
const FILES = {
  shelf: new URL('../../../packed/props/shelf.glb', import.meta.url).href,
  stands: new URL('../../../packed/props/stands.glb', import.meta.url).href,
} as const;

/** A unit's model id from its asset's id (`hog-2` a second HOG): its own, else its type's (the units' one table,
 * modelIds.ts). */
export const modelOf = (a: AssetSpec): string | undefined => a.model ?? STAND_MODEL_OF[a.id.replace(/-\d+$/, '')];
/** Whether asset `a` is a battery's gun (on a gun's stand, not an aircraft's). */
export const isGunOf = (a: AssetSpec): boolean => !!PIECE_OF[a.id.replace(/-\d+$/, '')];

export { SHELF, SHELF_W, standX } from './shelfMeasures';
import { SHELF, standX } from './shelfMeasures';

/** One kind of stand's parts: its group, its wood (darkened when its unit is lost), its rounds' dots (the store's
 * items'), its band, its rod (an aircraft's), its shells (a gun's). */
export interface StandParts {
  group: THREE.Object3D; wood: THREE.MeshStandardMaterial[]; pips: THREE.Mesh[]; band: THREE.Object3D; rod: THREE.Object3D | null; shells: THREE.Object3D[];
}
/** One slot: its cut-out's dressing for an aircraft and for a gun (one shown, by its unit: the lost unit's tape, a
 * gun's shells), the acetate flap over it (flap.ts), its plug (kept for the shelf's moments: the ruler prints a closed
 * slot itself), its tag (shown for a unit), and its print on the ruler (ruler.ts): `label` the unit's call sign and key
 * number, `lost` its call sign dimmed, `slate` each frame's unit, open slot and pick. */
export interface Stand { air: StandParts; gun: StandParts; flap: Flap; plug: THREE.Object3D; tag: THREE.Object3D; label(callsign: string, key: number): void; lost(isLost: boolean): void; slate(isUnit: boolean, isOpen: boolean, isPicked: boolean): void }

/** A canvas texture painted by `draw`, `w` × `h` px, repeated `rx` × `ry`. */
export function painted(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, rx = 1, ry = 1): THREE.CanvasTexture {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The parts of a file's group named `name`, or `name_<n>` (three's loader makes repeated names unique). */
const partsNamed = (g: THREE.Object3D, name: RegExp): THREE.Object3D[] => g.children.filter(o => name.test(o.name.replace(/_\d+$/, '')) || name.test(o.name));
/** `scene` drawn by `camera` into `picture` on `r` (the renderer's target, clear colour and shadows put back). */
export function drawPicture(r: THREE.WebGPURenderer, picture: THREE.RenderTarget, scene: THREE.Scene, camera: THREE.Camera): void {
  const was = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), shadows = r.shadowMap.enabled, tone = r.toneMapping;
  r.shadowMap.enabled = true;
  r.setRenderTarget(picture); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, camera);
  r.setRenderTarget(was); r.setClearColor(clear, alpha); r.shadowMap.enabled = shadows; r.toneMapping = tone;
}

/** The room's light on the shelf: its reflection's and its sky's strengths, its lamp's colour; under the map room's
 * projector alone (src/ui/projectorLight.ts) the reflection and the sky kept at `dark` of them (the room is dark), the
 * lamp the projector's warm white. */
const ROOM_LIGHT = { env: 0.45, sky: 0.6, lamp: 0xffe6c0, dark: 0.6, projector: 0xfff6ea } as const;

/** Which shelves' scenes are lit by the projector alone now. */
const projectorLit = new WeakSet<THREE.Scene>();

/** The shelf's scene `scene` lit as the battle is: by the projector alone (`projector`) or as the room by day; whether
 * that changed anything (its picture then wants drawing again). */
export function lightShelfBy(scene: THREE.Scene, projector: boolean): boolean {
  if (projectorLit.has(scene) === projector) return false;
  if (projector) projectorLit.add(scene); else projectorLit.delete(scene);
  const share = projector ? ROOM_LIGHT.dark : 1;
  scene.environmentIntensity = ROOM_LIGHT.env * share;
  scene.traverse(o => {
    if ((o as THREE.HemisphereLight).isHemisphereLight) (o as THREE.HemisphereLight).intensity = ROOM_LIGHT.sky * share;
    else if ((o as THREE.SpotLight).isSpotLight) (o as THREE.SpotLight).color.set(projector ? ROOM_LIGHT.projector : ROOM_LIGHT.lamp);
  });
  return true;
}

/** Scene `scene` lit as the room is: environment `env`, a sky, and the room's lamp, warm, from above and the left,
 * soft shadows of the models on the felt. */
function lightRoom(scene: THREE.Scene, env: THREE.Texture): void {
  scene.environment = env;
  scene.environmentIntensity = ROOM_LIGHT.env;
  const sky = new THREE.HemisphereLight(0xfff0dc, 0x2a2620, ROOM_LIGHT.sky);
  scene.add(sky);
  const lamp = new THREE.SpotLight(ROOM_LIGHT.lamp, 9, 0, 0.8, 0.6, 1.2);
  lamp.position.set(-1.4, 2.2, 1.6); lamp.target.position.set(0.2, 0, -0.05);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 6; lamp.shadow.bias = -0.0003; lamp.shadow.camera.near = 0.5; lamp.shadow.camera.far = 6;
  scene.add(lamp, lamp.target);
}

/** The shelf's scene: its lights, the white folding ruler (ruler.ts) with its six slots and its purchase leaf, the
 * stands' dressing; returns them for the shelf to dress. */
export async function shelfScene(renderer: THREE.WebGPURenderer): Promise<{ scene: THREE.Scene; stands: Stand[]; shelf: THREE.Group; standsFile: THREE.Group; leaf: Leaf }> {
  const scene = new THREE.Scene(), [shelf, standsFile] = await Promise.all([loaded(FILES.shelf), loaded(FILES.stands)]);
  lightRoom(scene, new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture);
  const { slots, leaf } = rulerIn(scene);
  const shells = partsNamed(standsFile.getObjectByName('stand_gun')!, /^shell_\d$/), flaps = bayFlaps(SHELF.stands);
  const stands = slots.map((face, k) => {
    const air = cutOutOf(standX(k), []), gun = cutOutOf(standX(k), shells), flap = flaps[k]!;
    flap.mesh.position.set(standX(k), 0, CUT.z);
    const plug = new THREE.Group(), tag = new THREE.Group();
    plug.visible = false; tag.visible = false;
    scene.add(air.group, gun.group, flap.mesh, plug, tag);
    let callsign = '', key = k + 1, isLost = false;
    return { air, gun, flap, plug, tag,
      label: (c: string, n: number) => { callsign = c; key = n; },
      lost: (l: boolean) => { isLost = l; },
      slate: (isUnit: boolean, isOpen: boolean, isPicked: boolean) => face.show({ callsign, key, isUnit, isOpen, isPicked, isLost }) };
  });
  return { scene, stands, shelf, standsFile, leaf };
}

/** A bay's cut-out dressed at `x` along the shelf (its middle at CUT.z): `shells` (the file's gun's, cloned) standing
 * in the foam at its front right, the cloth tape for a lost unit (hidden); a store's item's rounds' dots in a row in
 * front of it (`hasDots`). */
function cutOutOf(x: number, shells: readonly THREE.Object3D[], hasDots = false): StandParts {
  const group = new THREE.Group();
  group.position.set(x, 0, CUT.z); group.visible = false;
  const dot = new THREE.MeshStandardMaterial({ color: 0x1c1d1c, roughness: 0.95, name: 'pip' });
  const pips = hasDots ? Array.from({ length: 6 }, (_, j) => {
    const p = new THREE.Mesh(PIP_SHAPE, dot.clone());
    p.position.set(PIP_ROW.x + j * PIP_ROW.pitch, BED.top + 0.0003, PIP_ROW.z); p.name = `pip_${j + 1}`; p.receiveShadow = true;
    return p;
  }) : [];
  // (A gun's shells upright in the foam at the cut-out's front right, a little sunk in.)
  const rack = shells.map((s, j) => {
    const c = s.clone(true);
    c.position.set(CUT.halfW - 0.012 - (shells.length - 1 - j) * 0.013, BED.top - 0.008, PIP_ROW.z);
    c.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
    return c;
  });
  const band = tapeOf();
  group.add(...pips, ...rack, band);
  return { group, wood: [], pips, band, rod: null, shells: rack };
}

/** The parts of stand `s` shown for its unit: the gun's stand for a gun, the aircraft's otherwise. */
export const shownPartsOf = (s: Stand, isGun: boolean): StandParts => (isGun ? s.gun : s.air);
