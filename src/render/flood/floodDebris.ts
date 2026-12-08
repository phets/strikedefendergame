/**
 * What the flood carries (in the strike video game; the owner's word of 2026-12-08: "debris riding it"): logs, trunks,
 * beams and planks torn up where the front passes, riding the water down the valley, bobbing and turning, gone where it
 * runs shallow. Each piece's path is worked out once from the flood's grid (where it is torn up, at the front's time
 * there, then carried along the water's run), so a time draws the same picture however it is reached; its height is the
 * water's surface under it at that time.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { type FloodGrid, runAt, surfaceAt } from './floodGrid';

/** The pieces: how many, how long each rides, s, the step its path is worked out in, s, and the share of the water's
 * speed it rides at. */
const DEBRIS = { count: 110, rideS: 90, stepS: 0.5, carried: 0.75 } as const;
/** The kinds: length, width and height, m, and wood's colour (sRGB). */
const KINDS = [
  { size: [9, 0.8, 0.8], colour: 0x4a3826 }, { size: [6, 0.5, 0.5], colour: 0x5e4630 }, { size: [4, 0.35, 0.35], colour: 0x7a5c3c },
  { size: [3, 1.1, 0.15], colour: 0x8a7458 }, { size: [2.2, 1.6, 0.4], colour: 0x6b6258 },
] as const;

/** A piece: when and where it is torn up (s after the breach), its kind, its spin, and its path (east, north every
 * DEBRIS.stepS s). */
interface Piece { from: number; kind: number; spin: number; path: Float32Array }

/** The pieces of grid `g`: torn up at the deep cells (over 1.5 m) the front reaches, spread over its arrival, each
 * carried along the run until it leaves the water's cells. */
function debrisOf(g: FloodGrid): Piece[] {
  const deep = g.byArrival.filter(([r, c]) => { const v = (r - g.row0 + 1) * g.across + (c - g.col0 + 1); return g.cells[0]![v * 4 + 2]! > 1.5; });
  const out: Piece[] = [], steps = Math.ceil(DEBRIS.rideS / DEBRIS.stepS);
  for (let k = 0; k < DEBRIS.count && deep.length; k++) {
    const [r, c, a] = deep[Math.floor(((k * 0.618034) % 1) * deep.length)]!, path = new Float32Array((steps + 1) * 2);
    let x = g.x0 + (c - g.col0 + 0.5) * g.cell + ((k * 7) % 5) - 2, y = g.y0 + (r - g.row0 + 0.5) * g.cell + ((k * 3) % 5) - 2;
    for (let n = 0; n <= steps; n++) {
      path[n * 2] = x; path[n * 2 + 1] = y;
      const [e, no] = runAt(g, x, y);
      x += e * DEBRIS.carried * DEBRIS.stepS; y += no * DEBRIS.carried * DEBRIS.stepS;
    }
    out.push({ from: a, kind: 0, spin: ((k * 0.37) % 1) - 0.5, path });
  }
  // (Each its slot's kind once sorted by when it is torn up: the slots' colours are set by their index.)
  return out.sort((p, q) => p.from - q.from).map((piece, k) => ({ ...piece, kind: k % KINDS.length }));
}

/** The debris over `scene`: one instanced mesh, every piece placed each frame from its path. */
export function createFloodDebris(scene: THREE.Scene) {
  const geometry = new THREE.BoxGeometry(1, 1, 1), material = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  const mesh = new THREE.InstancedMesh(geometry, material, DEBRIS.count);
  mesh.name = 'flood debris';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const colour = new THREE.Color(), hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  // (Each slot a piece of the kind its index gives, so every slot's colour is set once.)
  for (let k = 0; k < DEBRIS.count; k++) mesh.setColorAt(k, colour.setHex(KINDS[k % KINDS.length]!.colour).multiplyScalar(0.8 + ((k * 0.31) % 0.4)));
  mesh.count = 0;
  scene.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  let pieces: Piece[] = [], piecesFor: FloodGrid | null = null;
  return {
    mesh,
    /** The pieces riding grid `g`'s water `since` s after the breach (none before it, or with no grid). */
    update(g: FloodGrid | null, since: number): void {
      if (g !== piecesFor) { piecesFor = g; pieces = g ? debrisOf(g) : []; }
      let n = 0;
      for (const [slot, piece] of pieces.entries()) {
        const t = since - piece.from;
        if (!g || t < 0) break;
        n = slot + 1;
        mesh.setMatrixAt(slot, hidden);
        if (t > DEBRIS.rideS) continue;
        const f = t / DEBRIS.stepS, k = Math.floor(f), u = f - k, at = piece.path;
        const x = at[k * 2]! + (at[k * 2 + 2]! - at[k * 2]!) * u, y = at[k * 2 + 1]! + (at[k * 2 + 3]! - at[k * 2 + 1]!) * u;
        const water = surfaceAt(g, x, y, since);
        if (!water || water.depth < 0.4) continue;
        n = slot + 1;
        const kind = KINDS[piece.kind]!, heading = Math.atan2(at[k * 2 + 2]! - at[k * 2]!, at[k * 2 + 3]! - at[k * 2 + 1]!);
        // (Riding the surface, bobbing, its long axis turning slowly away from the run.)
        p.set(x, water.z + kind.size[2] * 0.2 + Math.sin(since * 2.1 + piece.spin * 9) * 0.25, -y);
        e.set(Math.sin(since * 1.7 + piece.spin * 5) * 0.15, -heading + Math.PI / 2 + piece.spin * t * 0.6, Math.sin(since * 1.3 + piece.spin * 7) * 0.2);
        q.setFromEuler(e);
        s.set(kind.size[0], kind.size[2], kind.size[1]);
        mesh.setMatrixAt(slot, m.compose(p, q, s));
      }
      mesh.count = n;
      if (n) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose(): void { scene.remove(mesh); geometry.dispose(); material.dispose(); mesh.dispose(); },
  };
}
