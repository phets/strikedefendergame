/**
 * The endless table's materials (a video game's chapter screen): the wood of its top, planks laid by the world's own
 * place with nothing seen to repeat, and the plaster and dust sheet's colours.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, floor, fract, mix, positionWorld, sin, smoothstep, texture, vec2 } from 'three/tsl';
import { paint } from './tableArt';

/** The plaster under a locked table's sheet (sRGB), and the dust sheet's cloth. */
export const PLASTER = 0xc6c0b2, CLOTH = 0x6c6553;

/** The table top's planks: a plank's width across the table (z) and how long one board runs before its butt joint
 * (x); the grain picture's reach across (z); the joints' width; the planks' tone from the darkest to the lightest; the
 * varnish's roughness. All m but the shares. */
const PLANKS = { wM: 0.21, lengthM: 2.4, grainM: 0.9, jointM: 0.0025, tone: [0.78, 1.08], rough: 0.5 } as const;

/** One line of the grain's figure: dark or pale by `k`. */
const figureInk = (k: number) => (k % 3 ? 'rgba(35,14,4,.20)' : 'rgba(185,120,70,.12)');

/** The wood's grain picture: long figure running along x, a board's length wide and PLANKS.grainM high. */
function grainPicture(): THREE.Texture {
  const t = paint(1024, 384, p => {
    p.fill('#6b3f22');
    // (Broad bands of colour, then long, slightly wavering lines of figure over them.)
    for (let k = 0; k < 26; k++) { p.g.fillStyle = k % 2 ? 'rgba(40,18,6,.10)' : 'rgba(170,100,55,.08)'; p.g.fillRect(0, (k * 151.7) % 384, 1024, 6 + (k % 5) * 5); }
    for (let k = 0; k < 900; k++) {
      const y = (k * 97.31) % 384, x = (k * 211) % 1024, l = 120 + ((k * 53) % 700), dy = ((k % 7) - 3) * 0.8;
      p.line(x, y, x + l, y + dy, figureInk(k), 1 + (k % 3));
      // (Wrapped round the picture's ends, so a board's length reads on without a seam.)
      if (x + l > 1024) p.line(x - 1024, y, x + l - 1024, y + dy, figureInk(k), 1 + (k % 3));
    }
  }).texture;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A plank's hash (0 to 1) from its row `row`, seeded by `seed`. */
const hashOf = (row: THREE.Node<'float'>, seed: number) => fract(sin(row.mul(seed)).mul(43758.5453));

/** The endless table top's wood: planks along x, each its own reading of the grain and its own tone, their seams and
 * butt joints dark lines, laid by the world's place (x along the table, z across), so no tile is seen to repeat. */
export function tableWood(): THREE.MeshStandardNodeMaterial {
  const grain = grainPicture(), at = positionWorld.xz, row = floor(at.y.div(PLANKS.wM));
  const shift = hashOf(row, 12.9898), band = hashOf(row, 78.233), tone = hashOf(row, 39.425);
  const along = at.x.div(PLANKS.lengthM).add(shift.mul(7)), across = fract(at.y.div(PLANKS.wM));
  const read = texture(grain, vec2(along, across.mul(PLANKS.wM / PLANKS.grainM).add(band))).rgb;
  // (A dark line where two planks meet, and across each board where the next butts on.)
  const seam = float(PLANKS.jointM / PLANKS.wM), joint = float(PLANKS.jointM / PLANKS.lengthM), end = fract(along);
  const lines = smoothstep(0, seam, across).mul(smoothstep(0, seam, across.oneMinus())).mul(smoothstep(0, joint, end)).mul(smoothstep(0, joint, end.oneMinus()));
  const material = new THREE.MeshStandardNodeMaterial({ roughness: PLANKS.rough, metalness: 0 });
  material.colorNode = read.mul(mix(float(PLANKS.tone[0]), float(PLANKS.tone[1]), tone)).mul(mix(float(0.35), float(1), lines));
  return material;
}
