/**
 * Concept B, the live battlefield (a video game's chapter screen, a mock-up): the game's own Geisa (the look's scene:
 * fields, woods, houses, the far ground) seen from altitude. Each mission is a metal plate on a mast standing where its
 * column comes in, slanted with the view, a red road traced from it to the position held; the camera glides from the
 * whole chapter down to the mission picked and on along its road. Over the world, in the look's own overlay (panes
 * with thickness, seen in perspective): the place and the funds at the top left, the mission's three objectives and
 * its start key at the right, and the depot as a tray of models along the bottom.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { GEISA, lookScene } from '../../render/look/lookScene';
import { aimsArt, box, CONTENT, face, FACE, INK, legend, missionArt, model, paint, pushButton, type Concept } from './shared';

/** A camera's set view over the ground: the point looked at (m), the distance, the angle above the ground and the
 * bearing it is seen from (deg). */
interface Air { t: number; at: [number, number]; dist: number; el: number; from: number }

/** A pane over the world (the overlay): olive metal with thickness, its face, and what shines on it. */
function pane(w: number, h: number, lit: THREE.Texture, glow?: THREE.Texture): THREE.Group {
  const g = new THREE.Group(), body = box(w, h, 0.02, 0x4c5136, { rough: 0.7, metal: 0.3, r: 0.008 });
  const f = face(w * 0.96, h * 0.94, lit, 0, true);
  f.position.z = 0.0105;
  g.add(body, f);
  if (glow) { const s = face(w * 0.96, h * 0.94, glow, 1.1); s.position.z = 0.011; g.add(s); }
  return g;
}

/** The live battlefield. */
export async function conceptB(renderer: THREE.WebGPURenderer): Promise<Concept> {
  const look = await lookScene(renderer, { fields: true, edges: true, day: true, trees: true, houses: true, far: true });
  look.post?.configure({ ao: true, traa: false, fxaa: true });
  const { scene, camera, surfaceAt } = look, ui = look.overlay;
  const groundAt = (x: number, y: number) => { const z = surfaceAt(x, y); return Number.isFinite(z) ? z : look.groundAt(x, y); };
  const v3 = (x: number, y: number, lift = 0) => new THREE.Vector3(x, groundAt(x, y) + lift, -y);

  // The missions: a plate on a mast each, at its entry; kept the same size on the screen, turned to the camera.
  const masts: { g: THREE.Group; at: THREE.Vector3; k: number; plate: THREE.Mesh }[] = [];
  CONTENT.missions.forEach((m, k) => {
    const picked = k === CONTENT.picked, g = new THREE.Group();
    const plate = box(1, 0.36, 0.035, picked ? 0xee3a86 : 0x4c5136, { rough: 0.6, metal: 0.25, r: 0.01 });
    const art = face(0.96, 0.33, paint(768, 264, p => { p.rect(0, 0, p.w, p.h, picked ? '#c22d6e' : '#3f4430', 6); p.grain(0.1, k + 2); missionArt(p, m, '#f4efde', INK.gold, 0, 10, 4, p.w - 20, p.h - 8); }), 0, true);
    art.position.z = 0.018;
    plate.add(art);
    plate.scale.setScalar(0.27 * (picked ? 1.3 : 1));
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 6), new THREE.MeshStandardMaterial({ color: 0x23251c }));
    mast.position.y = 0.23;
    const foot = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.09, 32), new THREE.MeshBasicMaterial({ color: picked ? new THREE.Color(2.4, 0.4, 1) : new THREE.Color(0.25, 0.7, 2), toneMapped: false, side: THREE.DoubleSide }));
    foot.rotation.x = -Math.PI / 2; foot.position.y = 0.01;
    g.add(mast, foot);
    g.traverse(o => { const mat = (o as THREE.Mesh).material as THREE.Material & { fog?: boolean }; if (mat) mat.fog = false; });
    const at = v3(m.at[0], m.at[1], 2);
    g.position.copy(at);
    scene.add(g);
    ui.scene.add(plate);
    masts.push({ g, at, k: picked ? 1.3 : 1, plate });
  });
  // The position held: a blue ring on the ground; the picked mission's roads to it in red.
  const home = v3(CONTENT.home[0], CONTENT.home[1], 3), ring = new THREE.Mesh(new THREE.RingGeometry(140, 165, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.8, 2.4), toneMapped: false, side: THREE.DoubleSide, fog: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.copy(home);
  scene.add(ring);
  const meta = (await import('../../ui/outer/maps/geisa.json')).default as { cut: { x0: number; y1: number; mPerUnit: number }; routes: Record<string, string> };
  const roads: THREE.Mesh[] = [];
  for (const e of CONTENT.entries) {
    const nums = (meta.routes[e.join()]?.match(/-?\d+/g) ?? []).map(Number), pts: THREE.Vector3[] = [];
    let u = 0, w = 0;
    for (let n = 0; n + 1 < nums.length; n += 2) { u = n ? u + nums[n]! : nums[n]!; w = n ? w + nums[n + 1]! : nums[n + 1]!; pts.push(v3(meta.cut.x0 + u * meta.cut.mPerUnit, meta.cut.y1 - w * meta.cut.mPerUnit, 6)); }
    if (pts.length < 3) continue;
    const road = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, 6, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.25, 0.15), toneMapped: false, fog: false, transparent: true, opacity: 0.85 }));
    scene.add(road);
    roads.push(road);
  }
  const tanks: THREE.Group[] = [];
  for (let n = 0; n < 4; n++) { const t = await model('t72', 7 * 1.5, false); scene.add(t); tanks.push(t); }
  const north = CONTENT.entries[3]!, northRoad = (meta.routes[north.join()]?.match(/-?\d+/g) ?? []).map(Number), np: THREE.Vector3[] = [];
  { let u = 0, w = 0; for (let n = 0; n + 1 < northRoad.length; n += 2) { u = n ? u + northRoad[n]! : northRoad[n]!; w = n ? w + northRoad[n + 1]! : northRoad[n + 1]!; np.push(v3(meta.cut.x0 + u * meta.cut.mPerUnit, meta.cut.y1 - w * meta.cut.mPerUnit, 0)); } }
  const column = new THREE.CatmullRomCurve3(np);

  // The overlay: the place and funds, the mission and its key, the depot's tray. Lit as the world is.
  ui.scene.add(new THREE.HemisphereLight(0xdde8f0, 0x3a3020, 1.6));
  const key = new THREE.DirectionalLight(0xfff0dc, 3); key.position.set(-1, 2, 1.5); ui.scene.add(key);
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
  // The depot: a tray lying back along the bottom, a model in each bay, its tag.
  const tray = new THREE.Group(), base = box(2.06, 0.03, 0.34, 0x3b3f2c, { rough: 0.7, metal: 0.3, r: 0.01 });
  tray.add(base);
  const spinners: THREE.Group[] = [];
  for (let k = 0; k < CONTENT.offers.length; k++) {
    const o = CONTENT.offers[k]!, x = -0.875 + k * 0.25;
    const bay = box(0.23, 0.012, 0.3, o.own ? 0x2a3a22 : 0x14170f, { rough: 0.9, r: 0.004 });
    bay.position.set(x, 0.02, 0);
    const unit = await model(o.model, o.model === 'b52' ? 0.22 : o.model === 'm110' ? 0.13 : 0.18), spin = new THREE.Group();
    spin.position.set(x, 0.03, -0.03); spin.add(unit); spinners.push(spin);
    const tag = face(0.21, 0.075, paint(560, 200, p => {
      p.rect(0, 0, p.w, p.h, '#e3d9bc', 8); p.grain(0.08, k);
      p.text(o.name, 18, 54, 70, INK.dark);
      if (o.extra === 'ammo') p.glyph('ammo', 36 + p.measure(o.name, 70), 50, 62, INK.dark); else if (o.extra) p.text(o.extra, 28 + p.measure(o.name, 70), 54, 60, INK.dark, FACE.num);
      if (o.own) p.glyph('tick', p.w - 70, 118, 110, INK.green); else p.text(`${o.price}`, p.w - 20, 140, 104, INK.dark, FACE.num, 'right');
    }), 0, true);
    tag.rotation.x = -Math.PI / 2; tag.position.set(x, 0.0275, 0.105);
    tray.add(bay, spin, tag);
  }
  tray.position.set(0, -0.62, -1.25); tray.rotation.x = 0.62; tray.scale.setScalar(1.05);
  ui.scene.add(tray);

  const shots: Air[] = [
    { t: 0, at: [GEISA.x + 330, GEISA.y - 380], dist: 4300, el: 44, from: 195 },
    { t: 3.2, at: [GEISA.x + 330, GEISA.y - 380], dist: 4100, el: 42, from: 207 },
    { t: 5.4, at: [1240, -3700], dist: 950, el: 30, from: 200 },
    { t: 8.4, at: [1220, -3830], dist: 900, el: 30, from: 215 },
    { t: 11, at: [1200, -4250], dist: 1300, el: 36, from: 190 },
    { t: 13, at: [GEISA.x + 330, GEISA.y - 380], dist: 4300, el: 44, from: 195 },
  ];
  const place = (t: number) => {
    let k = 0;
    while (k < shots.length - 2 && t > shots[k + 1]!.t) k++;
    const a = shots[k]!, b = shots[k + 1]!, u = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))), e = u * u * (3 - 2 * u), mix = (p: number, q: number) => p + (q - p) * e;
    const ax = mix(a.at[0], b.at[0]), ay = mix(a.at[1], b.at[1]), dist = mix(a.dist, b.dist), el = (mix(a.el, b.el) * Math.PI) / 180, az = (mix(a.from, b.from) * Math.PI) / 180;
    const x = ax + Math.sin(az) * Math.cos(el) * dist, y = ay + Math.cos(az) * Math.cos(el) * dist, gz = groundAt(ax, ay);
    camera.position.set(x, gz + Math.sin(el) * dist, -y);
    camera.lookAt(ax, gz, -ay);
    camera.fov = 35;
    camera.updateProjectionMatrix();
  };
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  return {
    scene, camera, loop: 13, stills: { overview: 2, mission: 7 },
    update(t) {
      camera.aspect = innerWidth / innerHeight;
      ui.camera.aspect = camera.aspect; ui.camera.updateProjectionMatrix();
      place(t);
      for (const s of masts) {
        const d = camera.position.distanceTo(s.at), k = d * 0.07 * s.k * (1 + (s.k > 1 ? 0.04 * Math.sin(t * 3) : 0));
        s.g.scale.setScalar(k);
        s.g.rotation.y = Math.atan2(camera.position.x - s.at.x, camera.position.z - s.at.z);
        // Its plate in the overlay, over the mast's top, turned a little with the view.
        p.copy(s.at).y += 0.46 * k; p.project(camera);
        const D = 1.4, ty = Math.tan((ui.camera.fov * Math.PI) / 360) * D;
        s.plate.position.set(p.x * ty * ui.camera.aspect, p.y * ty + 0.05 * (s.k > 1 ? 1.3 : 1), -D);
        s.plate.rotation.set(0.25, -p.x * 0.35, 0);
      }
      ring.scale.setScalar(1 + 0.05 * Math.sin(t * 2.4));
      for (const r of roads) (r.material as THREE.MeshBasicMaterial).opacity = 0.6 + 0.3 * Math.sin(t * 3);
      tanks.forEach((tank, n) => { const u = Math.min(0.97, ((t / 13) * 0.35 + n * 0.022) % 0.6); column.getPointAt(u, p); column.getPointAt(u + 0.01, q); tank.position.set(p.x, groundAt(p.x, -p.z), p.z); tank.lookAt(q.x, tank.position.y, q.z); });
      spinners.forEach((s, k) => { s.rotation.y = 2.2 + k * 0.4 + t * ((Math.PI * 2) / 13); });
      status.position.y = 0.5 + Math.sin(t * 0.9) * 0.004; missionPane.position.y = 0.16 + Math.sin(t * 0.8 + 1) * 0.004;
    },
    render: () => look.render(),
  };
}
