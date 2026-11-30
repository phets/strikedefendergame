/**
 * The upgrade tree on the chapter table, as logic (a video game; the owner's pick of 2026-11-30, concept 4 "SHELF
 * TREE"): how each lens of a unit's tree looks for its node's state (src/rules/trees.ts treeViewOf), what a press on a
 * lens, the refit cap or a unit's tile does (pick, then a second press on the same thing buys), the tags' words, and
 * where each part stands on the tree's board. Pure: the picture is treeStand.ts.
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

/** The board's size and its parts' places, m, in the board's own frame (x to the right from its middle, y up its
 * slope from its foot): the lens's radius, the units' tiles' row, the standard lens, the paths' columns and rows. */
export interface BoardLayout {
  w: number; h: number; lens: number; tile: number; tileY: number; tileGap: number;
  std: { x: number; y: number }; fork: number; column: number; rowY: number[]; tag: { w: number; h: number };
}

/** The board's layout for paths of `steps` nodes at most. */
export function boardLayout(steps: number): BoardLayout {
  const lens = 0.027, row = 0.078, tileY = 0.04, std = { x: 0, y: 0.135 }, fork = std.y + 0.055;
  const rowY = Array.from({ length: steps }, (_, k) => fork + 0.05 + k * row);
  return { w: 0.66, h: rowY[steps - 1]! + 0.06, lens, tile: 0.05, tileY, tileGap: 0.066, std, fork, column: 0.1, rowY, tag: { w: 0.17, h: 0.052 } };
}

/** Lens `id`'s middle on the board of `layout` (path a on the left, b on the right). */
export function lensAt(layout: BoardLayout, id: LensId): { x: number; y: number } {
  if (id.path === 'std') return layout.std;
  return { x: id.path === 'a' ? -layout.column : layout.column, y: layout.rowY[id.k]! };
}

/** The x of tile `k` of `n` along the board's foot (centred). */
export const tileX = (layout: BoardLayout, k: number, n: number): number => (k - (n - 1) / 2) * layout.tileGap;
