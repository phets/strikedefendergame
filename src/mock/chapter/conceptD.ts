/**
 * Concept D, the flight line (a video game's chapter screen, a mock-up; the UI expert's own idea): the chapter is the
 * outfit's forward strip on the fields east of Geisa, in the game's own world (the look's scene), at real size. The
 * depot is the line itself: every offer parked on the apron, the ones bought with their ground cart and a lit lamp,
 * the others waiting with their price on a tag over them. Out over the real ground, each mission is a column of
 * coloured smoke where its column comes in (blue played, cerise the one picked), with its plate. The camera walks
 * along the line at a man's height, climbs, turns to the smoke of the mission picked and comes back; the place, the
 * funds and the mission's objectives and start key stand over the world as panes with thickness.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { lookScene } from '../../render/look/lookScene';
import { aimsArt, box, CONTENT, face, FACE, INK, legend, missionArt, model, paint, pushButton, type Concept } from './shared';

/** The apron: its middle (m, the area's frame), its length east-west and depth, and each bay's place along it. */
const APRON = { x: 1600, y: -4700, w: 300, d: 70 } as const;

/** A pane over the world (the overlay). */
function pane(w: number, h: number, lit: THREE.Texture, glow?: THREE.Texture): THREE.Group {
  const g = new THREE.Group(), body = box(w, h, 0.02, 0x4c5136, { rough: 0.7, metal: 0.3, r: 0.008 });
  const f = face(w * 0.96, h * 0.94, lit, 0, true);
  f.position.z = 0.0105;
  g.add(body, f);
  if (glow) { const s = face(w * 0.96, h * 0.94, glow, 1.1); s.position.z = 0.011; g.add(s); }
  return g;
}

/** A camera's set view: where it stands (m, the area's frame, and its height above the ground) and what it looks at. */
interface Walk { t: number; from: [number, number, number]; at: [number, number, number] }

/** The flight line. */
export async function conceptD(renderer: THREE.WebGPURenderer): Promise<Concept> {
  const look = await lookScene(renderer, { fields: true, edges: true, day: true, trees: true, houses: true, far: true });
  look.post?.configure({ ao: true, traa: false, fxaa: true });
  const { scene, camera } = look, ui = look.overlay;
  const groundAt = (x: number, y: number) => { const z = look.surfaceAt(x, y); return Number.isFinite(z) ? z : look.groundAt(x, y); };

  // The apron: concrete laid on the field, following it.
  const slab = paint(1024, 256, p => {
    p.fill('#9a978c'); p.grain(0.18, 4);
    for (let x = 0; x <= p.w; x += 34) p.line(x, 0, x, p.h, 'rgba(40,38,32,.35)', 2);
    p.line(0, p.h * 0.5, p.w, p.h * 0.5, 'rgba(40,38,32,.3)', 2);
    p.line(0, p.h * 0.86, p.w, p.h * 0.86, 'rgba(226,178,58,.75)', 5);
  });
  const ag = new THREE.PlaneGeometry(APRON.w, APRON.d, 75, 18);
  ag.rotateX(-Math.PI / 2);
  const ap = ag.getAttribute('position');
  for (let k = 0; k < ap.count; k++) { const ax = APRON.x + ap.getX(k), ay = APRON.y - ap.getZ(k); ap.setXYZ(k, ax, groundAt(ax, ay) + 0.12, -ay); }
  ag.computeVertexNormals();
  const apron = new THREE.Mesh(ag, new THREE.MeshStandardMaterial({ map: slab, roughness: 0.95 }));
  apron.receiveShadow = true;
  scene.add(apron);
  const deck = (x: number, y: number) => new THREE.Vector3(x, groundAt(x, y) + 0.12, -y);

  // The line: each offer in its bay, nose to the south; the bought ones with a cart and a lamp.
  const bays: { at: THREE.Vector3; tag: THREE.Mesh; offer: (typeof CONTENT.offers)[number] }[] = [];
  const sizes: Record<string, number> = { f16: 15, m110: 7.5, f111: 22.4, ah1: 13.6, f4g: 19.2, b52: 48.5, a10: 16.3 };
  const gaps = CONTENT.offers.map(o => (o.model === 'b52' ? 52 : 24));
  let x = APRON.x - 148;
  for (let k = 0; k < CONTENT.offers.length; k++) {
    const o = CONTENT.offers[k]!, cx = x + gaps[k]! / 2 - 6, unit = await model(o.model, sizes[o.model]! * 1.0, false);
    unit.position.copy(deck(cx, APRON.y + 8));
    unit.rotation.y = Math.PI;
    scene.add(unit);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 26), new THREE.MeshStandardMaterial({ color: 0xe2b23a, roughness: 0.9 }));
    line.rotation.x = -Math.PI / 2; line.position.copy(deck(cx, APRON.y + 6)).y += 0.02;
    scene.add(line);
    if (o.own) {
      const cart = box(2.4, 1.1, 1.4, 0x5a5e3e, { rough: 0.7 });
      cart.position.copy(deck(cx + 6, APRON.y - 8)).y += 0.55;
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 3, 0.7), toneMapped: false }));
      beacon.position.copy(cart.position).y += 0.9;
      scene.add(cart, beacon);
    }
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.073), new THREE.MeshBasicMaterial({ map: paint(560, 204, p => {
      p.rect(0, 0, p.w, p.h, '#e3d9bc', 10); p.grain(0.08, k);
      p.text(o.name, 20, 58, 72, INK.dark);
      if (o.extra === 'ammo') p.glyph('ammo', 40 + p.measure(o.name, 72), 54, 62, INK.dark); else if (o.extra) p.text(o.extra, 30 + p.measure(o.name, 72), 58, 62, INK.dark, FACE.num);
      if (o.own) p.glyph('tick', p.w - 74, 128, 116, INK.green); else p.text(`${o.price}`, p.w - 22, 146, 108, INK.dark, FACE.num, 'right');
    }), transparent: true }));
    ui.scene.add(tag);
    bays.push({ at: deck(cx, APRON.y + 8).add(new THREE.Vector3(0, (unit.userData as { height: number }).height + 3, 0)), tag, offer: o });
    x += gaps[k]!;
  }

  // The missions: a column of coloured smoke at each, its plate over it.
  const smokeTex = paint(64, 256, p => { for (let y = 0; y < 256; y++) { const a = Math.min(1, Math.pow(1 - y / 256, 1.1) * (0.8 + 0.2 * Math.sin(y * 0.21) ** 2) * 1.3); p.rect(0, y, 64, 1, `rgba(255,255,255,${a.toFixed(3)})`); } });
  smokeTex.wrapT = THREE.RepeatWrapping;
  const smokes: { mesh: THREE.Mesh; at: THREE.Vector3; plate: THREE.Mesh; k: number }[] = [];
  CONTENT.missions.forEach((m, k) => {
    const picked = k === CONTENT.picked, base = new THREE.Vector3(m.at[0], groundAt(m.at[0], m.at[1]), -m.at[1]);
    const tex = smokeTex.clone(); tex.needsUpdate = true;
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(picked ? 70 : 45, picked ? 14 : 10, picked ? 420 : 280, 20, 1, true), new THREE.MeshBasicMaterial({ map: tex, color: picked ? new THREE.Color(2.2, 0.45, 1.1) : new THREE.Color(0.45, 0.85, 2), transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
    mesh.position.copy(base).y += (picked ? 420 : 280) / 2;
    scene.add(mesh);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.1), new THREE.MeshBasicMaterial({ map: paint(720, 240, p => { p.rect(0, 0, p.w, p.h, picked ? '#c22d6e' : '#3f4430', 10); p.grain(0.1, k + 2); missionArt(p, m, '#f4efde', INK.gold, 0, 12, 6, p.w - 24, p.h - 12); }), transparent: true }));
    if (picked) plate.scale.setScalar(1.3);
    ui.scene.add(plate);
    smokes.push({ mesh, at: base.clone().add(new THREE.Vector3(0, picked ? 430 : 290, 0)), plate, k });
  });

  // The panes over the world.
  ui.scene.add(new THREE.HemisphereLight(0xdde8f0, 0x3a3020, 1.6));
  const keyLight = new THREE.DirectionalLight(0xfff0dc, 3); keyLight.position.set(-1, 2, 1.5); ui.scene.add(keyLight);
  const status = pane(0.62, 0.24, paint(1024, 396, p => {
    p.rect(0, 0, p.w, p.h, '#4c5136'); p.grain(0.1, 3);
    p.text(CONTENT.place, 34, 70, 92, INK.light); p.text(`${CONTENT.year}`, 34, 150, 56, INK.light, FACE.num);
    p.rect(420, 28, 570, 150, '#07100c', 12);
    for (let k = 0; k < CONTENT.slots; k++) p.star(56 + k * 58 + (k >= CONTENT.gate ? 30 : 0), 300, 24, k < CONTENT.stars, INK.gold, 'rgba(235,230,208,.6)');
    const gx = 56 + CONTENT.gate * 58 - 14; p.line(gx, 262, gx, 338, INK.red, 8); p.glyph('lock', gx, 366, 34, INK.red);
    p.text(`${CONTENT.stars}/${CONTENT.gate}`, p.w - 30, 300, 64, INK.light, FACE.num, 'right');
  }), paint(1024, 396, p => { p.glyph('currency', 500, 104, 90, INK.phos, 10); p.text(`${CONTENT.funds}`, 960, 108, 120, INK.phos, FACE.num, 'right', 12); }));
  status.position.set(-0.86, 0.5, -1.2); status.rotation.set(0.12, 0.42, 0); status.scale.setScalar(0.85);
  const m = CONTENT.missions[CONTENT.picked]!, missionPane = pane(0.56, 0.5, paint(1024, 914, p => {
    p.rect(0, 0, p.w, p.h, '#4c5136'); p.grain(0.1, 7);
    p.rect(30, 30, p.w - 60, 200, '#ee3a86', 10);
    missionArt(p, m, '#fbf6e6', '#fff3b0', 0, 46, 30, p.w - 90, 200);
    aimsArt(p, 36, 270, p.w - 90, 150, INK.light, INK.phos);
  }));
  missionPane.position.set(0.9, 0.16, -1.2); missionPane.rotation.set(0.05, -0.45, 0); missionPane.scale.setScalar(0.85);
  const go = pushButton(0.13, legend('play', INK.light));
  go.rotation.x = Math.PI / 2 - 0.5; go.position.set(0.98, -0.2, -1.15);
  ui.scene.add(status, missionPane, go);

  const walks: Walk[] = [
    { t: 0, from: [1478, -4830, 58], at: [1528, -4700, 0] },
    { t: 3.5, from: [1560, -4790, 30], at: [1580, -4700, 0] },
    { t: 6, from: [1560, -4820, 110], at: [1259, -3540, 180] },
    { t: 9, from: [1520, -4800, 120], at: [1259, -3540, 180] },
    { t: 11.5, from: [1530, -4825, 38], at: [1570, -4694, 0] },
    { t: 13, from: [1478, -4830, 58], at: [1528, -4700, 0] },
  ];
  const place = (t: number) => {
    let k = 0;
    while (k < walks.length - 2 && t > walks[k + 1]!.t) k++;
    const a = walks[k]!, b = walks[k + 1]!, u = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))), e = u * u * (3 - 2 * u), mix = (p: number, q: number) => p + (q - p) * e;
    const fx = mix(a.from[0], b.from[0]), fy = mix(a.from[1], b.from[1]), ax = mix(a.at[0], b.at[0]), ay = mix(a.at[1], b.at[1]);
    camera.position.set(fx, groundAt(fx, fy) + mix(a.from[2], b.from[2]), -fy);
    camera.lookAt(ax, groundAt(ax, ay) + mix(a.at[2], b.at[2]), -ay);
    camera.fov = 46; camera.updateProjectionMatrix();
  };
  const p = new THREE.Vector3(), D = 1.4;
  /** Puts `mesh` in the overlay over the world point `w`, `rise` above it on the screen; hidden behind the camera. */
  const pin = (mesh: THREE.Object3D, w: THREE.Vector3, rise: number) => {
    p.copy(w).project(camera);
    const ty = Math.tan((ui.camera.fov * Math.PI) / 360) * D;
    mesh.visible = p.z < 1 && Math.abs(p.x) < 1.2;
    mesh.position.set(p.x * ty * ui.camera.aspect, p.y * ty + rise, -D);
    mesh.rotation.set(0.2, -p.x * 0.35, 0);
  };
  return {
    scene, camera, loop: 13, stills: { line: 1.6, mission: 7.8 },
    update(t) {
      camera.aspect = innerWidth / innerHeight;
      ui.camera.aspect = camera.aspect; ui.camera.updateProjectionMatrix();
      place(t);
      for (const s of smokes) { (s.mesh.material as THREE.MeshBasicMaterial).map!.offset.y = -t * 0.08; s.mesh.rotation.y = t * 0.1; pin(s.plate, s.at, 0.05); }
      for (const b of bays) pin(b.tag, b.at, 0.03);
      status.position.y = 0.5 + Math.sin(t * 0.9) * 0.004; missionPane.position.y = 0.16 + Math.sin(t * 0.8 + 1) * 0.004;
    },
    render: () => look.render(),
  };
}
