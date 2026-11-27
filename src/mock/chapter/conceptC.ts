/**
 * Concept C, the command console (a video game's chapter screen, a mock-up): the chapter as real hardware in a dark
 * command post, 1985. A large vector CRT in the middle draws Geisa from the area's own data (contours, roads,
 * rivers), the four missions as lit nodes with their stars, the one picked ringed in cerise, its enemy roads marching
 * in red, a scan bar rolling down and the picture flickering. Two slanted panels flank it: the place, the funds in a
 * seven-segment window and the chapter's stars as a row of lamps with its gate; the mission picked in a lamp window,
 * its three objectives as lamp rows, the four mission keys and the start key. Along the desk, the depot: a bay for
 * each offer, its aircraft or gun turning under glass, its price in a lamp window and its buy key. The camera eases
 * from the whole console to the screen, the mission panel and along the depot.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import mapMeta from '../../ui/outer/maps/geisa.json';
import { box, CONTENT, face, FACE, follow, INK, legend, mapLines, model, paint, pushButton, type Concept, type Shot } from './shared';

/** The square push-buttons' one size, m. */
const KEY = 0.06;

/** A panel of the console: a dark moulded housing with its face (+Z), what is painted on it and what shines. */
function panel(w: number, h: number, lit?: THREE.Texture, glow?: THREE.Texture): THREE.Group {
  const g = new THREE.Group(), body = box(w, h, 0.06, 0x2a2c31, { rough: 0.55, metal: 0.2, r: 0.012 });
  g.add(body);
  if (lit) { const f = face(w * 0.97, h * 0.96, lit, 0, true); f.position.z = 0.0305; g.add(f); }
  if (glow) { const s = face(w * 0.97, h * 0.96, glow, 1.25); s.position.z = 0.031; g.add(s); }
  return g;
}

/** A key on a panel's face: the push-button stood up to face +Z. */
function keyOn(g: THREE.Group, x: number, y: number, what: THREE.Texture | null, o: Parameters<typeof pushButton>[2] = {}): THREE.Group {
  const k = pushButton(KEY, what, o);
  k.rotation.x = Math.PI / 2; k.position.set(x, y, 0.03);
  g.add(k);
  return k;
}

/** The console. */
export async function conceptC(): Promise<Concept> {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.05, 30);
  scene.background = new THREE.Color(0x020303);
  scene.fog = new THREE.Fog(0x020303, 4, 10);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 1 }));
  wall.position.set(0, 3, -1.2);
  scene.add(floor, wall);

  // The CRT: a housing, its glass, the situation drawn from the area.
  const sw = 1.5, sh = (sw * mapMeta.cut.h) / mapMeta.cut.w, housing = box(sw + 0.24, sh + 0.26, 0.5, 0x25272b, { rough: 0.5, metal: 0.2, r: 0.04 });
  housing.position.set(0, 1.68, -0.62);
  const lines = await mapLines('crt', 2344), px = 2344 / mapMeta.cut.w, toPx = (x: number, y: number): [number, number] => [((x - mapMeta.cut.x0) / mapMeta.cut.mPerUnit) * px, ((mapMeta.cut.y1 - y) / mapMeta.cut.mPerUnit) * px];
  const screenArt = paint(2344, 1140, p => {
    const g = p.g, grad = g.createRadialGradient(p.w / 2, p.h / 2, 100, p.w / 2, p.h / 2, p.w * 0.62);
    grad.addColorStop(0, '#05200f'); grad.addColorStop(1, '#010703');
    g.fillStyle = grad; g.fillRect(0, 0, p.w, p.h);
    g.drawImage(lines, 0, 0);
    const [hx, hy] = toPx(CONTENT.home[0], CONTENT.home[1]);
    p.rect(hx - 22, hy - 22, 44, 44, '#6fb6ff'); g.strokeStyle = '#6fb6ff'; g.lineWidth = 6; g.beginPath(); g.arc(hx, hy, 60, 0, 7); g.stroke();
    CONTENT.missions.forEach((m, k) => {
      const [x, y] = toPx(m.at[0], m.at[1]), picked = k === CONTENT.picked, ink = picked ? '#ff6fb0' : INK.crt, flip = x > p.w * 0.72 ? -1 : 1;
      g.shadowColor = ink; g.shadowBlur = 18; g.strokeStyle = ink; g.lineWidth = 7;
      g.beginPath(); g.arc(x, y, 26, 0, 7); g.stroke(); g.fillStyle = ink; g.beginPath(); g.arc(x, y, 10, 0, 7); g.fill();
      g.shadowBlur = 0;
      const tx = x + flip * 50, align = flip > 0 ? 'left' : 'right';
      p.text(`${m.n}`, tx, y - 34, 92, ink, FACE.num, align, 14);
      const nx = tx + flip * 64;
      p.text(m.name, nx, y - 44, 62, ink, FACE.name, align, 12);
      m.stars.forEach((s, j) => p.star(nx + flip * (26 + j * 58), y + 14, 22, !!s, ink, ink, 10));
    });
  });
  const screen = face(sw, sh, screenArt, 1.3);
  screen.position.set(0, 1.68, -0.365);
  // The picked mission's roads: red dashes that march; a cerise ring that breathes; a scan bar that rolls down.
  const roadsArt = paint(2344, 1140, p => {
    const g = p.g;
    g.strokeStyle = '#ff4433'; g.lineWidth = 9; g.lineCap = 'round'; g.setLineDash([26, 22]); g.shadowColor = '#ff4433'; g.shadowBlur = 14;
    for (const e of CONTENT.entries) {
      const nums = ((mapMeta.routes as Record<string, string>)[e.join()]?.match(/-?\d+/g) ?? []).map(Number);
      g.beginPath();
      let u = 0, v = 0;
      for (let n = 0; n + 1 < nums.length; n += 2) { u = n ? u + nums[n]! : nums[n]!; v = n ? v + nums[n + 1]! : nums[n + 1]!; if (n) g.lineTo(u * px, v * px); else g.moveTo(u * px, v * px); }
      g.stroke();
    }
  });
  const roads = face(sw, sh, roadsArt, 1.4);
  roads.position.set(0, 1.68, -0.364);
  const [rx, ry] = toPx(CONTENT.missions[CONTENT.picked]!.at[0], CONTENT.missions[CONTENT.picked]!.at[1]);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.04, 0.047, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.5, 1.3), toneMapped: false, transparent: true }));
  ring.position.set((rx / 2344 - 0.5) * sw, 1.68 + (0.5 - ry / 1140) * sh, -0.362);
  const scan = face(sw, 0.09, paint(16, 128, p => { const g = p.g, grad = g.createLinearGradient(0, 0, 0, 128); grad.addColorStop(0, 'rgba(120,255,170,0)'); grad.addColorStop(0.85, 'rgba(120,255,170,.22)'); grad.addColorStop(1, 'rgba(200,255,220,.45)'); g.fillStyle = grad; g.fillRect(0, 0, 16, 128); }), 1);
  (scan.material as THREE.MeshBasicMaterial).blending = THREE.AdditiveBlending;
  const lines2 = face(sw, sh, paint(8, 512, p => { for (let y = 0; y < 512; y += 4) p.rect(0, y, 8, 1.5, 'rgba(0,0,0,.4)'); }), 1);
  (lines2.material as THREE.MeshBasicMaterial).map!.wrapT = THREE.RepeatWrapping;
  lines2.position.set(0, 1.68, -0.36);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.18 }));
  glass.position.set(0, 1.68, -0.357);
  const crtLight = new THREE.PointLight(0x46ff9a, 1.2, 3.2, 2);
  crtLight.position.set(0, 1.4, 0.1);
  scene.add(housing, screen, roads, ring, scan, lines2, glass, crtLight);

  // The left panel: the place on embossed tape, the funds in a lamp window, the stars as lamps with the gate.
  const left = panel(0.78, 0.9, paint(780, 900, p => {
    p.rect(40, 40, 500, 96, '#101010', 8); p.text(CONTENT.place, 62, 92, 74, '#e8e8e0', FACE.name, 'left', 0, 6); p.text(`${CONTENT.year}`, 735, 92, 70, '#c9cdc4', FACE.num, 'right');
    p.rect(40, 180, 700, 210, '#030404', 14); p.g.strokeStyle = '#0c0d0e'; p.g.lineWidth = 12; p.g.strokeRect(40, 180, 700, 210);
    p.text('888', 700, 290, 170, 'rgba(53,245,138,.07)', FACE.seg, 'right');
    p.line(30, 440, 750, 440, 'rgba(255,255,255,.08)', 3);
    for (let k = 0; k < CONTENT.slots; k++) p.lamp(92 + (k % 6) * 118, 520 + Math.floor(k / 6) * 140, 30, INK.gold, false);
    const gx = 92 + (CONTENT.gate % 6) * 118 - 59, gy = 520 + Math.floor(CONTENT.gate / 6) * 140;
    p.line(gx, gy - 48, gx, gy + 48, INK.red, 9); p.glyph('lock', gx, gy + 84, 44, INK.red);
  }), paint(780, 900, p => {
    p.glyph('currency', 130, 286, 110, INK.crt, 18); p.text(`${CONTENT.funds}`, 700, 290, 170, INK.crt, FACE.seg, 'right', 22);
    for (let k = 0; k < CONTENT.stars; k++) p.lamp(92 + (k % 6) * 118, 520 + Math.floor(k / 6) * 140, 30, '#ffc23e', true);
    p.text(`${CONTENT.stars}/${CONTENT.gate}`, 735, 800, 96, '#ffc23e', FACE.seg, 'right', 14);
  }));
  left.position.set(-1.27, 1.64, -0.46); left.rotation.set(-0.08, 0.42, 0);
  scene.add(left);

  // The right panel: the mission in a lamp window, its three objectives, its keys and the start key.
  const m = CONTENT.missions[CONTENT.picked]!;
  const right = panel(0.78, 0.9, paint(780, 900, p => {
    p.rect(40, 40, 700, 150, '#0b0405', 12);
    CONTENT.aims.forEach((a, k) => {
      const y = 260 + k * 92;
      p.lamp(78, y, 22, INK.crt, false); p.glyph(a.picto, 150, y, 62, '#d9dccf');
      p.text(a.label, 200, y + 2, 48, '#d9dccf'); p.text(a.target, 740, y + 2, 46, '#d9dccf', FACE.num, 'right');
    });
    p.line(30, 532, 750, 532, 'rgba(255,255,255,.08)', 3);
  }), paint(780, 900, p => {
    p.text(`${m.n}`, 70, 116, 120, '#ff6fb0', FACE.seg, 'left', 6);
    p.text(m.name, 170, 92, 70, '#ff6fb0', FACE.name, 'left', 5);
    m.stars.forEach((s, k) => p.star(196 + k * 70, 156, 24, !!s, '#ff6fb0', '#ff6fb0', 10));
  }));
  right.position.set(1.27, 1.64, -0.46); right.rotation.set(-0.08, -0.42, 0);
  CONTENT.missions.forEach((mm, k) => keyOn(right, -0.29 + k * 0.1, -0.24, legend(`${mm.n}`, k === CONTENT.picked ? '#ff6fb0' : '#d9dccf', false), { lit: k === CONTENT.picked ? 0xee3a86 : 0, down: k === CONTENT.picked }));
  const go = keyOn(right, 0.25, -0.31, legend('play', '#d9dccf'));
  const goRing = new THREE.Mesh(new THREE.RingGeometry(0.052, 0.058, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.5, 1.3), toneMapped: false }));
  goRing.position.set(0.25, -0.31, 0.035);
  right.add(goRing);
  void go;
  scene.add(right);

  // The desk and the depot along it: a bay for each offer, its model turning under glass, its price, its key.
  const desk = box(3.3, 0.07, 0.8, 0x2a2c31, { rough: 0.6, metal: 0.2, r: 0.015 });
  desk.position.set(0, 0.93, 0.06); desk.rotation.x = 0.16;
  const front = box(3.3, 0.9, 0.06, 0x1d1f22, { rough: 0.7 });
  front.position.set(0, 0.46, 0.43);
  scene.add(desk, front);
  const rack = new THREE.Group();
  rack.position.copy(desk.position); rack.rotation.x = desk.rotation.x;
  scene.add(rack);
  const spinners: THREE.Group[] = [];
  for (let k = 0; k < CONTENT.offers.length; k++) {
    const o = CONTENT.offers[k]!, x = -1.4 + k * 0.4;
    const bay = box(0.36, 0.04, 0.62, 0x222429, { rough: 0.5, metal: 0.2, r: 0.01 });
    bay.position.set(x, 0.055, 0);
    const pit = box(0.31, 0.02, 0.3, 0x08090a, { rough: 0.9, r: 0.004 });
    pit.position.set(x, 0.07, -0.12);
    const unit = await model(o.model, o.model === 'b52' ? 0.3 : o.model === 'm110' ? 0.17 : 0.24), spin = new THREE.Group();
    unit.position.y = o.model === 'm110' ? 0 : 0.05;
    spin.position.set(x, 0.08, -0.12); spin.add(unit); spinners.push(spin);
    const dome = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.31), new THREE.MeshStandardMaterial({ color: 0x9fd8c0, roughness: 0.35, transparent: true, opacity: 0.05, depthWrite: false }));
    dome.position.set(x, 0.14, -0.12);
    const plate = face(0.33, 0.25, paint(400, 300, p => {
      p.rect(0, 0, p.w, p.h, '#26282c'); p.grain(0.08, k);
      p.rect(14, 12, 372, 62, '#111', 4); p.text(o.name, 28, 46, 46, '#e8e8e0', FACE.name, 'left', 0, 3);
      if (o.extra === 'ammo') p.glyph('ammo', 46 + p.measure(o.name, 46) + 8, 44, 44, '#e8e8e0'); else if (o.extra) p.text(o.extra, 40 + p.measure(o.name, 46), 46, 40, '#e8e8e0', FACE.num);
      p.rect(14, 96, 220, 110, '#030404', 8);
    }), 0, true);
    plate.rotation.x = -Math.PI / 2; plate.position.set(x, 0.077, 0.15);
    const lamp = face(0.33, 0.25, paint(400, 300, p => {
      if (o.own) p.glyph('tick', 124, 152, 96, INK.crt, 16); else p.text(`${o.price}`, 222, 154, 92, INK.crt, FACE.seg, 'right', 14);
    }), 1.25);
    lamp.rotation.x = -Math.PI / 2; lamp.position.set(x, 0.078, 0.15);
    const buy = pushButton(KEY, legend('currency', o.own ? '#59606a' : '#d9dccf'), { down: o.own });
    buy.position.set(x + 0.1, 0.075, 0.18);
    rack.add(bay, pit, spin, dome, plate, lamp, buy);
  }
  const deskLight = new THREE.SpotLight(0xd8e4ff, 9, 5, 0.75, 0.6, 1.5);
  deskLight.position.set(0, 3.1, 1.2); deskLight.target.position.set(0, 0.9, 0); deskLight.castShadow = true;
  const warm = new THREE.PointLight(0xffa860, 1.2, 4, 2);
  warm.position.set(1.8, 1.3, 0.4);
  scene.add(deskLight, deskLight.target, warm, new THREE.HemisphereLight(0x5a6a80, 0x101010, 0.35));

  const shots: Shot[] = [
    { t: 0, pos: [-0.3, 1.82, 2.95], look: [0, 1.25, -0.3], fov: 40 },
    { t: 2.6, pos: [0.3, 1.82, 2.95], look: [0, 1.25, -0.3], fov: 40 },
    { t: 4.2, pos: [0.15, 1.72, 0.95], look: [0.12, 1.63, -0.4], fov: 40 },
    { t: 6.4, pos: [0.25, 1.72, 0.95], look: [0.2, 1.63, -0.4], fov: 40 },
    { t: 8, pos: [0.3, 1.72, 1.15], look: [1.22, 1.56, -0.45], fov: 40 },
    { t: 10, pos: [0.38, 1.72, 1.12], look: [1.24, 1.56, -0.45], fov: 40 },
    { t: 11.6, pos: [-0.9, 1.62, 1.35], look: [-0.6, 0.95, 0.0], fov: 40 },
    { t: 14, pos: [0.9, 1.62, 1.35], look: [0.6, 0.95, 0.0], fov: 40 },
  ];
  const tex = (roads.material as THREE.MeshBasicMaterial).map!;
  return {
    scene, camera, loop: 14, stills: { overview: 1.3, screen: 5.3, mission: 9, depot: 12.8 },
    update(t) {
      follow(camera, shots, t, 0.01);
      const flick = 1.22 + 0.06 * Math.sin(t * 61) + 0.04 * Math.sin(t * 23.7);
      (screen.material as THREE.MeshBasicMaterial).color.setScalar(flick);
      tex.offset.x = 0; (roads.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.45 * Math.abs(Math.sin(t * 2.2));
      ring.scale.setScalar(1 + 0.18 * Math.abs(Math.sin(t * 2.2)));
      const u = (t % 2.6) / 2.6;
      scan.position.set(0, 1.68 + sh / 2 - u * (sh + 0.09) + 0.045, -0.361);
      scan.visible = u < 0.98;
      goRing.scale.setScalar(1 + 0.06 * Math.sin(t * 3));
      crtLight.intensity = 1.1 + 0.15 * Math.sin(t * 61);
      spinners.forEach((s, k) => { s.rotation.y = 2.2 + k * 0.5 + t * ((Math.PI * 2) / 14); });
    },
  };
}
