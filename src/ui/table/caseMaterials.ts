/**
 * The sunken display case's materials and small parts (a video game's chapter screen, displayCase.ts): its walnut, its
 * dark smoked museum glass, the brass of its rods, a compartment's bulb and the dim smoke that fills a locked one.
 * The pictures (the walnut's grain, the bulb's halo, the smoke's puff) are painted once a page and kept.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, clamp, color, dot, float, mix, mx_fractal_noise_float, normalView, positionLocal, positionViewDirection, pow, smoothstep, vec3 } from 'three/tsl';

/** The bulbs' light: 2700 K. */
export const WARM = 0xffa757;

/** A seeded run of numbers from 0 to 1 (the pictures and the smoke are the same every page). */
function seeded(seed0: number): () => number {
  let seed = seed0;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** A canvas `w` by `h` px and its pen. */
function canvas(w: number, h: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  return { c, g: c.getContext('2d')! };
}

/** The pictures painted so far, by name. */
const PICTURES = new Map<string, THREE.CanvasTexture>();
/** Picture `name`, painted by `make` the first time. */
function picture(name: string, make: () => HTMLCanvasElement): THREE.CanvasTexture {
  let t = PICTURES.get(name);
  if (!t) { t = new THREE.CanvasTexture(make()); t.colorSpace = THREE.SRGBColorSpace; PICTURES.set(name, t); }
  return t;
}

/** Dark walnut's grain, long wavering lines of figure over a dark ground; `seed`: which board. */
export function walnut(seed = 7): THREE.CanvasTexture {
  const t = picture(`walnut ${seed}`, () => {
    const { c, g } = canvas(1024, 256), next = seeded(seed);
    g.fillStyle = '#2a170c'; g.fillRect(0, 0, 1024, 256);
    for (let k = 0; k < 220; k++) {
      const y = next() * 256, a = 0.05 + next() * 0.18, w = 0.5 + next() * 2.5, isDark = next() < 0.6;
      g.strokeStyle = isDark ? `rgba(8,3,1,${a})` : `rgba(95,55,28,${a * 0.7})`; g.lineWidth = w; g.beginPath();
      for (let x = 0; x <= 1024; x += 16) g.lineTo(x, y + Math.sin(x * 0.006 + k) * 6 + Math.sin(x * 0.021 + k * 3) * 2);
      g.stroke();
    }
    return c;
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

/** A lit bulb's halo: a soft warm disc. */
export function halo(): THREE.CanvasTexture {
  return picture('halo', () => {
    const { c, g } = canvas(128, 128), fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, 'rgba(255,220,170,0.55)'); fade.addColorStop(0.25, 'rgba(255,180,110,0.22)'); fade.addColorStop(1, 'rgba(255,160,90,0)');
    g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
    return c;
  });
}

/** A puff of smoke: soft blots gathered round the middle. */
function puff(): THREE.CanvasTexture {
  return picture('puff', () => {
    const { c, g } = canvas(256, 256), next = seeded(5);
    for (let k = 0; k < 60; k++) {
      const a = next() * Math.PI * 2, r0 = next() * 55, x = 128 + Math.cos(a) * r0, y = 128 + Math.sin(a) * r0, r = 22 + next() * 46, fade = g.createRadialGradient(x, y, 0, x, y, r);
      fade.addColorStop(0, 'rgba(255,255,255,0.16)'); fade.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = fade; g.fillRect(0, 0, 256, 256);
    }
    return c;
  });
}

/** A plank `w` by `h` by `d` m of material `m`, the grain read along its longest run, casting and taking shadows. */
export function plank(w: number, h: number, d: number, m: THREE.Material): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d), pos = geo.attributes.position!, uv = geo.attributes.uv!, n = geo.attributes.normal!;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
    const [u, v] = Math.abs(n.getX(k)) > 0.5 ? [z, y] : Math.abs(n.getY(k)) > 0.5 ? [x, z] : [x, y];
    // (Each plank cut from another place of the board, by its width.)
    uv.setXY(k, u * 1.3 + 0.3 * Math.sin(w * 31), v * 2.4);
  }
  const mesh = new THREE.Mesh(geo, m);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** The smoked museum glass: its darkness (0 clear, 1 black), colour, roughness and what little it mirrors. */
const GLASS = { dark: 0.92, color: 0x14120f, rough: 0.32, specular: 0.03 } as const;

/** Dark smoked museum glass: a matte bronze-grey veil over what is behind, a faint rim at grazing angles, almost no
 * reflection. Drawn after what it covers, writing no depth. */
export function smokedGlass(): THREE.MeshPhysicalNodeMaterial {
  const m = new THREE.MeshPhysicalNodeMaterial({ color: GLASS.color, roughness: GLASS.rough, metalness: 0, transparent: true, side: THREE.FrontSide, depthWrite: false, specularIntensity: GLASS.specular });
  const rim = pow(float(1).sub(abs(dot(normalView, positionViewDirection))), float(5));
  m.colorNode = color(GLASS.color);
  m.opacityNode = clamp(float(GLASS.dark).add(rim.mul(0.1)), 0, 0.97);
  m.emissiveNode = vec3(0.5, 0.56, 0.53).mul(rim.mul(0.02));
  return m;
}

/** The brass of the rods and the bulbs' sockets. */
export const BRASS = { color: 0xb08d4a, metal: 0.9, rough: 0.3 } as const;

/** A brass rod `h` m tall standing on y = 0, a ferrule at its foot; with a round plate on top for a gun (`hasPlate`). */
export function brassRod(h: number, hasPlate: boolean, brass: THREE.Material): THREE.Group {
  const g = new THREE.Group(), rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.0026, h, 16), brass);
  rod.position.y = h / 2; rod.castShadow = true;
  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0075, 0.004, 20), brass);
  ferrule.position.y = 0.002;
  g.add(rod, ferrule);
  if (hasPlate) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.003, 40), brass);
    plate.position.y = h + 0.0015; plate.castShadow = plate.receiveShadow = true;
    g.add(plate);
  }
  return g;
}

/** A bulb: its globe's radius and how far under the ceiling its middle hangs, m; a lit globe's brightness; its halo's
 * size, m. (The fixture: a satin-brass socket 12 mm long, a clear globe with a small coiled filament.) */
export const BULB = { r: 0.009, drop: 0.0245, glow: 5.4, halo: 0.055 } as const;

/** What every bulb of a case shares: the socket's brass, the lit globe, the filament and the halo. */
export interface BulbKit { socket: THREE.Material; globe: THREE.Material; filament: THREE.Material; halo: THREE.SpriteNodeMaterial }

/** A case's bulbs' materials. */
export function bulbKit(): BulbKit {
  const glow = BULB.glow;
  return {
    socket: new THREE.MeshStandardMaterial({ color: 0x8a6a35, metalness: 0.25, roughness: 0.45, emissive: 0x140d05 }),
    globe: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95 * glow, 0.6 * glow, 0.3 * glow) }),
    filament: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5 * glow, 0.95 * glow, 0.5 * glow) }),
    halo: new THREE.SpriteNodeMaterial({ map: halo(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color().setScalar(Math.min(2.2, glow)) }),
  };
}

/** A lit bulb hanging from y = 0: its socket, its glowing globe and filament, its halo. (An unlit one is not drawn at
 * all: the owner, "the model of the unlit bulb should not be visible".) */
export function litBulb(kit: BulbKit): THREE.Group {
  const g = new THREE.Group();
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.0055, 0.012, 20), kit.socket), neck = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 16), kit.socket);
  socket.position.y = -0.006; neck.position.y = -0.014;
  const globe = new THREE.Mesh(new THREE.SphereGeometry(BULB.r, 24, 16), kit.globe), filament = new THREE.Mesh(new THREE.TorusGeometry(0.0025, 0.0006, 6, 16), kit.filament), glow = new THREE.Sprite(kit.halo);
  globe.position.y = filament.position.y = glow.position.y = -BULB.drop;
  // (After the smoke and before the glass, so the glass veils it.)
  glow.scale.setScalar(BULB.halo); glow.renderOrder = 3;
  g.add(socket, neck, globe, filament, glow);
  return g;
}

/** What every locked compartment's smoke of a case shares: the billowing body and the puffs before it. */
export interface SmokeKit { body: THREE.MeshStandardNodeMaterial; puffs: THREE.MeshStandardMaterial }

/** A case's smoke: dim grey billows read by each body's own place (so no two compartments match), and soft puffs. */
export function smokeKit(): SmokeKit {
  const body = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }), q = positionLocal.div(0.12);
  const billow = mx_fractal_noise_float(q.mul(0.8), 3, 2.0, 0.5, 1.0).mul(0.5).add(0.5), fine = mx_fractal_noise_float(q.mul(2.6), 4, 2.0, 0.5, 1.0).mul(0.5).add(0.5);
  body.colorNode = mix(color(0x55534f), color(0xb8b5af), smoothstep(0.3, 0.85, billow.mul(0.85).add(fine.mul(0.4)).sub(0.04)));
  return { body, puffs: new THREE.MeshStandardMaterial({ map: puff(), transparent: true, depthWrite: false, vertexColors: true, opacity: 0.45, roughness: 1 }) };
}

/** How many puffs lie before a compartment's smoke. */
const PUFFS = 26;

/** The dim smoke filling a locked compartment `w` by `h` by `d` m, its middle at (`x`, `y`, `z`) of the case: a
 * billowing body and puffs just before its face; `k`: which compartment (its puffs' own scatter). */
export function smokeBox(kit: SmokeKit, w: number, h: number, d: number, at: THREE.Vector3, k: number): THREE.Group {
  // (The body's shape laid at its place in the case: its billows are read there.)
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 8, 8, 4).translate(at.x, at.y, at.z), kit.body);
  body.renderOrder = 2;
  const next = seeded(11 + k * 97), places: number[] = [], uvs: number[] = [], shades: number[] = [], index: number[] = [];
  for (let j = 0; j < PUFFS; j++) {
    const s = 0.07 + next() * 0.09, cx = at.x + (next() * 2 - 1) * Math.max(0, w / 2 - s / 2), cy = at.y + (next() * 2 - 1) * Math.max(0, h / 2 - s / 2), turn = next() * 6.28, shade = 0.6 + next() * 0.15;
    const z = at.z + d / 2 + 0.001 + j * 0.00008, co = (Math.cos(turn) * s) / 2, si = (Math.sin(turn) * s) / 2;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { places.push(cx + u * co - v * si, cy + u * si + v * co, z); uvs.push((u + 1) / 2, (v + 1) / 2); shades.push(shade, shade, shade); }
    index.push(j * 4, j * 4 + 1, j * 4 + 2, j * 4, j * 4 + 2, j * 4 + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(places, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  geo.setIndex(index); geo.computeVertexNormals();
  const puffs = new THREE.Mesh(geo, kit.puffs);
  puffs.renderOrder = 3;
  g.add(body, puffs);
  return g;
}
