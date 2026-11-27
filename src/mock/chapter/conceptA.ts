/**
 * Concept A, the sand table (a video game's chapter screen, a mock-up): the real Geisa ground as a painted relief
 * model on a table in a bunker, under one hanging lamp. The missions are flags stuck in the model, the one picked a
 * larger cerise flag in a ring of light with the enemy's roads marked in red yarn and small tanks creeping along
 * them; the mission's stars and its start key stand on a plate at the model's right, the place, the funds and the
 * chapter's stars on one at its left; the depot is a shelf of desk models on stands along the near edge, each with
 * its price tag. The camera drifts round the table, moves in on the mission picked, then along the shelf.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { aimsArt, box, CONTENT, cord, face, FACE, follow, INK, legend, makeRelief, missionArt, model, paint, pushButton, type Concept, type Shot } from './shared';

/** The table top's height, m. */
const TOP = 0.9;

/** Wood for the table: a brown with long streaks. */
function wood(): THREE.CanvasTexture {
  const t = paint(512, 512, p => {
    p.fill('#6a4a2c');
    for (let k = 0; k < 420; k++) { const y = (k * 97.3) % 512, l = 60 + ((k * 53) % 400), x = (k * 191) % 512; p.line(x, y, x + l, y + ((k % 5) - 2), k % 3 ? 'rgba(40,24,10,.16)' : 'rgba(150,110,70,.10)', 1 + (k % 3)); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A plate standing on the table: olive metal with thickness, leaning back, its painted face and what shines on it. */
function standingPlate(w: number, h: number, lit: THREE.Texture, glow: THREE.Texture): THREE.Group {
  const g = new THREE.Group(), body = box(w, h, 0.028, 0x4c5136, { rough: 0.7, metal: 0.25, r: 0.008 });
  const front = face(w * 0.96, h * 0.96, lit), shine = face(w * 0.96, h * 0.96, glow, 1.1), prop = box(0.03, h * 0.8, 0.03, 0x2a2c22);
  front.position.z = 0.0145; shine.position.z = 0.0155;
  prop.position.set(0, -h * 0.12, -0.11); prop.rotation.x = 0.45;
  g.add(body, front, shine, prop);
  body.position.y = front.position.y = shine.position.y = h / 2;
  prop.position.y += h / 2;
  return g;
}

/** The sand table. */
export async function conceptA(): Promise<Concept> {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.05, 40);
  scene.background = new THREE.Color(0x040506);
  scene.fog = new THREE.Fog(0x040506, 5, 13);

  // The bunker: a concrete floor and wall, the table.
  const concrete = new THREE.MeshStandardMaterial({ color: 0x34352f, roughness: 1 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), concrete), wall = new THREE.Mesh(new THREE.PlaneGeometry(18, 7), concrete);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  wall.position.set(0, 3.5, -3.3); wall.receiveShadow = true;
  const grain = wood();
  grain.repeat.set(3, 1.6);
  const top = box(3.5, 0.08, 2.0, 0xffffff, { map: grain, rough: 0.65, r: 0.012 });
  top.position.set(0, TOP - 0.04, 0.02);
  scene.add(floor, wall, top);
  for (const [x, z] of [[-1.6, -0.85], [1.6, -0.85], [-1.6, 0.9], [1.6, 0.9]]) { const leg = box(0.09, TOP - 0.08, 0.09, 0x3c2a18); leg.position.set(x!, (TOP - 0.08) / 2, z!); scene.add(leg); }

  // The relief on its plinth.
  const relief = await makeRelief(2.0, 2.2, 'model', { skirt: 0x5a5548 }), table = new THREE.Group();
  table.position.set(0, TOP + 0.03, -0.3);
  const plinth = box(2.08, 0.03, relief.d + 0.08, 0x1d1c19, { r: 0.006 });
  plinth.position.set(0, TOP + 0.015, -0.3);
  table.add(relief.mesh);
  scene.add(plinth, table);

  // The missions: flags stuck in the model. The one picked larger, cerise, in a ring.
  const flags: THREE.Group[] = [];
  CONTENT.missions.forEach((m, k) => {
    const picked = k === CONTENT.picked, s = picked ? 1.35 : 1, flag = new THREE.Group(), at = relief.at(m.at[0], m.at[1]);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.2 * s, 6), new THREE.MeshStandardMaterial({ color: 0x1a1a18, roughness: 0.5 }));
    pole.position.y = 0.1 * s; pole.castShadow = true;
    const art = paint(512, 190, p => { p.fill(picked ? INK.cerise : INK.blue); p.grain(0.12, k + 3); missionArt(p, m, '#fbf6e6', picked ? '#fff3b0' : INK.gold); });
    const pennant = face(0.26 * s, 0.096 * s, art, 0, true);
    (pennant.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    pennant.castShadow = true;
    pennant.position.set(0.13 * s + 0.004, 0.2 * s - 0.05 * s, 0);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.009 * s, 10, 8), new THREE.MeshStandardMaterial({ color: picked ? 0xee3a86 : 0x1f6fd0, roughness: 0.35 }));
    knob.position.y = 0.2 * s;
    flag.add(pole, pennant, knob);
    flag.position.copy(at);
    table.add(flag);
    flags.push(flag);
  });
  const pickedAt = relief.at(CONTENT.missions[CONTENT.picked]!.at[0], CONTENT.missions[CONTENT.picked]!.at[1], 0.012);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.0045, 6, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.35, 0.9), toneMapped: false }));
  ring.rotation.x = Math.PI / 2; ring.position.copy(pickedAt);
  const glow = new THREE.PointLight(0xff4d9a, 0.25, 0.7, 2);
  glow.position.copy(pickedAt).y += 0.1;
  table.add(ring, glow);

  // The position held: a blue block in a blue ring. The enemy's roads to it: red yarn, tanks creeping along.
  const home = relief.at(CONTENT.home[0], CONTENT.home[1], 0.01), fort = box(0.045, 0.03, 0.045, 0x1f6fd0, { rough: 0.5 });
  fort.position.copy(home).y += 0.012;
  const homeRing = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.003, 6, 32), new THREE.MeshStandardMaterial({ color: 0x2a7fe6, roughness: 0.6, emissive: 0x1f6fd0, emissiveIntensity: 0.6 }));
  homeRing.rotation.x = Math.PI / 2; homeRing.position.copy(home);
  table.add(fort, homeRing);
  const tanks: { tank: THREE.Group; curve: THREE.Curve<THREE.Vector3>; phase: number }[] = [];
  for (let k = 0; k < CONTENT.entries.length; k++) {
    const pts = relief.route(k, 0.006);
    if (pts.length < 3) continue;
    const yarn = cord(pts, 0.0032, 0xb3261f);
    table.add(yarn);
    const curve = (yarn.userData as { curve: THREE.Curve<THREE.Vector3> }).curve;
    for (let n = 0; n < 3; n++) { const tank = await model('t72', 0.05, false); table.add(tank); tanks.push({ tank, curve, phase: n * 0.05 + k * 0.013 }); }
  }

  // The plate at the right: the mission picked, its three stars said, and its start key on the table before it.
  const m = CONTENT.missions[CONTENT.picked]!;
  const missionPlate = standingPlate(0.62, 0.5, paint(1024, 826, p => {
    p.rect(0, 0, p.w, p.h, '#4c5136'); p.grain(0.1, 5);
    p.rect(40, 36, p.w - 80, 190, '#d9d0b4', 10);
    missionArt(p, m, INK.dark, '#b8860b', 0, 50, 36, p.w - 110, 190);
    p.line(40, 262, p.w - 40, 262, 'rgba(0,0,0,.4)', 4);
    aimsArt(p, 44, 290, p.w - 100, 170, INK.light, INK.phos);
  }), paint(1024, 826, () => {}));
  missionPlate.position.set(1.42, TOP, -0.34); missionPlate.rotation.set(-0.2, -0.5, 0, 'YXZ');
  const go = pushButton(0.1, legend('play', INK.light), { cap: 0x3d4046 });
  go.position.set(1.36, TOP, 0.22); go.rotation.y = -0.5;
  const goRing = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.004, 6, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.35, 0.9), toneMapped: false }));
  goRing.rotation.x = Math.PI / 2; goRing.position.set(1.36, TOP + 0.004, 0.22);
  const keyTag = face(0.07, 0.07, paint(128, 128, p => { p.rect(8, 8, 112, 112, '#e6dcc0', 10); p.text(`${m.n}`, 64, 68, 86, INK.dark, FACE.num, 'center'); }));
  keyTag.rotation.x = -Math.PI / 2; keyTag.position.set(1.5, TOP + 0.003, 0.3); keyTag.rotation.z = 0.5;
  scene.add(missionPlate, go, goRing, keyTag);

  // The plate at the left: the place and its year, the funds on glass, the chapter's stars and their gate.
  const statusPlate = standingPlate(0.62, 0.5, paint(1024, 826, p => {
    p.rect(0, 0, p.w, p.h, '#4c5136'); p.grain(0.1, 9);
    p.text(CONTENT.place, 52, 110, 150, INK.light); p.text(`${CONTENT.year}`, p.w - 52, 118, 96, INK.light, FACE.num, 'right');
    p.line(40, 210, p.w - 40, 210, 'rgba(0,0,0,.4)', 4);
    p.rect(52, 250, p.w - 104, 220, '#07100c', 18);
    p.g.strokeStyle = '#1e2118'; p.g.lineWidth = 10; p.g.strokeRect(52, 250, p.w - 104, 220);
    p.line(40, 510, p.w - 40, 510, 'rgba(0,0,0,.4)', 4);
    // Twelve stars in two rows; a red bar and a padlock after the eighth.
    for (let k = 0; k < CONTENT.slots; k++) {
      const x = 110 + (k % 6) * 118 + (k >= CONTENT.gate ? 0 : 0), y = 610 + Math.floor(k / 6) * 120;
      p.star(x, y, 46, k < CONTENT.stars, INK.gold, 'rgba(235,230,208,.55)');
    }
    const gx = 110 + (CONTENT.gate % 6) * 118 - 59, gy = 610 + Math.floor(CONTENT.gate / 6) * 120;
    p.line(gx, gy - 56, gx, gy + 56, INK.red, 10);
    p.glyph('lock', gx, gy - 86, 50, INK.red);
    p.text(`${CONTENT.stars}/${CONTENT.gate}`, p.w - 52, 668, 120, INK.light, FACE.num, 'right');
  }), paint(1024, 826, p => { p.glyph('currency', 150, 360, 130, INK.phos, 14); p.text(`${CONTENT.funds}`, p.w - 90, 366, 190, INK.phos, FACE.num, 'right', 16); }));
  statusPlate.position.set(-1.42, TOP, -0.34); statusPlate.rotation.set(-0.2, 0.5, 0, 'YXZ');
  scene.add(statusPlate);

  // The depot: a felt shelf along the near edge, a desk model on a stand for each offer, its tag before it.
  const shelf = box(3.2, 0.024, 0.5, 0x1e2a20, { rough: 1, r: 0.006 });
  shelf.position.set(0, TOP + 0.012, 0.72);
  scene.add(shelf);
  const spinners: THREE.Object3D[] = [];
  for (let k = 0; k < CONTENT.offers.length; k++) {
    const o = CONTENT.offers[k]!, x = -1.33 + k * 0.38, y = TOP + 0.024, isGun = o.model === 'm110';
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.014, 24), new THREE.MeshStandardMaterial({ color: o.own ? 0xa8842e : 0x54523f, roughness: 0.45, metalness: 0.4 }));
    base.position.set(x, y + 0.007, 0.66); base.castShadow = true;
    const unit = await model(o.model, o.model === 'b52' ? 0.33 : isGun ? 0.17 : 0.26), spin = new THREE.Group();
    unit.position.y = isGun ? 0.014 : 0.13; unit.rotation.x = isGun ? 0 : 0.12;
    spin.position.set(x, y, 0.66); spin.add(unit);
    if (!isGun) { const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.13, 6), base.material); rod.position.set(x, y + 0.07, 0.66); scene.add(rod); }
    spin.rotation.y = 2.4 + k * 0.5;
    spinners.push(spin);
    const tag = box(0.24, 0.085, 0.008, 0xd9d0b4, { rough: 0.95, r: 0.003 });
    const art = face(0.232, 0.08, paint(580, 200, p => {
      p.fill('#e3d9bc'); p.grain(0.08, k + 11);
      p.text(o.name, 22, 66, 84, INK.dark);
      if (o.extra === 'ammo') p.glyph('ammo', 44 + p.measure(o.name, 84), 60, 76, INK.dark);
      else if (o.extra) p.text(o.extra, 36 + p.measure(o.name, 84), 66, 72, INK.dark, FACE.num);
      if (o.own) { p.glyph('tick', p.w - 80, 110, 130, INK.green); p.g.strokeStyle = INK.green; p.g.lineWidth = 9; p.g.beginPath(); p.g.arc(p.w - 80, 108, 70, 0, 7); p.g.stroke(); } else p.text(`${o.price}`, p.w - 24, 136, 124, INK.dark, FACE.num, 'right');
    }), 0, true);
    art.position.z = 0.0045;
    tag.add(art);
    tag.position.set(x, y + 0.03, 0.87); tag.rotation.x = -1.05;
    scene.add(base, spin, tag);
    if (o.own) { const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.4, 0.6), toneMapped: false })); lamp.position.set(x + 0.04, y + 0.016, 0.69); scene.add(lamp); }
  }

  // The light: one warm lamp hanging over the model, a faint cold fill, a red bunker lamp on the wall.
  const lamp = new THREE.Group(), shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x1c2a1e, roughness: 0.6, side: THREE.DoubleSide }));
  const spot = new THREE.SpotLight(0xffddaa, 34, 9, 0.78, 0.55, 1.6), bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.2, 2), toneMapped: false }));
  lamp.position.set(0, 4.6, 0.15);
  shade.position.y = -1.5; bulb.position.y = -1.56; spot.position.y = -1.58;
  spot.target.position.set(0, -4, 0.02);
  spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0008; spot.shadow.camera.near = 0.5; spot.shadow.camera.far = 6;
  lamp.add(shade, bulb, spot, spot.target);
  const alarm = new THREE.PointLight(0xff3b28, 2.2, 7, 2);
  alarm.position.set(-3.2, 2.6, -3.0);
  scene.add(lamp, alarm, new THREE.HemisphereLight(0x9fb4d8, 0x2a1e12, 0.32));

  const shots: Shot[] = [
    { t: 0, pos: [-0.5, 2.5, 3.35], look: [0, 0.95, 0.08], fov: 36 },
    { t: 3, pos: [0.5, 2.5, 3.35], look: [0, 0.95, 0.08], fov: 36 },
    { t: 4.6, pos: [0.25, 1.72, 1.3], look: [0.78, 1.04, -0.42], fov: 36 },
    { t: 7.6, pos: [0.42, 1.7, 1.28], look: [0.8, 1.04, -0.42], fov: 36 },
    { t: 9.2, pos: [-0.75, 1.62, 1.7], look: [-0.42, 0.98, 0.7], fov: 34 },
    { t: 12, pos: [0.75, 1.62, 1.7], look: [0.42, 0.98, 0.7], fov: 34 },
  ];
  const p = new THREE.Vector3(), q = new THREE.Vector3(), w = new THREE.Vector3();
  return {
    scene, camera, loop: 12, stills: { overview: 1.5, mission: 6.4, depot: 10.6 },
    update(t) {
      follow(camera, shots, t, 0.012);
      lamp.rotation.z = Math.sin(t * 1.1) * 0.025; lamp.rotation.x = Math.sin(t * 0.8 + 1) * 0.015;
      // Each flag turned to the camera, the picked one's ring breathing.
      for (const f of flags) { f.getWorldPosition(w); f.rotation.y = Math.atan2(camera.position.x - w.x, camera.position.z - w.z) - 0.25 + Math.sin(t * 2 + w.x * 9) * 0.05; }
      ring.scale.setScalar(1 + 0.08 * Math.sin(t * 3)); goRing.scale.setScalar(1 + 0.05 * Math.sin(t * 3));
      for (const s of tanks) {
        const u = ((t / 12) * 0.5 + s.phase) % 0.62;
        s.curve.getPointAt(u, p); s.curve.getPointAt(Math.min(1, u + 0.01), q);
        s.tank.position.copy(p);
        s.tank.lookAt(w.copy(p).multiplyScalar(2).sub(q).add(table.position));
      }
      spinners.forEach((s, k) => { s.rotation.y = 2.4 + k * 0.5 + t * ((Math.PI * 2) / 12); });
    },
  };
}
