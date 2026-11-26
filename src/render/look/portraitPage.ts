/**
 * The cards' portraits' render page (look/portraits.html, run by tools/look/portraits.mjs): each packed aircraft and
 * ground-unit model (packed/aircraft, packed/vehicles), and the two artillery pieces built here from simple shapes (no
 * model of them is packed), drawn alone on a clear background from a 3/4 view a little above, under the game's own
 * light (daylight.ts: the sun's colour and strength, the sky's fill, AgX at the same exposure; the sun placed as the
 * play camera sees it, behind and above, turned a little to the side to give the shape), at twice the size and
 * scaled down. Each picture a WebP with its alpha (`window.__portraits`), written by the tool to
 * src/render/cards/portraits/<id>.webp.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { gltfLoader, ktx2Loader } from './ktx2';

/** The portrait's size, px, and how many times larger it is drawn before it is scaled down. */
const SIZE = { w: 512, h: 320, over: 2 } as const;
/** The view: its turn from straight ahead (rad, toward the model's right), its height (rad over the horizon), its
 * field of view (deg) and the share of the picture the model fills. */
const VIEW = { az: 0.85, el: 0.3, fov: 22, fill: 0.9 } as const;
/** The enemy's vehicles, drawn from the side for their silhouettes (the next wave's marker, src/ui/waveEntry.ts):
 * their view's turn and height, rad. */
const SIDE = { ids: ['t72', 'zsu23_4', 'sa9'], az: Math.PI / 2, el: 0.04 } as const;
/** The sun as the play camera sees it (behind it and above, daylight.ts's 38°), turned this far to the camera's left
 * (rad), and its colour and strength; the sky's fill; the exposure. */
const LIGHT = { turn: 0.6, el: (38 * Math.PI) / 180, colour: 0xfff0dc, sun: 5.2, sky: 0x9ec4f0, ground: 0x6b5a3e, fill: 0.85, exposure: 1.15 } as const;
/** The models drawn: each portrait's id and its file (packed/...). */
const FILES: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(import.meta.glob<string>(['../../../packed/aircraft/*.glb', '../../../packed/vehicles/m1.glb', '../../../packed/vehicles/m3.glb', '../../../packed/vehicles/t72.glb', '../../../packed/vehicles/zsu23_4.glb', '../../../packed/vehicles/sa9.glb'], { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.glb$/g, ''), url]));

/** The olive drab of the US Army's guns (linear), its darker parts', the tracks' and the barrels'. */
const PAINT = { olive: 0x4a4f30, dark: 0x33361f, track: 0x2a2a26, steel: 0x3d4128 } as const;

/** A box `w` × `h` × `l` m at (x, y, z), its paint `c`. */
function box(w: number, h: number, l: number, x: number, y: number, z: number, c: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
  m.position.set(x, y, z);
  return m;
}

/** A cylinder of radius `r` and length `l` m along the model's length (−z forward), its middle at (x, y, z), raised
 * `pitch` rad, its paint `c`. */
function tube(r: number, l: number, x: number, y: number, z: number, pitch: number, c: number, r2 = r): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, l, 20), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.3 }));
  m.rotation.x = -Math.PI / 2 + pitch;
  m.position.set(x, y, z);
  return m;
}

/** A wheel of radius `r` and width `w` m at (x, y, z), its axle across. */
function wheel(r: number, w: number, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 24), new THREE.MeshStandardMaterial({ color: PAINT.track, roughness: 0.95 }));
  m.rotation.z = Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}

/** The light artillery's piece, the M102 105 mm towed howitzer (about 5.2 m long in battery): a low carriage on two
 * wheels, its long thin barrel raised over its box trail, the trail's end on the ground behind. */
function m102(): THREE.Object3D {
  const g = new THREE.Group();
  g.add(wheel(0.42, 0.22, -0.82, 0.42, 0), wheel(0.42, 0.22, 0.82, 0.42, 0));
  g.add(box(1.4, 0.22, 0.7, 0, 0.5, 0, PAINT.olive), box(0.62, 0.42, 0.9, 0, 0.78, 0.05, PAINT.olive));
  // The trail: a bow from the carriage to the spade behind, low on the ground.
  const trail = box(0.42, 0.18, 2.6, 0, 0.34, 1.45, PAINT.olive);
  trail.rotation.x = -0.2;
  g.add(trail, box(0.9, 0.12, 0.3, 0, 0.1, 2.75, PAINT.dark));
  // The recoil sleigh and the barrel, raised a little, its muzzle well forward.
  const pitch = 0.18;
  g.add(tube(0.13, 1.3, 0, 1.02, -0.2, pitch, PAINT.dark), tube(0.07, 3.1, 0, 1.2, -1.55, pitch, PAINT.steel, 0.06));
  g.add(tube(0.1, 0.22, 0, 1.47, -3.05, pitch, PAINT.dark));
  return g;
}

/** The heavy artillery's piece, the M110 203 mm self-propelled howitzer (about 7.5 m long with its barrel): a low
 * tracked hull, its big gun on an open mount at the rear, raised, its spade up behind. */
function m110(): THREE.Object3D {
  const g = new THREE.Group();
  for (const x of [-1.25, 1.25]) {
    g.add(box(0.55, 0.75, 5.5, x, 0.42, 0, PAINT.track));
    for (let k = 0; k < 5; k++) g.add(wheel(0.34, 0.6, x, 0.36, -2.0 + k * 1.0));
  }
  g.add(box(2.6, 0.75, 5.6, 0, 1.0, 0, PAINT.olive), box(2.2, 0.35, 1.6, 0, 1.55, -1.9, PAINT.olive));
  // The mount over the rear and its big barrel, raised forward over the hull.
  g.add(box(1.4, 0.6, 1.6, 0, 1.65, 1.2, PAINT.dark));
  const pitch = 0.28;
  g.add(tube(0.32, 1.6, 0, 2.05, 0.6, pitch, PAINT.dark), tube(0.2, 6.2, 0, 2.95, -2.9, pitch, PAINT.steel, 0.17));
  // The spade raised at the stern.
  const spade = box(2.4, 0.9, 0.12, 0, 1.2, 3.0, PAINT.dark);
  spade.rotation.x = 0.5;
  g.add(spade);
  return g;
}

/** The pieces built here, by id. */
const BUILT: Readonly<Record<string, () => THREE.Object3D>> = { m102, m110 };

/** `root` made ready for its portrait: its near level only, its flashes and rotor discs hidden, its stores kept. */
function prepared(root: THREE.Object3D): THREE.Object3D {
  for (const name of ['middle', 'far']) { const l = root.getObjectByName(name); if (l) l.visible = false; }
  root.traverse(o => {
    if ((o.userData as { hiddenByDefault?: boolean }).hiddenByDefault) o.visible = false;
    if ((o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.Material).name.endsWith('muzzle_flash')) o.visible = false;
  });
  return root;
}

/** The points shown of `root` in the world (every vertex of its visible meshes). */
function shownPoints(root: THREE.Object3D): THREE.Vector3[] {
  root.updateMatrixWorld(true);
  const points: THREE.Vector3[] = [];
  const walk = (o: THREE.Object3D) => {
    if (!o.visible) return;
    const m = o as THREE.Mesh, at = m.isMesh ? m.geometry.getAttribute('position') : undefined;
    if (at) for (let k = 0; k < at.count; k++) points.push(new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(m.matrixWorld));
    for (const c of o.children) walk(c);
  };
  walk(root);
  return points;
}

/** `camera` aimed at `points` from a turn `az` (rad, toward the model's right) and height `el` (rad), zoomed and
 * shifted so they fill VIEW.fill of the picture, centred. */
function frame(camera: THREE.PerspectiveCamera, points: readonly THREE.Vector3[], az: number = VIEW.az, el: number = VIEW.el): void {
  const b = new THREE.Box3().setFromPoints(points as THREE.Vector3[]);
  const centre = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2;
  // In front (-z) and to the model's right, a little above.
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  camera.clearViewOffset();
  camera.position.copy(centre).addScaledVector(dir, (r / Math.sin(((VIEW.fov / 2) * Math.PI) / 180)) * 1.1);
  camera.lookAt(centre);
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  // The points on the screen: zoomed so the widest reach the fill (the height's share by the picture's shape), and
  // the view shifted to centre them.
  let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
  const p = new THREE.Vector3();
  for (const q of points) {
    p.copy(q).project(camera);
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  const zoom = (2 * VIEW.fill) / Math.max(x1 - x0, y1 - y0);
  const w = SIZE.w * SIZE.over, h = SIZE.h * SIZE.over;
  camera.zoom = zoom;
  camera.setViewOffset(w, h, (((x0 + x1) / 2) * zoom * w) / 2, (-((y0 + y1) / 2) * zoom * h) / 2, w, h);
  camera.updateProjectionMatrix();
}

/** Every portrait drawn, by id, as WebP data URLs. */
async function draw(): Promise<Record<string, string>> {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE.w * SIZE.over; canvas.height = SIZE.h * SIZE.over;
  document.body.append(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true });
  renderer.setSize(canvas.width, canvas.height, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = LIGHT.exposure;
  await renderer.init();
  ktx2Loader(renderer);
  const camera = new THREE.PerspectiveCamera(VIEW.fov, SIZE.w / SIZE.h, 0.1, 500);
  const out = document.createElement('canvas');
  out.width = SIZE.w; out.height = SIZE.h;
  const pen = out.getContext('2d')!;
  pen.imageSmoothingQuality = 'high';
  const shots: Record<string, string> = {};
  const ids = [...Object.keys(FILES), ...Object.keys(BUILT)];
  for (const id of ids) {
    const scene = new THREE.Scene();
    const root = FILES[id] ? prepared((await gltfLoader().loadAsync(FILES[id]!)).scene) : BUILT[id]!();
    scene.add(root);
    const points = shownPoints(root);
    if ((SIDE.ids as readonly string[]).includes(id)) frame(camera, points, SIDE.az, SIDE.el);
    else frame(camera, points);
    // The sun behind the camera and above it, turned to its left; the sky's fill.
    const back = new THREE.Vector3().subVectors(camera.position, new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3())).setY(0).normalize();
    back.applyAxisAngle(new THREE.Vector3(0, 1, 0), LIGHT.turn);
    const sun = new THREE.DirectionalLight(LIGHT.colour, LIGHT.sun);
    sun.position.copy(back.multiplyScalar(Math.cos(LIGHT.el))).setY(Math.sin(LIGHT.el)).multiplyScalar(100);
    scene.add(sun, new THREE.HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.fill));
    await renderer.renderAsync(scene, camera);
    pen.clearRect(0, 0, SIZE.w, SIZE.h);
    pen.drawImage(canvas, 0, 0, SIZE.w, SIZE.h);
    shots[id] = out.toDataURL('image/webp', 0.88);
  }
  return shots;
}

(window as unknown as { __portraits: Promise<Record<string, string>> }).__portraits = draw();
