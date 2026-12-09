/**
 * The endless table's materials (a video game's chapter screen): the wood of its top, one seamless slab read by the
 * world's own place with nothing seen to repeat.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, mix, positionWorld, sin, texture, vec2 } from 'three/tsl';
import { paint } from './tableArt';

/** The table top's wood: how far the grain picture reaches along the table (x) and across it (z), m; its tone's
 * range, darkest to lightest; the varnish's roughness. */
const SLAB = { lengthM: 2.4, grainM: 0.9, tone: [0.86, 1.02], rough: 0.62 } as const;

/** One line of the grain's figure: dark or pale by `k`. */
const figureInk = (k: number) => (k % 3 ? 'rgba(35,14,4,.20)' : 'rgba(185,120,70,.12)');

/** The wood's grain picture: long figure running along x, SLAB.lengthM wide and SLAB.grainM high,
 * tiling both ways without a seam. */
function grainPicture(): THREE.Texture {
  const t = paint(1024, 384, p => {
    p.fill('#6b3f22');
    // (Broad bands of colour, then long, slightly wavering lines of figure over them.)
    // (A band crossing the picture's bottom edge drawn again at its top: the picture tiles across with no seam.)
    for (let k = 0; k < 26; k++) {
      const y = (k * 151.7) % 384, h = 6 + (k % 5) * 5;
      p.g.fillStyle = k % 2 ? 'rgba(40,18,6,.10)' : 'rgba(170,100,55,.08)';
      p.g.fillRect(0, y, 1024, h);
      if (y + h > 384) p.g.fillRect(0, y - 384, 1024, h);
    }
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

/** The endless table top's wood: one seamless slab (no boards, no joints: the owner, 2026-12-09), its grain read by
 * the world's place (x along the table, z across); a slow, long drift in the reading and the tone keeps the picture
 * from being seen to repeat. */
export function tableWood(): THREE.MeshStandardNodeMaterial {
  const grain = grainPicture(), at = positionWorld.xz;
  // (The grain's rows wander slowly across the table and its figure slides along it, both by long sines: no edge, no
  // repeat the eye can catch over the lamp's pool.)
  const wander = sin(at.x.mul(0.37)).mul(0.11).add(sin(at.y.mul(0.23).add(1.7)).mul(0.07));
  const along = at.x.div(SLAB.lengthM).add(sin(at.y.mul(1.9)).mul(0.6)), across = at.y.div(SLAB.grainM).add(wander);
  const read = texture(grain, vec2(along, across)).rgb;
  const tone = mix(float(SLAB.tone[0]), float(SLAB.tone[1]), sin(at.x.mul(0.21).add(at.y.mul(0.43))).mul(0.5).add(0.5));
  const material = new THREE.MeshStandardNodeMaterial({ roughness: SLAB.rough, metalness: 0 });
  material.colorNode = read.mul(tone);
  return material;
}
