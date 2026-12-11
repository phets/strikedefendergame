/**
 * The Zarges case (a video game's chapter screen; the owner's case, 2026-12-11): an olive ribbed aluminium case on the
 * table, POINT ALPHA sprayed black through a stencil on its lid, three latches on its front, a handle each end, two
 * wooden runners on the lid. Shut for the opening; its lid swung open flat behind the hinge for the chooser, the sand
 * map in it, the foam tray in the base.
 *
 * Built against a small interface (`ZargesCase`): the stand-in here is built in code; the modelled case (3D Models'
 * GLB, nodes base, lid on the hinge, latch_1..3, handle_l/r, runner_1/2, base_inner_floor, lid_inner_floor,
 * lid_stencil_area) is to take its place behind the same interface.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, mx_noise_float, positionLocal, vec3 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ZARGES, type ZargesLayout } from './zargesLayout';
import { sprayedPicture } from './slideArt';

/** The case on the table, as the screen moves it. Every part is in the room's frame as the case stands at rest, open. */
export interface ZargesCase {
  /** The whole case (added to the room's scene). */
  group: THREE.Group;
  /** What lies in the lid (the map): moves with the lid. */
  lidInner: THREE.Group;
  /** What lies in the base (the foam tray). */
  baseInner: THREE.Group;
  /** The case `up` m over its rest (Infinity: not dropped yet, hidden), rocked `rock` rad about its foot. */
  drop(up: number, rock: number): void;
  /** The latches `u` open (0 shut, 1 open). */
  latches(u: number): void;
  /** The lid `u` open (0 shut, 1 open flat behind the hinge). */
  lid(u: number): void;
}

/** The olive paint: its colour, roughness, metalness. */
const OLIVE = { color: 0x434a2b, rough: 0.6, metal: 0.25 } as const;

/** The olive paint on aluminium: a slow mottle and a fine grain over the colour (read on each part's own place, so it
 * never swims as the lid moves). */
function olive(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: OLIVE.rough, metalness: OLIVE.metal }), c = new THREE.Color(OLIVE.color);
  m.colorNode = vec3(c.r, c.g, c.b).mul(float(1).add(mx_noise_float(positionLocal.mul(7)).mul(0.1)).add(mx_noise_float(positionLocal.mul(90)).mul(0.04)));
  return m;
}

/** The kit's other materials: bare aluminium (corners, latches), dark steel (handles), the runners' wood, the foam
 * board under the map. */
const kit = () => ({
  alu: new THREE.MeshStandardNodeMaterial({ color: 0x9c9e99, roughness: 0.38, metalness: 0.85 }),
  dark: new THREE.MeshStandardNodeMaterial({ color: 0x1c1d1b, roughness: 0.6, metalness: 0.4 }),
  wood: new THREE.MeshStandardNodeMaterial({ color: 0x3f372d, roughness: 0.92 }),
  board: new THREE.MeshStandardNodeMaterial({ color: 0x1e1f1e, roughness: 1 }),
});

/** A box `w` x `h` x `d` of `m`, rounded `r`, at (x, y, z), casting and taking shadows. */
function rbox(w: number, h: number, d: number, r: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const mesh = new THREE.Mesh(rr > 0 ? new RoundedBoxGeometry(w, h, d, 2, rr) : new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A half of the case, open side up, `w` x `d`, `h` tall, its floor's foot at (x, y0, z): the floor, the walls, the
 * pressed ribs round it (at heights `ribs` over its foot), the rolled rim, cast corners. */
function shell(m: THREE.Material, alu: THREE.Material, x: number, y0: number, z: number, w: number, d: number, h: number, ribs: readonly number[]): THREE.Group {
  const g = new THREE.Group(), t = ZARGES.wall;
  g.add(rbox(w, t, d, 0.004, m, x, y0 + t / 2, z));
  g.add(rbox(w, h, t, 0.004, m, x, y0 + h / 2, z + d / 2 - t / 2), rbox(w, h, t, 0.004, m, x, y0 + h / 2, z - d / 2 + t / 2));
  g.add(rbox(t, h, d, 0.004, m, x + w / 2 - t / 2, y0 + h / 2, z), rbox(t, h, d, 0.004, m, x - w / 2 + t / 2, y0 + h / 2, z));
  for (const ry of ribs) {
    const r = 0.007, y = y0 + ry;
    g.add(rbox(w + r * 2, 0.016, r * 2, 0.007, m, x, y, z + d / 2), rbox(w + r * 2, 0.016, r * 2, 0.007, m, x, y, z - d / 2));
    g.add(rbox(r * 2, 0.016, d + r * 2, 0.007, m, x + w / 2, y, z), rbox(r * 2, 0.016, d + r * 2, 0.007, m, x - w / 2, y, z));
  }
  const lip = 0.01;
  g.add(rbox(w + lip * 2, 0.02, 0.024, 0.009, m, x, y0 + h - 0.01, z + d / 2), rbox(w + lip * 2, 0.02, 0.024, 0.009, m, x, y0 + h - 0.01, z - d / 2));
  g.add(rbox(0.024, 0.02, d + lip * 2, 0.009, m, x + w / 2, y0 + h - 0.01, z), rbox(0.024, 0.02, d + lip * 2, 0.009, m, x - w / 2, y0 + h - 0.01, z));
  const s = 0.085;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const sy of [y0 + s * 0.45, y0 + h - s * 0.45]) g.add(rbox(s, s * 0.9, s, s * 0.28, alu, x + sx * (w / 2 - s / 2 + 0.008), sy, z + sz * (d / 2 - s / 2 + 0.008)));
  return g;
}

/** A clamp latch: its keeper (on the lid's edge) and its lever (on the base, swung down when open). Returns the lever's
 * pivot. */
function latch(parts: ReturnType<typeof kit>, s: number): { keeper: THREE.Group; lever: THREE.Group } {
  const keeper = new THREE.Group(), lever = new THREE.Group();
  keeper.add(rbox(s * 0.9, s * 0.32, s * 0.12, s * 0.05, parts.alu, 0, 0, s * 0.06));
  // (The lever hangs from its pivot at the base's rim: shut, it reaches up over the keeper.)
  lever.add(rbox(s * 0.6, s * 1.1, s * 0.14, s * 0.07, parts.alu, 0, -s * 0.15, s * 0.1), rbox(s * 0.28, s * 0.28, s * 0.1, s * 0.05, parts.dark, 0, s * 0.18, s * 0.19));
  return { keeper, lever };
}

/** The stand-in case for layout `L` on a table whose top is at `topY`, POINT ALPHA its lid's name. */
export function buildStandInCase(L: ZargesLayout, topY: number, name = 'POINT ALPHA'): ZargesCase {
  const { w, d, baseH, lidH, runnerH } = ZARGES, paint = olive(), parts = kit();
  const group = new THREE.Group(), rocker = new THREE.Group(), body = new THREE.Group();
  // (Rocked about the base's foot: the rocker stands there, the body in the room's frame under it.)
  rocker.position.set(0, topY, L.baseZ); body.position.set(0, -topY, -L.baseZ);
  group.add(rocker); rocker.add(body);
  // The base.
  body.add(shell(paint, parts.alu, 0, topY, L.baseZ, w, d, baseH, [baseH * 0.3, baseH * 0.62]));
  const baseInner = new THREE.Group(); body.add(baseInner);
  for (const sx of [-1, 1]) body.add(rbox(0.026, 0.034, 0.24, 0.012, parts.dark, sx * (w / 2 + 0.04), topY + baseH * 0.72, L.baseZ), rbox(0.03, 0.06, 0.03, 0.01, parts.alu, sx * (w / 2 + 0.018), topY + baseH * 0.72, L.baseZ - 0.12), rbox(0.03, 0.06, 0.03, 0.01, parts.alu, sx * (w / 2 + 0.018), topY + baseH * 0.72, L.baseZ + 0.12));
  // The hinge's knuckles along the back.
  for (let k = 0; k < 5; k++) body.add(rbox(0.16, 0.03, 0.03, 0.012, parts.alu, (k - 2) * (w * 0.21), topY + L.hingeY, L.hingeZ + 0.004));
  // The lid on its hinge: built open (lying flat behind the hinge on its runners), swung shut about the hinge.
  const pivot = new THREE.Group(), lidContent = new THREE.Group();
  pivot.position.set(0, topY + L.hingeY, L.hingeZ); lidContent.position.set(0, -(topY + L.hingeY), -L.hingeZ);
  body.add(pivot); pivot.add(lidContent);
  lidContent.add(shell(paint, parts.alu, 0, topY + runnerH, L.lidZ, w, d, lidH, [lidH * 0.5]));
  for (const s of [-1, 1]) lidContent.add(rbox(w * 0.88, runnerH, 0.075, 0.008, parts.wood, 0, topY + runnerH / 2, L.lidZ + s * d * 0.34));
  // (The map's board in the lid: dark foam the map lies on.)
  lidContent.add(rbox(L.innerW, 0.01, L.innerD, 0, parts.board, 0, topY + runnerH + ZARGES.wall + 0.005, L.lidZ));
  // (What lies in the lid stands in the room's frame at the open lid's place, shut or open (the world laid into the map
  // reads its frame: never upside down), hidden while shut; it follows the lid only while it swings.)
  const lidInner = new THREE.Group(); lidInner.matrixAutoUpdate = false; body.add(lidInner);
  // POINT ALPHA on the lid's outside (its underside while open: up once shut), sprayed through the stencil.
  const spray = new THREE.CanvasTexture(sprayedPicture(name, 2048, 560, 21));
  spray.colorSpace = THREE.SRGBColorSpace; spray.anisotropy = 8;
  const stencil = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, w * 0.8 * (560 / 2048)), new THREE.MeshStandardNodeMaterial({ map: spray, transparent: true, roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 }));
  stencil.rotation.x = Math.PI / 2; stencil.position.set(0, topY + runnerH - 0.0012, L.lidZ + d * 0.11); stencil.receiveShadow = true;
  lidContent.add(stencil);
  // The latches on the front.
  const levers: THREE.Group[] = [];
  for (const fx of [-0.32, 0, 0.32]) {
    const s = 0.085, l = latch(parts, s);
    // (The keeper on the lid's front rim (its hinge-far side: the lid's -z edge, shut over the base's front).)
    l.keeper.position.set(fx * w, topY + runnerH + lidH - s * 0.25, L.lidZ - d / 2 - 0.012); l.keeper.rotation.y = Math.PI;
    lidContent.add(l.keeper);
    l.lever.position.set(fx * w, topY + baseH - s * 0.35, L.baseZ + d / 2 + 0.012);
    body.add(l.lever); levers.push(l.lever);
  }
  const self: ZargesCase = {
    group, lidInner, baseInner,
    drop(up, rock) {
      group.visible = Number.isFinite(up);
      rocker.position.y = topY + (Number.isFinite(up) ? up : 0); rocker.rotation.x = rock;
    },
    latches(u) { for (const l of levers) l.rotation.x = Math.min(1, Math.max(0, u)) * 2.3; },
    lid(u) {
      const v = Math.min(1, Math.max(0, u));
      pivot.rotation.x = Math.PI * (1 - v);
      pivot.updateMatrix(); lidContent.updateMatrix();
      if (v > 0 && v < 1) lidInner.matrix.multiplyMatrices(pivot.matrix, lidContent.matrix); else lidInner.matrix.identity();
      lidInner.matrixWorldNeedsUpdate = true;
      // (Shut, what lies inside is hidden: never drawn.)
      lidInner.visible = baseInner.visible = v > 0;
    },
  };
  self.lid(0);
  return self;
}
