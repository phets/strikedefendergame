/**
 * The battle's destructible bridges drawn as structures (in the strike video game; the lead, 2026-12-02: BRIDGE's
 * Herrenbrücke was only the road painted over the Trave): each bridge the mission names that has a model stands on its
 * span (3D Models' bakes: the standing bridge, and its falls laid out as the houses' collapses are), the road paint
 * under its deck left out (hardEdges.ts cutRoad); when the rules drop it (Battle.bridgesDown), the standing model
 * gives way to one of its falls, played from the drop's time (boneClip.ts) and left still once done (settle.ts). The
 * picture only: the rules decide when it drops and what is lost with it.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { createGltfLoader } from '../core/ktx2';
import { boneClip, pose, type BoneClip } from './boneClip';
import { settle } from './settle';
import type { RoadSeg } from '../ground/hardEdges';

/** A bridge's model as the bakes give it (packed/landmarks): its standing file and its falls' (`<name>_collapse_<v>`),
 * the stretch of its span whose road paint it covers (x along the span from its middle, m: its abutments) and its
 * deck's half width, m; and which fall a drop at `s` m along the span from its middle brings. Each bake's origin is
 * the span's middle at the area's height zero, +X from the span's `from` to its `to`. */
interface BridgeModel {
  name: string; falls: readonly string[]; deck: readonly [number, number]; half: number; fallAt(s: number): string;
  /** The baked road paint the picture corrects round it (hardEdges.ts paintRoad): stretches cut and added. */
  paint?: { cut: readonly RoadSeg[]; add: readonly RoadSeg[] };
}

/** The bridges with models, by the missions' bridge id (3D Models' bakes, 2026-12-02). */
export const BRIDGE_MODELS: Readonly<Record<string, BridgeModel>> = {
  // (The Herrenbrücke of 1964: its bascule leaves over the Trave, x −99 to +21 m. A drop on the river's west half
  // brings down the west pair only (fall b); any other, all four leaves and the spans next to the piers (fall a).)
  herrenbruecke: {
    name: 'herrenbruecke', falls: ['a', 'b'], deck: [-139.4, 270.6], half: 14, fallAt: s => (s >= -99 && s < -39 ? 'b' : 'a'),
    // (The bake painted the 1985 road on the 2005 Herrentunnel's curve, r6381 to r6383, 35 to 80 m off the straight
    // bridge; the rules' roads were put on the bridge's line (#393): that paint is cut, the road painted on its line.
    // Until the patch is baked again from a raw dump with the straight line.)
    paint: {
      cut: [
        [-6684.1, -3961.1, -6574, -3913.5, 10],
        [-6574, -3913.5, -6497.2, -3878.6, 10],
        [-6497.2, -3878.6, -6478.7, -3867.6, 10],
        [-6478.7, -3867.6, -6422.1, -3841.2, 10],
        [-6422.1, -3841.2, -6168.2, -3716.4, 10],
        [-6168.2, -3716.4, -6106.1, -3673.1, 10],
        [-6106.1, -3673.1, -6042.4, -3616.6, 10],
        [-6042.4, -3616.6, -5987.1, -3552.8, 10],
        [-5987.1, -3552.8, -5960.5, -3505.6, 10],
        [-5978, -3497.6, -6001.3, -3535.3, 10],
        [-6001.3, -3535.3, -6054.6, -3598.5, 10],
        [-6054.6, -3598.5, -6116.6, -3651.3, 10],
        [-6116.6, -3651.3, -6183.2, -3695, 10],
        [-6183.2, -3695, -6256.5, -3734.5, 10],
        [-6256.5, -3734.5, -6433.4, -3824.2, 10],
        [-6433.4, -3824.2, -6507.3, -3863, 10],
        [-6507.3, -3863, -6580.8, -3898.1, 10],
        [-6580.8, -3898.1, -6689.3, -3943.1, 10],
      ],
      // (The roads on their straight lines (#393 fe41e3e), off the deck at each end: r6381 and r6382 7 m north-west of
      // the chord, r6383 on it.)
      add: [
        [-6684.1, -3961.1, -6589.5, -3888.8, 8],
        [-6589.5, -3888.8, -6518.6, -3844.4, 8],
        [-6518.6, -3844.4, -6500.4, -3833, 8],
        [-6500.4, -3833, -6447.8, -3800.1, 8],
        [-6452, -3794.5, -6522.5, -3838.7, 8],
        [-6522.5, -3838.7, -6591.1, -3881.6, 8],
        [-6591.1, -3881.6, -6689.3, -3943.1, 8],
        [-6145.2, -3610.6, -6074.1, -3566, 8],
        [-6074.1, -3566, -6005.7, -3523.2, 8],
        [-6005.7, -3523.2, -5960.5, -3505.6, 8],
        [-5978, -3497.6, -6011.7, -3518.7, 8],
        [-6011.7, -3518.7, -6078.4, -3560.5, 8],
        [-6078.4, -3560.5, -6146.7, -3603.3, 8],
      ],
    },
  },
};

/** A bridge as the snapshot gives it: its id and its span's ends (x, y, m, the area's frame). */
interface SpanPose { id: string; from: readonly [number, number]; to: readonly [number, number] }

/** Where a bridge's span stands: its middle, its direction (a unit vector along it) and its turn (rad, three's y). */
export function spanFrame(b: SpanPose): { mx: number; my: number; ux: number; uy: number; turn: number } {
  const dx = b.to[0] - b.from[0], dy = b.to[1] - b.from[1], len = Math.hypot(dx, dy) || 1;
  return { mx: (b.from[0] + b.to[0]) / 2, my: (b.from[1] + b.to[1]) / 2, ux: dx / len, uy: dy / len, turn: Math.atan2(dy, dx) };
}

/** A fall ready to play: its clone, its clip bound to its bones and its length, s. */
interface Fall { root: THREE.Object3D; clip: BoneClip; duration: number; isSettled: boolean }

/** One bridge drawn: its group, its standing model, its falls (made ready under the ground as they load, so the first
 * fall finds its pipeline built), and the fall shown, if any. */
interface Drawn { group: THREE.Group; standing: THREE.Object3D | null; falls: Map<string, Fall>; bakes: Map<string, GLTF>; shown: { v: string; t: number } | null }

/** Bake `g`'s fall made ready in `group`, drawn far under the ground until it falls (its pipeline and its bones'
 * buffer made then, not at the drop); it throws without a clip named `collapse`. */
function readyFall(g: GLTF, group: THREE.Group): Fall | null {
  const root = cloneSkinned(g.scene), clip = g.animations.find(c => c.name === 'collapse');   // (never the first clip)
  if (!clip) throw new Error(`bridge bake: no clip named "collapse" (has: ${g.animations.map(c => c.name).join(', ') || 'none'})`);
  root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; } });
  root.position.y = -5000;
  group.add(root);
  return { root, clip: boneClip(root, clip), duration: clip.duration, isSettled: false };
}

/** `gltf`'s scene ready to stand: its meshes in shadow, never culled (a span 840 m long, its bounds the bake's). */
function ready(gltf: GLTF): THREE.Object3D {
  const root = gltf.scene.clone();
  root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; } });
  return root;
}

/** The bridges in `scene` from the bakes under `dir` (packed/landmarks); `paintRoad` leaves the road paint out under a
 * deck and corrects it round it. `sync` each frame with the battle's bridges, those down and its time. */
export function createBridgeSpans(scene: THREE.Scene, dir: string, paintRoad: (cut?: readonly RoadSeg[], add?: readonly RoadSeg[]) => void) {
  const group = new THREE.Group(), drawn = new Map<string, Drawn>();
  group.name = 'bridges';
  scene.add(group);
  let seen: readonly SpanPose[] | null = null;
  const place = (b: SpanPose, model: BridgeModel) => {
    const f = spanFrame(b), d: Drawn = { group: new THREE.Group(), standing: null, falls: new Map(), bakes: new Map(), shown: null };
    d.group.position.set(f.mx, 0, -f.my);
    d.group.rotation.y = f.turn;
    d.group.name = model.name;
    group.add(d.group);
    drawn.set(b.id, d);
    void createGltfLoader().loadAsync(`${dir}/${model.name}.glb`).then(g => { d.standing = ready(g); d.standing.visible = !d.shown; d.group.add(d.standing); }, e => console.warn(`bridges: ${model.name} did not load: ${String(e)}`));
    for (const v of model.falls) {
      void createGltfLoader().loadAsync(`${dir}/${model.name}_collapse_${v}.glb`).then(g => {
        d.bakes.set(v, g);
        const fall = readyFall(g, d.group);
        if (fall) d.falls.set(v, fall);
      }, e => console.warn(`bridges: ${model.name} fall ${v} did not load: ${String(e)}`));
    }
  };
  const build = (bridges: readonly SpanPose[]) => {
    for (const d of drawn.values()) group.remove(d.group);
    drawn.clear();
    // (The road paint: cut under each deck, between its abutments, and corrected round it as its model says.)
    const cut: RoadSeg[] = [], add: RoadSeg[] = [];
    for (const b of bridges) {
      const model = BRIDGE_MODELS[b.id];
      if (!model) continue;
      place(b, model);
      const f = spanFrame(b);
      cut.push([f.mx + f.ux * model.deck[0], f.my + f.uy * model.deck[0], f.mx + f.ux * model.deck[1], f.my + f.uy * model.deck[1], model.half], ...(model.paint?.cut ?? []));
      add.push(...(model.paint?.add ?? []));
    }
    paintRoad(cut, add);
  };
  /** Bridge `b` drawn standing or fallen by `down` (the rules' drop: its time and point), at game time `time`. */
  const show = (b: SpanPose, d: Drawn, down: { t: number; x: number; y: number } | undefined, time: number) => {
    const model = BRIDGE_MODELS[b.id]!;
    if (!down) {
      // (Standing again: a new battle.)
      if (!d.shown) return;
      const was = d.falls.get(d.shown.v), bake = d.bakes.get(d.shown.v);
      // (A fall left still once played is made again from its bake; one not yet done goes back under the ground.)
      if (was?.isSettled && bake) { d.group.remove(was.root); const again = readyFall(bake, d.group); if (again) d.falls.set(d.shown.v, again); } else if (was) was.root.position.y = -5000;
      d.shown = null;
      if (d.standing) d.standing.visible = true;
      return;
    }
    if (!d.shown) {
      const f = spanFrame(b), v = model.fallAt((down.x - f.mx) * f.ux + (down.y - f.my) * f.uy);
      d.shown = { v, t: down.t };
      if (d.standing) d.standing.visible = false;
    }
    const fall = d.falls.get(d.shown.v);
    if (!fall || fall.isSettled) return;
    fall.root.position.y = 0;
    const at = Math.max(0, time - d.shown.t);
    pose(fall.clip, Math.min(at, fall.duration));
    if (at >= fall.duration) { settle(fall.root); fall.isSettled = true; }
  };
  return {
    group,
    /** This frame's bridges (built when they change), those the rules have dropped, and the game time, s. */
    sync(bridges: readonly SpanPose[] | undefined, down: Readonly<Record<string, { t: number; x: number; y: number }>> | undefined, time: number) {
      if ((bridges ?? null) !== seen) { seen = bridges ?? null; build(bridges ?? []); }
      for (const b of bridges ?? []) { const d = drawn.get(b.id); if (d) show(b, d, down?.[b.id], time); }
    },
  };
}
