/**
 * The upgrade tree growing out of a unit on the chapter table's shelf (a video game; the owner's pick of 2026-11-30,
 * concept 4 "SHELF TREE", and his round-2 change: "the whole upgrade tree should spawn out of the actual 3d model of the
 * unit along the bottom ... held up by the lines of the tree which should have a 3d presence like the stems of the 3d
 * model pedestals"). A brass stem, as thick as the pedestals' rods, rises straight out of the unit's model through the
 * standard lens to a brass knuckle, where it forks into each path's column of glass lenses (the whole tree straight
 * above its unit, small enough to show at every stand), each lens holding its paper tag (its path's chip, its name, its price, what
 * it adds to the fielding price), sized to what it says.
 *
 * Owned lenses fill amber with a green tick; the next one, payable, has a lit green rim and a green price; too dear, it
 * is dimmed with a red price; a locked one carries a padlock. Both paths hang from the fork on the same curved brass
 * supports (the owner, 2026-11-30: the dark path "also connected to the main stand with a curved support which should
 * remain unlit"); once a path is chosen its supports glow in its colour, and the other's lenses are capped by screwed
 * metal shutters, the refit cap beside its first lens (its price on a tag). A picked lens (the first press) stands out from the tree and its tag swings. The tree grows up out of the
 * model and drops back into it (GROW_S); one tree at a time: another stand's drops before the next grows. Logic in treeLook.ts, paintings in treeArt.ts; every mesh built at once with
 * the table (the warm-up builds their shaders), states shown by colours and visibility, the stems' shapes made again
 * only when a tree comes up on another stand.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TreeView } from '../../rules/trees';
import { box, face, paint, pushButton, type Painted } from './tableArt';
import { drawLens, drawRefit, drawRefitPrice, drawShutter, drawLensTag } from './treeArt';
import { branchCourse, columnCourses, isAnotherTree, isSame, lensLook, nodeAt, supportOf, tagName, TREE, treeSpots, trunkCourse, type LensId, type Pickable } from './treeLook';

/** The stems: the pedestals' brass (their rods' colour, stands.glb; their thickness is TREE.stem). */
const STEM = { color: new THREE.Color(0.46, 0.34, 0.18), roughness: 0.38, metalness: 1 } as const;
/** The stems' light once their path is chosen (the other's, and both on an open fork, unlit). */
const PATH_LIGHT = { a: new THREE.Color(0.45, 0.28, 0.02), b: new THREE.Color(0.08, 0.22, 0.4) } as const;
/** The glass's colours by look, and the owned amber's glow. */
const GLASS = { amber: 0xe0a32a, clear: 0x8cc7b4, dim: 0x23272a } as const;
const AMBER_GLOW = new THREE.Color(0.6, 0.3, 0.0), NO_GLOW = new THREE.Color(0, 0, 0), RIM_GLOW = new THREE.Color(0.25, 1.6, 0.35);
/** How far the tree's plane leans back toward the camera above (rad). */
const TILT = 0.28;
/** How long the tree takes to grow or drop, s; how far a picked lens stands out (m) and its tag swings (rad); how fast
 * both follow (1/s). */
const GROW_S = 0.28, LIFT_M = 0.02, SWING = 0.12, FOLLOW = 12;
/** How long the unit's price tag takes to tear off and fall as the unit is bought, s; the tag's size and its hook's
 * height on the stem, m. */
const TEAR_S = 0.35, UNIT_TAG = { w: 0.17, h: 0.07, v: 0.1 } as const;

/** A lens: its id, its group (stands out when picked), bezel and glass materials, painted face, shutter, tag (its
 * group swings) and painting, and the hit's anchor. */
interface Lens { id: LensId; group: THREE.Group; bezel: THREE.MeshStandardMaterial; glass: THREE.MeshStandardMaterial; face: Painted; shutter: THREE.Mesh; tag: THREE.Group; card: THREE.Mesh; tagArt: Painted; hit: THREE.Object3D; lift: number; side: number; size: { w: number; lines: 1 | 2 } }

/** The tree, built: its group (in the table's frame), its press anchors (the screen lays its hit areas over them), what
 * it shows (`show`), what moves (`update`), and how far it has grown (0 to 1). */
export interface TreeStand {
  group: THREE.Group;
  /** The crown (the lenses from the standard up, the fork's branches, the tags, the refit cap): the focus's frame (the
   * trunk below the standard stays out of it, so the stands beside it blur). */
  crown: THREE.Object3D;
  /** The crown's bounds in its own frame (a lens standing out, a tag swinging, inside them): its screen frame and
   * depth taken from these corners, tight round the leaning tree (a world box round it held the boards behind). */
  crownBox: THREE.Box3;
  /** Each press's anchor and its data (`lens`: "std:0", "a:1", "refit:0"). */
  hits: { at: THREE.Object3D; data: Record<string, string> }[];
  /** Grows tree `view` out of the model whose top is at `top` (the table's frame; null: the tree drops), `picked`
   * picked; `unit` the unit's own price while it is not bought (a tag at the stem's foot; null once bought: it tears
   * off). */
  show(view: TreeView | null, top: THREE.Vector3 | null, picked: Pickable | null, unit?: { price: number; canPay: boolean } | null): void;
  /** Moves what moves at time `t`, s. */
  update(t: number): void;
  /** How far the tree has grown, 0 (none) to 1. */
  grown(): number;
  /** A press refused on `what` (a lens it cannot buy yet): that lens shakes, and `needed` (the lens to buy first, if
   * any) pulses; the tree stays as it is. */
  refuse(what: Pickable, needed: LensId | null): void;
  /** When the last press was refused (the time `update` was last given, s; NaN: none), for the checks. */
  refusedAt(): number;
}

/** How long a refused lens shakes and the lens needed first pulses, s; how far the shake turns it (rad) and how much
 * the pulse grows the lens. */
const REFUSE = { shakeS: 0.35, pulseS: 0.8, turn: 0.18, grow: 0.22 } as const;

/** Smoother step, 0 to 1. */
const ease = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };

/** A stem's tube through `points` (the tree's frame), as thick as the pedestals' rods, `z` m out of the tree's plane. */
const tube = (points: readonly { u: number; v: number }[], z = 0) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p.u, p.v, z)), false, 'centripetal'), 48, TREE.stem, 12, false);

/** Pedestal brass. */
const stemMaterial = () => new THREE.MeshStandardMaterial({ color: STEM.color, roughness: STEM.roughness, metalness: STEM.metalness });

/** One lens at `id` (placed by the tree's shape): a brass bezel, tinted glass under its painted face, the shutter; its
 * tag. */
function buildLens(id: LensId, shutterMap: THREE.Texture): Lens {
  const r = TREE.lens, group = new THREE.Group();
  const bezel = new THREE.MeshStandardMaterial({ color: STEM.color, roughness: 0.28, metalness: 1 }), ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0075, 10, 40), bezel);
  const glass = new THREE.MeshStandardMaterial({ color: GLASS.dim, roughness: 0.05, metalness: 0.25 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.97, r * 0.97, 0.012, 40), glass);
  disc.rotation.x = Math.PI / 2;
  const art = paint(160, 160, () => {}), lensFace = new THREE.Mesh(new THREE.CircleGeometry(r * 0.92, 40), new THREE.MeshStandardMaterial({ map: art.texture, transparent: true, roughness: 0.15, alphaTest: 0.02 }));
  lensFace.position.z = 0.0065;
  const shutter = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.08, r * 1.08, 0.01, 40), new THREE.MeshStandardMaterial({ map: shutterMap, roughness: 0.4, metalness: 0.5 }));
  shutter.rotation.x = Math.PI / 2; shutter.position.z = 0.012;
  const hit = new THREE.Object3D();
  group.add(ring, disc, lensFace, shutter, hit);
  // The tag: a paper card on a thin backing, its painting shown as far as its content goes (`sizeTag`).
  const { w, h } = TREE.tag, tag = new THREE.Group(), tagArt = paint(320, 160, () => {});
  const card = box(w, h, 0.004, 0xd9d0b4, { rough: 0.95, r: 0.003 }), cardFace = face(w, h, tagArt.texture);
  // (Clear of the backing's face by 2.5 mm: nearer, the two fought in the depth at the table's distance and the tags'
  // edges showed doubled.)
  cardFace.position.z = 0.0045;
  card.add(cardFace);
  tag.add(card);
  return { id, group, bezel, glass, face: art, shutter, tag, card, tagArt, hit, lift: 0, side: 1, size: { w: 320, lines: 2 } };
}

/** The tree for paths of `steps` nodes at most (the table's trees' longest), its parts built once. */
export function buildTreeStand(steps: number): TreeStand {
  const group = new THREE.Group(), crown = new THREE.Group();
  group.add(crown);
  group.rotation.order = 'YXZ';
  group.visible = false;
  const trunkMaterial = stemMaterial(), stems = { a: stemMaterial(), b: stemMaterial() }, stub = [{ u: 0, v: 0 }, { u: 0, v: 0.1 }];
  // (Placeholder shapes, made by `shape`.)
  const trunk = new THREE.Mesh(tube(stub), trunkMaterial), upper = new THREE.Mesh(tube(stub), trunkMaterial);
  // The fork's knuckle: a brass ball in a collar, the branches leaving it sideways; a collar where the trunk leaves the
  // model, as the pedestals' rods sit in their seats.
  const joint = new THREE.Group(), knuckle = new THREE.Mesh(new THREE.SphereGeometry(TREE.stem * 2.3, 18, 14), trunkMaterial);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(TREE.stem * 1.9, TREE.stem * 0.7, 10, 24), trunkMaterial);
  collar.position.y = -TREE.stem * 2.2; collar.rotation.x = Math.PI / 2;
  joint.add(knuckle, collar);
  const foot = new THREE.Mesh(new THREE.TorusGeometry(TREE.stem * 1.7, TREE.stem * 0.6, 10, 24), trunkMaterial);
  foot.rotation.x = Math.PI / 2;
  group.add(foot);
  const branch = (m: THREE.Material) => new THREE.Mesh(tube(stub), m);
  const couplings = { a: branch(stems.a), b: branch(stems.b) }, columns = { a: branch(stems.a), b: branch(stems.b) };
  group.add(trunk, upper, joint);
  crown.add(couplings.a, couplings.b, columns.a, columns.b);

  const shutterMap = paint(128, 128, drawShutter).texture, lenses: Lens[] = [];
  const ids: LensId[] = [{ path: 'std', k: 0 }, ...(['a', 'b'] as const).flatMap(path => Array.from({ length: steps }, (_, k) => ({ path, k })))];
  for (const id of ids) { const l = buildLens(id, shutterMap); crown.add(l.group, l.tag); lenses.push(l); }
  // The refit cap and its price tag.
  const refitArt = paint(128, 128, () => {}), refit = pushButton(0.075, refitArt.texture, 0x3b3e44), refitHit = new THREE.Object3D();
  refit.rotation.x = Math.PI / 2;
  const refitPrice = paint(200, 80, () => {}), priceTag = face(0.13, 0.052, refitPrice.texture);
  const refitGroup = new THREE.Group();
  refitGroup.add(refit, priceTag, refitHit);
  crown.add(refitGroup);
  // (Nothing of the tree casts a shadow: the lamp's shadow pass draws every caster each frame.)
  group.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = false; o.receiveShadow = true; } });

  // The unit's price while it is not bought: a tag hung on the stem's foot (torn off as it is bought).
  // (In the crown, so the focus keeps it sharp.)
  const unitArt = paint(220, 90, () => {}), unitTag = new THREE.Group(), unitCard = face(UNIT_TAG.w, UNIT_TAG.h, unitArt.texture);
  unitCard.position.set(UNIT_TAG.w / 2 + TREE.stem + 0.01, -UNIT_TAG.h / 2, 0.006);
  unitTag.add(unitCard); unitTag.position.set(0, UNIT_TAG.v, 0); unitTag.visible = false;
  crown.add(unitTag);
  let tornAt = -1, priced = false;

  const hits: TreeStand['hits'] = [...lenses.map(l => ({ at: l.hit, data: { lens: `${l.id.path}:${l.id.k}` } })), { at: refitHit, data: { lens: 'refit:0' } }];
  const shown = new Map<string, string>();
  const once = (name: string, what: unknown, draw: () => void) => { const key = JSON.stringify(what); if (shown.get(name) !== key) { shown.set(name, key); draw(); } };
  const v3 = (u: number, v: number) => new THREE.Vector3(u, v, 0);
  /** Tag `l`'s card sized to its painting's content: as wide as it takes, one line or two; hung from its hook. */
  const sizeTag = (l: Lens) => {
    const sx = l.size.w / 320, sy = l.size.lines === 2 ? 1 : 0.52, tex = l.tagArt.texture;
    l.card.scale.set(sx, sy, 1);
    l.card.position.x = l.side * TREE.tag.w * sx / 2;
    tex.repeat.set(sx, sy); tex.offset.set(0, 1 - sy);
  };

  /** The stems made and the parts placed (once: every tree stands straight above its unit). */
  const crownBox = new THREE.Box3(), spots = treeSpots(steps);
  const shape = () => {
    const at = spots, set = (m: THREE.Mesh, g: THREE.BufferGeometry) => { m.geometry.dispose(); m.geometry = g; };
    set(trunk, tube(trunkCourse().lower)); set(upper, tube(trunkCourse().upper));
    joint.position.set(at.fork.u, at.fork.v, 0);
    for (const path of ['a', 'b'] as const) {
      const first = at.lens({ path, k: 0 }), last = at.lens({ path, k: steps - 1 });
      set(couplings[path], tube(branchCourse(at.fork, first)));
      // (A column a stem between each lens and the next, rim to rim: none crosses a lens.)
      const parts = columnCourses(at, path, steps).map(c => tube(c));
      set(columns[path], parts.length ? mergeGeometries(parts) : tube([last, { u: last.u, v: last.v + 1e-4 }]));
      for (const g of parts) g.dispose();
    }
    for (const l of lenses) {
      const p = at.lens(l.id), q = at.hook(l.id);
      l.group.position.set(p.u, p.v, 0);
      l.tag.position.set(q.u, q.v, 0.004);
      l.side = at.side(l.id);
      sizeTag(l);
    }
    // (The crown's bounds in its own frame: its parts' places, its tags' and lenses' reach, a margin for the lift.)
    crownBox.makeEmpty();
    for (const l of lenses) { const p = at.lens(l.id), q = at.hook(l.id); crownBox.expandByPoint(v3(p.u - TREE.lens, p.v - TREE.lens)).expandByPoint(v3(q.u + l.side * TREE.tag.w, q.v + TREE.tag.h / 2)).expandByPoint(v3(q.u, q.v - TREE.tag.h / 2)); }
    // (And the unit's price tag, while it hangs.)
    crownBox.expandByPoint(v3(0, UNIT_TAG.v - UNIT_TAG.h)).expandByPoint(v3(UNIT_TAG.w + 0.02, UNIT_TAG.v));
    crownBox.expandByVector(new THREE.Vector3(0.03, 0.03, 0.04));
  };
  shape();

  let pending: { next: TreeView; top: THREE.Vector3; picked: Pickable | null } | null = null;
  let view: TreeView | null = null, pickedNow: Pickable | null = null, lastT = NaN, grow = 0, growing = false, refitLift = 0;
  /** The last refused press: when, the lens refused and the lens needed first. */
  let refused = { at: NaN, what: null as Pickable | null, needed: null as LensId | null };
  const show: TreeStand['show'] = (next, top, picked, unit = null) => {
    pickedNow = picked;
    // (The unit's price: shown while it is not bought; bought, the tag tears off (update).)
    if (unit) {
      priced = true; tornAt = -1; unitTag.visible = true; unitTag.rotation.z = 0; unitTag.position.y = UNIT_TAG.v; unitTag.scale.setScalar(1);
      once('unit price', [unit.price, unit.canPay], () => unitArt.redraw(p => drawRefitPrice(p, unit.price, unit.canPay)));
    } else if (priced) { priced = false; tornAt = lastT; }
    if (!next || !top) { growing = false; pending = null; return; }
    // (On another stand, with a tree up: that one drops into its model first, then this one grows (the owner: one tree
    // at a time); with none up, it grows at once.)
    // (The same unit's tree measured again a little off, as it flies in place, is the same tree: the owner's bug of
    // 2026-12-02, every press dropped it and grew it again.)
    const isElsewhere = isAnotherTree(view ? { asset: view.asset, at: group.position } : null, next.asset, top);
    if (isElsewhere && grow > 0.001) { pending = { next, top: top.clone(), picked }; growing = false; return; }
    if (isElsewhere) grow = 0;
    pending = null;
    view = next; growing = true;
    if (isElsewhere) group.position.copy(top);
    // (Square to the table's front, leaned back toward the camera above: turned to face it, an end tree's far side went
    // deep, and the boards behind it stayed inside the focus's depth.)
    group.rotation.set(-TILT, 0, 0);

    // (A path shows only the nodes it has: none (the HEAVY's b, the C130's both), its support gone too; one, no column.
    // Both supports always join the fork; the chosen path's glows, the other's (and both on an open fork) stay plain
    // brass; a refit swaps which.)
    for (const path of ['a', 'b'] as const) {
      const n = next.paths.find(p => p.id === path)?.nodes.length ?? 0, support = supportOf(next, path);
      couplings[path].visible = support.shown; columns[path].visible = n > 1;
      stems[path].emissive.copy(support.lit ? PATH_LIGHT[path] : NO_GLOW);
    }
    joint.visible = upper.visible = next.paths.some(p => p.nodes.length > 0);
    for (const l of lenses) {
      const n = nodeAt(next, l.id);
      l.group.visible = l.tag.visible = !!n;
      if (!n) continue;
      const look = lensLook(n, isSame(picked, l.id));
      l.glass.color.set(GLASS[look.glass]); l.glass.emissive.copy(look.glass === 'amber' ? AMBER_GLOW : NO_GLOW);
      l.bezel.emissive.copy(look.rim ? RIM_GLOW : NO_GLOW);
      l.shutter.visible = look.shutter;
      once(`lens ${l.id.path}${l.id.k}`, [n.node.sign, look.glass, look.badge, look.rim], () => l.face.redraw(p => drawLens(p, n.node.sign, look)));
      once(`tag ${l.id.path}${l.id.k}`, [next.asset, n.node.id, n.node.price, n.node.fielding, look.price, look.shutter, look.badge], () => { l.tagArt.redraw(p => { l.size = drawLensTag(p, l.id.path, tagName(next.asset, n.node.id), n.node.price, n.node.fielding ?? 0, look); }); sizeTag(l); });
    }
    // The refit cap, once a path is chosen and the other has a node: under the closed path's first lens.
    refitGroup.visible = !!next.refit && !!next.paths.find(p => p.id === next.refit!.to)?.nodes.length;
    if (next.refit) {
      const spot = spots.refit(next.refit.to), side = next.refit.to === 'a' ? -1 : 1;
      refitGroup.position.set(spot.u, spot.v, 0);
      priceTag.position.set(side * 0.12, 0, 0.006);
      const from = next.chosen!, to = next.refit.to, price = next.refit.price, canPay = next.refit.canPay;
      once('refit', [from, to], () => refitArt.redraw(p => drawRefit(p, from, to)));
      once('refit price', [price, canPay], () => refitPrice.redraw(p => drawRefitPrice(p, price, canPay)));
    }
  };

  const update: TreeStand['update'] = t => {
    const dt = Number.isNaN(lastT) ? 0 : Math.min(0.1, Math.max(0, t - lastT)), k = 1 - Math.exp(-FOLLOW * dt);
    lastT = t;
    grow = Math.min(1, Math.max(0, grow + (growing ? dt : -dt) / GROW_S));
    // (Dropped: the next tree waiting grows now.)
    if (grow === 0 && pending) { const p = pending; pending = null; show(p.next, p.top, p.picked); }
    group.visible = grow > 0.001;
    if (!group.visible) return;
    // (Grown up out of the model: the whole tree scaled from its foot, the tags opening last.)
    const e = ease(grow), wide = 0.3 + 0.7 * e;
    group.scale.set(wide, Math.max(0.001, e), wide);
    for (const l of lenses) {
      const goal = isSame(pickedNow, l.id) && !l.shutter.visible ? 1 : 0;
      l.lift += (goal - l.lift) * k;
      l.group.position.z = LIFT_M * l.lift;
      l.tag.position.z = 0.004 + LIFT_M * l.lift;
      l.tag.rotation.z = (l.id.path === 'b' ? -1 : 1) * SWING * l.lift * (1 + 0.25 * Math.sin(t * 7));
      l.tag.scale.setScalar(Math.max(0.001, ease(grow * 1.6 - 0.6)));
      // (A refused press: its lens shakes, a fast damped turn; the lens needed first swells and settles twice.)
      const since = t - refused.at;
      const shake = isSame(refused.what, l.id) && since < REFUSE.shakeS ? REFUSE.turn * Math.sin(since * 70) * (1 - since / REFUSE.shakeS) : 0;
      const pulse = isSame(refused.needed, l.id) && since < REFUSE.pulseS ? REFUSE.grow * Math.sin((since / REFUSE.pulseS) * Math.PI * 2) ** 2 : 0;
      l.group.rotation.z = shake;
      l.group.scale.setScalar(1 + pulse);
    }
    // (The unit's price tag torn off as it is bought: it swings away and falls, shrinking, in TEAR_S.)
    if (tornAt >= 0) {
      const u = Math.min(1, (t - tornAt) / TEAR_S);
      unitTag.rotation.z = -1.4 * u; unitTag.position.y = UNIT_TAG.v - 0.12 * u * u; unitTag.scale.setScalar(Math.max(0.001, 1 - u));
      if (u >= 1) { tornAt = -1; unitTag.visible = false; }
    }
    refitLift += ((pickedNow?.path === 'refit' ? 1 : 0) - refitLift) * k;
    refitGroup.position.z = LIFT_M * refitLift;
  };

  const refuse: TreeStand['refuse'] = (what, needed) => { refused = { at: Number.isNaN(lastT) ? 0 : lastT, what, needed }; };
  return { group, crown, crownBox, hits, show, update, grown: () => ease(grow), refuse, refusedAt: () => refused.at };
}
