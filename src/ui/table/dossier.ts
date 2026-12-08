/**
 * A dossier on the chooser (a video game's chapter screen, the owner's picks A1 and B1, 2026-12-08): a manila folder
 * lying on the endless table, its index tab standing off its back edge at its own cut, its cover a black-and-white
 * recon print of the chapter's ground paper-clipped on, over a typed label (the name, the stars, the gate).
 *
 * - **Open:** the print sharp, the label in full ink.
 * - **Locked:** the print greyed, the label dimmed, the folder tied both ways with red string under a wax seal, the need
 *   tag (a padlock, a star, the stars still needed) on the string.
 * - **To come:** a bare cover with its stencilled number, tied and sealed, no tag.
 * - **Refused** (`refuse`): a press on a locked one shakes it, as a locked mission's sign shakes.
 * - **Unlocking** (`unlock`): the seal cracks off, the print's grey lifts, the string is pulled away, the label is
 *   inked: the beat of room.ts UNLOCK.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { dot, mix, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { ChapterModel } from '../../game/outerModel';
import { box, face, paint, type Painted } from './tableArt';
import { COVER, drawCover, drawNeedTag, drawSealStamp, drawTab } from './dossierArt';
import { ROW } from './chooser';
import type { Seat } from './room';

/** The folder's layers' thicknesses (the back flap, the papers, the cover), the tab's depth; the print's size and
 * middle (z from the dossier's middle) and its white border; the string's crossing (x, z) and its width; the seal's
 * radius; the need tag's size. All m. */
const FOLDER = { back: 0.004, papers: 0.006, cover: 0.003, tabD: 0.045, print: [0.3, 0.2], printZ: -0.085, border: 0.008, tie: [0.06, -0.01], cord: 0.007, seal: 0.032, tag: [0.11, 0.05] } as const;
/** The manila's and the papers' colours, the string's and the wax's. */
const PAINT = { manila: 0x93703a, papers: 0xbdb49c, string: 0x7a0c0c, wax: 0x7a0f0f, photo: 0xc4c0b4 } as const;
/** How long a refused press shakes it, s, and how far, m. */
const SHAKE = { s: 0.35, m: 0.008 } as const;

/** The unlock's beat this dossier plays (room.ts UNLOCK): the seal, the print's grey, the string, the label. */
interface Beat { lock: readonly [number, number]; lamp: readonly [number, number]; sheet: readonly [number, number]; board: number; end: number }

/** A dossier, built: its group (slid along the row), its hit area, and what the chooser moves. */
export interface Dossier {
  group: THREE.Group; hit: THREE.Object3D;
  /** Its seat and model drawn again (a model taken on: its stars). */
  show(s: Seat, m: ChapterModel | null): void;
  /** A press on it refused at time `t`, s. */
  refuse(t: number): void;
  /** Its unlocking from time `t`, s, on `beat`. */
  unlock(t: number, beat: Beat): void;
  /** Moves what moves at time `t`, s. */
  update(t: number): void;
}

/** A recon print of `baked` (an area's baked look, reliefBake.ts): its middle cut to the print's shape, black and white
 * and contrasty, greyed by `grey` (1: locked). */
function printMaterial(map: THREE.Texture, aspect: number, grey: THREE.UniformNode<'float', number>): THREE.MeshStandardNodeMaterial {
  const shape = FOLDER.print[0] / FOLDER.print[1], su = Math.min(1, shape / aspect), sv = Math.min(1, aspect / shape);
  // (The picture's first row is its north edge: the print's far edge.)
  const at = vec2(uv().x.mul(su).add((1 - su) / 2), uv().y.oneMinus().mul(sv).add((1 - sv) / 2));
  const luma = dot(texture(map, at).rgb, vec3(0.2126, 0.7152, 0.0722)), print = smoothstep(0.3, 0.8, luma.sqrt());
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 });
  material.colorNode = vec3(mix(print, print.mul(0.6).add(0.1), grey));
  return material;
}

/** A paper clip lying along z over the print's far edge. */
function paperClip(): THREE.Mesh {
  const p = (x: number, z: number) => new THREE.Vector3(x, 0, z);
  const curve = new THREE.CatmullRomCurve3([p(0.004, 0.022), p(0.004, -0.024), p(0, -0.029), p(-0.005, -0.024), p(-0.005, 0.028), p(0, 0.033), p(0.007, 0.028), p(0.007, -0.016)]);
  const clip = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.0011, 6), new THREE.MeshStandardMaterial({ color: 0x8e9396, roughness: 0.35, metalness: 0.9 }));
  clip.castShadow = true; clip.scale.setScalar(1.7);
  return clip;
}

/** A wax seal: a squat disc with a wavering edge, its stamp on top. */
function waxSeal(seed: number): THREE.Group {
  const g = new THREE.Group(), geometry = new THREE.CylinderGeometry(FOLDER.seal, FOLDER.seal * 1.06, 0.006, 28, 1);
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k), r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const a = Math.atan2(z, x), wob = 1 + 0.09 * Math.sin(a * 5 + seed) + 0.05 * Math.sin(a * 11 + seed * 2);
    pos.setX(k, x * wob); pos.setZ(k, z * wob);
  }
  geometry.computeVertexNormals();
  const wax = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: PAINT.wax, roughness: 0.32, metalness: 0 }));
  wax.castShadow = wax.receiveShadow = true;
  const stamp = face(FOLDER.seal * 1.5, FOLDER.seal * 1.5, paint(128, 128, drawSealStamp).texture);
  stamp.rotation.x = -Math.PI / 2; stamp.position.y = 0.0031;
  g.add(wax, stamp);
  return g;
}

/** The red string tied both ways round the folder, crossing at FOLDER.tie, `top` m over the table. */
function strings(top: number): THREE.Group {
  const g = new THREE.Group(), [tx, tz] = FOLDER.tie;
  const along = box(FOLDER.cord, 0.002, ROW.dM + 0.01, PAINT.string, { rough: 0.8, r: 0.0008 }), across = box(ROW.wM + 0.01, 0.002, FOLDER.cord, PAINT.string, { rough: 0.8, r: 0.0008 });
  along.position.set(tx, top + 0.001, 0); across.position.set(0, top + 0.0015, tz);
  g.add(along, across);
  return g;
}

/** The need tag on the string: its paper (`still` stars still needed painted on it) and the loop to the string. */
function needTag(top: number, still: number): THREE.Group {
  const g = new THREE.Group(), [w, d] = FOLDER.tag, card = box(w, 0.0015, d, 0xc4bca4, { rough: 0.9, r: 0.0006 }), art = face(w - 0.003, d - 0.003, paint(256, 122, p => drawNeedTag(p, still)).texture);
  art.rotation.x = -Math.PI / 2; art.position.y = 0.0009;
  card.add(art);
  const loop = box(0.024, 0.001, 0.002, PAINT.string, { rough: 0.8, r: 0.0004 });
  loop.position.set(w / 2 + 0.01, 0, -0.004); loop.rotation.y = 0.5;
  g.add(card, loop);
  g.position.set(FOLDER.tie[0] - 0.12, top + 0.002, FOLDER.tie[1] + 0.045); g.rotation.y = 0.18;
  return g;
}

/** Dossier `k` (its index tab at `tabX` along its back edge) for seat `s` (its model `m`; none for a chapter to come),
 * its print read from `baked` (none: no print). */
export function buildDossier(s: Seat, m: ChapterModel | null, tabX: number, baked: { map: THREE.Texture; aspect: number } | null): Dossier {
  const group = new THREE.Group(), body = new THREE.Group();
  const back = box(ROW.wM, FOLDER.back, ROW.dM, PAINT.manila, { rough: 0.85, r: 0.0015 }), papers = box(ROW.wM - 0.012, FOLDER.papers, ROW.dM - 0.014, PAINT.papers, { rough: 0.95, r: 0.0015 });
  const front = box(ROW.wM, FOLDER.cover, ROW.dM, PAINT.manila, { rough: 0.85, r: 0.0012 });
  back.position.y = FOLDER.back / 2; papers.position.y = FOLDER.back + FOLDER.papers / 2; front.position.y = FOLDER.back + FOLDER.papers + FOLDER.cover / 2;
  const top = FOLDER.back + FOLDER.papers + FOLDER.cover, art: Painted = paint(COVER.w, COVER.h, p => drawCover(p, s, m)), cover = face(ROW.wM - 0.004, ROW.dM - 0.004, art.texture);
  cover.rotation.x = -Math.PI / 2; cover.position.y = top + 0.0003;
  // The index tab: off the back flap's back edge, at its own cut, its number on it.
  const tab = box(ROW.tabM, FOLDER.back, FOLDER.tabD + 0.01, PAINT.manila, { rough: 0.85, r: 0.0015 }), tabFace = face(ROW.tabM - 0.006, FOLDER.tabD - 0.008, paint(128, 72, p => drawTab(p, s.n)).texture);
  tab.position.set(tabX, FOLDER.back / 2, -ROW.dM / 2 - FOLDER.tabD / 2 + 0.005); tabFace.rotation.x = -Math.PI / 2; tabFace.position.set(tabX, FOLDER.back + 0.0003, -ROW.dM / 2 - FOLDER.tabD / 2 + 0.002);
  body.add(back, papers, front, cover, tab, tabFace);
  const grey = uniform(s.state === 'open' ? 0 : 1, 'float');
  if (baked && s.state !== 'coming') body.add(printOn(top, baked, grey));
  let tie: THREE.Group | null = null, seal: THREE.Group | null = null;
  if (s.state !== 'open') {
    tie = strings(top + 0.0012);
    seal = waxSeal(s.n);
    seal.position.set(FOLDER.tie[0], top + 0.006, FOLDER.tie[1]);
    if (s.state === 'locked') tie.add(needTag(top, Math.max(1, (s.need ?? 1) - (s.stars ?? 0))));
    body.add(tie, seal);
  }
  const hit = new THREE.Object3D(); hit.position.y = 0.02;
  group.add(body, hit);
  return motionOf({ group, hit, body, art, grey, tie, seal, top }, s, m);
}

/** The print on the cover `top` m over the table: its white border, the picture (`grey` greying it), the clip. */
function printOn(top: number, baked: { map: THREE.Texture; aspect: number }, grey: THREE.UniformNode<'float', number>): THREE.Group {
  const g = new THREE.Group(), [w, d] = FOLDER.print, paper = box(w + 2 * FOLDER.border, 0.0008, d + 2 * FOLDER.border, PAINT.photo, { rough: 0.5, r: 0.0003 });
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(w, d), printMaterial(baked.map, baked.aspect, grey)), clip = paperClip();
  picture.rotation.x = -Math.PI / 2; picture.position.y = 0.0006; picture.receiveShadow = true;
  clip.position.set(-w / 2 + 0.035, 0.0012, -d / 2 - FOLDER.border + 0.004);
  g.add(paper, picture, clip);
  g.position.set(0, top + 0.0004, FOLDER.printZ); g.rotation.y = -0.012;
  return g;
}

/** What a built dossier moves: its shake, its unlocking, its paintings shown again. */
interface Parts { group: THREE.Group; hit: THREE.Object3D; body: THREE.Group; art: Painted; grey: THREE.UniformNode<'float', number>; tie: THREE.Group | null; seal: THREE.Group | null; top: number }

/** The dossier's moves over its `parts`, first drawn for seat `s0` and model `m0`. */
function motionOf(parts: Parts, s0: Seat, m0: ChapterModel | null): Dossier {
  const { body, art, grey, tie, seal } = parts;
  let refusedAt = NaN, unlockAt = NaN, beat: Beat | null = null, s = s0, m = m0, shown = '';
  const draw = () => { const key = JSON.stringify([s.state, m?.name, m?.stars, m?.slots, m?.gate, m?.next]); if (key !== shown) { shown = key; art.redraw(p => drawCover(p, s, m)); } };
  shown = JSON.stringify([s.state, m?.name, m?.stars, m?.slots, m?.gate, m?.next]);
  const into = (u: number, span: readonly [number, number]) => Math.min(1, Math.max(0, (u - span[0]) / (span[1] - span[0])));
  /** `u` s into the unlocking: the seal cracked off onto the table, the grey lifted, the string pulled away, the label
   * inked. */
  const unlocking = (u: number, b: Beat) => {
    const pop = into(u, b.lock);
    if (seal) { seal.position.set(FOLDER.tie[0] + 0.2 * pop, parts.top + 0.006 + 0.05 * Math.sin(Math.PI * pop) - (parts.top + 0.003) * pop * pop, FOLDER.tie[1] + 0.05 * pop); seal.rotation.z = 2.4 * pop; }
    grey.value = 1 - into(u, b.lamp);
    if (tie) { const off = into(u, b.sheet); tie.position.z = -0.9 * off * off; tie.visible = off < 1; }
    if (u >= b.board && s.state !== 'open') { s = { ...s, state: 'open' }; draw(); }
  };
  return {
    group: parts.group, hit: parts.hit,
    show(next, model) { s = next; m = model; if (Number.isNaN(unlockAt)) grey.value = s.state === 'open' ? 0 : 1; draw(); },
    refuse(t) { refusedAt = t; },
    unlock(t, b) { unlockAt = t; beat = b; },
    update(t) {
      const since = t - refusedAt;
      body.position.x = since >= 0 && since < SHAKE.s ? Math.sin(since * 60) * SHAKE.m * (1 - since / SHAKE.s) : 0;
      if (beat && !Number.isNaN(unlockAt)) { unlocking(t - unlockAt, beat); if (t - unlockAt >= beat.end) { unlockAt = NaN; beat = null; } }
    },
  };
}
