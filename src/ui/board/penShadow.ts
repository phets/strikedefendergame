/**
 * The felt-tip pen's shadow on the projector's glass, as the wall's screen shows it (in the strike video game; the
 * owner's pick of 2026-12-15, "H, ticked down sheet": src/ui/table/loadingSheet.ts PEN_SHADOW, the art director's
 * b.py pen_shadow). No hand drawn: only the pen's shadow, its nib sharp where it touches the glass, its cone and barrel
 * standing higher off it and so more out of focus and paler along its length. One TSL expression for the board's face
 * (whiteboard.ts): a few dozen operations a pixel, no texture, nothing painted.
 *
 * @module
 */
import { abs, clamp, exp, float, mix, sign, sqrt, vec3 } from 'three/tsl';
import type * as THREE from 'three/webgpu';
import { uOfMm, vOfMm } from './boardLayout';
import { PEN_SHADOW } from '../table/loadingSheet';

type F = THREE.Node<'float'>;

/** The error function, near enough (Winitzki's: within 0.0004): a blurred edge's coverage. */
const erf = (x: F): F => { const x2 = x.mul(x); return sign(x).mul(sqrt(float(1).sub(exp(x2.negate().mul(x2.mul(0.147).add(4 / Math.PI)).div(x2.mul(0.147).add(1)))))); };

/** The pen's half width, mm, `t` mm along it from the nib (PEN_SHADOW.profile, a sum of ramps). */
function halfWidthAt(t: F): F {
  const P = PEN_SHADOW.profile;
  let hw: F = float(P[0]![1]);
  for (let k = 1; k < P.length; k++) hw = hw.add(clamp(t.sub(P[k - 1]![0]).div(P[k]![0] - P[k - 1]![0]), 0, 1).mul(P[k]![1] - P[k - 1]![1]));
  return hw;
}

/** The light let through at picture point `tu` (the slide's u v, the sheet resting square on the glass) by the pen
 * `pen` (its nib x, y mm on the sheet; there, 0 or 1; lifted, 0 to 1): 1 off the pen's shadow, toward its ink under it. */
export function penShadeOf(tu: THREE.Node<'vec2'>, pen: THREE.Node<'vec4'>): THREE.Node<'vec3'> {
  const S = PEN_SHADOW, mmU = uOfMm(1) - uOfMm(0), mmV = vOfMm(1) - vOfMm(0);
  const x = tu.x.sub(uOfMm(0)).div(mmU), y = tu.y.sub(vOfMm(0)).div(mmV), dx = x.sub(pen.x), dy = y.sub(pen.y);
  const ux = Math.cos(S.angle), uy = Math.sin(S.angle);
  // (Along the barrel from the nib, and across it.)
  const t = dx.mul(ux).add(dy.mul(uy)), d = abs(dx.mul(-uy).add(dy.mul(ux))), tc = clamp(t, 0, S.lengthMm);
  const sigma = float(S.blur[0]).add(tc.mul(S.blur[1])).add(tc.mul(tc).mul(S.blur[2])).add(pen.w.mul(S.hoverBlur)), k = sigma.mul(Math.SQRT2);
  const hw = halfWidthAt(tc);
  const across = erf(hw.sub(d).div(k)).add(erf(hw.add(d).div(k))).mul(0.5);
  const along = erf(t.div(k)).add(1).mul(0.5).mul(float(1).sub(erf(t.sub(S.lengthMm).div(k))).mul(0.5));
  const density = float(S.density[0]).sub(tc.div(S.lengthMm).pow(0.7).mul(S.density[1]));
  // (Its darkest held back softly (a / (1 + a / knee)): laid `gain` deeper, the cone came out black where the mock-up's
  // is a deep grey; the far barrel, faint, is nearly untouched.)
  const raw = clamp(across.mul(along).mul(density).mul(pen.z), 0, 1), a = raw.div(raw.div(S.knee).add(1));
  return mix(vec3(1, 1, 1), vec3(...S.through), a).pow(S.gain);
}
