/**
 * The ruler's mission stars (a video game; the owner's design of 2026-11-28, unit-shelf-brief.md: "the shelf is the
 * whole HUD apart from the watch"; on the white ruler since 2026-12-14, ruler.ts): a pennant on each brass pin standing
 * in the ruler's right end, the win first. Open: at half mast, paper. Met: run up to the top, green, flying. Failed:
 * slid down to the ruler, grey and limp. Its pictogram on the cloth; its live figure on a DYMO strip lying in the
 * ruler's label row under its pin: black tape while open, our colour's when met, red when failed. (The money is the
 * tally counter at the ruler's end, ruler.ts; the counters' arithmetic below is kept for its checks.)
 *
 * No sentence anywhere (docs/HOUSE-RULES.md 0b). Drawing only: the money and the stars are the panels' model's
 * (src/game/hudModel.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { StarView } from '../../game/starView';
import { partsNamed } from './shelfScene';
import { dymoLabel } from './dymo';
import { GEL } from '../../render/marks/projector';
import { BED } from './foamBed';
import { RULER } from './ruler';

/** How much larger the pins and their pennants stand on the ruler than on the old shelf (seen from above, the file's
 * read too small). */
const RULER_GROW = 2;

/** The money's counters: dollars each, how many to a well, the wells, a counter's drop when it lands, m, and how long
 * one takes to land or lift, s. */
export const COUNTERS = { each: 100, perWell: 10, wells: 5, drop: 0.03, landS: 0.05 } as const;
/** The stars' pennants: how many pins, the heights on a pin of a pennant open, met and failed, m (to its hoist's top),
 * and how fast one runs up or slides down, m/s. */
export const PENNANTS = { pins: 4, open: 0.1, met: 0.148, failed: 0.034, speed: 0.16, xs: [-0.94, -0.64, -0.34, -0.04], fly: 0.06, scale: 2.2, yaw: -0.55 } as const;
/** (The pins spread 0.3 m apart over the stars' room, standing in the foam, its label under its pennant; the pennants
 * drawn larger than the file's, flying a little toward the view: the file's 5 cm pennants were 20 px on the screen,
 * their pictograms unread. `fly`: a pin stands that far left of its card, so its pennant flies over it.) */
/** The pennants' cloth by state: paper, the stamp's green, a dead grey; and their droop. */
const CLOTH = { open: { color: '#efe7d2', ink: '#1c1a16', droop: 0.3 }, met: { color: '#2f6a36', ink: '#fbf6e6', droop: 0 }, failed: { color: '#77736a', ink: '#1c1a16', droop: 1 } } as const;
/** The labels: a star label's canvas height, px (its card's shape as drawn), and how much larger than the file's the
 * money's and a star's cards are drawn: the money's about its middle, a star's to a width, m, and a height. */
const PRINT = { starH: 200, scale: 1.5, star: { width: 0.28, high: 2.95 } } as const;
/** The pictogram's stroke on a pennant (bolder than the HUD's: it is 15 px across). */
const GLYPH_STROKE = 3.8;
/** A star label's tape by state: black while open, our colour when met (the projector's gel, dark as a tape is), red
 * when failed. */
const TAPE = { open: '#0e0f11', met: `rgb(${GEL.ours.map(c => Math.round(c * 255 * 0.34)).join(',')})`, failed: '#7a1712' } as const;
/** The pictogram on a pennant's cloth: its box by the hoist, px of the cloth's 256 x 128 (about 70 % of its height). */
const GLYPH_BOX = { x: 8, y: 17, size: 94 } as const;

/** The pictograms' drawings (src/ui/glyphs), by name. */
const GLYPHS = Object.fromEntries(Object.entries(import.meta.glob<string>('../glyphs/*.svg', { query: '?raw', import: 'default', eager: true })).map(([path, text]) => [path.replace(/^.*\/|\.svg$/g, ''), text]));

/** How many counters `money` dollars is (floored to a hundred, at most the tray's). */
export const counterCount = (money: number): number => Math.max(0, Math.min(COUNTERS.wells * COUNTERS.perWell, Math.floor(money / COUNTERS.each)));

/** Where the `n`-th counter lies: its well and its place in the stack (both from 0). */
export const counterSlot = (n: number): { well: number; level: number } => ({ well: Math.floor(n / COUNTERS.perWell), level: n % COUNTERS.perWell });

/** A pennant's height on its pin for its star's state, m. */
export const mastHeightM = (state: StarView['state']): number => PENNANTS[state === 'met' ? 'met' : state === 'failed' ? 'failed' : 'open'];

/** A star's figure as printed: its number alone (the pennant's pictogram says what it counts). */
export const printedFigure = (now: string): string => now.replace(/\s*(LOST|IN|WAVES|EARLY|AT ONCE|s|%)$/i, '').replace(/\s+/g, '');

/** Seconds as m:ss. */
const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

/** A star's card: its figure against its target ("2/6", "$1200/3500", "0:52/0:45", "1/1"), the pennant's pictogram
 * saying what they count; the win's own "beaten/waves" as it is. */
export function cardText(s: { id: string; now: string; target: string }): string {
  if (s.id === 'win' || !/\d/.test(s.target)) return s.now.replace(/\s+/g, '');
  const num = (t: string) => Number((t.match(/\d+(\.\d+)?/) ?? ['0'])[0]);
  if (/\ds$/.test(s.target.replace(/\s+/g, ''))) return `${mmss(num(s.now))}/${mmss(num(s.target))}`;
  return `${s.now.includes('$') ? '$' : ''}${num(s.now)}/${num(s.target)}`;
}

/** A star's DYMO strip lying flat on the ruler in its label row under pin `x` (the ruler's call signs' row): a card
 * standing on the old rail's front is seen edge on from the ruler's camera. */
function flatTag(x: number): THREE.Object3D {
  const w = PRINT.star.width, h = (w * PRINT.starH) / 1024, plane = new THREE.PlaneGeometry(w, h), uvs = plane.getAttribute('uv') as THREE.BufferAttribute;
  // (The label's canvas is read with its rows down, as the file's cards are: v turned over.)
  for (let k = 0; k < uvs.count; k++) uvs.setY(k, 1 - uvs.getY(k));
  const card = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ name: 'tag_card' }));
  card.rotation.x = -Math.PI / 2; card.receiveShadow = true;
  const tag = new THREE.Group(); tag.add(card); tag.position.set(x, BED.top + 0.003, RULER.label.z);
  return tag;
}

/** One pin's pennant: its cloth (its own canvas, its pictogram printed on it), its label, its height now. */
interface Pennant { flag: THREE.Object3D; pin: THREE.Object3D; tag: THREE.Object3D; cloth: THREE.CanvasTexture; morphs: THREE.Mesh[]; label: ReturnType<typeof dymoLabel>; at: number; drawn: string }

/** The stars end `end` (its pins, its cards) dressed with pennants cloned from the file's `pennant`. Returns its
 * `show(stars, dt)`: whether a pennant is still moving. */
export function dressStarsEnd(end: THREE.Object3D, file: THREE.Object3D) {
  const proto = file.getObjectByName('pennant')!;
  // (The cork's own little cards lie flat, unread from the shelf's view: each star's figure on a DYMO label on the
  // rail's front instead, as the bays' and the money's are. No cork: the pins stand in the foam.)
  for (const o of partsNamed(end, /^(star_tag_\d|cork)$/)) o.removeFromParent();
  const pennants: Pennant[] = Array.from({ length: PENNANTS.pins }, (_, k) => {
    const pin = partsNamed(end, new RegExp(`^pin_${k + 1}$`))[0]!, x = PENNANTS.xs[k]!, tag = flatTag(x);
    pin.position.x = x - PENNANTS.fly; pin.scale.y *= RULER_GROW; end.add(tag);
    const flag = proto.clone(true), canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 128 });
    const cloth = new THREE.CanvasTexture(canvas); cloth.colorSpace = THREE.SRGBColorSpace; cloth.flipY = false; cloth.anisotropy = 8;
    const morphs: THREE.Mesh[] = [];
    flag.traverse(q => {
      const m = q as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.material = new THREE.MeshStandardMaterial({ map: cloth, roughness: 0.9, side: THREE.DoubleSide });
      if (m.morphTargetInfluences) morphs.push(m);
    });
    flag.position.set(pin.position.x, PENNANTS.open * RULER_GROW, pin.position.z); flag.scale.setScalar(PENNANTS.scale * RULER_GROW); flag.rotation.y = PENNANTS.yaw; flag.visible = false;
    end.add(flag);
    return { flag, pin, tag, cloth, morphs, label: dymoLabel(tag, PRINT.starH), at: PENNANTS.open, drawn: '' };
  });
  let last = -1;
  return {
    /** The pennants for `stars` (the win first) at time `now`, s. */
    show(stars: readonly StarView[], now: number): boolean {
      const dt = last < 0 ? 1e3 : Math.min(0.1, now - last);
      last = now;
      let isMoving = false;
      pennants.forEach((p, k) => {
        const s = stars[k];
        p.flag.visible = p.pin.visible = p.tag.visible = !!s;
        if (!s) return;
        const key = `${s.picto} ${s.state} ${s.now}`;
        if (key !== p.drawn) { p.drawn = key; void dress(p, s); }
        const to = mastHeightM(s.state), step = PENNANTS.speed * dt;
        p.at = Math.abs(to - p.at) <= step ? to : p.at + Math.sign(to - p.at) * step;
        p.flag.position.y = p.at * RULER_GROW;
        isMoving = isMoving || p.at !== to;
      });
      return isMoving;
    },
  };
}

/** Pennant `p` dressed for star `s`: its cloth's colour and droop, its pictogram on it, its figure on its card. */
async function dress(p: Pennant, s: StarView): Promise<void> {
  const look = CLOTH[s.state];
  for (const m of p.morphs) m.morphTargetInfluences![0] = look.droop;
  const canvas = p.cloth.image as HTMLCanvasElement, g = canvas.getContext('2d')!;
  g.fillStyle = look.color; g.fillRect(0, 0, canvas.width, canvas.height);
  const svg = (GLYPHS[s.picto] ?? '').replace(/currentColor/g, look.ink).replace(/stroke-width="[\d.]+"/, `stroke-width="${GLYPH_STROKE}"`);
  if (svg) {
    const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode().catch(() => undefined);
    // (The glyph by the hoist, where the cloth is tallest: about 70 % of its height.)
    g.drawImage(img, GLYPH_BOX.x, GLYPH_BOX.y, GLYPH_BOX.size, GLYPH_BOX.size);
  }
  p.cloth.needsUpdate = true;
  p.label.print(cardText(s), TAPE[s.state]);
}
