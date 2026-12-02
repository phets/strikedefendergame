/**
 * The upgrade tree on the chapter table, as logic (a video game; the owner's pick of 2026-11-30, concept 4 "SHELF
 * TREE", and his round-2 change: the tree grows out of the unit's model on its shelf stand): how each lens of a unit's
 * tree looks for its node's state (src/rules/trees.ts treeViewOf), what a press on a lens or the refit cap does (pick,
 * then a second press on the same thing buys), what a press on a shelf stand does (its tree up or down), the tags'
 * words, and where each part of the tree stands. Pure: the picture is treeStand.ts.
 *
 * @module
 */
import type { NodeView, TreeView } from '../../rules/trees';

/** A lens on the board: the standard (`std`, k 0) or node `k` (from 0) of path `a` or `b`. */
export interface LensId { path: 'std' | 'a' | 'b'; k: number }

/** What can be picked on the board: a lens, or the refit cap. */
export type Pickable = LensId | { path: 'refit'; k: 0 };

/** How a lens looks: its glass (amber once owned, clear when it can be bought, dim otherwise), its rim lit green (the
 * next node, payable), its price's ink (none once owned or closed), its badge (a tick once owned, a padlock while
 * locked), its shutter (on the path closed), and whether it stands lifted (picked). */
export interface LensLook {
  glass: 'amber' | 'clear' | 'dim'; rim: boolean; price: 'green' | 'red' | 'grey' | null;
  badge: 'tick' | 'lock' | null; shutter: boolean; lifted: boolean;
}

/** Path `path`'s supports in tree `v`: shown (it has nodes; both join the fork, chosen or not, the owner's 2026-11-30)
 * and lit (it is the chosen one; the other, and both on an open fork, plain brass). */
export function supportOf(v: TreeView, path: 'a' | 'b'): { shown: boolean; lit: boolean } {
  return { shown: (v.paths.find(p => p.id === path)?.nodes.length ?? 0) > 0, lit: v.chosen === path };
}

/** Whether two pickables are the same. */
export const isSame = (a: Pickable | null, b: Pickable | null): boolean => !!a && !!b && a.path === b.path && a.k === b.k;

/** How the lens of node view `v` looks, `picked` or not. */
export function lensLook(v: NodeView, picked: boolean): LensLook {
  switch (v.state) {
    case 'owned': return { glass: 'amber', rim: false, price: null, badge: 'tick', shutter: false, lifted: false };
    case 'next': return { glass: v.canPay ? 'clear' : 'dim', rim: v.canPay, price: v.canPay ? 'green' : 'red', badge: null, shutter: false, lifted: picked && v.canPay };
    case 'locked': return { glass: 'dim', rim: false, price: 'grey', badge: 'lock', shutter: false, lifted: false };
    default: return { glass: 'dim', rim: false, price: null, badge: null, shutter: true, lifted: false };
  }
}

/** The node view of lens `id` in tree `v` (none: no such node). */
export function nodeAt(v: TreeView, id: LensId): NodeView | null {
  if (id.path === 'std') return v.standard;
  return v.paths.find(p => p.id === id.path)?.nodes[id.k] ?? null;
}

/** Whether `what` can be bought now in tree `v`: the next node, payable; or the refit, payable. */
export function isBuyable(v: TreeView, what: Pickable): boolean {
  if (what.path === 'refit') return !!v.refit?.canPay;
  const n = nodeAt(v, what);
  return !!n && n.state === 'next' && n.canPay;
}

/** The lens to buy before `what` can be bought, for a press on a locked lens (the owner's bug of 2026-12-02: a refused
 * press shows what is needed first, never words): the standard while it is not owned, else the next node of the
 * lens's own path. None for a lens that is not locked (the next one too dear shows its red price; a closed path its
 * shutter) or for the refit cap. */
export function neededFirst(v: TreeView, what: Pickable): LensId | null {
  if (what.path === 'refit') return null;
  const n = nodeAt(v, what);
  if (!n || n.state !== 'locked') return null;
  if (v.standard.state !== 'owned') return { path: 'std', k: 0 };
  if (what.path === 'std') return null;
  const k = v.paths.find(p => p.id === what.path)?.nodes.findIndex(q => q.state === 'next') ?? -1;
  return k >= 0 ? { path: what.path, k } : null;
}

/** How near, m, the tree's new place may be to its old for the same unit's tree to stay up: a unit picked on its stand
 * flies in place (rolling, bobbing), so its top measured again is never quite where it was. */
export const SAME_TREE_M = 0.1;

/** Whether a tree shown for `asset` at `top` is another tree than the one up (`was`: its asset and place; none up):
 * another unit's, or the same unit's stand elsewhere on the shelf. */
export function isAnotherTree(was: { asset: string; at: { x: number; y: number; z: number } } | null, asset: string, top: { x: number; y: number; z: number }): boolean {
  return !was || was.asset !== asset || Math.hypot(was.at.x - top.x, was.at.y - top.y, was.at.z - top.z) > SAME_TREE_M;
}

/** What a press on `what` does with `picked` picked before: the thing picked after it, and what to buy (the node's
 * path, `refit`, or none). The first press on a buyable thing picks it; a second press on the same buys it; a press on
 * anything that cannot be bought picks nothing. */
export function pressOn(v: TreeView, picked: Pickable | null, what: Pickable): { picked: Pickable | null; buy: 'a' | 'b' | 'refit' | null } {
  if (!isBuyable(v, what)) return { picked: null, buy: null };
  if (!isSame(picked, what)) return { picked: what, buy: null };
  // (The standard is bought through either path: the rules buy it first, whatever path is asked.)
  return { picked: null, buy: what.path === 'refit' ? 'refit' : what.path === 'b' ? 'b' : 'a' };
}

/** A node's name on its tag: its id without its unit's prefix, in capitals ("hog-long-run" → "LONG RUN"). The ids
 * are placeholders until Gameplay names the nodes. */
export function tagName(asset: string, id: string): string {
  return (id.startsWith(`${asset}-`) ? id.slice(asset.length + 1) : id).replace(/-/g, ' ').toUpperCase();
}

/** The most nodes on a path of any tree in `views` (the board's rows; the trees' data decides, never a fixed count),
 * at least 1. */
export const stepsOf = (views: readonly TreeView[]): number => Math.max(1, ...views.flatMap(v => v.paths.map(p => p.nodes.length)));

/** What a press on shelf stand `stand` does, with the stand whose tree is up (`up`, null: none), the unit owned or
 * not (`isHad`), with a tree or not (`hasTree`), and payable (`canBuy`; the owner, 2026-11-30: "pressing a unit you
 * haven't bought should show its tree first"): a unit with a tree puts it up (any other down); pressed again, an owned
 * unit's tree comes down, an unowned unit is bought (the chapter screen's pick-then-confirm; too dear, nothing). A
 * unit with no tree: bought at once when unowned, as before. */
export function pressStand(stand: string, up: string | null, isHad: boolean, hasTree: boolean, canBuy = false): { up: string | null; buy: boolean } {
  if (!hasTree) return { up: null, buy: !isHad && canBuy };
  if (up !== stand) return { up: stand, buy: false };
  return isHad ? { up: null, buy: false } : { up: stand, buy: canBuy };
}

/** Tree `v` as an unowned unit's shows it: every node locked, nothing payable, no path chosen, no refit (both supports
 * plain): what buying the unit opens, not yet open. */
export function lockedView(v: TreeView): TreeView {
  const lock = (n: TreeView['standard']): TreeView['standard'] => ({ ...n, state: 'locked', canPay: false });
  return { ...v, standard: lock(v.standard), paths: v.paths.map(p => ({ ...p, nodes: p.nodes.map(lock) })), chosen: null, refit: null };
}

/** The tree's size, m (small enough that every unit's tree rises straight above it on screen, the owner's
 * 2026-11-30): its lenses' radius, its tags' largest size, the standard lens's and the fork's heights, the paths'
 * columns either side of the trunk, the first row's height, the step between rows, the gap from a lens to its tag, and
 * the stems' radius (the pedestals' rods', stands.glb). */
export const TREE = { lens: 0.05, tag: { w: 0.24, h: 0.12 }, std: 0.17, fork: 0.27, column: 0.17, row: 0.4, step: 0.21, gap: 0.012, stem: 0.0082 } as const;

/** A part's place in the tree's own frame (u along the table, v up, m, from its unit's model top). */
export interface TreeSpot { u: number; v: number }

/** The tree's parts for paths of `steps` nodes, straight above its unit: the standard lens on the trunk, the fork, each
 * lens's middle (path a's column on the left, b's on the right, rows upward), each tag's side (-1 left, 1 right: a's to
 * the left of its lens, b's and the standard's to the right) and its hook (where it hangs from its lens), and the refit
 * cap's, beside the closed path's first lens, outward and lower. */
export function treeSpots(steps: number): {
  std: TreeSpot; fork: TreeSpot; lens(id: LensId): TreeSpot; side(id: LensId): number; hook(id: LensId): TreeSpot; refit(path: 'a' | 'b'): TreeSpot;
} {
  const std = { u: 0, v: TREE.std }, fork = { u: 0, v: TREE.fork }, sideOf = (p: 'a' | 'b') => (p === 'a' ? -1 : 1);
  const lens = (id: LensId): TreeSpot => (id.path === 'std' ? std : { u: sideOf(id.path) * TREE.column, v: TREE.row + Math.min(id.k, steps - 1) * TREE.step });
  const side = (id: LensId) => (id.path === 'std' ? 1 : sideOf(id.path));
  const hook = (id: LensId): TreeSpot => { const at = lens(id); return { u: at.u + side(id) * (TREE.lens + TREE.gap), v: at.v }; };
  return { std, fork, lens, side, hook, refit: p => ({ u: sideOf(p) * (TREE.column + TREE.lens + 0.05), v: TREE.row - TREE.lens - 0.06 }) };
}

/** The trunk's course: straight up out of the model to the standard lens (`lower`), and on from it to the fork
 * (`upper`: none on a tree with no paths, the C130's). */
// (Each stem stops at a lens's rim and starts again at its far side: run through the lens, it was drawn across its face,
// the owner's shot of 2026-12-01, "the upgrade circle should remain fully visible".)
export const trunkCourse = (): { lower: TreeSpot[]; upper: TreeSpot[] } => ({ lower: [{ u: 0, v: -0.03 }, { u: 0, v: 0.1 }, { u: 0, v: TREE.std - TREE.lens }], upper: [{ u: 0, v: TREE.std + TREE.lens }, { u: 0, v: TREE.fork }] });

/** Path `path`'s column (`steps` lenses): a stem between each lens and the next, rim to rim. */
export function columnCourses(spots: { lens(id: LensId): TreeSpot }, path: 'a' | 'b', steps: number): TreeSpot[][] {
  return Array.from({ length: Math.max(0, steps - 1) }, (_, k) => {
    const p = spots.lens({ path, k }), q = spots.lens({ path, k: k + 1 });
    return [{ u: p.u, v: p.v + TREE.lens }, { u: q.u, v: q.v - TREE.lens }];
  });
}

/** Path `path`'s branch from the fork to its first lens (`first`): out of the fork's knuckle sideways, turning up into
 * its column. */
export function branchCourse(fork: TreeSpot, first: TreeSpot): TreeSpot[] {
  const s = Math.sign(first.u - fork.u);
  return [fork, { u: fork.u + s * 0.07, v: fork.v + 0.004 }, { u: first.u - s * 0.035, v: fork.v + 0.018 }, { u: first.u, v: fork.v + 0.065 }, { u: first.u, v: first.v - TREE.lens }];
}
