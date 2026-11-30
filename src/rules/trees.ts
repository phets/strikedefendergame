/**
 * The unit upgrade trees (a video game's rules; the owner's answers of 2026-11-28 and 2026-11-29): every unit type has
 * a standard upgrade, then a fork into two paths of up to PATH_NODES (two) nodes each, three upgrades in all (the
 * owner's correction of 2026-11-30). Bought between missions with the campaign
 * currency, one node at a time: the standard first, then the first node of either path, which chooses that path for
 * the type (all its cards share it); each next node of the chosen path after the one before. The other path is closed
 * while one is chosen; a refit gives up the old path's nodes (the standard is kept) and restarts the other path at its
 * first node, at that node's price (the owner, 2026-11-30: "switching path restarts the new path at step 1"). A node sets
 * figures on its unit's row (as an upgrade offer does, src/rules/upgrade.ts) and may raise the unit's fielding price.
 *
 * The screen reads treeViewOf: the whole tree, each node's state, whether the next node and the refit can be paid.
 * Pure: every function returns new data.
 *
 * @module
 */
import type { Balance } from './battle';
import type { Progress } from './progress';
import { setIn } from './upgrade';

/** A node: its id, price (campaign currency), the pictogram that shows what it does (src/ui/glyphs), the figures it
 * sets on its unit's row (dotted paths, as an upgrade offer's `set`), and what it adds to the unit's fielding price. */
export interface TreeNode { id: string; price: number; sign: string; set?: Record<string, number | string>; fielding?: number }

/** One of a fork's two paths: `a` or `b`, its paint mark (how a card on it shows in battle) and its nodes in order. */
export interface TreePath { id: 'a' | 'b'; mark: string; nodes: TreeNode[] }

/** A unit type's tree: its asset row's id, its standard upgrade and its two paths. */
export interface UnitTree { asset: string; standard: TreeNode; paths: [TreePath, TreePath] }

/** What the player has of a tree: the standard, the path chosen (null: none yet), and how many of its nodes. */
export interface TreeState { standard: boolean; path: 'a' | 'b' | null; depth: number }

/** A node on the screen: bought; the one that can be bought now; needing an earlier node first; or on the path not
 * chosen (opened only by a refit). */
export type NodeState = 'owned' | 'next' | 'locked' | 'closed';

/** A node as the screen reads it: the node, its state, and for the next node whether the currency pays for it. */
export interface NodeView { node: TreeNode; state: NodeState; canPay: boolean }

/** A tree as the screen reads it: the unit's fielding price added by its nodes, the standard and both paths' nodes,
 * the path chosen, and the refit to the other path (its price, whether it can be paid), once one is chosen. */
export interface TreeView {
  asset: string; fielding: number; standard: NodeView; paths: { id: 'a' | 'b'; mark: string; nodes: NodeView[] }[];
  chosen: 'a' | 'b' | null; refit: { to: 'a' | 'b'; price: number; canPay: boolean } | null;
}

/** The most nodes a path has after the standard (the owner, 2026-11-30: "two steps after the standard upgrade"). */
export const PATH_NODES = 2;

/** A tree with nothing bought. */
export const NO_TREE: TreeState = { standard: false, path: null, depth: 0 };

/** The player's state of tree `t` (none bought when the progress has none). */
export const stateOf = (g: Pick<Progress, 'trees'>, t: UnitTree): TreeState => g.trees?.[t.asset] ?? NO_TREE;

/** The nodes owned in state `s` of tree `t`: the standard, then the chosen path's first `depth`. */
export function ownedNodes(t: UnitTree, s: TreeState): TreeNode[] {
  const path = t.paths.find(p => p.id === s.path);
  return [...(s.standard ? [t.standard] : []), ...(path ? path.nodes.slice(0, s.depth) : [])];
}

/** The node path `p` would buy next in state `s`, or null (the standard first; another path's nodes are
 * closed; a full path has none). */
function nextOn(s: TreeState, p: TreePath): TreeNode | null {
  if (!s.standard || (s.path && s.path !== p.id)) return null;
  return p.nodes[s.path ? s.depth : 0] ?? null;
}

/** Node `k` of path `p` as the screen reads it, in state `s` with `money` to spend. */
function nodeView(s: TreeState, p: TreePath, k: number, money: number): NodeView {
  const node = p.nodes[k]!, next = nextOn(s, p);
  const state: NodeState = s.path === p.id && k < s.depth ? 'owned' : s.path && s.path !== p.id ? 'closed' : next === node ? 'next' : 'locked';
  return { node, state, canPay: state === 'next' && money >= node.price };
}

/** The price of refitting tree `t` from its chosen path to the other: the other path's first node. */
export function refitPrice(t: UnitTree, s: TreeState): number {
  return t.paths.find(p => p.id !== s.path)!.nodes[0]?.price ?? 0;
}

/** Tree `t` as the screen reads it, in state `s` with `money` (the campaign currency) to spend. */
export function treeViewOf(t: UnitTree, s: TreeState, money: number): TreeView {
  const standard: NodeView = { node: t.standard, state: s.standard ? 'owned' : 'next', canPay: !s.standard && money >= t.standard.price };
  const paths = t.paths.map(p => ({ id: p.id, mark: p.mark, nodes: p.nodes.map((_, k) => nodeView(s, p, k, money)) }));
  const fielding = ownedNodes(t, s).reduce((n, q) => n + (q.fielding ?? 0), 0);
  const to = t.paths.find(p => p.id !== s.path)!.id, price = s.path ? refitPrice(t, s) : 0;
  return { asset: t.asset, fielding, standard, paths, chosen: s.path, refit: s.path ? { to, price, canPay: money >= price } : null };
}

/** The progress after buying the next node of tree `t` on path `on` (the standard while it is not had, whatever
 * `on`): unchanged when there is none or the currency does not pay for it. */
export function buyNode(g: Progress, t: UnitTree, on: 'a' | 'b'): Progress {
  const s = stateOf(g, t), path = t.paths.find(p => p.id === on)!;
  const node = s.standard ? nextOn(s, path) : t.standard;
  if (!node || g.currency < node.price) return g;
  const after: TreeState = !s.standard ? { ...s, standard: true } : { standard: true, path: on, depth: s.path ? s.depth + 1 : 1 };
  return { ...g, currency: g.currency - node.price, trees: { ...g.trees, [t.asset]: after } };
}

/** The progress after refitting tree `t` to its other path, restarted at its first node: unchanged with no path
 * chosen, an other path with no node, or not enough currency. */
export function refit(g: Progress, t: UnitTree): Progress {
  const s = stateOf(g, t), price = refitPrice(t, s);
  const to = t.paths.find(p => p.id !== s.path)!;
  if (!s.path || !to.nodes.length || g.currency < price) return g;
  return { ...g, currency: g.currency - price, trees: { ...g.trees, [t.asset]: { ...s, path: to.id, depth: 1 } } };
}

/** Table `b` with every node the player owns of `trees` laid over its unit's row (a copy): each node's figures, in
 * the tree's order, and the fielding price raised by its nodes'. */
export function withTrees(b: Balance, trees: readonly UnitTree[], g: Pick<Progress, 'trees'>): Balance {
  const assets = b.assets.map(a => {
    const t = trees.find(q => q.asset === a.id), owned = t ? ownedNodes(t, stateOf(g, t)) : [];
    const row = owned.reduce((r, q) => Object.entries(q.set ?? {}).reduce((s, [p, v]) => setIn(s, p, v), r), a);
    const raise = owned.reduce((n, q) => n + (q.fielding ?? 0), 0);
    return raise && row.price !== undefined ? { ...row, price: row.price + raise } : row;
  });
  return { ...b, assets };
}

/** The least of trees `trees` that owns node `id` (its standard, and on a path every node before it), as a progress's
 * `trees`; null when no tree has it. A mission's third star names the node it is balanced against
 * (`Mission.thirdStarNeeds`); the bots and the pacing test play with this. */
export function owning(trees: readonly UnitTree[], id: string): Record<string, TreeState> | null {
  for (const t of trees) {
    if (t.standard.id === id) return { [t.asset]: { standard: true, path: null, depth: 0 } };
    for (const p of t.paths) {
      const k = p.nodes.findIndex(n => n.id === id);
      if (k >= 0) return { [t.asset]: { standard: true, path: p.id, depth: k + 1 } };
    }
  }
  return null;
}

/** Table `b` with node `id` of trees `trees` owned, and what it needs before it (owning): the table a mission's third
 * star is balanced against. Throws on a node no tree has. */
export function withNode(b: Balance, trees: readonly UnitTree[], id: string): Balance {
  const owned = owning(trees, id);
  if (!owned) throw new Error(`trees: no node ${id}`);
  return withTrees(b, trees, { trees: owned });
}
