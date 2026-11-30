/**
 * The upgrade tree's board on the chapter table (a video game; the owner's pick of 2026-11-30, concept 4 "SHELF
 * TREE", drawn on the table at its left beside the funds' plate, above the shelf): a walnut lectern with a brass tree
 * on it, the standard lens on its stem, then a fork into two branches of glass lenses (as many as the tree's data has
 * nodes), each with a paper tag (its path's chip, its name, its price, what it adds to the fielding price); under the
 * tree a row of square push-buttons, one per unit type with a tree, each carrying its tree in small as pips.
 *
 * Owned lenses fill amber with a green tick; the next one, payable, has a lit green rim and a green price; too dear, it
 * is dimmed with a red price; a locked one carries a padlock. Once a path is chosen, the other's joint is uncoupled (a
 * dark socket) and its lenses capped by screwed metal shutters, with the refit cap under its first lens (its price on
 * a tag). A picked lens (the first press) stands lifted and its tag swings. Logic in treeLook.ts; every mesh built at
 * once (the warm-up builds their shaders), states shown by colours and visibility only.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { TreeView } from '../../rules/trees';
import { box, FACE, face, hasGlyph, INK, paint, pushButton, type Painted, type Pen } from './tableArt';
import { boardLayout, isSame, lensAt, lensLook, nodeAt, stepsOf, tagName, tileX, type BoardLayout, type LensId, type LensLook, type Pickable } from './treeLook';

/** The board's place on the table (x, z of its foot's middle, m), its turn toward the room's middle (rad), how far
 * it leans back from upright (rad), and its scale (the tags read at the laptop's 1366 × 768). */
const PLACE = { x: -1.34, z: 0.46, turn: 0.38, lean: 0.74, scale: 1.18 } as const;
/** The paths' colours: their chips, and their stems' light once chosen. */
const PATH_INK = { a: INK.gold, b: '#7fb6e6' } as const;
const PATH_LIGHT = { a: new THREE.Color(0.55, 0.36, 0.04), b: new THREE.Color(0.12, 0.3, 0.5) } as const;
/** The glass's colours by look, and the owned amber's glow. */
const GLASS = { amber: 0xd99a2a, clear: 0x8cc7b4, dim: 0x24282a } as const;
const AMBER_GLOW = new THREE.Color(0.45, 0.22, 0.0), NO_GLOW = new THREE.Color(0, 0, 0), RIM_GLOW = new THREE.Color(0.25, 1.6, 0.35);
/** Brass: polished, and dark (the closed path's stem). */
const BRASS = 0xb58a3a, BRASS_DARK = 0x3d3427;
/** How far a picked lens lifts off the board (m) and its tag swings (rad); how fast both follow (1/s). */
const LIFT_M = 0.014, SWING = 0.16, FOLLOW = 12;

/** A lens on the board: its id, its group (lifted when picked), bezel and glass materials, painted face, shutter,
 * tag (its group swings) and painting, and the hit's anchor. */
interface Lens { id: LensId; group: THREE.Group; bezel: THREE.MeshStandardMaterial; glass: THREE.MeshStandardMaterial; face: Painted; shutter: THREE.Mesh; tag: THREE.Group; tagArt: Painted; hit: THREE.Object3D; lift: number }

/** The board, built: its group (set on the table), its press anchors (the screen lays its hit areas over them), what
 * it shows (`show`) and what moves (`update`). */
export interface TreeStand {
  group: THREE.Group;
  /** Each press's anchor and its data (`lens`: "std:0", "a:1", "refit:0"; `unit`: an asset's id). */
  hits: { at: THREE.Object3D; data: Record<string, string> }[];
  /** Shows the trees `views` with unit `unit`'s tree up (null: the first), `picked` picked. */
  show(views: readonly TreeView[], unit: string | null, picked: Pickable | null): void;
  /** Moves what moves at time `t`, s. */
  update(t: number): void;
}

/** A brass rod from (x0, y0) to (x1, y1) on the board, lying on it. */
function rod(x0: number, y0: number, x1: number, y1: number, mat: THREE.Material): THREE.Mesh {
  const len = Math.hypot(x1 - x0, y1 - y0), m = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, len, 8), mat);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0.006);
  m.rotation.z = -Math.atan2(x1 - x0, y1 - y0);
  m.castShadow = true;
  return m;
}

/** A lens's face: its node's pictogram in the glass's ink, its badge (a tick, a padlock). */
function drawLens(p: Pen, sign: string, look: LensLook): void {
  const ink = look.glass === 'amber' ? INK.dark : look.glass === 'clear' ? '#f4fff6' : '#77786f';
  p.g.clearRect(0, 0, p.w, p.h);
  p.glyph(hasGlyph(sign) ? sign : 'next', p.w / 2, p.h / 2, p.w * 0.56, ink, look.rim ? 6 : 0);
  if (look.badge === 'tick') { p.g.fillStyle = INK.green; p.g.beginPath(); p.g.arc(p.w * 0.76, p.h * 0.76, p.w * 0.2, 0, 7); p.g.fill(); p.glyph('tick', p.w * 0.76, p.h * 0.76, p.w * 0.3, '#ffffff'); }
  if (look.badge === 'lock') p.glyph('lock', p.w * 0.76, p.h * 0.74, p.w * 0.34, INK.light);
}

/** A tag: its path's chip, the node's name, its price (green, red or grey; none once owned or closed), and "+N" when
 * it raises the fielding price. */
function drawTag(p: Pen, path: 'std' | 'a' | 'b', name: string, price: number, fielding: number, look: LensLook): void {
  const isDim = look.shutter || look.badge === 'lock';
  p.ground(isDim ? '#a9a28c' : '#e3d9bc', 0.08, path === 'b' ? 3 : 7);
  const chipW = path === 'std' ? 0 : 54;
  if (path !== 'std') { p.rect(14, 14, 44, 44, PATH_INK[path], 6); p.text(path.toUpperCase(), 36, 38, 38, INK.dark, FACE.num, 'center'); }
  p.text(name, 24 + chipW, 38, 46, INK.dark, FACE.name, 'left', { most: p.w - 40 - chipW });
  const ink = look.price === 'green' ? INK.green : look.price === 'red' ? INK.red : '#6d6a5e';
  if (look.price) { p.glyph('currency', 40, 80, 44, ink); p.text(`${price}`, 70, 82, 48, ink, FACE.num); }
  if (fielding) p.text(`+${fielding}`, p.w - 18, 82, 40, INK.dark, FACE.num, 'right');
}

/** A unit's tile: its name over its tree in small (the standard's pip, then each path's: amber owned, green the next
 * payable, red the next too dear, dark otherwise, a bar across a closed path's). */
function drawTile(p: Pen, v: TreeView, isUp: boolean): void {
  p.rect(0, 0, p.w, p.h, isUp ? '#e9dfbf' : '#2b2d2f', 14);
  const ink = isUp ? INK.dark : INK.light, pip = (n: { state: string; canPay: boolean }) => (n.state === 'owned' ? INK.gold : n.state === 'next' ? (n.canPay ? INK.phos : INK.red) : isUp ? '#b5ad94' : '#4a4c4e');
  p.text(v.asset.toUpperCase(), p.w / 2, 26, 30, ink, FACE.name, 'center', { most: p.w - 16 });
  const dot = (x: number, y: number, n: { state: string; canPay: boolean }) => { p.g.fillStyle = pip(n); p.g.beginPath(); p.g.arc(x, y, 9, 0, 7); p.g.fill(); };
  dot(p.w / 2, 112, v.standard);
  v.paths.forEach((path, j) => {
    const x = p.w / 2 + (j ? 26 : -26);
    path.nodes.forEach((n, k) => dot(x, 84 - k * 22, n));
    if (path.nodes[0]?.state === 'closed') p.line(x - 12, 92, x + 12, 40, INK.red, 4);
  });
}

/** The refit cap's legend: the chosen path's chip, an arrow, the other's. */
function drawRefit(p: Pen, from: 'a' | 'b', to: 'a' | 'b'): void {
  p.g.clearRect(0, 0, p.w, p.h);
  p.rect(10, 18, 42, 42, PATH_INK[from], 6); p.text(from.toUpperCase(), 31, 41, 34, INK.dark, FACE.num, 'center');
  p.rect(76, 18, 42, 42, PATH_INK[to], 6); p.text(to.toUpperCase(), 97, 41, 34, INK.dark, FACE.num, 'center');
  p.line(28, 92, 100, 92, INK.light, 8); p.line(84, 80, 100, 92, INK.light, 8); p.line(84, 104, 100, 92, INK.light, 8);
}

/** The shutter's metal face: brushed grey, two screws. */
function drawShutter(p: Pen): void {
  p.ground('#6f7274', 0.18, 5);
  for (let y = 18; y < p.h; y += 22) p.line(10, y, p.w - 10, y, 'rgba(0,0,0,.22)', 3);
  for (const x of [p.w * 0.26, p.w * 0.74]) { p.g.fillStyle = '#2b2c2d'; p.g.beginPath(); p.g.arc(x, p.h / 2, 9, 0, 7); p.g.fill(); p.line(x - 6, p.h / 2 - 6, x + 6, p.h / 2 + 6, '#9a9c9e', 3); }
}

/** One lens of the board at `id`, its tag on the outer side (the standard's on the left). */
function buildLens(layout: BoardLayout, id: LensId, shutterMap: THREE.Texture): Lens {
  const at = lensAt(layout, id), r = layout.lens, group = new THREE.Group();
  group.position.set(at.x, at.y, 0.012);
  const bezel = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.32, metalness: 0.9 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0055, 8, 32), bezel);
  const glass = new THREE.MeshStandardMaterial({ color: GLASS.dim, roughness: 0.12, metalness: 0.05 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.008, 32), glass);
  disc.rotation.x = Math.PI / 2;
  const art = paint(128, 128, () => {}), lensFace = new THREE.Mesh(new THREE.CircleGeometry(r * 0.9, 32), new THREE.MeshStandardMaterial({ map: art.texture, transparent: true, roughness: 0.3, alphaTest: 0.02 }));
  lensFace.position.z = 0.0045;
  const shutter = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r * 1.06, 0.007, 32), new THREE.MeshStandardMaterial({ map: shutterMap, roughness: 0.45, metalness: 0.75 }));
  shutter.rotation.x = Math.PI / 2; shutter.position.z = 0.009;
  ring.castShadow = disc.castShadow = shutter.castShadow = true;
  const hit = new THREE.Object3D();
  group.add(ring, disc, lensFace, shutter, hit);
  // The tag, hanging from its lens's outer side.
  const { w, h } = layout.tag, side = id.path === 'b' ? 1 : -1, tag = new THREE.Group(), tagArt = paint(340, 104, () => {});
  const card = box(w, h, 0.003, 0xd9d0b4, { rough: 0.95, r: 0.002 }), cardFace = face(w * 0.97, h * 0.94, tagArt.texture);
  cardFace.position.z = 0.0017;
  card.add(cardFace);
  // (Swung round its hook, the end nearest the lens.)
  card.position.x = side * w / 2;
  tag.add(card);
  tag.position.set(at.x + side * (r + 0.012), at.y, 0.006);
  return { id, group, bezel, glass, face: art, shutter, tag, tagArt, hit, lift: 0 };
}

/** The board for the trees `views` (their units' tiles; as many rows as the longest path has nodes), standing on a
 * table top `top` m high. */
export function buildTreeStand(views: readonly TreeView[], top: number): TreeStand {
  const layout = boardLayout(stepsOf(views)), group = new THREE.Group(), board = new THREE.Group();
  group.position.set(PLACE.x, 0, PLACE.z); group.rotation.y = PLACE.turn;
  // (Scaled inside: the table's rise-in sets the outer group's scale.)
  const scaled = new THREE.Group();
  scaled.scale.setScalar(PLACE.scale);
  board.rotation.x = -PLACE.lean;
  scaled.add(board); group.add(scaled);
  // The walnut lectern: its board, a rail along its foot, a prop behind.
  const wood = box(layout.w + 0.04, layout.h + 0.02, 0.022, 0x4a2e1c, { rough: 0.55, r: 0.006 });
  wood.position.set(0, layout.h / 2, -0.011);
  const rail = box(layout.w + 0.06, 0.018, 0.03, 0x3a2416, { rough: 0.6, r: 0.004 });
  rail.position.set(0, -0.004, 0.004);
  const prop = box(0.03, layout.h * 0.9, 0.02, 0x2f1d12, { rough: 0.7 });
  prop.position.set(0, layout.h * 0.45, -0.05); prop.rotation.x = 0.9;
  board.add(wood, rail, prop);
  // (The foot on the table: the board's lowest point, leaned back, stands at the table's top.)
  board.position.y = (top + 0.012) / PLACE.scale;

  // The stem: the selected tile up to the standard, the standard up to the fork; each path from the fork up its column.
  const brass = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.32, metalness: 0.9 });
  const stems = { a: new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.32, metalness: 0.9 }), b: new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.32, metalness: 0.9 }) };
  const feed = rod(0, layout.tileY + layout.tile / 2, 0, layout.std.y - layout.lens, brass);
  board.add(feed, rod(0, layout.std.y + layout.lens, 0, layout.fork, brass));
  const joint = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 10), brass);
  joint.position.set(0, layout.fork, 0.006);
  board.add(joint);
  /** Each path's coupling rod (fork to its first lens: hidden, a socket shown, while the path is closed), and its other rods. */
  const couplings: Record<'a' | 'b', THREE.Mesh> = { a: null!, b: null! }, sockets: Record<'a' | 'b', THREE.Mesh> = { a: null!, b: null! };
  for (const path of ['a', 'b'] as const) {
    const x = path === 'a' ? -layout.column : layout.column;
    couplings[path] = rod(0, layout.fork, x, layout.rowY[0]! - layout.lens, stems[path]);
    const socket = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.003, 6, 16), new THREE.MeshStandardMaterial({ color: 0x141210, roughness: 0.8 }));
    socket.position.set(x * 0.32, layout.fork + (layout.rowY[0]! - layout.fork) * 0.32, 0.007);
    sockets[path] = socket;
    board.add(couplings[path], socket);
    for (let k = 1; k < layout.rowY.length; k++) board.add(rod(x, layout.rowY[k - 1]! + layout.lens, x, layout.rowY[k]! - layout.lens, stems[path]));
  }

  // The lenses and their tags.
  const shutterMap = paint(128, 128, drawShutter).texture, lenses: Lens[] = [];
  const ids: LensId[] = [{ path: 'std', k: 0 }, ...(['a', 'b'] as const).flatMap(path => layout.rowY.map((_, k) => ({ path, k })))];
  for (const id of ids) { const l = buildLens(layout, id, shutterMap); board.add(l.group, l.tag); lenses.push(l); }

  // The refit cap (under the closed path's first lens) and its price tag.
  const refitArt = paint(128, 128, () => {}), refit = pushButton(0.036, refitArt.texture, 0x3b3e44), refitHit = new THREE.Object3D();
  refit.rotation.x = Math.PI / 2;
  const refitPrice = paint(200, 80, () => {}), priceTag = face(0.058, 0.024, refitPrice.texture);
  const refitGroup = new THREE.Group();
  refitGroup.add(refit, priceTag, refitHit);
  board.add(refitGroup);

  // The units' tiles: square push-buttons along the board's foot.
  const tiles = views.map((v, k) => {
    const art = paint(128, 128, () => {}), button = pushButton(layout.tile, art.texture, 0x3b3e44), hit = new THREE.Object3D();
    button.rotation.x = Math.PI / 2;
    const at = new THREE.Group();
    at.position.set(tileX(layout, k, views.length), layout.tileY, 0);
    at.add(button, hit);
    board.add(at);
    return { asset: v.asset, art, cap: button.getObjectByName('cap')!, capMat: ((button.getObjectByName('cap')!.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial), hit, at };
  });

  // (Only the lectern's wood casts a shadow: the lamp's shadow pass draws every caster again each frame, and the
  // brass, the glass, the tags and the tiles add some seventy small ones it does not need.)
  group.traverse(o => { if ((o as THREE.Mesh).isMesh && o !== wood && o !== rail && o !== prop) o.castShadow = false; });

  const hits: TreeStand['hits'] = [
    ...lenses.map(l => ({ at: l.hit, data: { lens: `${l.id.path}:${l.id.k}` } })),
    { at: refitHit, data: { lens: 'refit:0' } },
    ...tiles.map(t => ({ at: t.hit, data: { unit: t.asset } })),
  ];

  /** What each painting last showed (painted again only when that changes). */
  const shown = new Map<string, string>();
  const once = (name: string, what: unknown, draw: () => void) => { const key = JSON.stringify(what); if (shown.get(name) !== key) { shown.set(name, key); draw(); } };
  let pickedNow: Pickable | null = null, lastT = NaN;

  const show: TreeStand['show'] = (all, unit, picked) => {
    pickedNow = picked;
    const v = all.find(q => q.asset === unit) ?? all[0];
    group.visible = !!v;
    tiles.forEach((t, k) => {
      const q = all.find(x => x.asset === t.asset), isUp = !!v && t.asset === v.asset;
      t.at.visible = !!q;
      if (!q) return;
      once(`tile ${k}`, [q, isUp], () => t.art.redraw(p => drawTile(p, q, isUp)));
      t.cap.position.y = layout.tile * (isUp ? 0.2 : 0.27);
      t.capMat.color.set(isUp ? 0x6b5a2e : 0x3b3e44);
      if (isUp) { feed.position.x = t.at.position.x / 2; const dx = -t.at.position.x, dy = layout.std.y - layout.lens - layout.tileY - layout.tile / 2; feed.rotation.z = -Math.atan2(dx, dy); feed.scale.y = Math.hypot(dx, dy) / ((feed.geometry as THREE.CylinderGeometry).parameters.height); }
    });
    if (!v) return;
    const chosen = v.chosen;
    for (const path of ['a', 'b'] as const) {
      const isClosed = !!chosen && chosen !== path;
      couplings[path].visible = !isClosed; sockets[path].visible = isClosed;
      stems[path].color.set(isClosed ? BRASS_DARK : BRASS);
      stems[path].emissive.copy(chosen === path ? PATH_LIGHT[path] : NO_GLOW);
    }
    for (const l of lenses) {
      const n = nodeAt(v, l.id);
      l.group.visible = l.tag.visible = !!n;
      if (!n) continue;
      const look = lensLook(n, isSame(picked, l.id));
      l.glass.color.set(GLASS[look.glass]); l.glass.emissive.copy(look.glass === 'amber' ? AMBER_GLOW : NO_GLOW);
      l.bezel.emissive.copy(look.rim ? RIM_GLOW : NO_GLOW);
      l.shutter.visible = look.shutter;
      once(`lens ${l.id.path}${l.id.k}`, [n.node.sign, look.glass, look.badge, look.rim], () => l.face.redraw(p => drawLens(p, n.node.sign, look)));
      once(`tag ${l.id.path}${l.id.k}`, [v.asset, n.node.id, n.node.price, n.node.fielding, look.price, look.shutter, look.badge], () => l.tagArt.redraw(p => drawTag(p, l.id.path, tagName(v.asset, n.node.id), n.node.price, n.node.fielding ?? 0, look)));
    }
    // The refit cap under the first lens of the path closed, its price beside it (outside).
    refitGroup.visible = !!v.refit && !!v.paths.find(p => p.id === v.refit!.to)?.nodes.length;
    if (v.refit) {
      const side = v.refit.to === 'a' ? -1 : 1, isPicked = isSame(picked, { path: 'refit', k: 0 });
      refitGroup.position.set(side * layout.column, layout.fork - 0.012, isPicked ? LIFT_M : 0);
      priceTag.position.set(side * 0.062, -0.002, 0.004);
      const from = v.chosen!, to = v.refit.to, price = v.refit.price, canPay = v.refit.canPay;
      once('refit', [from, to], () => refitArt.redraw(p => drawRefit(p, from, to)));
      once('refit price', [price, canPay], () => refitPrice.redraw(p => { p.ground('#e3d9bc', 0.08, 2); p.glyph('currency', 34, 40, 44, canPay ? INK.green : INK.red); p.text(`${price}`, 64, 44, 46, canPay ? INK.green : INK.red, FACE.num); }));
    }
  };

  const update: TreeStand['update'] = t => {
    const dt = Number.isNaN(lastT) ? 0 : Math.min(0.1, Math.max(0, t - lastT)), k = 1 - Math.exp(-FOLLOW * dt);
    lastT = t;
    for (const l of lenses) {
      const goal = isSame(pickedNow, l.id) && !l.shutter.visible ? 1 : 0;
      l.lift += (goal - l.lift) * k;
      l.group.position.z = 0.012 + LIFT_M * l.lift;
      l.tag.rotation.z = (l.id.path === 'b' ? -1 : 1) * SWING * l.lift * (1 + 0.25 * Math.sin(t * 7));
    }
  };

  return { group, hits, show, update };
}
