/**
 * The air-recognition panels (the lead's two cues of 2026-11-26; the proposal in the side notes,
 * strikedefendergame-cues-proposal.md): in 1985 NATO troops laid fluorescent VS-17 panels so their own pilots could tell
 * them from the enemy. Here the cerise side marks what is ours, and nothing else in the game is cerise (the enemy's pins
 * are red and amber, the held position's kit blue):
 *
 * - **an empty prepared position**: a panel pegged across its entrance, between the marker stakes, so the spot is found
 *   from 1,500 m on any ground (the fresh-earth scrape alone vanishes on ploughed fields); once a vehicle fills it the
 *   panel is gone from the ground;
 * - **our vehicles**: the panel on the deck, kept small (the hull reads as a tank first): a pink chip, where the
 *   enemy's is a red pin standing up (colour and shape both differ).
 *
 * A panel is a thing, not a rectangle: cloth sagging between its four pegs, a fold across it, a little of its own light
 * (it is fluorescent). Its size on the screen keeps a least size, as the held position's pennants (commandPost.ts),
 * growing no more beyond about 1,600 m. One instanced draw.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, step } from 'three/tsl';
import type { PreparedPose, UnitPose } from '../view';
import type { HeightFn, MetresPerPx } from '../types';

/** The panel's length and width, m (a VS-17's 1.8 × 0.6 m at the patch's 1.5 × life). */
const PANEL = { length: 2.7, width: 0.9 } as const;
/** Cerise (linear) and the share of it the cloth gives off as its own light; the pegs' colour. */
const CERISE = [0.62, 0.0, 0.14] as const, GLOW = 0.22, PEG = [0.06, 0.05, 0.04] as const;
/** The least length on the screen, px, of a panel at an empty position and on a deck; the metres a pixel covers beyond
 * which they grow no more (as commandPost.ts). */
const SPOT_PX = 44, DECK_PX = 9, FAR_M_PX = 0.95;
/** How far behind a position's middle its entrance is, m (the pad's half length, 4.6, and a step, at the 1.5 × life
 * the position is drawn at: assets/positions/prepared/README.md, preparedPositions.ts); a deck's height over a vehicle's
 * ground, per metre of its body radius, for a model without its own place for the panel. */
const ENTRANCE = 8.4, DECK_PER_BODY = 0.8;
/** A deck panel's most length over its vehicle's (the lead's ruling for the moving front, logged for the owner: "at
 * battle range the hull must read as a tank first"; a panel kept to 30 % of the hull and 20 px hid the M1 in a line of
 * fifteen, a blue-and-pink blob by the T-72s: the blue rim, lookUnits.ts, and the held ground's tint carry ours), as
 * lookUnits.ts draws a vehicle 1.75 m long per metre of body radius. */
const DECK_SHARE = 0.15, LENGTH_PER_BODY = 1.75;
/** The most panels. */
const MAX = 256;

/** The panel's cloth and pegs as one shape, lying flat (+X along it), its colours in an `aTint` attribute: the cloth sags
 * between its corners, a fold runs across it, the pegs stand at the corners. */
function panelGeometry(): THREE.BufferGeometry {
  const cloth = new THREE.PlaneGeometry(PANEL.length, PANEL.width, 12, 4).rotateX(-Math.PI / 2);
  const p = cloth.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / PANEL.length + 0.5, v = p.getZ(i) / PANEL.width + 0.5;
    // Sagging between its pegged corners, a fold rising across it a third of the way along.
    const sag = 0.06 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v), fold = 0.05 * Math.exp(-(((u - 0.35 + 0.15 * v) / 0.05) ** 2));
    p.setY(i, 0.05 + sag * 0.3 + fold - 0.04 * (1 - Math.sin(Math.PI * u)));
  }
  cloth.computeVertexNormals();
  const parts: THREE.BufferGeometry[] = [cloth];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    parts.push(new THREE.CylinderGeometry(0.03, 0.02, 0.25, 4).translate((sx * PANEL.length) / 2, 0.08, (sz * PANEL.width) / 2));
  }
  // Merged by hand (positions, normals, tints): one shape, one draw.
  const flat = parts.map(g => g.toNonIndexed()), out = new THREE.BufferGeometry();
  const count = flat.reduce((n, g) => n + g.getAttribute('position').count, 0), tints = new Float32Array(count * 3);
  for (const name of ['position', 'normal']) {
    const all = new Float32Array(count * 3);
    let at = 0;
    for (const g of flat) { const a = g.getAttribute(name).array as Float32Array; all.set(a, at); at += a.length; }
    out.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  let at = 0;
  flat.forEach((g, k) => { const n = g.getAttribute('position').count; for (let i = 0; i < n; i++) tints.set(k === 0 ? CERISE : PEG, (at + i) * 3); at += n; });
  out.setAttribute('aTint', new THREE.BufferAttribute(tints, 3));
  for (const g of [...parts, ...flat]) g.dispose();
  return out;
}

/** The panels: added to `scene`, laid each frame; `surfaceAt` the drawn ground. */
export function createRecognitionPanels(scene: THREE.Scene, surfaceAt: HeightFn) {
  const geometry = panelGeometry();
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, side: THREE.DoubleSide });
  const tint = attribute<'vec3'>('aTint', 'vec3');
  material.colorNode = tint;
  // (Fluorescent: the cloth gives off some of its own colour; the pegs nothing.)
  material.emissiveNode = tint.mul(GLOW).mul(step(0.3, tint.x));
  const mesh = new THREE.InstancedMesh(geometry, material, MAX);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.count = 0;
  scene.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  /** Lays panel `n` at (x, y, z) along `heading` (rad, clockwise from north), its least length `px` on the screen (and
   * life size), at most `most` × life size. */
  const lay = (n: number, x: number, y: number, z: number, heading: number, px: number, metresPerPx: number, most = Infinity) => {
    const k = Math.min(most, Math.max(1, (px * Math.min(metresPerPx, FAR_M_PX)) / PANEL.length));
    // (+X along the panel: turned to lie across a heading.)
    q.setFromAxisAngle(up, -heading);
    mesh.setMatrixAt(n, m.compose(p.set(x, z, -y), q, s.setScalar(k)));
  };
  return {
    /** The panels for this frame: across each empty position's entrance, on each of our vehicles' decks (`metresPerPx` the
     * metres a screen pixel covers at a point; `deckOf` where a vehicle's model has its place for the panel). */
    update(prepared: readonly PreparedPose[], units: readonly UnitPose[], metresPerPx: MetresPerPx, deckOf?: (u: UnitPose) => { x: number; y: number; z: number } | null) {
      let n = 0;
      for (const sp of prepared) {
        if (!sp.isEmpty || n >= MAX) continue;
        // Behind its middle (its entrance faces away from its heading), across the way in.
        const x = sp.x - Math.sin(sp.heading) * ENTRANCE, y = sp.y - Math.cos(sp.heading) * ENTRANCE, z = surfaceAt(x, y);
        lay(n++, x, y, z, sp.heading, SPOT_PX, metresPerPx(x, y, z));
      }
      for (const u of units) {
        if (u.side !== 'ours' || u.health <= 0 || n >= MAX) continue;
        // On its model's own flat place (the M1's turret roof, the M3's rear deck: extras.recognitionPanel), else at a
        // deck's height over the drawn ground the vehicle stands on.
        const at = deckOf?.(u), x = at?.x ?? u.x, y = at?.y ?? u.y, z = at?.z ?? surfaceAt(u.x, u.y) + DECK_PER_BODY * u.body;
        // (Its long side across the hull, as 3D MODELS gives it: the same turn as a spot's, across its way in.)
        lay(n++, x, y, z, u.heading, DECK_PX, metresPerPx(x, y, z), (DECK_SHARE * LENGTH_PER_BODY * u.body) / PANEL.length);
      }
      mesh.count = n;
      // (All of it sent: a mesh of up to MAX instances keeps its matrices in a uniform buffer, which three fills from
      // the whole array; a part sent (uploadUsed.ts's range) left them all at nothing, the panels unseen.)
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { scene.remove(mesh); geometry.dispose(); material.dispose(); mesh.dispose(); },
  };
}
