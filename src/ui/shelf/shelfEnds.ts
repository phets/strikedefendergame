/**
 * The unit shelf's two ends (a video game; the owner's design of 2026-11-28, unit-shelf-brief.md: "the shelf is the
 * whole HUD apart from the watch"): the money and the mission's stars, as 3D Models' shelf file gives them.
 *
 * - **Money, at the left:** brass counters stacked in the tray's five wells, one a hundred, ten to a well, filled from
 *   the left (so $3,500 is three full stacks and a half one); the sum printed on the tray's brass-framed card. A sum
 *   earned drops its counters in one by one; a purchase lifts them off. Above $5,000 the stacks stay full and the card
 *   says the rest.
 * - **Stars, at the right:** a pennant on each brass pin in the cork strip, the win first. Open: at half mast, paper.
 *   Met: run up to the top, green, flying. Failed: slid down to the cork, grey and limp. Its pictogram on the cloth; its
 *   live figure printed on the card in front of its pin.
 *
 * No sentence anywhere (docs/HOUSE-RULES.md 0b). Drawing only: the money and the stars are the panels' model's
 * (src/game/hudModel.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { StarView } from '../../game/starView';
import { createCardCanvas, kitFace, partsNamed } from './shelfScene';
import { followCpuCut } from '../../render/core/cpuCut';

/** The money's counters: dollars each, how many to a well, the wells, a counter's drop when it lands, m, and how long
 * one takes to land or lift, s. */
export const COUNTERS = { each: 100, perWell: 10, wells: 5, drop: 0.03, landS: 0.05 } as const;
/** The stars' pennants: how many pins, the heights on a pin of a pennant open, met and failed, m (to its hoist's top),
 * and how fast one runs up or slides down, m/s. */
export const PENNANTS = { pins: 4, open: 0.1, met: 0.148, failed: 0.034, speed: 0.16, xs: [-0.94, -0.64, -0.34, -0.04], fly: 0.06, scale: 2.2, yaw: -0.55 } as const;
/** (The pins spread 0.3 m apart over the stars' room, each in its own cork, its card under its pennant; the pennants
 * drawn larger than the file's, flying a little toward the view: the file's 5 cm pennants were 20 px on the screen,
 * their pictograms unread. `fly`: a pin stands that far left of its card, so its pennant flies over it.) */
/** The pennants' cloth by state: paper, the stamp's green, a dead grey; and their droop. */
const CLOTH = { open: { color: '#efe7d2', ink: '#1c1a16', droop: 0.3 }, met: { color: '#2f6a36', ink: '#fbf6e6', droop: 0 }, failed: { color: '#77736a', ink: '#1c1a16', droop: 1 } } as const;
/** The cards' print: the money card's and a star card's canvas, px, and their print's size, px. */
const PRINT = { money: { w: 1024, h: 181, size: 160 }, star: { w: 1024, h: 250, size: 196, width: 0.28, high: 2.95 }, scale: 1.5, weight: 20 } as const;
/** The counters' brass (the room's light washed the file's pale: its colour, metalness and roughness), and the
 * pictogram's stroke on a pennant (bolder than the HUD's: it is 15 px across). */
const BRASS = { color: 0x9c7838, metalness: 0.9, roughness: 0.34 } as const;
const GLYPH_STROKE = 3.8;
/** A star card's ink by state: the cards' own while open, the stamp's green when met, its red when failed. */
const INK = { open: '#14120e', met: '#2f6a36', failed: '#a8281f' } as const;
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

/** The card `tag` drawn `scale` times the file's about its own middle (the file's cards are a few px high on the
 * screen, their print unread). */
function enlarge(tag: THREE.Object3D, scale: number): void {
  const box = new THREE.Box3().setFromObject(tag), mid = box.getCenter(new THREE.Vector3());
  tag.parent?.worldToLocal(mid);
  tag.scale.multiplyScalar(scale);
  // (Its middle kept where it was: the origin moved away from it by the scale.)
  tag.position.copy(mid.clone().sub(mid.clone().sub(tag.position).multiplyScalar(scale)));
}

/** The money end `end` (its tray, its card) dressed with counters cloned from the file's `counter`. Returns its
 * `show(money, now)`: whether it is still moving. */
export function dressMoneyEnd(end: THREE.Object3D, file: THREE.Object3D) {
  const tray = partsNamed(end, /^tray$/)[0]!, tag = partsNamed(end, /^money_tag$/)[0]!, proto = file.getObjectByName('counter')!;
  end.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(tray), size = box.getSize(new THREE.Vector3());
  const tall = new THREE.Box3().setFromObject(proto).getSize(new THREE.Vector3()).y;
  const pitch = size.x / COUNTERS.wells, floor = box.max.y - Math.min(size.y, tall) * 0.5;
  // (In the end's own frame: the tray's wells along x, its middle in z.)
  const local = (w: number, level: number) => end.worldToLocal(new THREE.Vector3(box.min.x + pitch * (w + 0.5), floor + level * tall, (box.min.z + box.max.z) / 2));
  const brass = new THREE.MeshStandardMaterial(BRASS);
  // (The tray in the same brass, a shade darker and duller, so the counters stand off it.)
  tray.traverse(q => { if ((q as THREE.Mesh).isMesh) (q as THREE.Mesh).material = new THREE.MeshStandardMaterial({ ...BRASS, color: new THREE.Color(BRASS.color).multiplyScalar(0.62), roughness: 0.5 }); });
  // The counters drawn as one instanced mesh of the file's counter (C3, 2026-12-07: fifty clones were a quarter of the
  // shelf's objects, each walked and drawn twice, its picture and its lamp's shadow, on most frames of a busy wave);
  // each counter a place of its own (not in the scene), the shown ones written as the mesh's instances.
  const counters = Array.from({ length: COUNTERS.wells * COUNTERS.perWell }, (_, n) => {
    const c = new THREE.Object3D(), { well, level } = counterSlot(n);
    c.rotation.copy(proto.rotation); c.scale.copy(proto.scale);
    c.position.copy(local(well, level)); c.rotation.y = n * 2.39; c.visible = false;
    c.userData.rest = c.position.y;
    return c;
  });
  const stack = new THREE.InstancedMesh((proto as THREE.Mesh).geometry, brass, counters.length);
  stack.name = 'counters'; stack.castShadow = stack.receiveShadow = true; stack.frustumCulled = false;
  end.add(stack);
  /** The fifty clones drawn as before C3, made only when the measures' switch is off (cpuCut.ts; never in play). */
  let clones: THREE.Object3D[] | null = null;
  /** The shown counters written as the mesh's instances (all of them until the first show: the warm-up draws them). */
  const write = (all = false) => {
    let k = 0;
    for (const c of counters) { if (!all && !c.visible) continue; c.updateMatrix(); stack.setMatrixAt(k++, c.matrix); }
    stack.count = k;
    stack.instanceMatrix.needsUpdate = true;
    clones?.forEach((q, n) => { q.position.copy(counters[n]!.position); q.visible = counters[n]!.visible; });
  };
  write(true);
  followCpuCut(on => {
    if (on) { clones?.forEach(q => q.removeFromParent()); clones = null; stack.visible = true; return; }
    clones = counters.map(c => { const q = proto.clone(true); q.traverse(o => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).material = brass; o.castShadow = o.receiveShadow = true; } }); q.position.copy(c.position); q.rotation.copy(c.rotation); q.visible = c.visible; end.add(q); return q; });
    stack.visible = false;
  });
  tag.visible = true; enlarge(tag, PRINT.scale);
  const pen = createCardCanvas(tag, PRINT.money.w, PRINT.money.h);
  let shown = -1, last = 0, printed = '';
  return {
    /** The counters and the card for `money` at time `now`, s: one counter landing or lifting a step at a time. */
    show(money: number, now: number): boolean {
      const want = counterCount(money), text = `$${Math.max(0, Math.floor(money))}`;
      if (text !== printed) { printed = text; void print(text); }
      if (shown < 0) { shown = want; counters.forEach((c, n) => { c.visible = n < want; }); write(); return false; }
      if (shown === want) return settle(now);
      if (now - last < COUNTERS.landS) return true;
      last = now;
      if (want > shown) { const c = counters[shown]!; c.visible = true; c.position.y = (c.userData.rest as number) + COUNTERS.drop; shown++; } else { shown--; counters[shown]!.visible = false; }
      write();
      return true;
    },
  };
  /** The newest counters falling the last of their drop; whether any still is. */
  function settle(now: number): boolean {
    let isMoving = false;
    for (const c of counters) {
      const rest = c.userData.rest as number;
      if (!c.visible || c.position.y <= rest) continue;
      c.position.y = Math.max(rest, c.position.y - 0.004); isMoving = true;
    }
    if (isMoving) write();
    void now;
    return isMoving;
  }
  /** The sum printed on the card, in the kit's digits. */
  async function print(text: string): Promise<void> {
    await kitFace();
    const g = pen.g, { w, h, size } = PRINT.money;
    g.fillStyle = pen.card; g.fillRect(0, 0, w, h);
    g.fillStyle = g.strokeStyle = pen.ink; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.textAlign = 'center';
    g.font = `${size}px Kit`; pen.print(text, w / 2, h / 2 + 6, w - 80, PRINT.weight);
    pen.commit();
  }
}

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

/** A card like the file's brass-framed `frame` (the money's), `width` m wide and `high` times its height, its middle at `x` along the stars
 * end's rail front. */
function cardAt(frame: THREE.Object3D, x: number, width: number, high: number): THREE.Object3D {
  const card = frame.clone(true), box = new THREE.Box3();
  card.position.set(0, 0, 0); card.rotation.set(0, 0, 0); card.scale.set(1, 1, 1); card.updateMatrixWorld(true);
  box.setFromObject(card);
  const mid = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  const s = new THREE.Vector3(width / size.x, high, high), at = frame.position.clone().add(mid);
  card.scale.copy(s);
  card.position.set(x - s.x * mid.x, at.y - s.y * mid.y, at.z - s.z * mid.z);
  card.traverse(q => { q.castShadow = q.receiveShadow = (q as THREE.Mesh).isMesh === true; });
  return card;
}

/** One pin's pennant: its cloth (its own canvas, its pictogram printed on it), its card's pen, its height now. */
interface Pennant { flag: THREE.Object3D; pin: THREE.Object3D; cork: THREE.Object3D | null; tag: THREE.Object3D; cloth: THREE.CanvasTexture; morphs: THREE.Mesh[]; card: ReturnType<typeof createCardCanvas>; at: number; drawn: string }

/** The stars end `end` (its pins, its cards) dressed with pennants cloned from the file's `pennant`. Returns its
 * `show(stars, dt)`: whether a pennant is still moving. */
export function dressStarsEnd(end: THREE.Object3D, file: THREE.Object3D) {
  const proto = file.getObjectByName('pennant')!, frame = file.getObjectByName('money_tag')!;
  // (The cork's own little cards lie flat, unread from the shelf's view: each star's figure on a brass-framed card on
  // the rail's front instead, as the bays' and the money's are.)
  for (const o of partsNamed(end, /^star_tag_\d$/)) o.removeFromParent();
  const corkProto = partsNamed(end, /^cork$/)[0];
  corkProto?.removeFromParent();
  const pennants: Pennant[] = Array.from({ length: PENNANTS.pins }, (_, k) => {
    const pin = partsNamed(end, new RegExp(`^pin_${k + 1}$`))[0]!, x = PENNANTS.xs[k]!, tag = cardAt(frame, x, PRINT.star.width, PRINT.star.high);
    pin.position.x = x - PENNANTS.fly; end.add(tag);
    // (Its own cork under its pin.)
    const cork = corkProto?.clone(true) ?? null;
    if (cork) { cork.position.x = pin.position.x; cork.scale.x = 0.5; end.add(cork); }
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
    flag.position.set(pin.position.x, PENNANTS.open, pin.position.z); flag.scale.setScalar(PENNANTS.scale); flag.rotation.y = PENNANTS.yaw; flag.visible = false;
    end.add(flag);
    return { flag, pin, cork, tag, cloth, morphs, card: createCardCanvas(tag, PRINT.star.w, PRINT.star.h), at: PENNANTS.open, drawn: '' };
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
        if (p.cork) p.cork.visible = !!s;
        if (!s) return;
        const key = `${s.picto} ${s.state} ${s.now}`;
        if (key !== p.drawn) { p.drawn = key; void dress(p, s); }
        const to = mastHeightM(s.state), step = PENNANTS.speed * dt;
        p.at = Math.abs(to - p.at) <= step ? to : p.at + Math.sign(to - p.at) * step;
        p.flag.position.y = p.at;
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
  await kitFace();
  const pen = p.card, { w, h, size } = PRINT.star, t = pen.g;
  t.fillStyle = pen.card; t.fillRect(0, 0, w, h);
  t.fillStyle = t.strokeStyle = INK[s.state]; t.textBaseline = 'middle'; t.lineJoin = 'round'; t.textAlign = 'center';
  t.font = `${size}px Kit`; pen.print(cardText(s), w / 2, h / 2 + 6, w - 50, PRINT.weight);
  pen.commit();
}
