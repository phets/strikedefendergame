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

/** What a press on shelf stand `stand` does, with the stand whose tree is up (`up`, null: none): an owned unit with a
 * tree (`hasTree`) puts its tree up, or takes it down when it is the one up; any other stand is bought as before
 * (`buy`), any tree up taken down. */
export function pressStand(stand: string, up: string | null, isHad: boolean, hasTree: boolean): { up: string | null; buy: boolean } {
  if (isHad && hasTree) return { up: up === stand ? null : stand, buy: false };
  return { up: null, buy: !isHad };
}

/** The tree's size, m: its lenses' radius, its tags' largest size, the rise to the standard lens, the height of the
 * trunk's run sideways (a lean), the fork's height, the paths' columns either side of the fork, the first row's height,
 * the step between rows, the gap from a lens to its tag, and the stems' radius (the pedestals' rods', stands.glb). */
export const TREE = { lens: 0.062, tag: { w: 0.26, h: 0.13 }, std: 0.22, run: 0.33, fork: 0.41, column: 0.23, row: 0.54, step: 0.27, gap: 0.015, stem: 0.0082 } as const;

/** The table's x the tree's crown may lean to at most either side (its half width inside the overview's frame), m. */
export const CROWN_X = 0.5;

/** How far the crown leans sideways (m, along the table) from a stand at table x `x`: none in the middle, toward the
 * middle near the shelf's ends, so the whole tree stays on screen. */
export const leanOf = (x: number): number => Math.min(CROWN_X, Math.max(-CROWN_X, x)) - x;

/** A part's place in the tree's own frame (u along the table, v up, m, from its unit's model top). */
export interface TreeSpot { u: number; v: number }

/** The tree's parts for paths of `steps` nodes leaning `lean` m: the standard lens (straight above the model), the
 * fork, each lens's middle (path a's column on the left, b's on the right, rows upward), each tag's side (-1 left, 1
 * right: a's to the left of its lens, b's to the right, the standard's toward the table's middle) and its hook (where it
 * hangs from its lens), and the refit cap's under the closed path's first lens. */
export function treeSpots(steps: number, lean: number): {
  std: TreeSpot; fork: TreeSpot; lens(id: LensId): TreeSpot; side(id: LensId): number; hook(id: LensId): TreeSpot; refit(path: 'a' | 'b'): TreeSpot;
} {
  const std = { u: 0, v: TREE.std }, fork = { u: lean, v: TREE.fork }, sideOf = (p: 'a' | 'b') => (p === 'a' ? -1 : 1);
  const lens = (id: LensId): TreeSpot => (id.path === 'std' ? std : { u: lean + sideOf(id.path) * TREE.column, v: TREE.row + Math.min(id.k, steps - 1) * TREE.step });
  const side = (id: LensId) => (id.path === 'std' ? (lean < 0 ? -1 : 1) : sideOf(id.path));
  const hook = (id: LensId): TreeSpot => { const at = lens(id); return { u: at.u + side(id) * (TREE.lens + TREE.gap), v: at.v }; };
  return { std, fork, lens, side, hook, refit: p => ({ u: lean + sideOf(p) * TREE.column, v: TREE.row - TREE.lens - 0.075 }) };
}

/** The trunk's course for a lean of `lean` m: straight up out of the model through the standard lens, then (leaning)
 * a rounded turn into a run sideways at TREE.run and another turn up to the fork, as a pipe bends; points to thread a
 * smooth curve through. */
export function trunkCourse(lean: number): TreeSpot[] {
  const up = [{ u: 0, v: -0.03 }, { u: 0, v: 0.12 }, { u: 0, v: TREE.std }];
  const e = 0.045, s = Math.sign(lean);
  if (Math.abs(lean) < 2.5 * e) return [...up, { u: lean * 0.5, v: (TREE.std + TREE.fork) / 2 + 0.02 }, { u: lean, v: TREE.fork }];
  return [...up, { u: 0, v: TREE.run - e }, { u: s * e * 0.3, v: TREE.run - e * 0.3 }, { u: s * e, v: TREE.run }, { u: lean - s * e, v: TREE.run },
    { u: lean - s * e * 0.3, v: TREE.run + e * 0.3 }, { u: lean, v: TREE.run + e }, { u: lean, v: TREE.fork }];
}

/** Path `path`'s branch from the fork to its first lens (`first`): out of the fork's knuckle sideways, turning up into
 * its column. */
export function branchCourse(fork: TreeSpot, first: TreeSpot): TreeSpot[] {
  const s = Math.sign(first.u - fork.u);
  return [fork, { u: fork.u + s * 0.07, v: fork.v + 0.004 }, { u: first.u - s * 0.035, v: fork.v + 0.018 }, { u: first.u, v: fork.v + 0.065 }, { u: first.u, v: first.v - TREE.lens * 0.9 }];
}
