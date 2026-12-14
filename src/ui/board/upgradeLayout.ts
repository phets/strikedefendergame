/**
 * A unit's upgrade sheet on the wall (in the strike video game, a 1985 tower defence on a painted sand table; the owner,
 * 2026-12-14, "HOG only first": the HOG's sheet tried in the game before the other units' drawings are made; the
 * approved look, the art director's round 9, art-direction/briefing-upgrades/round9/). Reached from the table's ESC
 * list, UPGRADES (src/ui/board/escMenu.ts). Pure, in the sheet's millimetres (boardLayout.ts uOfMm, vOfMm).
 *
 * - **Left:** the unit's name lettered, what it does typed under it, the drawing of the upgrade in view copied onto the
 *   film (assets/ui/upgrades, tools/art/upgradeArt), its labels typed over it, and what the upgrade changes typed under
 *   it, figure against figure, from the rules' own table (src/rules/trees.ts withTrees): the runs, the rearm, the lane.
 * - **Right, past a ruled line:** FUNDS typed; the tree typed: the standard upgrade, then PATH A and PATH B with their
 *   two nodes each (a path not chosen while the other is: CLOSED); each node a typed word to press, the one in view
 *   underlined, one owned ticked, one not owned with its price. Under them BUY or REFIT lettered for the node in view,
 *   when it is the next to buy or the refit's, struck through while the funds do not pay for it; BACK lettered.
 *
 * @module
 */
import type { Balance } from '../../rules/spec';
import { owning, withTrees, type TreeState, type TreeView, type UnitTree } from '../../rules/trees';
import { HANDS, mmV, SLIDE_H, uOfMm, vOfMm, widthOf, wordAt, writingAt, type Item, type Slide } from './boardLayout';
import drawings from '../../../assets/ui/upgrades/upgrades.json';

/** The units with a sheet, by their row's id: the name lettered, what the unit does, and each node's name (the owner,
 * 2026-12-14: the HOG's only, the others' drawings wait for his call on it). */
const SHEETS: Readonly<Record<string, { name: string; about: string; nodes: Readonly<Record<string, string>> }>> = {
  hog: {
    name: 'HOG', about: 'STRAFES A LANE OF GROUND ALONG ITS RUN',
    nodes: { 'hog-second-run': '+1 RUN', 'hog-long-run': 'LONG RUN', 'hog-rockets': 'ROCKETS', 'hog-third-run': '+1 RUN', 'hog-quick-rearm': 'QUICK REARM' },
  },
};

/** Whether unit `asset` has an upgrade sheet (and a drawing for each of its nodes). */
export const hasUpgradeSheet = (asset: string): boolean => asset in SHEETS;

/** The units with a sheet. */
export const SHEET_UNITS: readonly string[] = Object.keys(SHEETS);

/** A drawing's file and size (px) and its labels' places (each one's top centre, a share across and down the drawing). */
interface DrawingDef { file: string; w: number; h: number; labels: Record<string, [number, number]> }
const DRAWINGS = drawings as unknown as Readonly<Record<string, DrawingDef>>;

/** The sheet's places, mm on the A4 (the round 9 mock-up's, its readouts' boxes left out: two sizes and no third):
 * the left margin; the name's, the line under it's and the effects' baselines; the drawing's left and top; the ruled
 * line's x and its ends; the column's left and right, FUNDS's baseline, the tree's first baseline, a line's step, the
 * gap before a path, a node's indent; BUY or REFIT's and BACK's baselines. */
const UP = { left: 24, name: 27, about: 38, drawX: 14, drawY: 44, effects: 164, effectStep: 9, ruleX: 206, ruleTop: 14, ruleFoot: 200, col: 212.5, right: 287.5, funds: 27, first: 44, line: 8.4, pathGap: 4, indent: 2 * HANDS.typed.pitchMm, action: 177, back: 196 } as const;

/** The drawing's size on the sheet, mm: one of its pixels a texel of the wall's slide (laid without scaling). */
const DRAW_MM = (px: number) => px / (SLIDE_H * mmV(1));

/** A node line on the sheet: its id, name, price and state (src/rules/trees.ts treeViewOf's). */
interface NodeLine { id: string; name: string; price: number; state: 'owned' | 'next' | 'locked' | 'closed' }

/** What an upgrade sheet is laid out from. */
interface UpgradeModel {
  /** The unit's name and what it does. */
  name: string; about: string;
  /** The funds (the campaign's currency). */
  funds: number;
  /** The standard upgrade's line, and each path's: whether it is closed (the other chosen), its nodes' lines. */
  standard: NodeLine; paths: readonly { id: 'a' | 'b'; isClosed: boolean; nodes: readonly NodeLine[] }[];
  /** The node in view: its id, its drawing (its file's name in upgrades.json), what it changes (typed lines). */
  shown: string; drawing: string; effects: readonly string[];
  /** What the node in view can be had by now: bought (the next), or the refit to its path (its first node, the other
   * path chosen); its price and whether the funds pay for it. None: owned, or another node first. */
  action: { id: 'buy' | 'refit'; price: number; canPay: boolean } | null;
}

/** A word's id for node `id` on the sheet. */
export const nodeWordOf = (id: string): string => `node:${id}`;

/** The node a sheet opens on for tree view `v`: the next to buy (the standard first, then the chosen path's next), else
 * the last owned; with no path chosen, path A's first. */
export function firstShown(v: TreeView): string {
  if (v.standard.state === 'next') return v.standard.node.id;
  const path = v.paths.find(p => p.id === v.chosen) ?? v.paths[0]!;
  const next = path.nodes.find(n => n.state === 'next'), owned = path.nodes.filter(n => n.state === 'owned').pop();
  return (next ?? owned ?? path.nodes[0])?.node.id ?? v.standard.node.id;
}

/** The least state of tree `t` that owns node `id` and the one just before it (the node before it on its path, the
 * standard before a path's first, nothing before the standard): what the node itself changes. */
function aroundNode(t: UnitTree, id: string): { before: Record<string, TreeState>; after: Record<string, TreeState> } {
  const after = owning([t], id) ?? {}, s = after[t.asset];
  const before: Record<string, TreeState> = !s || !s.standard || (!s.path && s.depth === 0) ? {} : { [t.asset]: s.depth <= 1 ? { standard: true, path: null, depth: 0 } : { ...s, depth: s.depth - 1 } };
  return { before, after };
}

/** What node `id` of tree `t` changes on its unit's row of table `base`, typed: the runs and the rearm, the lane's
 * length and width, the fielding price; and what it keeps of the runs and rearm when it changes neither. */
export function effectsOf(base: Balance, t: UnitTree, id: string): string[] {
  const { before, after } = aroundNode(t, id), rowOf = (trees: Record<string, TreeState>) => withTrees(base, [t], { trees }).assets.find(a => a.id === t.asset)!;
  const a = rowOf(before), b = rowOf(after), out: string[] = [];
  const pat = (r: typeof a) => (r as { weapon?: { pattern?: { length?: number; width?: number } } }).weapon?.pattern ?? {};
  const runs = (n: number | undefined) => `${n ?? 1} RUN${(n ?? 1) === 1 ? '' : 'S'}`;
  if (a.charges !== b.charges) out.push(`RUNS ${a.charges ?? 1} > ${b.charges ?? 1}`);
  if (a.cooldown !== b.cooldown) out.push(`REARM ${a.cooldown} S > ${b.cooldown} S`);
  if (pat(a).length !== pat(b).length) out.push(`LANE ${pat(a).length} M > ${pat(b).length} M LONG`);
  if (pat(a).width !== pat(b).width) out.push(`LANE ${pat(a).width} M > ${pat(b).width} M WIDE`);
  if (a.price !== b.price) out.push(`FIELDING $${a.price} > $${b.price}`);
  if (a.charges === b.charges && a.cooldown === b.cooldown) out.push(`KEEPS ${runs(b.charges)}, REARM ${b.cooldown} S`);
  return out;
}

/** The sheet's model for tree `t` in view `v` (treeViewOf, with the funds `funds`), its unit's figures read from table
 * `base`, node `shown` in view (none: firstShown's). */
export function upgradeModelOf(t: UnitTree, v: TreeView, funds: number, base: Balance, shown?: string): UpgradeModel {
  const sheet = SHEETS[t.asset]!, name = (id: string) => sheet.nodes[id] ?? id.toUpperCase();
  const line = (n: TreeView['standard']): NodeLine => ({ id: n.node.id, name: name(n.node.id), price: n.node.price, state: n.state });
  const all = [v.standard, ...v.paths.flatMap(p => p.nodes)], id = shown && all.some(n => n.node.id === shown) ? shown : firstShown(v);
  const view = all.find(n => n.node.id === id)!;
  const path = v.paths.find(p => p.nodes.some(n => n.node.id === id));
  const isRefit = !!v.refit && view.state === 'closed' && path?.id === v.refit.to && path.nodes[0]?.node.id === id;
  const action = view.state === 'next' ? { id: 'buy' as const, price: view.node.price, canPay: view.canPay } : isRefit ? { id: 'refit' as const, price: v.refit!.price, canPay: v.refit!.canPay } : null;
  return {
    name: sheet.name, about: sheet.about, funds, standard: line(v.standard),
    paths: v.paths.map(p => ({ id: p.id, isClosed: !!v.chosen && v.chosen !== p.id, nodes: p.nodes.map(line) })),
    shown: id, drawing: id, effects: effectsOf(base, t, id), action,
  };
}

/** The upgrade sheet for `m` (the module's head says what is where). */
export function upgradeSlide(m: UpgradeModel): Slide {
  const U = UP, items: Item[] = [], controls: string[] = [], cap = HANDS.typed.capMm;
  items.push(writingAt(m.name, 'lettered', U.left, U.name), writingAt(m.about, 'typed', U.left, U.about));
  // (The drawing, one of its pixels a texel of the slide; its labels typed with their tops where the drawing says.)
  const d = DRAWINGS[m.drawing];
  if (d) {
    const w = DRAW_MM(d.w), h = DRAW_MM(d.h);
    items.push({ kind: 'drawing', key: m.drawing, u0: uOfMm(U.drawX), v0: vOfMm(U.drawY), u1: uOfMm(U.drawX + w), v1: vOfMm(U.drawY + h) });
    for (const [text, [x, y]] of Object.entries(d.labels)) items.push(writingAt(text, 'typed', U.drawX + x * w, U.drawY + y * h + cap, { align: 'center' }));
  }
  m.effects.forEach((e, k) => items.push(writingAt(e, 'typed', U.left, U.effects + k * U.effectStep)));
  items.push({ kind: 'rule', u0: uOfMm(U.ruleX), v0: vOfMm(U.ruleTop), u1: uOfMm(U.ruleX), v1: vOfMm(U.ruleFoot), ink: 'black' });
  items.push(writingAt(`FUNDS ${m.funds}`, 'typed', U.right, U.funds, { align: 'right', isFigure: true }));
  /** A node's line at baseline `y`, `x` its left: its name and price (owned: its name and a tick), a word to press. */
  const node = (n: NodeLine, x: number, y: number) => {
    const text = n.state === 'owned' ? n.name : `${n.name} ${n.price}`;
    items.push(wordAt(nodeWordOf(n.id), text, 'typed', x, y, { chosen: n.id === m.shown }));
    if (n.state === 'owned') items.push({ kind: 'tick', u: uOfMm(x + (text.length + 1.5) * HANDS.typed.pitchMm), v: vOfMm(y - cap / 2), size: mmV(4.6), ink: 'black' });
    controls.push(nodeWordOf(n.id));
  };
  let y = U.first;
  node(m.standard, U.col, y);
  for (const p of m.paths) {
    y += U.line + U.pathGap;
    items.push(writingAt(`PATH ${p.id.toUpperCase()}${p.isClosed ? ', CLOSED' : ''}`, 'typed', U.col, y));
    for (const n of p.nodes) { y += U.line; node(n, U.col + U.indent, y); }
  }
  // (BUY or REFIT for the node in view; struck through, not to be pressed, while the funds do not pay for it.)
  if (m.action) {
    const text = `${m.action.id.toUpperCase()} ${m.action.price}`;
    if (m.action.canPay) { items.push(wordAt(m.action.id, text, 'lettered', U.col, U.action)); controls.push(m.action.id); }
    else {
      const mid = U.action - HANDS.lettered.capMm / 2, w = widthOf(text, 'lettered') / (uOfMm(1) - uOfMm(0));
      items.push(writingAt(text, 'lettered', U.col, U.action), { kind: 'rule', u0: uOfMm(U.col - 2), v0: vOfMm(mid + 1.5), u1: uOfMm(U.col + w + 2), v1: vOfMm(mid - 1.5), ink: 'black' });
    }
  }
  items.push(wordAt('back', 'BACK', 'lettered', U.col, U.back));
  controls.push('back');
  return { items, controls };
}

/** The word the keys start on: BUY or REFIT where it can be pressed, else BACK. */
export const upgradeFocusOf = (s: Slide): string => (s.controls.includes('buy') ? 'buy' : s.controls.includes('refit') ? 'refit' : 'back');
