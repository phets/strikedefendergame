/**
 * DYMO labels on the unit shelf (in the strike video game; the owner's decision of 2026-12-11, "olive rail, foam,
 * DYMO"): the bays' callsigns, the money and the stars' figures pressed into black embossing tape, white raised letters,
 * a slight sheen, each strip cut to its text. A label takes the place of 3D Models' card (`tag_card`) in its frame
 * (`brass`, hidden): the same place on the rail's front, the same one draw.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** A label's canvas's width, px (its height the card's: 181 px for 3D Models' 130 × 23 mm), its letters' size and
 * their advance (the embosser's wheel steps each letter alike) and its margins at either end, of its height, how much
 * its letters are narrowed, and the least share of the card a strip is cut to. */
const TAPE = { w: 1024, size: 0.7, advance: 0.66, margin: 0.26, narrow: 0.78, least: 0.3 } as const;
/** The plain tape's colour (a star's met and failed tapes are the shelf ends' own colours). */
const BLACK = '#0e0f11';

/** The letters' face at `px` px, in order of choice (the embossers' grotesque; Arial on every Windows). */
const faceOf = (px: number): string => `bold ${Math.round(px)}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;

/** The labels pressed so far (a label's print shows on the shelf's next whole draw: shelf.ts). */
export const LABEL_PRINTS = { count: 0 };

/** A small number from `k`, the same each time (the embosser's letters not quite in line). */
const jitter = (k: number): number => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) - 0.5; };

/** Label tape `tag` (the file's tag: its `tag_card` and `brass` frame), its canvas TAPE.w × `h` px (the card's shape as
 * the tag is drawn): returns `print(text, tape, isDim)`, pressing `text` in the tape's colour `tape` (a CSS colour),
 * its letters dimmed if `isDim`, the strip cut to its length. Printing the same again does nothing. */
export function dymoLabel(tag: THREE.Object3D, h = 181): { print(text: string, tape?: string, isDim?: boolean): void } {
  const canvas = Object.assign(document.createElement('canvas'), { width: TAPE.w, height: h }), map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.anisotropy = 8;
  const material = new THREE.MeshPhysicalMaterial({ map, bumpMap: map, bumpScale: 1.6, roughness: 0.3, metalness: 0, specularIntensity: 0.18, name: 'dymo' });
  tag.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name ?? '';
    if (name === 'brass') mesh.visible = false;
    if (name === 'tag_card') { mesh.material = material; mesh.castShadow = true; }
  });
  const wide = tag.scale.x, g = canvas.getContext('2d')!;
  let printed = '';
  paint(g, '', BLACK, 1);
  map.needsUpdate = true;
  return {
    print(text, tape = BLACK, isDim = false) {
      if (printed === `${tape}${text}${isDim}`) return;
      printed = `${tape}${text}${isDim}`;
      const share = tapeShare(text.length, h), need = tapeNeed(text.length, h);
      tag.scale.x = wide * share;
      paint(g, text, tape, 1 / Math.max(share, need), isDim);
      map.needsUpdate = true; LABEL_PRINTS.count++;
    },
  };
}

/** The share of the card's length `n` letters need on a tape `h` px high (its canvas TAPE.w wide): more than 1 when
 * they must be squeezed. */
const tapeNeed = (n: number, h: number): number => (n * TAPE.size * TAPE.advance * h + 2 * TAPE.margin * h) / TAPE.w;
/** The share of the card's length a strip of `n` letters is cut to (tape `h` px high): their need, never under the
 * least, never over the card. */
export const tapeShare = (n: number, h: number): number => Math.min(1, Math.max(TAPE.least, tapeNeed(n, h)));

/** The tape `tape` with `text` pressed in it, its letters drawn `sx` times as wide as the card's own px (the canvas
 * spans the strip, the card shortened: its inverse share; squeezed further when the text is longer than the card); its
 * letters grey and flat when `isDim` (a lost unit's label). */
function paint(g: CanvasRenderingContext2D, text: string, tape: string, sx: number, isDim = false): void {
  const w = g.canvas.width, h = g.canvas.height, size = TAPE.size * h;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = tape; g.fillRect(0, 0, w, h);
  // (The sheen: a light band along the tape's upper half, the crimped edges catching the light.)
  const sheen = g.createLinearGradient(0, 0, 0, h);
  sheen.addColorStop(0, 'rgba(255,255,255,0.1)'); sheen.addColorStop(0.12, 'rgba(255,255,255,0.02)'); sheen.addColorStop(0.3, 'rgba(255,255,255,0.05)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.01)'); sheen.addColorStop(0.88, 'rgba(0,0,0,0.1)'); sheen.addColorStop(1, 'rgba(255,255,255,0.08)');
  g.fillStyle = sheen; g.fillRect(0, 0, w, h);
  if (!text) return;
  const chars = [...text.toUpperCase()], step = size * TAPE.advance, run = chars.length * step, px = h / 181;
  const x0 = (w - run * sx) / 2;
  g.font = faceOf(size); g.textAlign = 'center'; g.textBaseline = 'middle';
  chars.forEach((c, k) => {
    const x = x0 + (k + 0.5) * step * sx, y = h / 2 + 4 * px + jitter(k) * 5 * px;
    g.setTransform(sx * TAPE.narrow, 0, 0, 1, x, y);
    // (Raised: its shadow below and right, the stretched plastic whitened, a lit upper edge.)
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillText(c, 3 * px, 5 * px);
    const v = Math.round((isDim ? 92 : 222) + jitter(k + 9) * (isDim ? 10 : 24));
    if (!isDim) { g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillText(c, -1 * px, -2 * px); }
    g.fillStyle = `rgb(${v},${v + 1},${v - 3})`; g.fillText(c, 0, 0);
  });
  g.setTransform(1, 0, 0, 1, 0, 0);
}
