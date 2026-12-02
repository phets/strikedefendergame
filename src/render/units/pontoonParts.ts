/**
 * The pontoon bridge's parts as geometry (in the strike video game; pontoons.ts): a bay of a military ribbon bridge
 * (its deck with tie-down marks, kerbs, handrail posts and their rope, its hull, and on alternate bays boat-hull bows
 * and an anchor cable to the river bed), the foam the river raises along its upstream side, and the engineers'
 * matting laid where a ramp meets the road. A bay's length runs along x, its width along z (+z its upstream side),
 * its deck's top at 0.
 *
 * @module
 */

import * as THREE from 'three/webgpu';

/** A bay: its length along the line, its width, its deck's thickness, how far its deck stands above the water, the
 * gap between bays and its hull's depth, m; and its rocking (its rise, m, its roll and pitch, rad, and their period, s). */
export const BAY = { length: 6.8, width: 8, deck: 0.35, freeboard: 0.6, seam: 0.35, hull: 0.9, rise: 0.06, roll: 0.012, pitch: 0.008, period: 4.2 } as const;

/** A box of `size` at `at` (its middle), its shade (a share of the paint, per vertex), and an optional shaping of its
 * corners. */
interface Part { size: [number, number, number]; at: [number, number, number]; shade: number; shape?: (p: THREE.Vector3) => void }

/** `parts` merged into one geometry, each one's shade its vertices' colour. */
export function merged(parts: readonly Part[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], v = new THREE.Vector3();
  for (const part of parts) {
    const g = new THREE.BoxGeometry(...part.size).toNonIndexed(), gp = g.getAttribute('position');
    for (let i = 0; i < gp.count; i++) { v.fromBufferAttribute(gp, i); part.shape?.(v); gp.setXYZ(i, v.x + part.at[0], v.y + part.at[1], v.z + part.at[2]); }
    g.computeVertexNormals();
    const gn = g.getAttribute('normal');
    for (let i = 0; i < gp.count; i++) { pos.push(gp.getX(i), gp.getY(i), gp.getZ(i)); nor.push(gn.getX(i), gn.getY(i), gn.getZ(i)); col.push(part.shade, part.shade, part.shade); }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

/** A bay's geometry: its deck with two pale tie-down bands across it, its kerbs, three handrail posts a side and their
 * rope, its hull (drawn in at the keel); `isBowed`: boat-hull bows at both of its width's ends and an anchor cable from
 * its upstream kerb down into the river. */
export function bayGeometry(isBowed: boolean): THREE.BufferGeometry {
  const L = BAY.length - BAY.seam, W = BAY.width, hullY = -BAY.deck - BAY.hull / 2;
  const parts: Part[] = [
    { size: [L, BAY.deck, W], at: [0, -BAY.deck / 2, 0], shade: 1 },
    ...[-1, 1].map(s => ({ size: [0.22, 0.02, W - 0.8], at: [s * L * 0.32, 0.01, 0], shade: 2.2 }) as Part),
    ...[-1, 1].map(s => ({ size: [L, 0.3, 0.35], at: [0, 0.15, s * (W / 2 - 0.18)], shade: 1.3 }) as Part),
    ...[-1, 1].flatMap(s => [-1, 0, 1].map(k => ({ size: [0.09, 1, 0.09], at: [k * L * 0.4, 0.5, s * (W / 2 - 0.18)], shade: 1.1 }) as Part)),
    ...[-1, 1].map(s => ({ size: [L * 0.82, 0.035, 0.035], at: [0, 0.95, s * (W / 2 - 0.18)], shade: 0.6 }) as Part),
    { size: [L - 0.25, BAY.hull, W - 0.6], at: [0, hullY, 0], shade: 0.45, shape: p => { if (p.y < 0) p.z *= 0.82; } },
  ];
  if (isBowed) {
    // (Bows: the hull's ends drawn out and up, wedges below the deck, a boat's.)
    for (const s of [-1, 1]) parts.push({ size: [L - 0.4, BAY.hull, 1.1], at: [0, hullY, s * (W / 2 + 0.05)], shade: 0.42, shape: p => { if (p.y < 0) p.z -= s * 0.5; else p.z += s * 0.25; } });
    // (The anchor cable: from the upstream kerb out and down into the water, the river holding the line against it.)
    parts.push({ size: [0.06, 0.06, 7], at: [0, -1.1, W / 2 + 3.3], shade: 0.35, shape: p => { p.y -= (p.z / 7) * 2.6; } });
  }
  return merged(parts);
}

/** The foam the river raises along a bay's upstream side: a flat strip at the water, its alpha from its own noise. */
export function foamGeometry(): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(BAY.length, 1.6).rotateX(-Math.PI / 2).translate(0, -BAY.freeboard + 0.04, BAY.width / 2 + 0.55);
}

/** The engineers' matting laid at a ramp's head (its length along the line and its width, m): a grid draped on the
 * ground `heightAt` (x, y the area's frame) round (cx, cy), turned `turn`, its panels every 1.2 m a shade apart. */
export function mattingGeometry(cx: number, cy: number, turn: number, heightAt: (x: number, y: number) => number, length = 12, width = 8): THREE.BufferGeometry {
  const nx = 10, nz = 6, pos: number[] = [], col: number[] = [], idx: number[] = [], c = Math.cos(turn), s = Math.sin(turn);
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= nz; j++) {
      const a = (i / nx - 0.5) * length, b = (j / nz - 0.5) * width, x = cx + a * c - b * s, y = cy + a * s + b * c;
      pos.push(x, heightAt(x, y) + 0.08, -y);
      const panel = Math.floor((a + length / 2) / 1.2) % 2 ? 0.8 : 1;
      col.push(panel, panel, panel);
    }
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const k = i * (nz + 1) + j; idx.push(k, k + 1, k + nz + 1, k + 1, k + nz + 2, k + nz + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
