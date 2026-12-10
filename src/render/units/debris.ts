/**
 * Debris, for the picture (a video game; the owner, 2026-11-27: "To make explosions more epic we need debris flying
 * around. Sometimes a big chunk of debris should fly towards the camera and miss it by very little."). Decides nothing.
 *
 * - **A vehicle knocked out** (on land: afloat, none) throws DEBRIS.kill pieces: dark metal plates and wheels, on ballistic arcs. They tumble,
 *   bounce, slide, lie a few seconds and sink away. Some trail dark smoke (smoke.ts's loose puffs).
 * - **A big blast** (a bomb, a shell, the carpet: a hit's radius 30 m or more) throws DEBRIS.blast clods of earth (CLOD:
 *   small, lumpy, earth-brown, falling near the crater and soon settled into the ground); on water none (the lead, 2026-12-01: "a bomb in the sea throws water, not earth").
 * - **The near miss**: now and then (NEAR.every s apart at least), a big kill or blast near the middle of the screen
 *   throws one big wreck part at the camera (wreckParts.ts: a torn plate, a wheel or a hatch, its torn edges glowing and
 *   cooling as it flies; none until the parts are loaded). It flies up from the blast toward a point NEAR.ahead m in front of the camera
 *   and to one side, then on past the camera NEAR.beside m to that side, spinning and trailing smoke, and is hidden
 *   before it could touch the near plane. Its time is announced (src/render/nearMiss.ts) for the sound's whoosh.
 *
 * The pieces are drawn DEBRIS.scale times larger than life, as the vehicles are, so they read from the game camera.
 * Instanced and pooled: no allocations per frame. The count is scaled by the picture settings' level.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { attribute, vec3 } from 'three/tsl';
import type { BurstPose, UnitPose, Xyz } from '../view';
import type { LoosePuff } from './smokeTypes';
import { announceNearMiss } from '../nearMiss';
import { uploadUsed } from '../uploadUsed';
import { partOf, partScale, wreckParts, type PartName, type WreckParts } from './wreckParts';
import balance from '../../balance.json';
import { heaviestShellM } from '../../rules/spec';
import type { Balance } from '../../rules/spec';
import { sineHash } from '../hash';
import type { HeightFn } from '../types';

/** The pieces: how many a kill and a big blast throw (at the full level), the most at once, the pull down, m/s², the
 * bounce kept, the ground's slide (its speed's share lost each second), how long a piece lies, s, how long it sinks
 * away, s, the share that smoke, how long a smoke trail lasts, s, how often it is laid, s, its puffs' size, m, the
 * nearest a puff is drawn to the camera, m, and how much larger than life a piece is drawn. */
const DEBRIS = { kill: 16, blast: 4, most: 420, g: 9.8, bounce: 0.35, slide: 2.5, lie: 2.5, sink: 1.2, smoky: 0.3, trailS: 1.6, every: 0.08, puffM: 3, clearM: 40, scale: 4 } as const;
/** The near miss: the least time between two, s; the share of the screen's half from its middle a blast must be within;
 * the chunk's size, m; how long it flies to the point ahead, s; that point's distance ahead of the camera, m, and to
 * the side, m; its speed past the camera, m/s; how far beside the camera it passes, m; and the nearest it is drawn to
 * the camera, m. */
export const NEAR = { every: 25, centre: 0.45, size: 2.6, rise: 0.75, ahead: 70, side: 8, speed: 160, beside: 4, hideM: 3 } as const;
/** A near miss's torn edges `u` s into its flight: hottest when thrown, cooling to a third as it passes the camera. */
export function nearHeat(u: number): number {
  const flight = NEAR.rise + NEAR.ahead / NEAR.speed + 0.3;
  return 1 - (2 / 3) * Math.min(1, Math.max(0, u) / flight);
}

/** A hot piece: how long it glows, s, its glow's colour at its hottest, and the share of the pieces thrown hot. */
const HOT = { s: 1.8, glow: [3.2, 1.1, 0.25], share: 0.6 } as const;
/** How fast a kill's pieces are thrown, m/s: the least and its spread (a blast's clods: CLOD.speed). */
const SPEED = { kill: [14, 12] } as const;
/** A big blast, m: the heaviest shell's radius or more (the 203 mm and the heaviest bombs) throws pieces at the camera
 * (src/rules/spec.ts heaviestShellM: it follows the balance table). */
const BIG_M = heaviestShellM(balance as unknown as Balance);
/** The picture settings' levels: the share of the pieces thrown. */
const SHARE = { full: 1, lite: 0.5, least: 0.25 } as const;
/** A clod of earth: its size, m (the least and its spread, before DEBRIS.scale), how flat it is at the most and the
 * least (its height over its size), how fast it is thrown, m/s (the least and its spread), and how long it lies, s,
 * and sinks, s. (Thrown as the metal was, up to 2 m by 12 m flat, near-black from above and lying 5.5 s, a heavy
 * battery's salvos left fields strewn with black chips, the lead, 2026-12-10.) */
const CLOD = { size: [0.25, 0.3], flat: [0.6, 0.25], speed: [14, 9], lie: 1.2, sink: 1 } as const;
/** The pieces' colours: metal (dark olive steel, burnt), wheel rubber, earth; and their smoke's. */
const COLOUR = { metal: [0.11, 0.115, 0.09], burnt: [0.05, 0.045, 0.04], rubber: [0.06, 0.06, 0.058], earth: [0.3, 0.23, 0.15], smoke: [0.07, 0.065, 0.06] } as const;
/** The trail points kept a smoking piece, and the most smoke puffs drawn at once. */
const TRAIL_N = 16, PUFF_MOST = 1500;

/** A piece in flight or on the ground. */
interface Piece {
  isOn: boolean; shape: 0 | 1; x: number; y: number; z: number; vx: number; vy: number; vz: number;
  ax: number; ay: number; az: number; spin: number; angle: number; sx: number; sy: number; sz: number;
  /** How long it lies once at rest, and sinks away, s. */
  lie: number; sink: number;
  rest: number; isSmoky: boolean; trail: Float32Array; trailN: number; laid: number; born: number; isHot: boolean;
  /** A near miss's chunk: thrown at `t0` from `from` to the side `side` of the camera, drawn as wreck part `part`. */
  near: { t0: number; from: Xyz; side: -1 | 1; part: PartName } | null;
}

/** An instanced mesh of `geometry` for the pieces, lit, coloured per instance. */
function pieceMesh(scene: THREE.Scene, geometry: THREE.BufferGeometry): THREE.InstancedMesh {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0.2 });
  // (Hot at first: a glow by the instance's heat, 0 to 1, so the pieces read against the ground as they fly.)
  geometry.setAttribute('aHeat', new THREE.InstancedBufferAttribute(new Float32Array(DEBRIS.most), 1).setUsage(THREE.DynamicDrawUsage));
  material.emissiveNode = vec3(...HOT.glow).mul(attribute<'float'>('aHeat', 'float'));
  const mesh = new THREE.InstancedMesh(geometry, material, DEBRIS.most);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(DEBRIS.most * 3), 3).setUsage(THREE.DynamicDrawUsage);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  // (One instance, of no size, until the first update: so the loading's warm-up builds its shader.)
  mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
  mesh.count = 1;
  scene.add(mesh);
  return mesh;
}

/** The debris layer, added to `scene`; `heightAt` the drawn ground; `nearMisses` whether near misses are thrown (once
 * the wreck parts are loaded by `loadParts`: `ready`). */
export function createDebris(scene: THREE.Scene, heightAt: HeightFn, nearMisses = false, loadParts: (scene: THREE.Scene) => Promise<WreckParts | null> = wreckParts, isWater: (x: number, y: number) => boolean = () => false) {
  // Plates and clods (a squashed, stretched rough solid) and wheels (a short cylinder).
  const chunks = pieceMesh(scene, new THREE.DodecahedronGeometry(0.5, 0)), wheels = pieceMesh(scene, new THREE.CylinderGeometry(0.5, 0.5, 0.35, 10));
  // The near miss's wreck parts, loaded beside the rest (in the scene, hidden, before the loading's warm-up).
  let parts: WreckParts | null = null, isDisposed = false;
  const ready = loadParts(scene).then(w => { if (isDisposed) w?.dispose(); else parts = w; });
  const pool: Piece[] = Array.from({ length: DEBRIS.most }, () => ({ isOn: false, shape: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 1, az: 0, spin: 0, angle: 0, sx: 1, sy: 1, sz: 1, lie: DEBRIS.lie, sink: DEBRIS.sink, rest: 0, isSmoky: false, trail: new Float32Array(TRAIL_N * 4), trailN: 0, laid: 0, born: 0, isHot: false, near: null }));
  const colours = new Map<Piece, readonly number[]>();
  // (The smoke puffs pooled: filled in place each frame.)
  const pool2 = Array.from({ length: PUFF_MOST }, (_, k): LoosePuff => ({ x: 0, y: 0, z: 0, size: 1, f: 0, colour: COLOUR.smoke, density: 0.7, seed: (k * 0.618) % 1 }));
  const puffs: LoosePuff[] = [];
  const seenDead = new Set<string>();
  // How many of the landed hits have been taken.
  let taken = 0;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s3 = new THREE.Vector3(), axis = new THREE.Vector3(), c = new THREE.Color();
  const right = new THREE.Vector3(), up = new THREE.Vector3(), fwd = new THREE.Vector3(), cameraAt = new THREE.Vector3(), ndc = new THREE.Vector3();
  let share: number = SHARE.full, last = NaN, lastNear = -Infinity, next = 0;

  /** A free piece of the pool, or null when all fly. */
  const free = (): Piece | null => { for (let k = 0; k < pool.length; k++) { const piece = pool[(next + k) % pool.length]!; if (!piece.isOn) { next = (next + k + 1) % pool.length; return piece; } } return null; };

  /** Throws one piece of `shape` (`colour`, size `size` m) from `at` at game time `t`, `seed` its variety, `speed` m/s. */
  const throwOne = (at: Xyz, t: number, seed: number, shape: 0 | 1, colour: readonly number[], sizeM: number, speed: number) => {
    let size = sizeM;
    const piece = free();
    if (!piece) return;
    const az = 2 * Math.PI * sineHash(seed, 1.3), out = speed * (0.35 + 0.65 * sineHash(seed, 2.7)), upV = speed * (0.6 + 0.8 * sineHash(seed, 3.1));
    Object.assign(piece, { isOn: true, shape, x: at.x, y: at.y, z: at.z + 1, vx: Math.cos(az) * out, vy: Math.sin(az) * out, vz: upV, spin: 4 + 10 * sineHash(seed, 4.4), angle: 0, rest: NaN, isSmoky: colour !== COLOUR.earth && sineHash(seed, 5.9) < DEBRIS.smoky, trailN: 0, laid: t, born: t, isHot: colour !== COLOUR.earth && sineHash(seed, 6.6) < HOT.share, near: null, lie: colour === COLOUR.earth ? CLOD.lie : DEBRIS.lie, sink: colour === COLOUR.earth ? CLOD.sink : DEBRIS.sink });
    piece.ax = sineHash(seed, 6.1) - 0.5; piece.ay = sineHash(seed, 6.2) - 0.5; piece.az = sineHash(seed, 6.3) - 0.5;
    size *= DEBRIS.scale;
    if (shape === 1) { piece.sx = piece.sz = size; piece.sy = size; } else if (colour === COLOUR.earth) { piece.sx = size * (0.9 + 0.4 * sineHash(seed, 7.1)); piece.sy = size * (CLOD.flat[0] + CLOD.flat[1] * sineHash(seed, 7.2)); piece.sz = size * (0.8 + 0.4 * sineHash(seed, 7.3)); } else { piece.sx = size * (1.2 + sineHash(seed, 7.1)); piece.sy = size * (0.3 + 0.4 * sineHash(seed, 7.2)); piece.sz = size * (0.8 + 0.6 * sineHash(seed, 7.3)); }
    colours.set(piece, colour);
  };

  /** A vehicle knocked out at `at`, at `t`: metal and wheels. */
  const kill = (at: Xyz, t: number) => {
    const n = Math.round(DEBRIS.kill * share);
    for (let k = 0; k < n; k++) {
      const seed = at.x * 0.13 + at.y * 0.07 + k * 1.7, isWheel = k % 5 === 0;
      throwOne(at, t, seed, isWheel ? 1 : 0, isWheel ? COLOUR.rubber : sineHash(seed, 8.1) < 0.5 ? COLOUR.metal : COLOUR.burnt, isWheel ? 0.6 : 0.4 + 0.6 * sineHash(seed, 8.2) ** 2, SPEED.kill[0] + SPEED.kill[1] * sineHash(seed, 8.3));
    }
  };

  /** A big blast at `at`, at `t`: clods of earth. */
  const blast = (at: Xyz, t: number) => {
    const n = Math.round(DEBRIS.blast * share);
    for (let k = 0; k < n; k++) { const seed = at.x * 0.11 + at.y * 0.05 + k * 2.3; throwOne(at, t, seed, 0, COLOUR.earth, CLOD.size[0] + CLOD.size[1] * sineHash(seed, 9.1), CLOD.speed[0] + CLOD.speed[1] * sineHash(seed, 9.2)); }
  };

  /** Whether `at` lies near the middle of the screen seen from `camera`. */
  const isCentral = (at: Xyz, camera: THREE.Camera) => {
    ndc.set(at.x, at.z, -at.y).project(camera);
    return ndc.z < 1 && Math.abs(ndc.x) < NEAR.centre && Math.abs(ndc.y) < NEAR.centre;
  };

  /** Throws the near miss's chunk from `at` at `t`, if it is time for one and the blast is near the screen's middle. */
  const nearMiss = (at: Xyz, t: number, camera: THREE.Camera) => {
    if (!nearMisses || !parts || t - lastNear < NEAR.every || !isCentral(at, camera)) return;
    const piece = free();
    if (!piece) return;
    lastNear = t;
    const side: -1 | 1 = sineHash(at.x, at.y) < 0.5 ? -1 : 1;
    const part = partOf(sineHash(at.y, at.x + t)), k = partScale(parts.sizes[part], NEAR.size * 1.3);
    Object.assign(piece, { isOn: true, shape: 0, x: at.x, y: at.y, z: at.z + 2, vx: 0, vy: 0, vz: 0, spin: 7, angle: 0, rest: NaN, isSmoky: true, trailN: 0, laid: t, born: t, isHot: false, near: { t0: t, from: { ...at }, side, part }, lie: DEBRIS.lie, sink: DEBRIS.sink });
    // (The part at its own shape, scaled evenly so its longest side is the chunk's; glowing only at its torn edges: a
    // glow all over flattened a piece this large on the screen.)
    piece.ax = 0.3; piece.ay = 0.8; piece.az = 0.5; piece.sx = piece.sy = piece.sz = k;
    announceNearMiss({ passAt: t + NEAR.rise + (NEAR.ahead / NEAR.speed), side, from: { ...at } });
  };

  /** The near miss's chunk `piece` at time `time`: false once it is gone. Its path is the camera's, so it never touches it. */
  const flyNear = (piece: Piece, time: number, camera: THREE.Camera): boolean => {
    const n = piece.near!, u = time - n.t0;
    camera.matrixWorld.extractBasis(right, up, fwd);
    fwd.negate();
    cameraAt.setFromMatrixPosition(camera.matrixWorld);
    // The point ahead and to the side (three's frame), then on past the camera, NEAR.beside m to that side.
    const ahead = p.copy(cameraAt).addScaledVector(fwd, NEAR.ahead).addScaledVector(right, n.side * NEAR.side);
    let x: number, y: number, z: number;
    if (u < NEAR.rise) {
      // Up out of the blast and over, toward the point ahead: a curve through a point high over the blast.
      const f = u / NEAR.rise, a = { x: n.from.x, y: n.from.z + 2, z: -n.from.y }, h = { x: (a.x + ahead.x) / 2, y: Math.max(a.y, ahead.y) + 120, z: (a.z + ahead.z) / 2 };
      x = (1 - f) ** 2 * a.x + 2 * f * (1 - f) * h.x + f * f * ahead.x; y = (1 - f) ** 2 * a.y + 2 * f * (1 - f) * h.y + f * f * ahead.y; z = (1 - f) ** 2 * a.z + 2 * f * (1 - f) * h.z + f * f * ahead.z;
    } else {
      // Straight past the camera at NEAR.speed: from the point ahead to one NEAR.beside m beside it, and on behind.
      const d = (u - NEAR.rise) * NEAR.speed, by = s3.copy(cameraAt).addScaledVector(right, n.side * NEAR.beside).sub(ahead).normalize();
      x = ahead.x + by.x * d; y = ahead.y + by.y * d; z = ahead.z + by.z * d;
      if (d > NEAR.ahead + 40) return false;
    }
    piece.x = x; piece.y = -z; piece.z = y;
    return Math.hypot(x - cameraAt.x, y - cameraAt.y, z - cameraAt.z) > NEAR.hideM;
  };

  /** Steps `piece` by `dtS` s of game time: its flight, its bounce, its slide, its rest. */
  const fly = (piece: Piece, dtS: number, time: number) => {
    const g = heightAt(piece.x, piece.y), lowest = g + piece.sy * 0.3;
    if (Number.isNaN(piece.rest)) {
      piece.vz -= DEBRIS.g * dtS;
      piece.x += piece.vx * dtS; piece.y += piece.vy * dtS; piece.z += piece.vz * dtS;
      piece.angle += piece.spin * dtS;
      if (piece.z > lowest) return;
      piece.z = lowest;
      // (On water it does not bounce or lie: it sinks at once, the owner's floating rocks of 2026-11-30.)
      const wet = isWater(piece.x, piece.y);
      // A bounce while it hits hard; else it slides and lies.
      if (piece.vz < -5 && !wet) { piece.vz = -piece.vz * DEBRIS.bounce; piece.vx *= 0.6; piece.vy *= 0.6; piece.spin *= 0.6; return; }
      piece.vz = 0;
      piece.rest = wet ? time - piece.lie : time;
    }
    const k = Math.max(0, 1 - DEBRIS.slide * dtS);
    piece.vx *= k; piece.vy *= k; piece.spin *= k;
    piece.x += piece.vx * dtS; piece.y += piece.vy * dtS; piece.angle += piece.spin * dtS;
    piece.z = lowest - Math.max(0, time - piece.rest - piece.lie) / piece.sink * piece.sy;
    if (time - piece.rest > piece.lie + piece.sink) piece.isOn = false;
  };

  /** Lays `piece`'s smoke trail at `time` and adds its puffs (none within DEBRIS.clearM of the camera at `cameraAt`). */
  const smoke = (piece: Piece, time: number) => {
    const tr = piece.trail, flying = Number.isNaN(piece.rest);
    if (flying && time - piece.laid >= DEBRIS.every) {
      if (piece.trailN === TRAIL_N) tr.copyWithin(0, 4);
      const k = Math.min(piece.trailN, TRAIL_N - 1);
      tr[k * 4] = piece.x; tr[k * 4 + 1] = piece.y; tr[k * 4 + 2] = piece.z; tr[k * 4 + 3] = time;
      piece.trailN = Math.min(TRAIL_N, piece.trailN + 1); piece.laid = time;
    }
    for (let k = 0; k < piece.trailN; k++) {
      const f = (time - tr[k * 4 + 3]!) / DEBRIS.trailS, x = tr[k * 4]!, y = tr[k * 4 + 1]!, z = tr[k * 4 + 2]!;
      if (f >= 1 || f < 0 || Math.hypot(x - cameraAt.x, z - cameraAt.y, -y - cameraAt.z) < DEBRIS.clearM) continue;
      if (puffs.length >= PUFF_MOST) return;
      const pf = pool2[puffs.length]!;
      pf.x = x; pf.y = y; pf.z = z; pf.f = f; pf.size = DEBRIS.puffM * (piece.near ? 2 : 1) * (0.6 + 1.4 * f);
      puffs.push(pf);
    }
  };

  /** Writes `piece` into its mesh's instance `n`. */
  const place = (mesh: THREE.InstancedMesh, n: number, piece: Piece, time: number) => {
    q.setFromAxisAngle(axis.set(piece.ax, piece.ay, piece.az).normalize(), piece.angle);
    m.compose(p.set(piece.x, piece.z, -piece.y), q, s3.set(piece.sx, piece.sy, piece.sz));
    mesh.setMatrixAt(n, m);
    const colour = colours.get(piece) ?? COLOUR.metal;
    mesh.setColorAt(n, c.setRGB(colour[0]!, colour[1]!, colour[2]!));
    (mesh.geometry.getAttribute('aHeat') as THREE.InstancedBufferAttribute).array[n] = piece.isHot ? THREE.MathUtils.clamp(1 - (time - piece.born) / HOT.s, 0, 1) ** 2 : 0;
  };

  /** The near miss's part `piece` drawn at `time`: its torn edges cooling from white-hot over its flight. */
  const showNear = (piece: Piece, time: number) => {
    q.setFromAxisAngle(axis.set(piece.ax, piece.ay, piece.az).normalize(), piece.angle);
    m.compose(p.set(piece.x, piece.z, -piece.y), q, s3.set(piece.sx, piece.sy, piece.sz));
    parts!.show(piece.near!.part, m, nearHeat(time - piece.near!.t0));
  };

  return {
    /** Settles once the wreck parts are loaded (or failed: no near miss then). */
    ready,
    /** The pieces' smoke this frame (smoke.ts's loose puffs). */
    puffs: puffs as readonly LoosePuff[],
    /** The detail drawn (the picture settings'). */
    setLevel(l: keyof typeof SHARE) { share = SHARE[l]; },
    /** The debris of the hits `landed` and of the vehicles knocked out in `units`, at game time `time`, seen from
     * `camera`; `isPaused`: no near miss is thrown. */
    update(landed: readonly BurstPose[], units: readonly UnitPose[], time: number, camera: THREE.Camera, isPaused = false) {
      // (Game time gone back, a restart: what was seen and what flies are forgotten, so the new run's kills throw.)
      if (time < last - 0.5 || landed.length < taken) { seenDead.clear(); taken = 0; for (const piece of pool) piece.isOn = false; lastNear = -Infinity; }
      const dtS = Number.isNaN(last) ? 0 : Math.min(0.1, Math.max(0, time - last));
      last = time;
      const isRunning = !isPaused && dtS > 0;
      // (A vehicle knocked out afloat throws nothing: its blast's spray is all, and it sinks; dark plates over the sea
      // read as a cloud of rocks, the lead's 55 s picture, 2026-12-01.)
      for (const u of units) if (u.health <= 0 && !seenDead.has(u.id)) { seenDead.add(u.id); if (isWater(u.x, u.y)) continue; const at = { x: u.x, y: u.y, z: u.z }; kill(at, time); if (isRunning) nearMiss(at, time, camera); }
      // (Only the hits landed since the last frame: they grow at their end.)
      for (let k = taken; k < landed.length; k++) {
        const h = landed[k]!;
        // (On water no earth to throw, nor a torn part at the camera: the GPU blast's spray falls back instead.)
        if (h.radius < 30 || time - h.t > 2 || isWater(h.x, h.y)) continue;
        blast(h, time);
        if (h.radius >= BIG_M && isRunning) nearMiss(h, time, camera);
      }
      taken = landed.length;
      puffs.length = 0;
      cameraAt.setFromMatrixPosition(camera.matrixWorld);
      let nc = 0, nw = 0, isNearShown = false;
      for (const piece of pool) {
        if (!piece.isOn) continue;
        if (piece.near) { if (!flyNear(piece, time, camera)) { piece.isOn = false; continue; } piece.angle += piece.spin * dtS; } else fly(piece, dtS, time);
        if (!piece.isOn) continue;
        if (piece.isSmoky) smoke(piece, time);
        if (piece.near && parts) { showNear(piece, time); isNearShown = true; } else if (piece.shape === 1) place(wheels, nw++, piece, time); else place(chunks, nc++, piece, time);
      }
      if (!isNearShown) parts?.hide();
      for (const [mesh, n] of [[chunks, nc], [wheels, nw]] as const) {
        mesh.count = n;
        uploadUsed(mesh.instanceMatrix, n);
        uploadUsed(mesh.instanceColor, n);
        uploadUsed(mesh.geometry.getAttribute('aHeat') as THREE.InstancedBufferAttribute, n);
      }
    },
    dispose() { isDisposed = true; parts?.dispose(); parts = null; for (const mesh of [chunks, wheels]) { scene.remove(mesh); mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); } },
  };
}
