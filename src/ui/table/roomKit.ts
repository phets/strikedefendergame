/**
 * The map room's furniture (a video game's chapter screen): the bunker's things round the sand tables, made from the
 * table's own kit (tableArt.ts), so they share its paint, its stencil and its figures. Dim shapes that read at a glance
 * from the room's view, not props to look at closely:
 *
 * - a four-drawer filing cabinet, a steel radio desk (the set's dials and meters, a handset, a teleprinter with its
 *   paper), a swivel chair;
 * - a wall clock that keeps the time, a status board (each chapter's number, name and stars), a big situation map;
 * - cable trays and conduits along the walls, a padlock for a locked table's edge.
 *
 * No sentence anywhere: names and figures only (the owner's rule).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { box, face, TYPEFACE, INK, paint, type Painted, type Pen } from './tableArt';

/** The furniture's paints: olive-grey steel, dark steel, brass, cloth, rubber. */
const PAINTS = { steel: 0x58604f, dark: 0x2c2f2b, brass: 0xa8873a, cloth: 0xbcb39e, rubber: 0x161616 } as const;

/** A four-drawer filing cabinet, 0.47 × 1.32 × 0.62 m, standing on y = 0, its front toward +z. */
export function filingCabinet(seed: number): THREE.Group {
  const g = new THREE.Group(), w = 0.47, h = 1.32, d = 0.62, body = box(w, h, d, PAINTS.steel, { rough: 0.6, metal: 0.35, r: 0.012 });
  body.position.y = h / 2;
  g.add(body);
  const card = paint(128, 48, p => { p.ground('#e3d9bc', 0.1, seed); p.text(`${seed * 4 + 1}`, 64, 26, 30, INK.dark, TYPEFACE.num, 'center'); }).texture;
  for (let k = 0; k < 4; k++) {
    const y = 0.17 + k * 0.315, front = box(w - 0.04, 0.29, 0.02, PAINTS.steel + 0x050505, { rough: 0.55, metal: 0.4, r: 0.006 });
    front.position.set(0, y, d / 2 + 0.005);
    const handle = box(0.14, 0.022, 0.03, 0x9a9c94, { rough: 0.3, metal: 0.9, r: 0.006 }), label = face(0.08, 0.03, card);
    handle.position.set(0, y - 0.03, d / 2 + 0.025);
    label.position.set(0, y + 0.07, d / 2 + 0.0162);
    g.add(front, handle, label);
  }
  return g;
}

/** The radio set's face: dials, two meters (lit), switches, its stencilled number. */
function drawRadio(p: Pen): void {
  p.ground('#33382f', 0.12, 7);
  p.rect(18, 18, p.w - 36, p.h - 36, '#2a2e27', 8);
  for (const [x, y] of [[120, 300], [300, 300], [480, 300]] as const) {
    p.g.fillStyle = '#121310'; p.g.beginPath(); p.g.arc(x, y, 62, 0, 7); p.g.fill();
    p.g.strokeStyle = '#8c8f86'; p.g.lineWidth = 3; for (let k = 0; k < 11; k++) { const a = -2.4 + k * 0.48; p.line(x + 70 * Math.sin(a), y - 70 * Math.cos(a), x + 80 * Math.sin(a), y - 80 * Math.cos(a), '#8c8f86', 3); }
  }
  for (const x of [170, 430]) { p.rect(x - 90, 60, 180, 110, '#e8dfb8', 6); p.line(x, 160, x - 40, 85, INK.red, 4); }
  for (let k = 0; k < 6; k++) p.rect(90 + k * 80, 420, 22, 40, '#0b0b0a', 3);
  p.text('AN/GRC', p.w - 40, 455, 34, '#c9c4b0', TYPEFACE.name, 'right');
}

/** A steel radio desk, 1.5 × 0.75 × 0.75 m, its front toward +z: the set, its handset, a teleprinter with its paper,
 * a green-shaded desk lamp (its bulb's mesh `bulb`, for a light the room hangs on it). */
export function radioDesk(): THREE.Group {
  const g = new THREE.Group(), top = box(1.5, 0.04, 0.75, PAINTS.steel, { rough: 0.6, metal: 0.3, r: 0.01 });
  top.position.y = 0.74;
  const pedestal = box(0.42, 0.72, 0.7, PAINTS.steel, { rough: 0.65, metal: 0.3, r: 0.01 });
  pedestal.position.set(0.5, 0.36, 0);
  const leg = box(0.05, 0.72, 0.65, PAINTS.steel, { r: 0.01 });
  leg.position.set(-0.7, 0.36, 0);
  g.add(top, pedestal, leg);
  const radio = box(0.62, 0.34, 0.36, 0x33382f, { rough: 0.55, metal: 0.4, r: 0.012 }), panel = face(0.6, 0.32, paint(640, 512, drawRadio).texture);
  radio.position.set(-0.32, 0.93, -0.12); panel.position.set(-0.32, 0.93, 0.0605);
  // The meters' backlight: a faint glow in their windows.
  const glow = face(0.6, 0.32, paint(640, 512, p => { for (const x of [170, 430]) p.rect(x - 90, 60, 180, 110, 'rgba(255,214,140,.45)', 6); }).texture, 0.9);
  glow.position.set(-0.32, 0.93, 0.0612);
  const handset = box(0.22, 0.05, 0.06, PAINTS.rubber, { rough: 0.5, r: 0.02 });
  handset.position.set(0.05, 0.79, 0.12); handset.rotation.y = 0.4;
  const printer = box(0.46, 0.2, 0.4, 0x6c6b5e, { rough: 0.6, metal: 0.2, r: 0.02 });
  printer.position.set(0.42, 0.86, -0.08);
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.3, 16), new THREE.MeshStandardMaterial({ color: 0xece4cc, roughness: 0.9 }));
  roll.rotation.z = Math.PI / 2; roll.position.set(0.42, 0.99, -0.2);
  const sheet = face(0.28, 0.4, paint(128, 192, p => { p.ground('#ece4cc', 0.08, 3); for (let k = 0; k < 14; k++) p.rect(10, 12 + k * 12, 40 + ((k * 37) % 70), 4, 'rgba(34,32,28,.55)'); }).texture);
  sheet.position.set(0.42, 1.0, -0.06); sheet.rotation.x = -1.15;
  const lampArm = box(0.02, 0.32, 0.02, 0x8f8a74, { metal: 0.8, rough: 0.3 }), shade = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.13, 0.09, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0x1f5a37, roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide }));
  lampArm.position.set(-0.62, 0.92, -0.25);
  shade.position.set(-0.62, 1.08, -0.18); shade.rotation.x = 0.35;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.6, 1.6), toneMapped: false }));
  bulb.position.set(-0.62, 1.05, -0.17); bulb.name = 'bulb';
  g.add(radio, panel, glow, handset, printer, roll, sheet, lampArm, shade, bulb);
  return g;
}

/** A swivel chair, its seat 0.48 m high. */
export function chair(): THREE.Group {
  const g = new THREE.Group(), seat = box(0.46, 0.07, 0.44, 0x3a3328, { rough: 0.8, r: 0.02 }), back = box(0.44, 0.42, 0.05, 0x3a3328, { rough: 0.8, r: 0.02 });
  seat.position.y = 0.48; back.position.set(0, 0.76, -0.2);
  const post = box(0.05, 0.42, 0.05, PAINTS.dark, { metal: 0.7, rough: 0.4 });
  post.position.y = 0.24;
  g.add(seat, back, post);
  for (let k = 0; k < 5; k++) { const foot = box(0.3, 0.03, 0.04, PAINTS.dark, { metal: 0.7 }); const a = (k / 5) * Math.PI * 2; foot.position.set(Math.sin(a) * 0.15, 0.04, Math.cos(a) * 0.15); foot.rotation.y = a + Math.PI / 2; g.add(foot); }
  return g;
}

/** The clock's face: figures round a cream dial. */
function drawClock(p: Pen): void {
  const c = p.w / 2;
  p.fill('rgba(0,0,0,0)');
  p.g.fillStyle = '#ece6d2'; p.g.beginPath(); p.g.arc(c, c, c - 6, 0, 7); p.g.fill();
  for (let k = 0; k < 60; k++) { const a = (k / 60) * Math.PI * 2, r0 = k % 5 ? c - 26 : c - 44; p.line(c + Math.sin(a) * r0, c - Math.cos(a) * r0, c + Math.sin(a) * (c - 16), c - Math.cos(a) * (c - 16), INK.dark, k % 5 ? 3 : 8); }
  for (let k = 1; k <= 12; k++) { const a = (k / 12) * Math.PI * 2; p.text(`${k}`, c + Math.sin(a) * (c - 86), c - Math.cos(a) * (c - 86) + 4, 46, INK.dark, TYPEFACE.num, 'center'); }
}

/** A wall clock 0.42 m across, facing +z, that keeps the time: `set(date)` turns its hands. */
export function buildWallClock(): { group: THREE.Group; set(d: Date): void } {
  const g = new THREE.Group(), rim = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.06, 40), new THREE.MeshStandardMaterial({ color: PAINTS.dark, roughness: 0.4, metalness: 0.6 }));
  rim.rotation.x = Math.PI / 2;
  const dial = face(0.42, 0.42, paint(512, 512, drawClock).texture);
  dial.position.z = 0.031;
  const hand = (len: number, w: number, color: number) => { const pivot = new THREE.Group(), bar = box(w, len, 0.006, color, { r: 0.002, rough: 0.5 }); bar.position.y = len * 0.4; pivot.add(bar); pivot.position.z = 0.04; return pivot; };
  const hours = hand(0.11, 0.016, 0x151512), minutes = hand(0.17, 0.011, 0x151512), seconds = hand(0.18, 0.004, 0xb8322b);
  g.add(rim, dial, hours, minutes, seconds);
  return {
    group: g,
    set(d) {
      const s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
      seconds.rotation.z = -(Math.floor(s) / 60) * Math.PI * 2; minutes.rotation.z = -(m / 60) * Math.PI * 2; hours.rotation.z = -(h / 12) * Math.PI * 2;
    },
  };
}

/** One line of the status board: a chapter's number, its name (none: to come), its stars got and given (none: not
 * open). */
export interface StatusLine { n: number; name: string; stars: number | null; slots: number | null }

/** The status board's painting: a line a chapter, in grease pencil on a dark board, the open ones' stars in gold. */
function drawStatus(p: Pen, lines: readonly StatusLine[]): void {
  p.ground('#1d221d', 0.14, 21);
  p.g.strokeStyle = '#3b4136'; p.g.lineWidth = 3;
  // (Four lines, large: read from across the room.)
  const row = (p.h - 40) / 4;
  for (let k = 1; k < 4; k++) p.line(24, 20 + k * row, p.w - 24, 20 + k * row, '#2f352d', 4);
  lines.slice(0, 4).forEach((l, k) => {
    const y = 20 + row * (k + 0.5), ink = l.stars === null ? 'rgba(235,230,208,.5)' : '#ebe6d0';
    p.text(`${l.n}`, 70, y + 4, 104, ink, TYPEFACE.num, 'center');
    p.text(l.name, 140, y + 4, 86, ink, TYPEFACE.name, 'left', { most: 470 });
    if (l.stars !== null && l.slots !== null) { p.star(p.w - 300, y, 34, true, INK.gold); p.text(`${l.stars}/${l.slots}`, p.w - 36, y + 6, 92, '#ebe6d0', TYPEFACE.num, 'right'); }
    else p.glyph('lock', p.w - 80, y, 74, 'rgba(200,48,42,.85)');
  });
}

/** The status board on the wall, 1.6 × 0.9 m, facing +z: `show(lines)` writes it again. */
export function buildStatusBoard(lines: readonly StatusLine[]): { group: THREE.Group; show(lines: readonly StatusLine[]): void } {
  const g = new THREE.Group(), frame = box(1.66, 0.96, 0.04, 0x3c2a18, { rough: 0.7, r: 0.01 }), art: Painted = paint(1024, 600, p => drawStatus(p, lines)), board = face(1.6, 0.9, art.texture);
  board.position.z = 0.0205;
  g.add(frame, board);
  return { group: g, show: next => art.redraw(p => drawStatus(p, next)) };
}

/** The situation maps painted, by their size and places (kept for the page). */
const MAPS = new Map<string, HTMLCanvasElement>();

/** A value noise for the map, 0 to 1. */
function noise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const h = (a: number, b: number) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
  return (h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv;
}

/** The situation map's painting: a topographic sheet (relief tints, forests, rivers), its grid and numbers, a border
 * in red and white, our side's blue boxes and their red diamonds in grease pencil, and the chapters' places ringed. */
function drawMap(p: Pen, places: readonly { u: number; v: number; n: number }[]): void {
  const W = p.w, H = p.h, img = p.g.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const e = noise(x / 160, y / 160) * 0.65 + noise(x / 52, y / 52) * 0.3 + noise(x / 17, y / 17) * 0.05, f = noise(x / 40 + 11, y / 40 + 5);
    const base = e < 0.33 ? [178, 196, 168] : e < 0.5 ? [206, 206, 168] : e < 0.66 ? [214, 196, 150] : [196, 170, 132];
    const wood = f > 0.62 ? 0.82 : 1, line = Math.abs(((e * 18) % 1) - 0.5) < 0.04 ? 0.88 : 1;
    const k = 4 * (y * W + x);
    d[k] = base[0]! * wood * line; d[k + 1] = base[1]! * line * (wood < 1 ? 0.95 : 1); d[k + 2] = base[2]! * wood * line; d[k + 3] = 255;
  }
  p.g.putImageData(img, 0, 0);
  p.grain(0.08, 5);
  // Rivers: two that wander across.
  for (const [y0, s] of [[0.32, 1], [0.7, -1]] as const) { p.g.strokeStyle = '#5c86a6'; p.g.lineWidth = 5; p.g.beginPath(); for (let x = 0; x <= W; x += 12) { const y = H * y0 + s * 60 * Math.sin(x / 190) + 40 * (noise(x / 90, y0 * 9) - 0.5); if (x) p.g.lineTo(x, y); else p.g.moveTo(x, y); } p.g.stroke(); }
  // The grid and its numbers.
  for (let k = 1; k < 12; k++) { p.line((k * W) / 12, 0, (k * W) / 12, H, 'rgba(60,70,90,.35)', 2); p.text(`${30 + k}`, (k * W) / 12 + 6, 22, 22, 'rgba(40,50,70,.8)', TYPEFACE.num); }
  for (let k = 1; k < 8; k++) { p.line(0, (k * H) / 8, W, (k * H) / 8, 'rgba(60,70,90,.35)', 2); p.text(`${60 - k}`, 6, (k * H) / 8 - 12, 22, 'rgba(40,50,70,.8)', TYPEFACE.num); }
  // The border: red and white dashes down the sheet.
  p.g.setLineDash([26, 14]);
  const border = () => { p.g.beginPath(); for (let y = 0; y <= H; y += 14) { const x = W * 0.58 + 110 * Math.sin(y / 230) + 50 * (noise(y / 70, 3) - 0.5); if (y) p.g.lineTo(x, y); else p.g.moveTo(x, y); } p.g.stroke(); };
  p.g.lineWidth = 9; p.g.strokeStyle = '#efe7d2'; border();
  p.g.lineDashOffset = 20; p.g.strokeStyle = '#b8322b'; border();
  p.g.setLineDash([]);
  // Their side's diamonds east of it, ours west: grease pencil.
  for (let k = 0; k < 9; k++) {
    const x = W * 0.7 + ((k * 173) % 260), y = 80 + ((k * 211) % (H - 160)), s = 22;
    p.g.strokeStyle = '#c8302a'; p.g.lineWidth = 5; p.g.beginPath(); p.g.moveTo(x, y - s); p.g.lineTo(x + s, y); p.g.lineTo(x, y + s); p.g.lineTo(x - s, y); p.g.closePath(); p.g.stroke();
  }
  for (let k = 0; k < 7; k++) { const x = W * 0.22 + ((k * 191) % 300), y = 100 + ((k * 157) % (H - 200)); p.g.strokeStyle = '#1f6fd0'; p.g.lineWidth = 5; p.g.strokeRect(x - 26, y - 16, 52, 32); p.line(x - 26, y - 16, x + 26, y + 16, '#1f6fd0', 4); }
  // The chapters' places, ringed in cerise with their numbers.
  for (const q of places) { const x = q.u * W, y = q.v * H; p.g.strokeStyle = INK.cerise; p.g.lineWidth = 7; p.g.beginPath(); p.g.arc(x, y, 34, 0, 7); p.g.stroke(); p.text(`${q.n}`, x + 44, y - 30, 48, INK.cerise, TYPEFACE.num); }
}

/** The big situation map on a wall, `w` × `h` m in a wooden frame, facing +z; the chapters' places ringed (u, v across
 * the sheet, 0 to 1). */
export function situationMap(w: number, h: number, places: readonly { u: number; v: number; n: number }[]): THREE.Group {
  // (Its painting made once a page and kept, a new texture over it each build: it took about 0.4 s in one piece, which
  // held the page's frames while the room was built again behind the result.)
  const key = `${w} ${h} ${JSON.stringify(places)}`;
  let art = MAPS.get(key);
  if (!art) { art = paint(1600, Math.round((1600 * h) / w), p => drawMap(p, places)).texture.image as HTMLCanvasElement; MAPS.set(key, art); }
  const texture = new THREE.CanvasTexture(art);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  const g = new THREE.Group(), frame = box(w + 0.1, h + 0.1, 0.05, 0x3c2a18, { rough: 0.7, r: 0.012 }), sheet = face(w, h, texture);
  sheet.position.z = 0.026;
  g.add(frame, sheet);
  // Pins at its corners.
  for (const [x, y] of [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const) { const pin = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshStandardMaterial({ color: 0xb8322b, roughness: 0.4 })); pin.position.set((x * w) / 2.05, (y * h) / 2.05, 0.04); g.add(pin); }
  return g;
}

/** A run of cable along a wall: a tray (`w` m long, along x) and the bundled cables in it. */
export function cableTray(w: number): THREE.Group {
  const g = new THREE.Group(), tray = box(w, 0.05, 0.22, 0x4a4d45, { metal: 0.6, rough: 0.5, r: 0.005 });
  g.add(tray);
  const material = new THREE.MeshStandardMaterial({ color: PAINTS.rubber, roughness: 0.7 });
  for (let k = 0; k < 4; k++) {
    const pts = Array.from({ length: 9 }, (_, j) => new THREE.Vector3(-w / 2 + (j / 8) * w, 0.04 + 0.01 * Math.sin(j * 1.7 + k), -0.07 + k * 0.045 + 0.01 * Math.sin(j * 2.3 + k * 3)));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.016, 6), material));
  }
  return g;
}

/** A cable hanging down a wall from `top` to `bottom` (m), slightly bowed. */
export function droppedCable(top: THREE.Vector3, bottom: THREE.Vector3): THREE.Mesh {
  const mid = top.clone().lerp(bottom, 0.5).add(new THREE.Vector3(0.04, 0, 0.06));
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([top, mid, bottom]), 24, 0.014, 6), new THREE.MeshStandardMaterial({ color: PAINTS.rubber, roughness: 0.7 }));
}

/** A brass padlock 0.16 m tall on a hasp, hanging from a table's front edge (its top at y = 0, facing +z). */
export function padlock(): THREE.Group {
  // (Drawn half as large again as a real one: it is read from across the room.)
  const g = new THREE.Group(), brass = { rough: 0.35, metal: 0.85, r: 0.01 };
  const hasp = box(0.06, 0.1, 0.012, 0x4a4b45, { metal: 0.7, rough: 0.5, r: 0.004 }), body = box(0.11, 0.09, 0.04, PAINTS.brass, brass);
  hasp.position.set(0, -0.04, 0.006); body.position.set(0, -0.15, 0.03);
  const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 8, 20, Math.PI), new THREE.MeshStandardMaterial({ color: 0xb9bcb4, roughness: 0.25, metalness: 0.95 }));
  shackle.position.set(0, -0.105, 0.03);
  const hole = box(0.012, 0.025, 0.004, 0x1a1a18, { r: 0.002 });
  hole.position.set(0, -0.16, 0.051);
  g.add(hasp, body, shackle, hole);
  g.scale.setScalar(1.5);
  return g;
}

/** A steel bunker door 1.0 × 2.1 m in its frame, facing +z: riveted, a lever handle, a stencilled number. */
export function bunkerDoor(n: number): THREE.Group {
  const g = new THREE.Group(), frame = box(1.24, 2.28, 0.12, 0x2e302b, { metal: 0.5, rough: 0.6, r: 0.01 }), leaf = box(1.0, 2.1, 0.08, 0x4f5548, { metal: 0.45, rough: 0.55, r: 0.012 });
  frame.position.y = 1.14; leaf.position.set(0, 1.07, 0.04);
  const art = face(0.96, 2.06, paint(256, 512, p => {
    p.fill('rgba(0,0,0,0)');
    for (let y = 20; y < 512; y += 60) for (const x of [16, 240]) { p.g.fillStyle = 'rgba(20,22,18,.7)'; p.g.beginPath(); p.g.arc(x, y, 5, 0, 7); p.g.fill(); }
    p.text(`${n}`, 128, 130, 120, 'rgba(236,230,208,.8)', TYPEFACE.name, 'center');
    for (let x = -40; x < 256; x += 40) { p.g.fillStyle = '#c9a91a'; p.g.beginPath(); p.g.moveTo(x, 512); p.g.lineTo(x + 20, 470); p.g.lineTo(x + 40, 470); p.g.lineTo(x + 20, 512); p.g.fill(); }
  }).texture);
  art.position.set(0, 1.07, 0.0805);
  const lever = box(0.26, 0.04, 0.05, 0x9a9c94, { metal: 0.9, rough: 0.3, r: 0.01 });
  lever.position.set(0.32, 1.05, 0.11); lever.rotation.z = -0.25;
  g.add(frame, leaf, art, lever);
  return g;
}

/** A stack of stencilled wooden crates (`count` of them, two to a layer), its foot on y = 0. */
export function crates(count: number, seed: number): THREE.Group {
  const g = new THREE.Group(), stencil = paint(256, 128, p => { p.ground('#6d5a3a', 0.25, seed); for (let x = 0; x < 256; x += 64) p.line(x, 0, x, 128, 'rgba(30,20,10,.35)', 3); p.text(`${seed * 7 + 12}`, 128, 70, 64, 'rgba(25,22,18,.8)', TYPEFACE.name, 'center'); }).texture;
  for (let k = 0; k < count; k++) {
    const crate = box(0.8, 0.5, 0.55, 0xffffff, { map: stencil, rough: 0.85, r: 0.01 }), layer = Math.floor(k / 2);
    crate.position.set((k % 2) * 0.84 - 0.42 + (layer % 2) * 0.12, 0.25 + layer * 0.51, ((k * 37) % 9) * 0.01);
    crate.rotation.y = ((k * 53) % 7 - 3) * 0.03;
    g.add(crate);
  }
  return g;
}

/** A red fire extinguisher on its wall bracket, 0.55 m tall, its foot on y = 0, against a surface facing +z. */
export function extinguisher(): THREE.Group {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.46, 20), new THREE.MeshStandardMaterial({ color: 0xa3221b, roughness: 0.35, metalness: 0.2 }));
  body.position.set(0, 0.23, 0.09);
  const head = box(0.08, 0.07, 0.06, 0x1c1c1a, { metal: 0.6, r: 0.01 }), hose = box(0.02, 0.3, 0.02, 0x111111, { r: 0.008 });
  head.position.set(0, 0.5, 0.09); hose.position.set(0.09, 0.33, 0.12);
  const bracket = box(0.12, 0.05, 0.08, 0x2c2f2b, { metal: 0.6 });
  bracket.position.set(0, 0.32, 0.04);
  g.add(body, head, hose, bracket);
  return g;
}

/** A caged lamp for the ceiling (dimmed: the night's), 0.2 m, hanging under y = 0. */
export function cageLamp(): THREE.Group {
  const g = new THREE.Group(), base = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 16), new THREE.MeshStandardMaterial({ color: 0x2a2c28, roughness: 0.5, metalness: 0.4 }));
  base.position.y = -0.02;
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.66, 0.38), toneMapped: false }));
  glass.position.y = -0.1;
  g.add(base, glass);
  for (let k = 0; k < 4; k++) { const bar = box(0.008, 0.15, 0.008, 0x1d1e1b, { metal: 0.7 }); const a = (k / 4) * Math.PI * 2; bar.position.set(Math.sin(a) * 0.075, -0.1, Math.cos(a) * 0.075); g.add(bar); }
  return g;
}
