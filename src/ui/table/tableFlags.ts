/**
 * The sand table's mission signs (a video game's chapter screen; the owner's pick "T1 wave plate", 2026-12-07): each
 * mission is a plate in the next-wave sign's paint (waveSign.ts, waveFace.ts) on a steel post under its middle, stood
 * where the mission comes in and fanned out so every name reads (flagFan.ts). Zoomed out the plate shows the number,
 * the name and the stars got, its rim red for the next mission, grey once played, dull while locked. Zoomed in (the
 * mission in focus) a panel opens under the plate: the mission's star goals as rows (a goal's words only under the
 * pointer) and the start strip, gold like the wave sign's strip when a call is open (dark, with a padlock and the
 * mission before's number, while locked). Also each mission's roads to the position and its opening camera.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { FAN, fanOut } from './flagFan';
import type { ChapterModel, MissionTile } from '../../game/outerModel';
import { openingCamera } from '../../game/opening';
import type { CameraState } from '../../contract/snapshot';
import { routesOf } from '../../rules/state';
import type { Balance } from '../../rules/spec';
import type { Mission } from '../../rules/mission';
import type { roadGraph } from '../../rules/roadGraph';
import { face, hasGlyph, TYPEFACE, INK, legend, paint, type Painted, type Pen } from './tableArt';
import type { Relief } from './relief';
import { waitNextFrame } from './reliefPaint';
import { ROUTES } from './chapterPlaces';

/** The next-wave sign's paint (waveSign.ts STEEL.plate, waveFace.ts INKS): the plate, the rims (next: the armour red;
 * played: the wear grey; locked: a duller grey), the print, the strip's dark and gold, the print on gold. */
export const SIGN_INK = { plate: '#34362e', next: 'rgb(208,58,42)', played: 'rgb(150,146,128)', locked: 'rgb(90,90,84)', paper: 'rgb(232,220,184)', strip: 'rgb(28,20,16)', gold: 'rgb(226,178,34)', onGold: 'rgb(24,16,8)' } as const;

/** The sign's measures, m: the plate (the old pennant's size), the post's radius, the panel under the plate when in
 * focus, the start strip on it (its middle's height from the panel's foot, its size), the panel's foot over the
 * ground at the least, and how much larger the whole sign grows open (from its foot). */
const SIGN = { w: FAN.cloth, h: FAN.clothH, post: 0.0042, panelH: 0.27, stripY: 0.045, stripW: 0.22, stripH: 0.045, clear: 0.02, grow: 0.55 } as const;

/** A mission's sign: its tile; its group (in the relief's frame) and the part that rises to make room for the panel;
 * the plate's and the panel's paintings; the panel; the start strip's back and its play mark; the post; the hit areas
 * (the plate, the strip, each goal row); its scale; how far it is sunk (0 standing, 1 under the sand) and open (0 shut,
 * 1 the panel down); its plate's height; its roads to the position (the relief's frame) and its opening camera. */
export interface Flag {
  tile: MissionTile; group: THREE.Group; body: THREE.Group; plate: Painted; panelArt: Painted; panel: THREE.Group;
  strip: THREE.MeshBasicMaterial; stripMark: THREE.Mesh; post: THREE.Mesh; hit: THREE.Object3D; startHit: THREE.Object3D; goalHits: THREE.Object3D[];
  scale: number; sunk: number; open: number; height: number; roads: THREE.CatmullRomCurve3[]; camera: CameraState | null;
}

/** The rim's ink of tile `t`: dull while locked, red for the mission to play next, grey once played. */
const rimOf = (t: Pick<MissionTile, 'isOpen' | 'isNext'>): string => (!t.isOpen ? SIGN_INK.locked : t.isNext ? SIGN_INK.next : SIGN_INK.played);

/** The plate's rim and corners as parts of its height (the owner's pick of 2026-12-08: the panel's the same in metres):
 * the rim's inset, width and rounding, and the board's own corners, rounded to keep the rim's distance off it. */
const RIM = { inset: 0.05, width: 0.03, round: 0.06, corner: 0.11 } as const;

/** The plate's ground and rim, on `p` with rim ink `rim`; the panel's (`panel`) drawn the plate's size in metres, its
 * top corners square where it meets the plate. */
function plateGround(p: Pen, rim: string, seed: number, panel = false): void {
  // (The panel's canvas holds more pixels a metre than the plate's: `m` px to the plate's height.)
  const m = panel ? (p.h / SIGN.panelH) * SIGN.h : p.h, k = m * RIM.inset, c = m * RIM.corner, g = p.g;
  p.ground(SIGN_INK.plate, 0.1, seed);
  g.save(); g.globalCompositeOperation = 'destination-in';
  g.beginPath(); g.roundRect(0, 0, p.w, p.h, panel ? [0, 0, c, c] : c); g.fill(); g.restore();
  g.strokeStyle = rim; g.lineWidth = Math.max(4, m * RIM.width);
  g.beginPath(); g.roundRect(k, k, p.w - 2 * k, p.h - 2 * k, m * RIM.round); g.stroke();
}

/** The plate's painting: the number, the name (stepped down to fit), the stars got; dimmed while locked. */
export function drawSign(p: Pen, t: MissionTile): void {
  const h = p.h, ink = t.isOpen ? SIGN_INK.paper : 'rgba(232,220,184,0.6)';
  plateGround(p, rimOf(t), t.n + 3);
  p.text(`${t.n}`, h * 0.16, h * 0.53, h * 0.72, ink, TYPEFACE.num);
  const name = t.name === `${t.n}` ? '' : t.name.toUpperCase();
  p.text(name, h * 0.66, h * 0.33, h * 0.34, ink, TYPEFACE.name, 'left', { most: p.w - h * 0.8 });
  t.stars.forEach((s, k) => p.star(h * 0.84 + k * h * 0.3, h * 0.72, h * 0.11, s, INK.gold, ink));
}

/** The panel's rows, px of its painting: its size, the inner margin, each goal row's middle, the pictogram's and the
 * star's sizes, the words' tag's height and print size; the strip's band's top (kept clear: its mesh lies over it). */
const PANEL = { w: 1024, h: 1064, margin: 64, rowY: [130, 330, 530], glyph: 150, star: 48, tagH: 110, tagPx: 62, stripTop: 760 } as const;

/** The middles of the panel's rows for `n` star goals (three at most), px of its painting: fewer than three keep the
 * rows' pitch, centred where the three would be (a mission with one condition has two rows: no empty third). */
export const goalRowsY = (n: number): number[] => PANEL.rowY.slice(0, n).map(y => y + ((PANEL.rowY.length - Math.min(n, PANEL.rowY.length)) * (PANEL.rowY[1] - PANEL.rowY[0])) / 2);

/** The star goal `k` of tile `t`'s pictogram (one the kit has). */
const pictoOf = (t: MissionTile, k: number) => {
  const v = t.starViews[k];
  return v && hasGlyph(v.picto) ? v.picto : v && hasGlyph(`cond-${v.picto}`) ? `cond-${v.picto}` : 'cond-position';
};

/** A goal's words: its label (printed in the stencil, which has no figures) and its target (in the figures' face), no
 * label when the target says it already ("≥ 2 AT ONCE"). */
export const wordsOf = (v: { label: string; target: string }): { label: string; target: string } => ({ label: v.target.toUpperCase().includes(v.label.toUpperCase()) ? '' : v.label.toUpperCase(), target: v.target.toUpperCase() });

/** The panel's painting: each star goal a row (its pictogram in the rim's red on the left, its star on the right, gold
 * once got); goal `hover`'s words on a paper tag beside its pictogram (none: -1); while locked, a padlock and the
 * mission before's plate in small on the strip's dark band. */
export function drawSignPanel(p: Pen, t: MissionTile, hover: number): void {
  plateGround(p, rimOf(t), t.n + 7, true);
  const m = PANEL.margin, ink = SIGN_INK.paper;
  // (A rule only between two rows.)
  const rows = t.starViews.slice(0, 3), rowsY = goalRowsY(rows.length);
  rows.forEach((v, k) => {
    const y = rowsY[k]!;
    p.glyph(pictoOf(t, k), m + PANEL.glyph * 0.6, y, PANEL.glyph, SIGN_INK.next);
    p.star(p.w - m - PANEL.star * 1.4, y, PANEL.star, !!t.stars[k], INK.gold, ink);
    if (k < rows.length - 1) p.line(m, y + 100, p.w - m, y + 100, 'rgba(150,146,128,0.45)', 3);
    if (k === hover) {
      const w = wordsOf(v), x = m + PANEL.glyph * 1.3, gap = w.label ? 22 : 0;
      const lw = w.label ? p.measure(w.label, PANEL.tagPx, TYPEFACE.name) : 0, fw = p.measure(w.target, PANEL.tagPx, TYPEFACE.num);
      const room = p.w - x - m - PANEL.star * 3, tw = Math.min(room, lw + gap + fw + 60), k = Math.min(1, (tw - 60) / Math.max(1, lw + gap + fw));
      p.rect(x, y - PANEL.tagH / 2, tw, PANEL.tagH, ink, 12);
      p.rect(x, y - PANEL.tagH / 2, 14, PANEL.tagH, SIGN_INK.next, 4);
      if (w.label) p.text(w.label, x + 36, y + 4, PANEL.tagPx * k, INK.dark, TYPEFACE.name, 'left');
      p.text(w.target, x + 36 + (lw + gap) * k, y + 4, PANEL.tagPx * k, INK.dark, TYPEFACE.num, 'left');
    }
  });
  if (!t.isOpen) {
    const y = PANEL.stripTop, sh = p.h - y - m, mid = y + sh / 2, bx = p.w / 2 + sh * 0.05;
    p.rect(m, y, p.w - 2 * m, sh, SIGN_INK.strip, sh / 2);
    p.glyph('lock', p.w / 2 - sh * 0.7, mid, sh * 0.6, ink);
    p.rect(bx, mid - sh * 0.32, sh * 0.9, sh * 0.64, SIGN_INK.plate, 10);
    p.g.strokeStyle = SIGN_INK.next; p.g.lineWidth = 6; p.g.beginPath(); p.g.roundRect(bx, mid - sh * 0.32, sh * 0.9, sh * 0.64, 10); p.g.stroke();
    p.text(`${t.n - 1}`, bx + sh * 0.45, mid + 4, sh * 0.48, ink, TYPEFACE.num, 'center');
  }
}

/** How high a sign's plate stands over its foot at `level` (flagFan.ts), m. */
const heightOf = (level: number) => FAN.pole + level * FAN.step;
/** How far a sign whose plate stands `height` m up rises in focus, m, so its panel clears the ground. */
const riseOf = (height: number) => Math.max(0, SIGN.panelH + SIGN.clear - (height - SIGN.h));

/** The longest the signs' planting works before it lets the page draw a frame, ms. */
const PLANT_SLICE_MS = 4;

/** The missions' signs of model `m` stuck in `table` (the relief's frame), by the mission's id: each at its entry in
 * its balance (`balances`), with its roads to the position on the area's `graph` and its opening camera (`missions`).
 * The page let draw between signs past PLANT_SLICE_MS: each paints its plate and its panel (1024 × 1064 px) and finds its
 * routes, all of them in one task held the chooser's frames 200-260 ms on the 3070 (2026-12-09). */
export async function plantFlags(m: ChapterModel, balances: Map<string, Balance>, relief: Relief, graph: ReturnType<typeof roadGraph>, table: THREE.Group, missions: Readonly<Record<string, Mission>>): Promise<Map<string, Flag>> {
  const flags = new Map<string, Flag>();
  // Where each stands: on the model, kept a plate's width inside its edge; how each stands: fanned out so every name
  // reads (flagFan.ts: the plate to the right or left of where it comes in, at one of a few heights).
  const sites = m.missions.flatMap(t => {
    const q = balances.get(t.id), at = t.entry ?? q?.entries[0];
    if (!at) return [];
    const where = relief.at(at[0], at[1]), inside = relief.w / 2 - 0.05, deep = relief.d / 2 - 0.04;
    where.x = Math.max(-inside, Math.min(inside, where.x)); where.z = Math.max(-deep, Math.min(deep, where.z));
    return [{ t, q, where }];
  });
  const stances = fanOut(sites.map(({ where }) => ({ x: where.x, z: where.z })));
  const goldMark = legend('play', SIGN_INK.onGold);
  let since = performance.now();
  for (const [k, { t, q, where }] of sites.entries()) {
    if (performance.now() - since > PLANT_SLICE_MS) { await waitNextFrame(); since = performance.now(); }
    const routes = q ? ROUTES.get(t.id) ?? ROUTES.set(t.id, routesOf(graph, q)).get(t.id)! : [], { side: sd, level } = stances[k]!;
    const h = heightOf(level), cx = (sd * SIGN.w) / 2;
    const group = new THREE.Group(), body = new THREE.Group(), plate = paint(512, 197, p => drawSign(p, t)), panelArt = paint(PANEL.w, PANEL.h, p => drawSignPanel(p, t, -1));
    // (The post under the plate's middle, never behind it: from the ground to the plate's foot, stretched as the body
    // rises: standSign.)
    const post = new THREE.Mesh(new THREE.CylinderGeometry(SIGN.post, SIGN.post, 1, 6), new THREE.MeshStandardMaterial({ color: 0x282a24, roughness: 0.5, metalness: 0.3 }));
    post.castShadow = true; post.position.x = cx;
    const front = face(SIGN.w, SIGN.h, plate.texture);
    (front.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    front.castShadow = true; front.position.set(cx, h - SIGN.h / 2, 0);
    // The panel: hung under the plate, grown down from its top edge in focus (`open`).
    const panel = new THREE.Group(), panelFace = face(SIGN.w, SIGN.panelH, panelArt.texture);
    panelFace.position.y = -SIGN.panelH / 2;
    const strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(SIGN_INK.gold), toneMapped: false });
    const stripBack = new THREE.Mesh(new THREE.PlaneGeometry(SIGN.stripW, SIGN.stripH), strip), stripMark = face(SIGN.stripH * 0.8, SIGN.stripH * 0.8, goldMark);
    stripBack.position.set(0, -SIGN.panelH + SIGN.stripY, 0.0006); stripMark.position.set(0, -SIGN.panelH + SIGN.stripY, 0.0012);
    const startHit = new THREE.Object3D(); startHit.position.copy(stripBack.position);
    const goalHits = goalRowsY(t.starViews.length).map(y => { const o = new THREE.Object3D(); o.position.set(-SIGN.w * 0.32, -(y / PANEL.h) * SIGN.panelH, 0); return o; });
    // (Behind the plate's rounded foot, a strip of its paint: open, the plate's lower corners meet the panel square.)
    const seam = new THREE.Mesh(new THREE.PlaneGeometry(SIGN.w, SIGN.h * RIM.corner), new THREE.MeshStandardMaterial({ color: SIGN_INK.plate, roughness: 0.85 }));
    seam.position.set(0, (SIGN.h * RIM.corner) / 2, -0.001);
    panel.add(panelFace, seam, stripBack, stripMark, startHit, ...goalHits);
    panel.position.set(cx, h - SIGN.h, 0.0008);
    const hit = new THREE.Object3D(); hit.position.set(cx, h - SIGN.h / 2, 0);
    body.add(front, panel, hit);
    group.add(post, body);
    group.position.copy(where);
    table.add(group);
    const roads = routes.map(r => new THREE.CatmullRomCurve3(r.pts.filter((_, k) => k % 2 === 0 || k === r.pts.length - 1).map(([x, y]) => relief.at(x, y, 0.006)), false, 'centripetal'));
    const camera = q && routes.length ? openingCamera(q, routes, missions[t.id]?.look?.camera) : null;
    const f: Flag = { tile: t, group, body, plate, panelArt, panel, strip, stripMark, post, hit, startHit, goalHits, scale: 1, sunk: 0, open: 0, height: h, roads, camera };
    standSign(f);
    flags.set(t.id, f);
  }
  return flags;
}

/** Sign `f` stood as its `open` (0 shut, 1 the panel down and the body risen) and `sunk` (0 standing, 1 under the
 * sand) say. */
export function standSign(f: Flag): void {
  // (The post ends under the panel once it opens: never behind a board.)
  const lift = riseOf(f.height) * f.open - (f.height + 0.02) * f.sunk, len = Math.max(0.001, f.height - SIGN.h + lift - SIGN.panelH * f.open);
  f.body.position.y = lift;
  // (Open, the sign grows from its foot so its panel reads at the zoom's distance.)
  f.scale = 1 + SIGN.grow * f.open;
  f.group.scale.setScalar(f.scale);
  f.post.scale.y = len;
  f.post.position.y = len / 2;
  f.panel.visible = f.open > 0.02;
  f.panel.scale.y = Math.max(0.001, f.open);
  f.group.visible = f.sunk < 0.98;
}
