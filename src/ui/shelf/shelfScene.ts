/**
 * The unit shelf's own scene (a video game; the owner's design of 2026-11-28, docs in the lead's notes,
 * unit-shelf-brief.md): 3D Models' walnut shelf (their shelf file in props: six bays between the money end at the left
 * and the stars end at the right) with their turned stands on it (their stands file), lit by the room's lamp from
 * above and the left. Each stand: a walnut base with a ring inlay (the time a unit is away or reloading, filled along
 * its own turn), a row of pips (its rounds), a brass rod for an aircraft, a rack of shells for a gun, a mourning band
 * when its unit is lost. An empty bay: a shallow felt-lined recess in a thin walnut collar, room to buy.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { color, float, mix, step, uniform, uv } from 'three/tsl';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loaded } from '../table/deskModel';

/** 3D Models' files: the shelf's modules and the stands. */
const FILES = {
  shelf: new URL('../../../packed/props/shelf.glb', import.meta.url).href,
  stands: new URL('../../../packed/props/stands.glb', import.meta.url).href,
} as const;

/** The shelf's measures, m (their files'): a bay's width and how many, the money end's and the stars end's widths, a
 * unit's desk length over a bay, the stand's base radius. */
export const SHELF = { pitch: 0.32, stands: 6, money: 0.27, stars: 0.26, unit: 1.14, base: 0.055 } as const;
/** The shelf's whole width, m. */
export const SHELF_W = SHELF.money + SHELF.stands * SHELF.pitch + SHELF.stars;
/** Stand `k`'s middle along the shelf, m. */
export const standX = (k: number): number => -SHELF_W / 2 + SHELF.money + SHELF.pitch / 2 + k * SHELF.pitch;
/** A stand's height to its seat (the rod's top for an aircraft, the base's top for a gun), m: their files' seats. */
export const SEAT = { air: 0.057, gun: 0.016 } as const;

/** One kind of stand's parts: its group, its wood (darkened when its unit is lost), the ring's fill and colour (TSL
 * uniforms), its pips, its band, its rod (an aircraft's), its shells (a gun's). */
export interface StandParts {
  group: THREE.Object3D; wood: THREE.MeshStandardMaterial[]; fill: { value: number }; tint: { value: THREE.Color };
  pips: THREE.Mesh[]; band: THREE.Object3D; rod: THREE.Object3D | null; shells: THREE.Object3D[];
}
/** One bay: its aircraft stand and its gun stand (one shown, by its unit), and its empty recess. */
export interface Stand { air: StandParts; gun: StandParts; socket: THREE.Group }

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
/** Every mesh's materials under `o` named `name`, each cloned (its own for this stand, its colour kept as
 * `userData.base`) and put back. */
function ownMaterials(o: THREE.Object3D, name: RegExp): THREE.MeshStandardMaterial[] {
  const own: THREE.MeshStandardMaterial[] = [];
  o.traverse(q => {
    const mesh = q as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(m => { if (!name.test(m.name)) return m; const c = m.clone() as THREE.MeshStandardMaterial; c.userData.base = c.color.clone(); own.push(c); return c; });
    mesh.material = Array.isArray(mesh.material) ? list : list[0]!;
  });
  return own;
}

/** The shelf's scene: its lights, 3D Models' shelf, the stands; returns them for the shelf to dress. */
export async function shelfScene(renderer: THREE.WebGPURenderer): Promise<{ scene: THREE.Scene; stands: Stand[] }> {
  const scene = new THREE.Scene(), [shelf, standsFile] = await Promise.all([loaded(FILES.shelf), loaded(FILES.stands)]);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  scene.add(new THREE.HemisphereLight(0xfff0dc, 0x2a2620, 0.6));
  // The room's lamp: warm, from above and the left, soft shadows of the models on the felt.
  const lamp = new THREE.SpotLight(0xffe6c0, 9, 0, 0.8, 0.6, 1.2);
  lamp.position.set(-1.4, 2.2, 1.6); lamp.target.position.set(0.2, 0, -0.05);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 6; lamp.shadow.bias = -0.0003; lamp.shadow.camera.near = 0.5; lamp.shadow.camera.far = 6;
  scene.add(lamp, lamp.target);
  const put = (name: string, x: number) => {
    const o = shelf.getObjectByName(name)!.clone(true);
    o.position.set(x, 0, 0); o.traverse(q => { q.castShadow = q.receiveShadow = (q as THREE.Mesh).isMesh === true; });
    scene.add(o); return o;
  };
  // The money end at the left, flush with the first bay (its rail runs −0.14 to 0.13 of its middle), the stars end
  // at the right (−0.13 to 0.13); their dressing (counters, pennants, pins, tags) is the money's and the stars' to show.
  const money = put('shelf_end_money', -SHELF_W / 2 + 0.14), stars = put('shelf_end_stars', SHELF_W / 2 - 0.13);
  for (const o of [...partsNamed(money, /^money_tag$/), ...partsNamed(stars, /^(pin|star_tag)_\d$/)]) o.visible = false;
  const felt = findMaterial(shelf, 'felt'), walnut = findMaterial(shelf, 'wood');
  const stands = Array.from({ length: SHELF.stands }, (_, k) => {
    put('shelf_bay', standX(k));
    const air = standOf(standsFile, 'stand_air', k), gun = standOf(standsFile, 'stand_gun', k);
    scene.add(air.group, gun.group);
    const socket = recess(felt, walnut); socket.position.set(standX(k), 0, -0.02); scene.add(socket);
    return { air, gun, socket };
  });
  return { scene, stands };
}

/** The first material named `name` in `o`. */
function findMaterial(o: THREE.Object3D, name: string): THREE.MeshStandardMaterial | null {
  let found: THREE.MeshStandardMaterial | null = null;
  o.traverse(q => { const m = (q as THREE.Mesh).material; for (const x of Array.isArray(m) ? m : m ? [m] : []) if (!found && x.name === name) found = x as THREE.MeshStandardMaterial; });
  return found;
}

/** Bay `k`'s stand of file group `name`: its own wood, pips and ring, the ring filled by a TSL share along its U (from
 * 12 o'clock, clockwise); its band hidden. */
function standOf(file: THREE.Group, name: string, k: number): StandParts {
  const group = file.getObjectByName(name)!.clone(true);
  group.position.set(standX(k), 0, -0.02); group.visible = false;
  group.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
  const wood = ownMaterials(group, /^wood/);
  const pips = partsNamed(group, /^pip_\d$/) as THREE.Mesh[];
  // (Their pips are 4 mm across: a pixel at the shelf's size on the screen; drawn 2.5 times that to be read.)
  pips.forEach(p => { p.material = (p.material as THREE.Material).clone(); p.scale.setScalar(2.5); });
  const fill = uniform(0), tint = uniform(new THREE.Color(0xfff6e6));
  const inlay = partsNamed(group, /^ring$/)[0] as THREE.Mesh, was = inlay.material as THREE.MeshStandardMaterial;
  const lit = step(uv().x, fill);
  const ring = new THREE.MeshStandardNodeMaterial({ roughness: was.roughness, metalness: was.metalness });
  ring.colorNode = mix(color(was.color), color(0x000000), lit);
  ring.emissiveNode = tint.mul(lit).mul(float(1.5));
  inlay.material = ring;
  const band = partsNamed(group, /^band$/)[0]!; band.visible = false;
  return { group, wood, fill, tint, pips, band, rod: partsNamed(group, /^rod$/)[0] ?? null, shells: partsNamed(group, /^shell_\d$/) };
}

/** An empty bay's recess: a shallow felt-lined dish, darker toward its rim (the lamp falling into it), in a thin
 * walnut collar standing just proud of the felt. */
function recess(felt: THREE.MeshStandardMaterial | null, walnut: THREE.MeshStandardMaterial | null): THREE.Group {
  const g = new THREE.Group(), r = SHELF.base;
  const shade = painted(128, 128, c => {
    const gr = c.createRadialGradient(64, 64, 8, 64, 64, 64);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.7, '#c8c8c8'); gr.addColorStop(0.93, '#5a5a5a'); gr.addColorStop(1, '#2a2a2a');
    c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
  });
  shade.colorSpace = THREE.NoColorSpace; shade.wrapS = shade.wrapT = THREE.ClampToEdgeWrapping;
  const lining = new THREE.MeshStandardMaterial({ color: felt ? felt.color.clone().multiplyScalar(0.72) : 0x1b2a20, map: felt?.map ?? null, roughness: 1, aoMap: shade, aoMapIntensity: 1 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(r * 0.96, 48).rotateX(-Math.PI / 2), lining);
  floor.position.y = 0.0006; floor.receiveShadow = true;
  // (The dish's wall: a short inward cone from the collar down to the floor, felt, catching the lamp on its far side.)
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.97, r * 0.9, 0.003, 48, 1, true), new THREE.MeshStandardMaterial({ color: lining.color, map: lining.map, roughness: 1, side: THREE.BackSide }));
  wall.position.y = 0.0018; wall.receiveShadow = true;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0026, 10, 64).rotateX(Math.PI / 2), walnut ?? new THREE.MeshStandardMaterial({ color: 0x4a2c17, roughness: 0.4 }));
  collar.position.y = 0.0016; collar.castShadow = collar.receiveShadow = true;
  g.add(floor, wall, collar); g.visible = false;
  return g;
}

/** The parts of stand `s` shown for its unit: the gun's stand for a gun, the aircraft's otherwise. */
export const partsOf = (s: Stand, isGun: boolean): StandParts => (isGun ? s.gun : s.air);

/** Sets stand parts `p`'s ring to `share` of a turn (0: none), white while away, amber while reloading. */
export function setRing(p: StandParts, share: number, kind: 'away' | 'reload'): void {
  p.fill.value = share;
  p.tint.value.set(kind === 'away' ? 0xfff6e6 : 0xffb340);
}
