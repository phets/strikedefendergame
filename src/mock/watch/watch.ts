/**
 * MOCK (mock/watch only; a video game's HUD): the battle's clock as a 1950s decimal stopwatch, a 3D model in the
 * top-right corner (the owner's photo and words of 2026-11-27). A procedural stand-in until 3D MODELS' model; its own
 * small canvas and renderer here (the build draws it with the page's).
 *
 * - The crown pauses and resumes (P, Space); the right pushers set the speed (the upper faster, the lower slower: ],
 *   [); the left pusher opens the pause panel (Escape). Each part sinks when pressed, by the pointer or its key.
 * - The main hand sweeps the mission's time: one turn ten game minutes, the dial's 0 to 9 the minutes, its hundred
 *   ticks six seconds each; the window at six o'clock prints the time; the speed is printed in red under the centre.
 * - The sub-dial counts the next wave down: its scale printed for the wave's interval (30, 60, 120 s), its hand at 0 as
 *   the wave comes in, the last five seconds in red.
 * - Paused, the hands stop and the dial dims.
 *
 * Placements (`?watch=`): `a` held still, turned to the screen's middle; `b` hanging on its chain, swinging as the
 * camera turns; `c` lying on a ledge of the sand table's frame along the corner.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { nextSpeed, type Clock } from '../../rules/clock';
import { FACE, INK, loadTableKit, paint, type Pen } from '../../ui/table/tableArt';

/** One turn of the main hand, game s. */
const TURN_S = 600;

/** What the battle hands the watch each frame (src/game/app.ts, mock). */
interface Feed { time: number; speed: number; isPaused: boolean; nextIn: number | null; az: number; el: number; dist: number }

/** The speed as printed. */
const speedText = (s: number) => (s === 0.5 ? '×½' : `×${s}`);

/** The dial's printing for `f` (the sub-dial is its own mesh: drawSub). */
function drawDial(p: Pen, f: Feed): void {
  const c = p.w / 2, R = c - 8, g = p.g;
  const grad = g.createRadialGradient(c, c * 0.9, R * 0.1, c, c, R);
  grad.addColorStop(0, '#eef0e2'); grad.addColorStop(1, '#d9dccb');
  g.fillStyle = grad; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill();
  p.grain(0.05, 3);
  const ink = '#24282a', at = (a: number, r: number) => [c + Math.sin(a) * r, c - Math.cos(a) * r] as const;
  // The track: a hundred ticks, every tenth long, a fine ring either side.
  g.strokeStyle = ink; g.lineWidth = 3; g.beginPath(); g.arc(c, c, R * 0.95, 0, 7); g.stroke(); g.beginPath(); g.arc(c, c, R * 0.86, 0, 7); g.stroke();
  for (let k = 0; k < 100; k++) { const a = (k / 100) * Math.PI * 2, [x0, y0] = at(a, R * (k % 10 ? 0.89 : 0.84)), [x1, y1] = at(a, R * 0.95); p.line(x0, y0, x1, y1, ink, k % 10 ? 2.5 : 6); }
  // The minutes, 0 to 9.
  for (let k = 0; k < 10; k++) { const [x, y] = at((k / 10) * Math.PI * 2, R * 0.7); p.text(`${k}`, x, y + 8, 150, ink, FACE.name, 'center'); }
  // The speed, in red under the centre; the time in its window at six; the outfit's mark.
  p.text(speedText(f.speed), c - R * 0.36, c + R * 0.05, 108, INK.red, FACE.name, 'center');
  const mm = Math.floor(f.time / 60), ss = Math.floor(f.time % 60);
  p.rect(c - 150, c + R * 0.42, 300, 104, '#1b1d1c', 10);
  p.text(`${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`, c, c + R * 0.42 + 58, 92, '#efe9cf', FACE.num, 'center');
  p.star(c, c + R * 0.16 - 70, 14, true, '#7a7d74');
  if (f.isPaused) { g.fillStyle = 'rgba(20,22,24,.22)'; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill(); }
}

/** The sub-dial's printing: the next wave counting down, its scale `scale` s (the wave's interval), the last five
 * seconds in red before 0; dimmed while paused. */
function drawSub(p: Pen, scale: number, isPaused: boolean): void {
  const c = p.w / 2, R = c - 4, g = p.g, ink = '#24282a';
  g.fillStyle = '#e4e6d6'; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill();
  g.strokeStyle = ink; g.lineWidth = 6; g.beginPath(); g.arc(c, c, R * 0.97, 0, 7); g.stroke();
  const steps = scale / 5;
  for (let k = 0; k < steps; k++) { const a = (k / steps) * Math.PI * 2; p.line(c + Math.sin(a) * R * 0.8, c - Math.cos(a) * R * 0.8, c + Math.sin(a) * R * 0.95, c - Math.cos(a) * R * 0.95, ink, k % 2 ? 4 : 8); }
  g.strokeStyle = INK.red; g.lineWidth = 22; g.beginPath(); g.arc(c, c, R * 0.87, -Math.PI / 2, -Math.PI / 2 + (5 / scale) * Math.PI * 2); g.stroke();
  for (let k = 0; k < 6; k++) { const v = (k * scale) / 6, a = (k / 6) * Math.PI * 2; p.text(`${v}`, c + Math.sin(a) * R * 0.55, c - Math.cos(a) * R * 0.55 + 10, 128, ink, FACE.name, 'center'); }
  if (isPaused) { g.fillStyle = 'rgba(20,22,24,.22)'; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill(); }
}

/** The model's file (3D MODELS', #168: assets/props/stopwatch), in metres. */
const MODEL = new URL('./stopwatch.glb', import.meta.url).href;

/** The stopwatch, mm (the model ×1000), the dial facing +Z, the crown up: its group, its parts to move, its dials'
 * paintings. */
async function buildWatch() {
  const root = (await new GLTFLoader().loadAsync(MODEL)).scene, g = new THREE.Group(), part = (n: string) => root.getObjectByName(n) as THREE.Mesh;
  root.scale.setScalar(1000);
  g.add(root);
  const art = paint(1024, 1024, p => p.fill('#ddd')), subArt = paint(512, 512, p => p.fill('#ddd'));
  for (const [name, painted] of [['dial', art], ['subdial', subArt]] as const) {
    const m = part(name).material as THREE.MeshStandardMaterial;
    // (glTF's UVs read an image top down: no flip, as its own textures.)
    painted.texture.flipY = false;
    m.map = painted.texture; m.color.set(0xffffff); m.needsUpdate = true;
  }
  // (The dial's paper takes little of the room's reflection; the crystal some: the printing reads through it.)
  for (const name of ['dial', 'subdial']) (part(name).material as THREE.MeshStandardMaterial).envMapIntensity = 0.25;
  const crystal = part('crystal'); (crystal.material as THREE.MeshStandardMaterial).envMapIntensity = 1.1;
  const pushers: Record<string, THREE.Object3D> = { menu: part('pusher_left'), faster: part('pusher_right_top'), slower: part('pusher_right_bottom') };
  const rest = new Map<THREE.Object3D, THREE.Vector3>();
  for (const o of [part('crown'), ...Object.values(pushers)]) rest.set(o, o.position.clone());
  return { group: g, dial: art, sub: part('hand_sub'), subArt, main: part('hand_main'), crown: part('crown') as THREE.Object3D, pushers, crystal, rest };
}

/** Mounts the watch over the battle in placement `mode`, acting on `clock` (the pause panel by `menu`). */
export async function mountWatch(mode: string, deps: { clock: Clock; menu(): void }): Promise<void> {
  await loadTableKit();
  // (C: the whole screen, see-through, the battle's presses passing through but on the watch's parts.)
  const k = innerHeight / 720, size = mode === 'c' ? [innerWidth / k, 720] : mode === 'b' ? [250, 430] : [250, 290];
  const canvas = document.body.appendChild(document.createElement('canvas'));
  canvas.style.cssText = `position:fixed;top:0;right:0;width:${size[0]! * k}px;height:${size[1]! * k}px;z-index:30;cursor:pointer${mode === 'c' ? ';pointer-events:none' : ''}`;
  const renderer = new THREE.WebGPURenderer({ canvas, alpha: true, antialias: true });
  await renderer.init();
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(size[0]! * k, size[1]! * k, false);
  // (Neutral, not AgX: AgX lifts black a little, and over a see-through layer that lift lay on the whole battle.)
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.9;
  // (Clear to nothing: the battle shows through wherever the watch is not.)
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  // The battle's sun: warm, high in the south-west, so the watch is lit as the world is.
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
  sun.position.set(-60, 80, 90);
  scene.add(sun, new THREE.HemisphereLight(0xc4d8f0, 0x3a2e20, 0.5));
  const w = await buildWatch(), holder = new THREE.Group();
  holder.add(w.group);
  scene.add(holder);
  const camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = mode === 'c'
    ? new THREE.OrthographicCamera(-size[0]! / 2, size[0]! / 2, 360, -360, -2000, 2000)
    : new THREE.PerspectiveCamera(30, size[0]! / size[1]!, 1, 1000);
  // The placements.
  let chain: THREE.Group | null = null;
  if (mode === 'a') {
    camera.position.set(0, 0, 135); camera.lookAt(0, 4, 0);
    w.group.rotation.set(0.1, -0.32, 0.05);
  } else if (mode === 'b') {
    // Hung from above the frame on a chain: the holder pivots at the chain's top.
    holder.position.set(0, 72, 0);
    w.group.position.set(0, -78, 0);
    chain = new THREE.Group();
    const link = new THREE.TorusGeometry(1.6, 0.45, 8, 16), chrome = new THREE.MeshStandardMaterial({ color: 0xd6d9dc, metalness: 1, roughness: 0.25 });
    for (let j = 0; j < 22; j++) { const l = new THREE.Mesh(link, chrome); l.scale.set(1, 1.5, 1); l.position.y = -j * 2.6; l.rotation.y = j % 2 ? Math.PI / 2 : 0; chain.add(l); }
    holder.add(chain);
    camera.position.set(0, -10, 150); camera.lookAt(0, -2, 0);
    w.group.rotation.set(0.06, -0.28, 0);
  } else {
    // Lying on the corner of the sand table's frame: a narrow wooden band along the screen's top and right edges,
    // mitred at the corner (the battle seen as the sand table inside its frame), the watch lying tilted across it. In
    // the screen's px (the orthographic camera's units at 720 high), the watch about 190 px across.
    const wx = size[0]! / 2, band = 26, wood = new THREE.MeshStandardMaterial({ color: 0x3f2a18, roughness: 0.6 });
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(size[0]! + 4, band, 40), wood), rightBeam = new THREE.Mesh(new THREE.BoxGeometry(band, 724, 40), wood);
    topBeam.position.set(0, 360 - band / 2, -30); rightBeam.position.set(wx - band / 2, 0, -30.1);
    const lip = new THREE.MeshStandardMaterial({ color: 0x3e2a18, roughness: 0.7 }), topLip = new THREE.Mesh(new THREE.BoxGeometry(size[0]! + 4, 3, 42), lip), rightLip = new THREE.Mesh(new THREE.BoxGeometry(3, 724, 42), lip);
    topLip.position.set(0, 360 - band - 1.5, -30); rightLip.position.set(wx - band - 1.5, 0, -30);
    scene.add(topBeam, rightBeam, topLip, rightLip);
    w.group.scale.setScalar(3.7);
    w.group.rotation.set(-0.62, 0.05, 0.3);
    w.group.position.set(wx - 118, 360 - 112, 40);
    camera.position.set(0, 0, 500); camera.lookAt(0, 0, 0);
    sun.position.set(-200, 300, 400);
    sun.castShadow = true; renderer.shadowMap.enabled = true; w.group.traverse(o => { o.castShadow = true; }); topBeam.receiveShadow = rightBeam.receiveShadow = true;
    sun.shadow.camera.left = sun.shadow.camera.bottom = -800; sun.shadow.camera.right = sun.shadow.camera.top = 800; sun.shadow.camera.far = 2000; sun.shadow.mapSize.set(2048, 2048);
  }

  // Presses: the pointer on a part, or its key; each part sinks for a moment.
  const pressedAt: Record<string, number> = {}, press = (part: string) => { pressedAt[part] = performance.now(); };
  const act = (part: string) => {
    press(part);
    if (part === 'crown') deps.clock.isPaused = !deps.clock.isPaused;
    if (part === 'faster') deps.clock.speed = nextSpeed(deps.clock.speed, 1);
    if (part === 'slower') deps.clock.speed = nextSpeed(deps.clock.speed, -1);
    if (part === 'menu') deps.menu();
  };
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const onDown = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const parts: [string, THREE.Object3D][] = [['crown', w.crown], ...Object.entries(w.pushers)];
    let best: string | null = null, bestD = Infinity;
    for (const [name, o] of parts) { const hit = ray.intersectObject(o, true)[0]; if (hit && hit.distance < bestD) { best = name; bestD = hit.distance; } }
    // (A press on the case near a part counts as that part: they are small.)
    if (!best) {
      const p = new THREE.Vector3();
      let near = Infinity;
      for (const [name, o] of parts) { o.getWorldPosition(p); p.project(camera); const d = Math.hypot(p.x - ndc.x, p.y - ndc.y); if (d < near) { near = d; best = name; } }
      if (near > (mode === 'c' ? 0.06 : 0.35)) best = null;
    }
    if (best) { e.preventDefault(); e.stopPropagation(); act(best); }
  };
  // (C's layer lets presses through: it listens on the page first, and takes only those on the watch.)
  if (mode === 'c') addEventListener('pointerdown', onDown, { capture: true }); else canvas.addEventListener('pointerdown', onDown);
  addEventListener('keydown', e => {
    if (e.key === 'p' || e.key === 'P' || e.key === ' ') press('crown');
    if (e.key === ']') press('faster');
    if (e.key === '[') press('slower');
    if (e.key === 'Escape') press('menu');
  });

  // The frames: the hands, the printing (again when it changes), the presses, the chain's swing.
  let printed = '', swing = 0, swingV = 0, lastAz = 0, lastT = performance.now(), twist = 0;
  const feedNow = (): Feed => (window as unknown as { __watchFeed?: Feed }).__watchFeed ?? { time: 0, speed: 1, isPaused: false, nextIn: null, az: 0, el: 0, dist: 0 };
  (window as unknown as { __watch: unknown }).__watch = { mode, press: act };
  const frame = () => {
    const f = feedNow(), now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    const scale = f.nextIn === null ? 60 : f.nextIn > 60 ? 120 : f.nextIn > 30 ? 60 : 30;
    const key = `${Math.floor(f.time)} ${f.speed} ${f.isPaused} ${scale}`;
    if (key !== printed) { printed = key; w.dial.redraw(p => drawDial(p, f)); w.subArt.redraw(p => drawSub(p, scale, f.isPaused)); }
    w.main.rotation.z = -((f.time % TURN_S) / TURN_S) * Math.PI * 2;
    w.sub.rotation.z = -(Math.max(0, f.nextIn ?? 0) / scale) * Math.PI * 2;
    // (Each part pressed along its own -Y, by the model's travel, 1.5 mm.)
    const sink = (part: string) => { const u = (now - (pressedAt[part] ?? -1e9)) / 140; return u < 1 ? Math.sin(u * Math.PI) * 0.0015 : 0; };
    const sinkBy = (o: THREE.Object3D, s: number) => { const r = w.rest.get(o)!; o.position.copy(r).add(new THREE.Vector3(0, -s, 0).applyQuaternion(o.quaternion)); };
    sinkBy(w.crown, sink('crown'));
    for (const [name, pu] of Object.entries(w.pushers)) sinkBy(pu, sink(name));
    if (mode === 'b') {
      // The camera's turn drives the pendulum (damped), and a slow twist on the chain.
      const dAz = Math.atan2(Math.sin(f.az - lastAz), Math.cos(f.az - lastAz));
      lastAz = f.az;
      swingV += (-9 * swing - 1.6 * swingV) * dt - dAz * 1.8;
      swing += swingV * dt;
      twist = Math.sin(now / 2300) * 0.12;
      holder.rotation.z = swing; w.group.rotation.y = -0.28 + twist;
    }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
