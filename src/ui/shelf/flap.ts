/**
 * The acetate flap over a slot's pad (in the strike video game; the owner's pick of 2026-12-12, take C: "grease pencil
 * on an acetate flap"; on the white ruler since 2026-12-14, its pips and seconds in black felt-tip): a sheet of clear
 * film over the pad, with a tab of the same film running on toward the call sign. Each charge (an upgraded unit's;
 * base units have one) is a pip on the tab (filled: ready, a ring: spent, the next filling from the left through the 1 s
 * charge gap); while the cooldown runs the flap is hatched over in black grease pencil, wiped away from the left as it
 * runs, the seconds left written in black on a patch wiped clear. When the cooldown ends the last hatching is wiped off
 * in a smear and every pip fills at once (cutOut.ts FLAP_END).
 *
 * The tab lies outside the cut-out, where no unit's model ever lies (the lead's note on round 2: the pips must never
 * haze a model's nose). The flap draws its depth as if it lay FLAP.lift higher: a model lying in the cut-out (its tail
 * fin or rotor standing above the foam) is under the film, one held up or flying in over it is in front of it.
 *
 * The bays' flaps are one canvas (a column a bay) and one material, a bay's column painted again only when a pip, the
 * wipe's step or the second changes (cutOut.ts flapKey); one mesh and one draw a bay. Black and white grease pencil only: ink only darkens, the white is wax, lit as
 * the room lights it, never light of its own.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, modelViewMatrix, positionLocal, texture, uv, vec3, vec4 } from 'three/tsl';
import { CUT, type FlapLook, flapSteps } from './cutOut';
import { BED } from './foamBed';
import { canvasOf, seeded } from '../table/slideArt';

/** The flap's measures, in the cut-out's frame (x along the shelf, z toward the viewer, from the cut-out's middle), m:
 * the flap's height over the foam, the tab's (just over the rail's top lip, 16.5 mm), how far the tab runs forward
 * from the cut-out's front edge (to just short of the label's top edge, 53 mm on), how much higher the flap's depth is
 * drawn (a COBRA's rotor stands 65 mm over the cut-out's floor; a picked unit holds 80 mm up), and
 * the canvas's pixels a metre. */
const FLAP = { y: BED.top + 0.0012, tabY: 0.0178, tabD: 0.053, lift: 0.07, ppm: 1000 } as const;
/** The pips on the tab, m in the cut-out's frame: their row's middle (on the rail's top lip), their half depth and half
 * width (round as it is seen; every pip alike), the gap between two, and the row's start from the cut-out's left end. */
const PIP = { z: CUT.halfD + 0.0265, rz: 0.0225, rx: 0.026, gap: 0.011, x0: -CUT.halfW + 0.014 } as const;
/** How much taller than wide a mark must be drawn on the film to look as drawn seen from the player's seat (the shelf's
 * camera sees the foam at about 34 degrees: a circle on it looks 0.57 as deep as wide). */
const SEEN = 1.75;

/** The canvas's size, px: the flap's width, its depth, then the tab's. */
const W = Math.round(2 * CUT.halfW * FLAP.ppm), HF = Math.round(2 * CUT.halfD * FLAP.ppm), H = HF + Math.round(FLAP.tabD * FLAP.ppm);
/** The clear gutter either side of a bay's column of the shared canvas (its small mips never bleed into the next), px,
 * and a column's whole width. */
const GUTTER = 8, S = W + 2 * GUTTER;
/** A place in the cut-out's frame on the canvas, px. */
const cx = (x: number): number => (x + CUT.halfW) * FLAP.ppm, cy = (z: number): number => (z + CUT.halfD) * FLAP.ppm;

/** Black grease pencil, its alpha `a`; the pips' and the seconds' ink (on the white ruler: black felt-tip, as the
 * marks are), its alpha `a`. */
const INK = (a: number): string => `rgba(8,8,10,${a})`, WAX = (a: number): string => `rgba(14,14,16,${a})`;

type P = [number, number];

/** A grease pencil's stroke through `pts` (px), `w` px wide, in `ink`: a near-opaque body, a hair heavier at one rim, the
 * wax's streaks along it left bare. */
function pencil(g: CanvasRenderingContext2D, pts: readonly P[], w: number, ink: (a: number) => string, rand: () => number, alpha = 0.94): void {
  const line = (dx = 0, dy = 0) => { g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy))); };
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = ink(alpha); g.lineWidth = w; line(); g.stroke();
  g.strokeStyle = ink(alpha * 0.35); g.lineWidth = w * 1.1; line(w * 0.04, w * 0.03); g.stroke();
  // (The wax's grain: streaks along the stroke where it skipped.)
  g.globalCompositeOperation = 'destination-out';
  for (let s = 0; s < 3; s++) { g.strokeStyle = `rgba(0,0,0,${0.12 + rand() * 0.14})`; g.lineWidth = Math.max(0.7, w * 0.1); line((rand() - 0.5) * w * 0.55, (rand() - 0.5) * w * 0.55); g.stroke(); }
  g.restore();
}

/** Points along a Catmull-Rom curve through `pts`, `per` a span. */
function smooth(pts: readonly P[], per = 4): P[] {
  if (pts.length < 3) return [...pts];
  const out: P[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** An ellipse's points (a unit box's frame), from angle `from` to `to`, `n` steps. */
const ell = (x: number, y: number, rx: number, ry: number, from = 0, to = Math.PI * 2, n = 14): P[] => Array.from({ length: n + 1 }, (_, k) => { const a = from + ((to - from) * k) / n; return [x + rx * Math.cos(a), y + ry * Math.sin(a)] as P; });
/** The digits as a hand writes them, strokes in a unit box (y down). */
const GLYPH: Record<string, P[][]> = {
  0: [ell(0.5, 0.5, 0.38, 0.5, -Math.PI / 2, Math.PI * 1.55)],
  1: [[[0.28, 0.2], [0.55, 0.0], [0.55, 1.0]]],
  2: [[[0.12, 0.25], [0.3, 0.04], [0.55, 0.0], [0.8, 0.1], [0.84, 0.32], [0.6, 0.6], [0.1, 1.0], [0.92, 0.98]]],
  3: [[[0.12, 0.1], [0.45, 0.0], [0.8, 0.12], [0.8, 0.32], [0.42, 0.47], [0.85, 0.62], [0.86, 0.86], [0.5, 1.0], [0.1, 0.9]]],
  4: [[[0.68, 1.0], [0.66, 0.0], [0.06, 0.68], [0.94, 0.68]]],
  5: [[[0.86, 0.0], [0.22, 0.02], [0.16, 0.44], [0.5, 0.36], [0.84, 0.5], [0.88, 0.76], [0.6, 0.98], [0.14, 0.92]]],
  6: [[[0.8, 0.06], [0.5, 0.0], [0.2, 0.2], [0.12, 0.6], [0.25, 0.95], [0.55, 1.0], [0.85, 0.82], [0.82, 0.6], [0.55, 0.48], [0.25, 0.56], [0.14, 0.7]]],
  7: [[[0.08, 0.02], [0.92, 0.0], [0.38, 1.0]]],
  8: [ell(0.5, 0.25, 0.3, 0.25, Math.PI / 2, Math.PI * 2.5), ell(0.5, 0.73, 0.37, 0.27, -Math.PI / 2, Math.PI * 1.5)],
  9: [ell(0.48, 0.3, 0.34, 0.3, 0, Math.PI * 2), [[0.82, 0.3], [0.78, 0.7], [0.66, 1.0]]],
};
/** A written digit's width and advance, of its height (in the frame as seen). */
const DIGIT = { w: 0.58, advance: 0.68, slant: 0.1 } as const;

/** `text` (digits) written in white wax, its right end at `right`, its middle at `mid` (px), each digit `h` px high as
 * seen (drawn SEEN times as tall on the film). */
function writeSeconds(g: CanvasRenderingContext2D, text: string, right: number, mid: number, h: number, rand: () => number): void {
  const run = (text.length - 1) * DIGIT.advance * h + DIGIT.w * h, x0 = right - run;
  g.save(); g.translate(0, mid); g.scale(1, SEEN);
  [...text].forEach((c, k) => {
    const strokes = GLYPH[c]; if (!strokes) return;
    const ox = x0 + k * DIGIT.advance * h + (rand() - 0.5) * h * 0.04, oy = -h / 2 + (rand() - 0.5) * h * 0.05;
    for (const s of strokes) pencil(g, smooth(s.map(([u, v]) => [ox + (u + (1 - v) * DIGIT.slant) * h * DIGIT.w, oy + v * h] as P)), h * 0.17, WAX, rand, 0.97);
  });
  g.restore();
}

/** A rounded rectangle's path. */
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/** One stroke of the hatching: where it meets the flap's front edge, px, its width, its ink, how far it bows, and how
 * far from the wipe's line its wiped end lies (each its own: a ragged end, never a ruled edge). */
interface Stroke { x: number; w: number; alpha: number; bow: number; rag: number; seed: number }

/** The black grease pencil's hatching over the whole flap for bay `seed`, the same at each painting: parallel strokes
 * slanting to the back, clear gaps between them (the foam and the model show through), each a little uneven
 * as wax is. */
function hatchOf(seed: number): Stroke[] {
  const rand = seeded(seed), gap = HATCH.gap * FLAP.ppm, out: Stroke[] = [];
  for (let x = -HF * HATCH.run; x < W + gap; x += gap * (0.85 + rand() * 0.3)) {
    out.push({ x: x + (rand() - 0.5) * gap * 0.25, w: HATCH.w * FLAP.ppm * (0.8 + rand() * 0.4), alpha: 0.88 + rand() * 0.1, bow: (rand() - 0.5) * gap * 0.35, rag: (rand() - 0.5) * HATCH.rag * FLAP.ppm, seed: Math.floor(rand() * 1e6) });
  }
  return out;
}
/** The hatching's measures, m on the film: the strokes' spacing (7 px apart at 1366 x 768 across the shelf) and
 * width (about half the gap), how far a stroke runs along for its rise (on the film; about 48 degrees as seen), and the
 * spread of the wiped ends. */
const HATCH = { gap: 0.026, w: 0.0125, run: 0.5, rag: 0.03 } as const;

/** The hatching's strokes `strokes` drawn on `g` where they are not yet wiped (from `x0` px on, each stroke's end ragged
 * about it). */
function drawHatch(g: CanvasRenderingContext2D, strokes: readonly Stroke[], x0: number): void {
  for (const s of strokes) {
    // (The stroke runs from the front edge, x, up to the back edge, x + HF·run; kept from where it passes x0 + rag.)
    const from = x0 + s.rag, run = HF * HATCH.run;
    if (s.x + run < from) continue;
    const t0 = Math.min(1, Math.max(0, (from - s.x) / run)), rand = seeded(s.seed);
    const pts: P[] = [];
    for (let k = 0; k <= 4; k++) {
      const t = t0 + ((1 - t0) * k) / 4;
      pts.push([s.x + run * t + Math.sin(Math.PI * t) * s.bow, HF + 2 - (HF + 4) * t]);
    }
    pencil(g, pts, s.w, INK, rand, s.alpha);
  }
}

/** The pips' places on the tab for `n` charges, from its left: each one's middle and half width, px (every pip the
 * same size, whatever the count). */
function pipPlaces(n: number): { x: number; rx: number }[] {
  return Array.from({ length: n }, (_, j) => ({ x: cx(PIP.x0 + PIP.rx + j * (2 * PIP.rx + PIP.gap)), rx: PIP.rx * FLAP.ppm }));
}

/** One bay's flap: its mesh (hidden until a unit is on the bay) and how to paint it. */
export interface Flap { mesh: THREE.Mesh; paint(look: FlapLook, end: number, wiped: number): void }

/** The flaps of `n` bays, each lying over a cut-out at its mesh's origin: one canvas for them all, a bay's flap a
 * column of it, and one material (a node material made again is a new shader: foamBed.ts MADE). Each bay's hatching
 * and its wax's grain are the same at each painting. */
export function bayFlaps(n: number): Flap[] {
  const canvas = canvasOf(S * n, H), g = canvas.getContext('2d')!, map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.anisotropy = 8;
  const material = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.62, metalness: 0 });
  const t = texture(map, uv());
  material.colorNode = t.rgb; material.opacityNode = t.a;
  // (Its depth drawn as if it lay FLAP.lift higher, its place on the screen its own: the module comment.)
  const mvp = cameraProjectionMatrix.mul(modelViewMatrix);
  const at = mvp.mul(vec4(positionLocal, 1)), up = mvp.mul(vec4(positionLocal.add(vec3(0, attribute('lift', 'float').mul(FLAP.lift), 0)), 1));
  material.vertexNode = vec4(at.xy, up.z.div(up.w).mul(at.w), at.w);
  material.name = 'cut-out flap';
  return Array.from({ length: n }, (_, k) => {
    const mesh = new THREE.Mesh(flapGeometry((k * S + GUTTER) / (S * n), (k * S + GUTTER + W) / (S * n)), material);
    mesh.name = 'flap'; mesh.renderOrder = 3; mesh.visible = false;
    let hatch: Stroke[] | null = null;
    return {
      mesh,
      paint(look, end, wiped) {
        hatch ??= hatchOf(17 + k * 101);
        g.save(); g.translate(k * S + GUTTER, 0); g.beginPath(); g.rect(0, 0, W, H); g.clip();
        paintFlap(g, hatch, flapSteps(look), end, wiped, seeded(k * 31 + 7));
        g.restore();
        map.needsUpdate = true;
      },
    };
  });
}

/** The flap's shape, its u from `u0` to `u1` (its column of the canvas): the sheet over the cut-out (its depth lifted)
 * and the tab running on from its front edge over the foam and the rail's lip (not lifted), one mesh, v down the canvas
 * (the sheet's back edge at its top). */
function flapGeometry(u0: number, u1: number): THREE.BufferGeometry {
  const pos: number[] = [], uvs: number[] = [], lift: number[] = [], index: number[] = [];
  const quad = (y: number, z0: number, z1: number, v0: number, v1: number, isLifted: number) => {
    const k = pos.length / 3;
    for (const [z, v] of [[z0, v0], [z1, v1]] as const) for (const x of [-CUT.halfW, CUT.halfW]) { pos.push(x, y, z); uvs.push(x > 0 ? u1 : u0, v); lift.push(isLifted); }
    // (Wound to face up.)
    index.push(k, k + 2, k + 1, k + 2, k + 3, k + 1);
  };
  quad(FLAP.y, -CUT.halfD, CUT.halfD, 0, HF / H, 1);
  quad(FLAP.tabY, CUT.halfD, CUT.halfD + FLAP.tabD, HF / H, 1, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('lift', new THREE.Float32BufferAttribute(lift, 1));
  g.setIndex(index);
  return g;
}

/** Flap `f` painted on `g` (its hatching `hatch`), `end` (0 to 1, 0 none) through the moment its cooldown ended, the
 * hatching last seen over `wiped` of it; `rand` the bay's own grain. */
function paintFlap(g: CanvasRenderingContext2D, hatch: readonly Stroke[], f: FlapLook, end: number, wiped: number, rand: () => number): void {
  g.clearRect(0, 0, W, H);
  const r = CUT.r * FLAP.ppm;
  // The sheet: clear film, its cut edge catching the room's light, the hinge's tape along its front edge.
  // (Clear: no wash over it at all. The room's lamp is strong and the cut-out's floor dark: a few per cent of white film
  // hazed the whole cut-out.)
  g.save(); roundRect(g, 0, 0, W, HF, r); g.clip();
  // The hatching over the part of the cooldown still to run, wiped from the left: its edge ragged, the wax smeared on
  // the cleared film just behind it.
  if (f.hatch > 0) {
    const x0 = W * (1 - f.hatch);
    drawHatch(g, hatch, x0);
    smear(g, x0, 0.03 * FLAP.ppm, 0.12, rand);
  }
  // Just ended: the last hatching wiped off, its smear fading.
  // (The rag's wipe across the hatching's last part and the seconds' wax: black and white streaks left, fading.)
  if (end > 0) {
    const from = W * (1 - Math.max(0.35, wiped)), fade = 1 - end;
    smear(g, from, W - from, 0.55 * fade, rand, true);
    smear(g, from, W - from, 0.42 * fade * fade, rand, true, WAX);
  }
  // The seconds left, in white wax over the hatching's right end (where it is wiped last).
  if (f.secs > 0) {
    // (On the white ruler the seconds are written in black felt-tip on a patch wiped clear of the hatching.)
    const h = 0.072 * FLAP.ppm, run = (String(f.secs).length - 1) * DIGIT.advance * h + DIGIT.w * h, right = W - 0.016 * FLAP.ppm;
    g.save(); g.globalCompositeOperation = 'destination-out'; roundRect(g, right - run - 0.012 * FLAP.ppm, HF * 0.5 - h * SEEN * 0.62, run + 0.024 * FLAP.ppm, h * SEEN * 1.24, 0.01 * FLAP.ppm); g.fill(); g.restore();
    writeSeconds(g, String(f.secs), right, HF * 0.5, h, rand);
  }
  g.restore();
  // (The film's cut edge, and the hinge tape's edge along its front.)
  g.save(); roundRect(g, 1.5, 1.5, W - 3, HF - 3, r); g.strokeStyle = 'rgba(226,232,234,0.13)'; g.lineWidth = 2.5; g.stroke(); g.restore();
  g.strokeStyle = 'rgba(226,232,234,0.1)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0.012 * FLAP.ppm, HF - 0.007 * FLAP.ppm); g.lineTo(W - 0.012 * FLAP.ppm, HF - 0.007 * FLAP.ppm); g.stroke();
  // The tab: the same film on over the foam and the rail's lip, as long as its pips' row, its own cut edge. (None for a
  // unit with one charge: no pips, so the tab stays clear film, unseen.)
  const places = pipPlaces(f.pips.length), last = places[places.length - 1];
  if (!last) return;
  const tabR = last.x + last.rx + 0.012 * FLAP.ppm, tabB = cy(CUT.halfD + FLAP.tabD) - 2;
  g.save();
  g.beginPath(); g.moveTo(0.006 * FLAP.ppm, HF - 1); g.lineTo(tabR, HF - 1); g.arcTo(tabR, tabB, tabR - 10, tabB, 10); g.arcTo(0.006 * FLAP.ppm, tabB, 0.006 * FLAP.ppm, HF, 10); g.closePath();
  g.strokeStyle = 'rgba(226,232,234,0.16)'; g.lineWidth = 2.5; g.stroke();
  g.restore();
  // A pip a charge: filled white wax for one ready, a ring for one spent, the next filling from the left; at the end's
  // moment every pip filling at once, from its middle out.
  const py = cy(PIP.z), ry = PIP.rz * FLAP.ppm, tip = 0.0075 * FLAP.ppm, fillAll = end > 0 ? Math.min(1, end / 0.4) : -1;
  places.forEach(({ x, rx }, j) => {
    const full = fillAll >= 0 ? 1 : f.pips[j]!;
    g.save(); g.translate(x, py); g.scale(1, SEEN);
    const ryS = ry / SEEN;
    if (full >= 1 && fillAll < 0) {
      g.fillStyle = WAX(0.95); g.beginPath(); g.ellipse(0, 0, rx, ryS, 0, 0, Math.PI * 2); g.fill();
      grain(g, rx, ryS, rand);
    } else {
      pencil(g, ell(0, 0, rx - tip / 2, ryS - tip / 2, -2.2, Math.PI * 2 - 1.95, 24), tip, WAX, rand, 0.96);
      if (fillAll >= 0) {
        g.save(); g.beginPath(); g.ellipse(0, 0, rx * fillAll, ryS * fillAll, 0, 0, Math.PI * 2); g.clip();
        g.fillStyle = WAX(0.95); g.fillRect(-rx, -ryS, 2 * rx, 2 * ryS); g.restore();
      } else if (full > 0) {
        g.save(); g.beginPath(); g.ellipse(0, 0, rx, ryS, 0, 0, Math.PI * 2); g.clip();
        g.beginPath(); g.moveTo(-rx, -ryS);
        const edge = -rx + 2 * rx * full;
        for (let k = 0; k <= 6; k++) g.lineTo(edge + (rand() - 0.5) * tip * 0.8, -ryS + (2 * ryS * k) / 6);
        g.lineTo(-rx, ryS); g.closePath(); g.fillStyle = WAX(0.95); g.fill(); g.restore();
      }
    }
    g.restore();
  });
}

/** The wax's grain over a filled pip `rx` by `ry` (in its own frame): a few streaks where it skipped. */
function grain(g: CanvasRenderingContext2D, rx: number, ry: number, rand: () => number): void {
  g.save(); g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round';
  for (let k = 0; k < 4; k++) {
    const y = (rand() - 0.5) * ry * 1.4, l = rx * (0.4 + rand() * 0.6), x = (rand() - 0.5) * rx;
    g.strokeStyle = `rgba(0,0,0,${0.12 + rand() * 0.14})`; g.lineWidth = 1 + rand() * 1.5;
    g.beginPath(); g.moveTo(x - l / 2, y); g.lineTo(x + l / 2, y + (rand() - 0.5) * 2); g.stroke();
  }
  g.restore();
}

/** Grease smeared on the film by the wipe: streaks of thinned `ink` (black, or the seconds' white wax) from `x0` over
 * `w` px, `alpha` deep (`isWide`: the last wipe's smear, more and longer streaks across the part it covered). */
function smear(g: CanvasRenderingContext2D, x0: number, w: number, alpha: number, rand: () => number, isWide = false, ink = INK): void {
  if (alpha <= 0.01) return;
  g.save(); g.lineCap = 'round';
  for (let k = 0; k < (isWide ? 16 : 6); k++) {
    // (Each streak its own length and slant, as a rag drags: never a ruled set.)
    const y = rand() * HF, len = (isWide ? 0.15 + rand() * 0.85 : 0.3 + rand() * 0.9) * w, x = isWide ? x0 + rand() * w * 0.5 : x0;
    const slant = (rand() - 0.5) * 0.3 * (isWide ? 1 : 0.5), dx = (isWide ? 1 : -1) * len * Math.cos(slant), dy = len * Math.sin(slant) * SEEN;
    g.strokeStyle = ink(alpha * (0.35 + rand() * 0.65)); g.lineWidth = (0.003 + rand() * 0.009) * FLAP.ppm;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dx * 0.5, y + dy * 0.5 + (rand() - 0.5) * 0.008 * FLAP.ppm, x + dx, y + dy); g.stroke();
  }
  g.restore();
}

