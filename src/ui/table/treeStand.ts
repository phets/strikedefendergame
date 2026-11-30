/**
 * The upgrade tree growing out of a unit on the chapter table's shelf (a video game; the owner's pick of 2026-11-30,
 * concept 4 "SHELF TREE", and his round-2 change: "the whole upgrade tree should spawn out of the actual 3d model of the
 * unit along the bottom ... held up by the lines of the tree which should have a 3d presence like the stems of the 3d
 * model pedestals"). A brass stem, as the pedestals' rods are, rises out of the unit's model to the standard lens,
 * forks, and climbs each path's column of glass lenses, each lens holding its paper tag (its path's chip, its name, its
 * price, what it adds to the fielding price). Near the shelf's ends the crown leans in so the whole tree shows.
 *
 * Owned lenses fill amber with a green tick; the next one, payable, has a lit green rim and a green price; too dear, it
 * is dimmed with a red price; a locked one carries a padlock. Once a path is chosen, the other's joint is uncoupled (a
 * dark socket) and its lenses capped by screwed metal shutters, the refit cap under its first lens (its price on a
 * tag). A picked lens (the first press) stands out from the tree and its tag swings. The tree grows up out of the
 * model and drops back into it (GROW_S). Logic in treeLook.ts, paintings in treeArt.ts; every mesh built at once with
 * the table (the warm-up builds their shaders), states shown by colours and visibility, the stems' shapes made again
 * only when a tree comes up on another stand.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { TreeView } from '../../rules/trees';
import { box, face, paint, pushButton, type Painted } from './tableArt';
import { drawLens, drawRefit, drawRefitPrice, drawShutter, drawTag } from './treeArt';
import { isSame, leanOf, lensLook, nodeAt, tagName, TREE, treeSpots, type LensId, type Pickable } from './treeLook';

/** The stems: the pedestals' brass (their rods' colour, stands.glb), the trunk's and the branches' radius (m), and
 * dark brass (the closed path's). */
const STEM = { color: new THREE.Color(0.46, 0.34, 0.18), roughness: 0.32, metalness: 1, trunk: 0.0075, branch: 0.0058, dark: new THREE.Color(0.07, 0.06, 0.05) } as const;
/** The stems' light once their path is chosen. */
const PATH_LIGHT = { a: new THREE.Color(0.45, 0.28, 0.02), b: new THREE.Color(0.08, 0.22, 0.4) } as const;
/** The glass's colours by look, and the owned amber's glow. */
const GLASS = { amber: 0xe0a32a, clear: 0x8cc7b4, dim: 0x23272a } as const;
const AMBER_GLOW = new THREE.Color(0.6, 0.3, 0.0), NO_GLOW = new THREE.Color(0, 0, 0), RIM_GLOW = new THREE.Color(0.25, 1.6, 0.35);
/** How far the tree's plane leans back toward the camera above (rad). */
const TILT = 0.28;
/** How long the tree takes to grow or drop, s; how far a picked lens stands out (m) and its tag swings (rad); how fast
 * both follow (1/s). */
const GROW_S = 0.28, LIFT_M = 0.02, SWING = 0.12, FOLLOW = 12;

/** A lens: its id, its group (stands out when picked), bezel and glass materials, painted face, shutter, tag (its
 * group swings) and painting, and the hit's anchor. */
interface Lens { id: LensId; group: THREE.Group; bezel: THREE.MeshStandardMaterial; glass: THREE.MeshStandardMaterial; face: Painted; shutter: THREE.Mesh; tag: THREE.Group; tagArt: Painted; hit: THREE.Object3D; lift: number }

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
   * picked. */
  show(view: TreeView | null, top: THREE.Vector3 | null, picked: Pickable | null): void;
  /** Moves what moves at time `t`, s. */
  update(t: number): void;
  /** How far the tree has grown, 0 (none) to 1. */
  grown(): number;
}

/** Smoother step, 0 to 1. */
const ease = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };

/** A stem's tube through `points` (the tree's frame), `radius` m. */
const tube = (points: THREE.Vector3[], radius: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'centripetal'), 24, radius, 10, false);

/** Pedestal brass. */
const stemMat = () => new THREE.MeshStandardMaterial({ color: STEM.color, roughness: STEM.roughness, metalness: STEM.metalness });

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
  const { w, h } = TREE.tag, tag = new THREE.Group(), tagArt = paint(320, 160, () => {});
  const card = box(w, h, 0.004, 0xd9d0b4, { rough: 0.95, r: 0.003 }), cardFace = face(w * 0.97, h * 0.95, tagArt.texture);
  cardFace.position.z = 0.0022;
  card.add(cardFace);
  tag.add(card);
  return { id, group, bezel, glass, face: art, shutter, tag, tagArt, hit, lift: 0 };
}

/** The tree for paths of `steps` nodes at most (the table's trees' longest), its parts built once. */
export function buildTreeStand(steps: number): TreeStand {
  const group = new THREE.Group(), crown = new THREE.Group();
  group.add(crown);
  group.rotation.order = 'YXZ';
  group.visible = false;
  const trunkMat = stemMat(), stems = { a: stemMat(), b: stemMat() };
  // (Placeholder shapes, made again for each stand's lean by `shape`.)
  const trunk = new THREE.Mesh(tube([new THREE.Vector3(), new THREE.Vector3(0, 0.1, 0)], STEM.trunk), trunkMat), joint = new THREE.Mesh(new THREE.SphereGeometry(0.012, 14, 12), trunkMat);
  const branch = (m: THREE.Material) => new THREE.Mesh(tube([new THREE.Vector3(), new THREE.Vector3(0, 0.1, 0)], STEM.branch), m);
  const couplings = { a: branch(stems.a), b: branch(stems.b) }, columns = { a: branch(stems.a), b: branch(stems.b) };
  const socketMat = new THREE.MeshStandardMaterial({ color: 0x141210, roughness: 0.8 });
  const sockets = { a: new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0045, 8, 18), socketMat), b: new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0045, 8, 18), socketMat) };
  group.add(trunk, joint);
  crown.add(couplings.a, couplings.b, columns.a, columns.b, sockets.a, sockets.b);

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

  const hits: TreeStand['hits'] = [...lenses.map(l => ({ at: l.hit, data: { lens: `${l.id.path}:${l.id.k}` } })), { at: refitHit, data: { lens: 'refit:0' } }];
  const shown = new Map<string, string>();
  const once = (name: string, what: unknown, draw: () => void) => { const key = JSON.stringify(what); if (shown.get(name) !== key) { shown.set(name, key); draw(); } };
  const v3 = (u: number, v: number) => new THREE.Vector3(u, v, 0);

  /** The stems made and the parts placed for a tree leaning `lean` m (again only when the lean changes). */
  let lean = NaN;
  const crownBox = new THREE.Box3();
  const shape = (to: number) => {
    if (to === lean) return;
    lean = to;
    const at = treeSpots(steps, lean), set = (m: THREE.Mesh, g: THREE.BufferGeometry) => { m.geometry.dispose(); m.geometry = g; };
    set(trunk, tube([v3(0, -0.03), v3(0, 0.06), v3(at.std.u * 0.7, at.std.v - 0.06), v3(at.std.u, at.std.v), v3(at.fork.u, at.fork.v)], STEM.trunk));
    joint.position.set(at.fork.u, at.fork.v, 0);
    for (const path of ['a', 'b'] as const) {
      const first = at.lens({ path, k: 0 }), last = at.lens({ path, k: steps - 1 });
      set(couplings[path], tube([v3(at.fork.u, at.fork.v), v3(at.fork.u + (first.u - at.fork.u) * 0.55, at.fork.v + 0.05), v3(first.u, first.v - TREE.lens * 0.9)], STEM.branch));
      set(columns[path], tube([v3(first.u, first.v), v3(first.u, (first.v + last.v) / 2), v3(last.u, last.v + 1e-4)], STEM.branch));
      sockets[path].position.set(at.fork.u + (first.u - at.fork.u) * 0.3, at.fork.v + 0.02, 0);
    }
    for (const l of lenses) {
      const p = at.lens(l.id), q = at.tag(l.id);
      l.group.position.set(p.u, p.v, 0);
      l.tag.position.set(q.u, q.v, 0.004);
    }
    // (The crown's bounds in its own frame: its parts' places, its tags' and lenses' reach, a margin for the lift.)
    crownBox.makeEmpty();
    for (const l of lenses) { const p = at.lens(l.id), q = at.tag(l.id); crownBox.expandByPoint(v3(p.u - TREE.lens, p.v - TREE.lens)).expandByPoint(v3(q.u + TREE.tag.w / 2, q.v + TREE.tag.h / 2)).expandByPoint(v3(q.u - TREE.tag.w / 2, q.v - TREE.tag.h / 2)); }
    crownBox.expandByVector(new THREE.Vector3(0.03, 0.03, 0.04));
  };

  let view: TreeView | null = null, pickedNow: Pickable | null = null, lastT = NaN, grow = 0, growing = false, refitLift = 0;
  const show: TreeStand['show'] = (next, top, picked) => {
    pickedNow = picked;
    if (!next || !top) { growing = false; return; }
    // (On another stand: grown again from its model.)
    if (view?.asset !== next.asset || !group.position.equals(top)) grow = 0;
    view = next; growing = true;
    group.position.copy(top);
    // (Square to the table's front, leaned back toward the camera above (turned to face it, an end tree's far side went
    // deep, and the boards behind it stayed inside the focus's depth); the crown leaning in near the shelf's ends.)
    group.rotation.set(-TILT, 0, 0);
    shape(leanOf(top.x));
    // (A path shows only the nodes it has: none (the HEAVY's b, the C130's both), its coupling and socket gone too; one,
    // no column.)
    for (const path of ['a', 'b'] as const) {
      const isClosed = !!next.chosen && next.chosen !== path, n = next.paths.find(p => p.id === path)?.nodes.length ?? 0;
      couplings[path].visible = n > 0 && !isClosed; sockets[path].visible = n > 0 && isClosed; columns[path].visible = n > 1;
      stems[path].color.copy(isClosed ? STEM.dark : STEM.color);
      stems[path].emissive.copy(next.chosen === path ? PATH_LIGHT[path] : NO_GLOW);
    }
    joint.visible = next.paths.some(p => p.nodes.length > 0);
    for (const l of lenses) {
      const n = nodeAt(next, l.id);
      l.group.visible = l.tag.visible = !!n;
      if (!n) continue;
      const look = lensLook(n, isSame(picked, l.id));
      l.glass.color.set(GLASS[look.glass]); l.glass.emissive.copy(look.glass === 'amber' ? AMBER_GLOW : NO_GLOW);
      l.bezel.emissive.copy(look.rim ? RIM_GLOW : NO_GLOW);
      l.shutter.visible = look.shutter;
      once(`lens ${l.id.path}${l.id.k}`, [n.node.sign, look.glass, look.badge, look.rim], () => l.face.redraw(p => drawLens(p, n.node.sign, look)));
      once(`tag ${l.id.path}${l.id.k}`, [next.asset, n.node.id, n.node.price, n.node.fielding, look.price, look.shutter, look.badge], () => l.tagArt.redraw(p => drawTag(p, l.id.path, tagName(next.asset, n.node.id), n.node.price, n.node.fielding ?? 0, look)));
    }
    // The refit cap, once a path is chosen and the other has a node: under the closed path's first lens.
    refitGroup.visible = !!next.refit && !!next.paths.find(p => p.id === next.refit!.to)?.nodes.length;
    if (next.refit) {
      const spot = treeSpots(steps, lean).refit(next.refit.to), side = next.refit.to === 'a' ? -1 : 1;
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
    }
    refitLift += ((pickedNow?.path === 'refit' ? 1 : 0) - refitLift) * k;
    refitGroup.position.z = LIFT_M * refitLift;
  };

  return { group, crown, crownBox, hits, show, update, grown: () => ease(grow) };
}
