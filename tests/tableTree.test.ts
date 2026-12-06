/**
 * The chapter screen's upgrade-tree presses (a video game's map room of sand tables, src/ui/table/tableTree.ts): the
 * tree's state is the table's own (TableScene `treeState`), read, never copied; a stand's press puts its tree up and,
 * again, down; an unowned unit's second press buys it; each hit area's sound follows what its next press does.
 *
 * @module
 */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { createTableTree } from '../src/ui/table/tableTree';
import type { TableScene } from '../src/ui/table/tableScene';
import type { Pickable } from '../src/ui/table/treeLook';
import type { ChapterModel } from '../src/game/outerModel';
import type { TreeView } from '../src/rules/trees';

/** A stand-in table holding the tree's state as the real one does: `stands` by id, owned or not, payable or not. */
function fakeScene(stands: Record<string, { isHad: boolean; canBuy: boolean }>) {
  let at: string | null = null, picked: Pickable | null = null;
  const treeUp = vi.fn((offer: string | null, p: Pickable | null) => { at = offer; picked = p; });
  const scene = {
    treeUp,
    treeState: () => ({ at, picked }),
    treeOf: (id: string) => (stands[id] ? ({ asset: id } as unknown as TreeView) : null),
    standOf: (id: string) => (stands[id] ? { id, ...stands[id] } : null),
    tree: null,
    treeStand: () => null,
  } as unknown as TableScene;
  return { scene, treeUp };
}

/** A hit area's button stand-in carrying `data`. */
const hit = (data: Record<string, string>) => ({ el: { dataset: { ...data } } as unknown as HTMLButtonElement });

function setUp(stands: Record<string, { isHad: boolean; canBuy: boolean }>) {
  const { scene, treeUp } = fakeScene(stands);
  const hits = Object.keys(stands).map(id => hit({ offer: id, sound: 'tile' }));
  const buy = vi.fn((): ChapterModel | null => null), show = vi.fn();
  const tree = createTableTree({
    scene: () => scene, hitLayer: { hits } as never, camera: new THREE.PerspectiveCamera(), controls: { buy },
    chapterId: () => 'one', show, isBusy: () => false, hook: {},
  });
  return { tree, scene, treeUp, hits, buy, show };
}

describe('the upgrade tree\'s presses', () => {
  it('reads the tree up from the table, holding no copy of its own', () => {
    const { tree, scene } = setUp({ hog: { isHad: true, canBuy: false } });
    expect(tree.at()).toBeNull();
    scene.treeUp('hog', null);
    expect(tree.at()).toBe('hog');
    expect(tree.picked()).toBeNull();
  });
  it('puts an owned unit\'s tree up on a press and down on the next', () => {
    const { tree, treeUp, buy } = setUp({ hog: { isHad: true, canBuy: false } });
    tree.pressStand('hog');
    expect(treeUp).toHaveBeenLastCalledWith('hog', null);
    tree.pressStand('hog');
    expect(treeUp).toHaveBeenLastCalledWith(null, null);
    expect(tree.at()).toBeNull();
    expect(buy).not.toHaveBeenCalled();
  });
  it('shows an unowned unit\'s tree first, buys it on the second press, and says so in the stand\'s sound', () => {
    const { tree, hits, buy } = setUp({ viper: { isHad: false, canBuy: true } });
    tree.pressStand('viper');
    expect(buy).not.toHaveBeenCalled();
    expect(hits[0]!.el.dataset.sound).toBe('buy');
    tree.pressStand('viper');
    expect(buy).toHaveBeenCalledWith('viper', 'one');
  });
  it('gives a too-dear unowned unit\'s stand the refused sound once its tree is up', () => {
    const { tree, hits } = setUp({ buff: { isHad: false, canBuy: false } });
    tree.pressStand('buff');
    expect(hits[0]!.el.dataset.sound).toBe('refused');
    tree.up(null);
    expect(hits[0]!.el.dataset.sound).toBe('tile');
  });
});
