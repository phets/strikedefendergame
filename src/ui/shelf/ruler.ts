/**
 * The unit tray as a white folding ruler (in the strike video game; the owner's pick of 2026-12-14, round 7: "Models on
 * the ruler, make the ruler white and opaque", "more thickness, like a 2mm thick plastic ruler", a hinge along its top,
 * "it should unfold from the bottom"): two leaves of white plastic lying shut on the table, the hinge a thin moulded
 * barrel along the far edge. The top leaf is the ruler: six slots printed on it (a pad each, its key number at its
 * corner, the unit's call sign under it, a straight black underline under the picked one), the units' desk models
 * standing on their pads, the mission's pennants standing in its right end, the tally counter lying at its end. The
 * bottom leaf is the purchase: pressing an empty slot slides it out from under the ruler toward the battle, the kinds
 * for sale standing on it in grey primer over their prices on DYMO tape (black where the money covers them, red where
 * it does not), and lifts it level with the ruler, its near edge seated in the hinge; it slides back under when closed.
 *
 * No sentence anywhere (docs/HOUSE-RULES.md 0b): the call signs, the key numbers, the prices and the counter's drums
 * are the only print. The two faces only: Leroy Lettering (the ruler's print) and DYMO tape.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { BED } from './foamBed';
import { CUT } from './cutOut';
import { SHELF, SHELF_W, standX } from './shelfMeasures';
import { HANDS } from '../board/boardLayout';
import { canvasOf } from '../table/slideArt';
import { LABEL_PRINTS } from './dymo';

/** The ruler's measures, m, in the shelf's frame (x along it, y up, z toward the player): its leaves' thickness (2 mm
 * plastic at the ruler's scale, a little over 1 % of its depth) and the air between them; its far and near edges; its
 * left end (room past the first slot) and its right end (past the pennants); the gap the open leaf leaves at the
 * hinge; where a slot's call sign is printed and its height. */
export const RULER = {
  t: 0.018, gap: 0.002, far: -0.15, near: 0.265, left: -SHELF_W / 2 + SHELF.money - 0.04, right: SHELF_W / 2 + 0.01, sep: 0.03,
  label: { z: CUT.z + CUT.halfD + 0.072, h: 0.09 },
} as const;
/** The ruler's depth across, m. */
export const RULER_D = RULER.near - RULER.far;
/** The table's level under the ruler (its bottom leaf's underside), m. */
const TABLE_Y = BED.top - 2 * RULER.t - RULER.gap;

/** The ruler's print: its canvas's pixels a metre, the ink, the ruler's white. */
const PRINT = { ppm: 1100, ink: '#121214', white: '#f7f6f2', edge: '#d7d5cf' } as const;
/** The lettered face's CSS family. */
const LETTERED = HANDS.lettered.family;

/** The leaves' plastic (sides and underside: the faces carry their own print). */
const plastic = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: 0xd9d7d0, roughness: 0.55, metalness: 0, name: 'ruler plastic' });

/** A canvas texture of `c` for the ruler's print. */
function printOf(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** A flat face `w` × `d` m lying face up at `y`, its middle at (x, z), showing `map` (its top toward −z, the far edge). */
function faceOf(w: number, d: number, map: THREE.Texture, x: number, y: number, z: number, name: string): THREE.Mesh {
  // (A little of its own white back in it: under the room's warm lamp and the card's filmic curve the white went grey and
  // the ink with it; the ink, black in the map, takes none.)
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.22, roughness: 0.5, metalness: 0, name }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; m.name = name;
  return m;
}

/** The ruler's own print (static): white, its scale along the far edge, a tick a centimetre of the ruler's own. */
function rulerPrint(w: number, d: number): HTMLCanvasElement {
  const W = Math.round(w * PRINT.ppm), H = Math.round(d * PRINT.ppm), c = canvasOf(W, H), g = c.getContext('2d')!;
  g.fillStyle = PRINT.white; g.fillRect(0, 0, W, H);
  g.strokeStyle = PRINT.ink;
  const step = 0.02 * PRINT.ppm;
  for (let k = 0, x = 0.04 * PRINT.ppm; x < W - 0.03 * PRINT.ppm; k++, x += step) { g.lineWidth = k % 10 ? 4 : 7; g.beginPath(); g.moveTo(x, 5); g.lineTo(x, 5 + (k % 10 ? (k % 5 ? 16 : 26) : 40)); g.stroke(); }
  return c;
}

/** One slot's print on the ruler: its pad, its key number, the unit's call sign and the pick's underline, as `look`. */
interface SlotLook { callsign: string; key: number; isUnit: boolean; isOpen: boolean; isPicked: boolean; isLost: boolean }
/** A slot's print, painted again only when its look changes (the shelf drawn again then: LABEL_PRINTS). */
interface SlotFace { mesh: THREE.Mesh; show(look: SlotLook): void }

/** The slot's print's size, m (a pitch wide, the pad and its label deep). */
const SLOT = { w: SHELF.pitch, d: RULER.label.z + RULER.label.h / 2 + 0.012 - (CUT.z - CUT.halfD - 0.012) } as const;

/** Slot `k`'s print lying on the ruler's top at `y`. */
function slotFace(k: number, y: number): SlotFace {
  const W = Math.round(SLOT.w * PRINT.ppm), H = Math.round(SLOT.d * PRINT.ppm), c = canvasOf(W, H), g = c.getContext('2d')!, map = printOf(c);
  const z0 = CUT.z - CUT.halfD - 0.012, mesh = faceOf(SLOT.w, SLOT.d, map, standX(k), y + 0.0004, z0 + SLOT.d / 2, 'ruler slot');
  const px = (m: number) => m * PRINT.ppm, pad = { x: px(SLOT.w / 2 - CUT.halfW), y: px(0.012), w: px(2 * CUT.halfW), h: px(2 * CUT.halfD), r: px(CUT.r) };
  let shown = '';
  return {
    mesh,
    show(l) {
      const key = `${l.callsign}|${l.key}|${+l.isUnit}${+l.isOpen}${+l.isPicked}${+l.isLost}`;
      if (key === shown) return;
      shown = key;
      g.fillStyle = PRINT.white; g.fillRect(0, 0, W, H);
      // The pad: a ruled outline where a unit stands, dashed where the slot is empty, a closed slot blanked in grey.
      g.save(); g.lineWidth = 8; g.strokeStyle = PRINT.ink;
      if (!l.isOpen) { g.fillStyle = '#cfcdc6'; g.beginPath(); g.roundRect(pad.x, pad.y, pad.w, pad.h, pad.r); g.fill(); g.globalAlpha = 0.45; }
      if (l.isOpen && !l.isUnit) g.setLineDash([26, 18]);
      g.beginPath(); g.roundRect(pad.x, pad.y, pad.w, pad.h, pad.r); g.stroke(); g.restore();
      // The key number, small at the pad's far left corner (the digit that picks it).
      // (The print's strokes thickened by a stroke of their own: the lettering's hairline went grey at the ruler's
      // scale on the screen.)
      g.fillStyle = g.strokeStyle = PRINT.ink; g.lineWidth = px(0.004); g.lineJoin = 'round';
      g.font = `${px(0.056)}px ${LETTERED}`; g.textBaseline = 'top'; g.textAlign = 'left';
      g.fillText(String(l.key), pad.x + px(0.014), pad.y + px(0.012)); g.strokeText(String(l.key), pad.x + px(0.014), pad.y + px(0.012));
      if (l.isUnit && l.callsign) {
        // The call sign under the pad; dimmed when lost (the cloth tape across the pad says it).
        const cy = px(RULER.label.z - z0);
        g.globalAlpha = l.isLost ? 0.4 : 1; g.font = `${px(0.062)}px ${LETTERED}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(l.callsign, W / 2, cy); g.lineWidth = px(0.0045); g.strokeText(l.callsign, W / 2, cy);
        const tw = g.measureText(l.callsign).width;
        g.globalAlpha = 1;
        // The pick: one straight black felt-tip underline under it.
        if (l.isPicked && !l.isLost) { g.strokeStyle = PRINT.ink; g.lineWidth = px(0.012); g.lineCap = 'round'; g.beginPath(); g.moveTo(W / 2 - tw / 2 - 6, cy + px(0.038)); g.lineTo(W / 2 + tw / 2 + 6, cy + px(0.038)); g.stroke(); }
      }
      map.needsUpdate = true; LABEL_PRINTS.count++;
    },
  };
}

/** The purchase leaf: its group (its origin at its near edge, its top face at its origin's level; it runs −z from
 * there), the place a bay's model stands on it, its print of the bays, and how it stands for an open share. */
export interface Leaf { group: THREE.Group; bayX(k: number): number; bayZ: number; paint(prices: readonly { price: number; isShort: boolean; isGone: boolean }[]): void; pose(open: number): void; isOut(z: number): boolean }

/** The purchase leaf's open share `open` (0 shut under the ruler, 1 out level beyond it): its near edge's z and its top
 * face's height, m. It slides out from under the ruler toward the far side (it never passes through the ruler or the
 * table), then rises level with the ruler as its near edge seats in the hinge. */
export function leafPose(open: number): { z: number; y: number } {
  const e = Math.min(1, Math.max(0, open)), slide = Math.min(1, e / 0.82), rise = Math.max(0, (e - 0.82) / 0.18);
  const ease = (x: number) => x * x * (3 - 2 * x);
  return { z: RULER.near + (RULER.far - RULER.sep - RULER.near) * ease(slide), y: BED.top - RULER.t - RULER.gap + (RULER.t + RULER.gap) * ease(rise) };
}

/** The ruler in `scene`: its two leaves, its hinge, the slots' prints (one a stand), the purchase leaf. */
export function rulerIn(scene: THREE.Scene): { slots: SlotFace[]; leaf: Leaf } {
  const w = RULER.right - RULER.left, cx = (RULER.left + RULER.right) / 2, cz = (RULER.far + RULER.near) / 2, body = plastic();
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, RULER.t, RULER_D), body);
  top.position.set(cx, BED.top - RULER.t / 2, cz); top.castShadow = top.receiveShadow = true; top.name = 'ruler';
  scene.add(top, faceOf(w, RULER_D, printOf(rulerPrint(w, RULER_D)), cx, BED.top + 0.0002, cz, 'ruler print'));
  // The hinge: a thin moulded barrel along the far edge, the plastic's own, a hair darker.
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(RULER.t * 0.42, RULER.t * 0.42, w - 0.03, 20), new THREE.MeshStandardMaterial({ color: 0xd9d7d0, roughness: 0.4, metalness: 0.05, name: 'ruler hinge' }));
  hinge.rotation.z = Math.PI / 2; hinge.position.set(cx, BED.top - RULER.t * 0.75, RULER.far - RULER.sep / 2); hinge.castShadow = true;
  scene.add(hinge);
  // What catches the ruler's shadow on the table (the picture's alpha: laid over the battle, it darkens the map there).
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.6, RULER_D * 3.2), new THREE.ShadowMaterial({ opacity: 0.32 }));
  catcher.rotation.x = -Math.PI / 2; catcher.position.set(cx, TABLE_Y - 0.0005, cz - RULER_D * 0.6); catcher.receiveShadow = true; catcher.name = 'table shadow';
  scene.add(catcher);
  const slots = Array.from({ length: SHELF.stands }, (_, k) => { const f = slotFace(k, BED.top); scene.add(f.mesh); return f; });
  return { slots, leaf: leafIn(scene, w, cx, body) };
}

/** The purchase leaf in `scene`, `w` m long with its middle at `cx`, its body in `body`. */
function leafIn(scene: THREE.Scene, w: number, cx: number, body: THREE.Material): Leaf {
  const group = new THREE.Group(); group.name = 'purchase leaf';
  const slab = new THREE.Mesh(new THREE.BoxGeometry(w, RULER.t, RULER_D), body);
  slab.position.set(cx, -RULER.t / 2, -RULER_D / 2); slab.castShadow = slab.receiveShadow = true;
  const W = Math.round(w * PRINT.ppm), H = Math.round(RULER_D * PRINT.ppm), c = canvasOf(W, H), g = c.getContext('2d')!, map = printOf(c);
  group.add(slab, faceOf(w, RULER_D, map, cx, 0.0002, -RULER_D / 2, 'purchase print'));
  scene.add(group);
  const bayX = (k: number) => RULER.left + 0.04 + SHELF.pitch / 2 + k * SHELF.pitch, bayZ = -RULER_D * 0.58;
  const px = (m: number) => m * PRINT.ppm;
  let shown = '';
  return {
    group, bayX, bayZ,
    paint(prices) {
      const key = prices.map(p => `${p.price}${+p.isShort}${+p.isGone}`).join();
      if (key === shown) return;
      shown = key;
      g.fillStyle = PRINT.white; g.fillRect(0, 0, W, H);
      prices.forEach((p, k) => {
        // (The leaf's canvas runs from its far edge (top) to its near edge, the hinge's, at its foot: nearest the player.)
        const x = px(bayX(k) - RULER.left), y = px(RULER_D + bayZ);
        g.save(); g.lineWidth = 8; g.strokeStyle = PRINT.ink; if (p.isGone) g.setLineDash([26, 18]);
        g.beginPath(); g.roundRect(x - px(CUT.halfW), y - px(CUT.halfD), px(2 * CUT.halfW), px(2 * CUT.halfD), px(CUT.r)); g.stroke(); g.restore();
        dymoPrice(g, String(p.price), p.isShort, x, px(RULER_D - 0.06), px(0.08));
      });
      map.needsUpdate = true; LABEL_PRINTS.count++;
    },
    pose(open) { const p = leafPose(open); group.position.set(0, p.y, p.z); group.visible = open > 0; },
    isOut: z => group.position.z + z < RULER.far - 0.01,
  };
}

/** A price pressed in DYMO tape at (x, y), `h` px high: black tape, or red where the money is short. */
function dymoPrice(g: CanvasRenderingContext2D, text: string, isShort: boolean, x: number, y: number, h: number): void {
  const size = h * 0.74, step = size * 0.6, w = text.length * step + h * 0.6;
  g.save(); g.translate(x, y);
  g.fillStyle = isShort ? '#b3121a' : '#0e0f11'; g.fillRect(-w / 2, -h / 2, w, h);
  g.font = `bold ${size}px "Arial Narrow", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...text].forEach((ch, k) => { const cx = -w / 2 + h * 0.3 + (k + 0.5) * step; g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillText(ch, cx + 2, 3); g.fillStyle = '#ecebe6'; g.fillText(ch, cx, 0); });
  g.restore();
}

/** The chrome hand tally counter lying on the table at the ruler's right end, its drums the money: `show(money)` turns
 * them (painted again only when the sum changes). */
export function tallyIn(scene: THREE.Scene): { show(money: number, now: number): boolean } {
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe4e6e8, metalness: 1, roughness: 0.16, name: 'tally chrome' });
  const g = new THREE.Group(), d = 0.15, r = d / 2;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.03, d * 0.38, 40), chrome); body.position.y = d * 0.19;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.94, r * 0.07, 10, 40), chrome); rim.rotation.x = Math.PI / 2; rim.position.y = d * 0.38;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.14, r * 0.14, r * 0.5, 14), chrome); stem.rotation.x = Math.PI / 2; stem.position.set(0, d * 0.22, -r * 1.2);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.3, r * 0.2, 20), chrome); cap.rotation.x = Math.PI / 2; cap.position.set(0, d * 0.22, -r * 1.5);
  const c = canvasOf(512, 512), dg = c.getContext('2d')!, map = printOf(c);
  const face = new THREE.Mesh(new THREE.CircleGeometry(r * 0.9, 40), new THREE.MeshStandardMaterial({ map, roughness: 0.7, name: 'tally face' }));
  face.rotation.x = -Math.PI / 2; face.position.y = d * 0.385;
  g.add(body, rim, stem, cap, face);
  g.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
  g.position.set(RULER.right + 0.13, TABLE_Y, (RULER.far + RULER.near) / 2 + 0.02); g.rotation.x = 0.22;
  scene.add(g);
  let shown = -1;
  return {
    show(money) {
      const n = Math.max(0, Math.min(9999, Math.floor(money)));
      if (n === shown) return false;
      shown = n;
      dg.fillStyle = '#18191a'; dg.fillRect(0, 0, 512, 512);
      const txt = String(n).padStart(4, '0');
      for (let q = 0; q < 4; q++) {
        const x = 70 + q * 96, gr = dg.createLinearGradient(0, 180, 0, 332);
        gr.addColorStop(0, '#050505'); gr.addColorStop(0.5, '#2c2c2c'); gr.addColorStop(1, '#050505');
        dg.fillStyle = gr; dg.fillRect(x, 180, 84, 152);
        dg.fillStyle = '#f2f1ec'; dg.font = 'bold 120px "Helvetica Neue", Arial, sans-serif'; dg.textAlign = 'center'; dg.textBaseline = 'middle';
        dg.fillText(txt[q]!, x + 42, 262);
      }
      dg.strokeStyle = '#8d9093'; dg.lineWidth = 10; dg.strokeRect(62, 172, 396, 168);
      map.needsUpdate = true; LABEL_PRINTS.count++;
      return false;
    },
  };
}
