/**
 * The unit shelf's own scene (a video game; the owner's design of 2026-11-28, docs in the lead's notes,
 * unit-shelf-brief.md): a varnished walnut rail with a felt top, six stands on it, lit by the room's lamp from above
 * and the left. Each stand: a turned wooden base with a ring inlay (the time a unit is away or reloading), a row of
 * pips (its rounds), a short rod for an aircraft, a mourning band when its unit is lost. The geometry is a stand-in
 * until 3D Models' shelf and stands (their stands file in props, and the shelf's own) replace it; its parts' names are
 * theirs.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** The shelf's measures, m (the depot's units): its stands' pitch and how many, the depth, an aircraft's rod, a unit's
 * desk length over the pitch, the stand's base radius, the ends' width (money and stars, later). */
export const SHELF = { pitch: 0.3, stands: 6, depth: 0.32, rod: 0.04, unit: 1.22, base: 0.062, end: 0.36 } as const;
/** The shelf's whole width, m. */
export const SHELF_W = SHELF.stands * SHELF.pitch + 2 * SHELF.end + 0.05;
/** Stand `k`'s middle along the shelf, m. */
export const standX = (k: number): number => -SHELF_W / 2 + 0.025 + SHELF.end + SHELF.pitch / 2 + k * SHELF.pitch;
/** A stand's height to its seat (the rod's top for an aircraft, the base's top for a gun), m. */
export const SEAT = { air: 0.014 + 0.006 + SHELF.rod + 0.002, gun: 0.021 } as const;

/** One stand's parts: its group, its base's material (darkened when its unit is lost), its ring's two arcs (away:
 * white; reloading: amber), its pips, its band, its rod. */
export interface Stand { group: THREE.Group; wood: THREE.MeshStandardMaterial; ring: THREE.Mesh; pips: THREE.Mesh[]; band: THREE.Mesh; rod: THREE.Object3D; socket: THREE.Mesh }

/** A canvas texture painted by `draw`, `w` × `h` px, repeated `rx` × `ry`. */
export function painted(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, rx = 1, ry = 1): THREE.CanvasTexture {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A seeded noise for the wood and the felt (the same shelf every page). */
const noise = () => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

/** The walnut's grain and the felt's nap, painted once. */
function materials() {
  const r = noise();
  const grain = painted(1024, 128, g => {
    g.fillStyle = '#4a2c17'; g.fillRect(0, 0, 1024, 128);
    for (let k = 0; k < 140; k++) {
      const y = r() * 128, a = 0.05 + r() * 0.12;
      g.strokeStyle = r() < 0.5 ? `rgba(30,15,6,${a})` : `rgba(120,72,36,${a})`; g.lineWidth = 0.5 + r() * 2; g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= 1024; x += 32) g.lineTo(x, y + Math.sin(x / 90 + k) * 3 + (r() - 0.5) * 1.5);
      g.stroke();
    }
  }, 2, 1);
  const nap = painted(256, 256, g => { g.fillStyle = '#23352a'; g.fillRect(0, 0, 256, 256); for (let k = 0; k < 9000; k++) { g.fillStyle = r() < 0.5 ? 'rgba(10,20,14,.35)' : 'rgba(60,90,70,.25)'; g.fillRect(r() * 256, r() * 256, 1, 1); } }, 8, 2);
  return {
    walnut: new THREE.MeshPhysicalMaterial({ map: grain, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
    felt: new THREE.MeshStandardMaterial({ map: nap, roughness: 1 }),
    brass: new THREE.MeshStandardMaterial({ color: 0x6d5a34, roughness: 0.45, metalness: 1 }),
  };
}

/** The shelf's scene: its lights, the rail and its felt, the stands; returns them for the shelf to dress. */
export function shelfScene(renderer: THREE.WebGPURenderer): { scene: THREE.Scene; stands: Stand[] } {
  const scene = new THREE.Scene(), m = materials();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  scene.add(new THREE.HemisphereLight(0xfff0dc, 0x2a2620, 0.6));
  // The room's lamp: warm, from above and the left, soft shadows of the models on the felt.
  const lamp = new THREE.SpotLight(0xffe6c0, 9, 0, 0.8, 0.6, 1.2);
  lamp.position.set(-1.4, 2.2, 1.6); lamp.target.position.set(0.2, 0, -0.05);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 6; lamp.shadow.bias = -0.0003; lamp.shadow.camera.near = 0.5; lamp.shadow.camera.far = 6;
  scene.add(lamp, lamp.target);
  const put = (o: THREE.Mesh, x: number, y: number, z: number) => { o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  const W = SHELF_W, D = SHELF.depth;
  put(new THREE.Mesh(new THREE.BoxGeometry(W, 0.05, D), m.walnut), 0, -0.025, 0);
  put(new THREE.Mesh(new THREE.BoxGeometry(W - 0.05, 0.008, D - 0.06), m.felt), 0, 0.004, -0.005);
  put(new THREE.Mesh(new THREE.CapsuleGeometry(0.014, W - 0.03, 4, 12).rotateZ(Math.PI / 2), m.walnut), 0, 0.012, D / 2 - 0.012);
  put(new THREE.Mesh(new THREE.BoxGeometry(W, 0.04, 0.03), m.walnut), 0, 0.012, -D / 2 + 0.015);
  const stands = Array.from({ length: SHELF.stands }, (_, k) => stand(scene, k, m));
  return { scene, stands };
}

/** Stand `k`: a turned wooden base with its ring inlay and pips, a short brass rod, a band (hidden). */
function stand(scene: THREE.Scene, k: number, m: ReturnType<typeof materials>): Stand {
  const group = new THREE.Group(), wood = m.walnut.clone() as THREE.MeshStandardMaterial;
  group.position.set(standX(k), 0.014, -0.02);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(SHELF.base, SHELF.base + 0.008, 0.012, 48), wood); base.castShadow = base.receiveShadow = true; group.add(base);
  const inlay = new THREE.Mesh(new THREE.RingGeometry(0.04, 0.054, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x15140f, roughness: 0.7 })); inlay.position.y = 0.0062; group.add(inlay);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.042, 0.053, 64, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); ring.position.y = 0.0075; ring.visible = false; group.add(ring);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, SHELF.rod, 10), m.brass); rod.position.y = 0.006 + SHELF.rod / 2; group.add(rod);
  const pips = Array.from({ length: 6 }, (_, j) => {
    const a = Math.PI / 2 + (j - 2.5) * 0.3, p = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 12, 10), new THREE.MeshStandardMaterial({ color: 0x14130e, roughness: 0.5, emissive: 0x000000 }));
    p.position.set(Math.cos(a) * 0.066, 0.002, Math.sin(a) * 0.066); group.add(p); return p;
  });
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.004, 0.028), new THREE.MeshStandardMaterial({ color: 0x030303, roughness: 0.95 })); band.position.y = 0.0085; band.rotation.y = 0.6; band.visible = false; group.add(band);
  scene.add(group);
  // An empty slot: a bare socket let into the felt (room to buy), no stand.
  const socket = new THREE.Mesh(new THREE.CircleGeometry(SHELF.base * 0.9, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x101810, roughness: 1 }));
  socket.position.set(standX(k), 0.0085, -0.02); socket.receiveShadow = true; scene.add(socket);
  return { group, wood, ring, pips, band, rod, socket };
}

/** Sets stand `s`'s ring to `share` of a turn (0: none), white while away, amber while reloading. */
export function setRing(s: Stand, share: number, kind: 'away' | 'reload'): void {
  s.ring.visible = share > 0;
  if (!s.ring.visible) return;
  s.ring.geometry.dispose();
  s.ring.geometry = new THREE.RingGeometry(0.042, 0.053, 64, 1, Math.PI / 2 - share * Math.PI * 2, share * Math.PI * 2).rotateX(-Math.PI / 2);
  (s.ring.material as THREE.MeshBasicMaterial).color.set(kind === 'away' ? 0xfff6e6 : 0xffb340).multiplyScalar(1.5);
}
