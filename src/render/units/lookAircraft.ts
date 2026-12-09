/**
 * The aircraft in the world on the look, the same models the window shows (packed/aircraft/<id>.glb: the
 * A-10, F-16, F-111, F-4G, B-52 and Cobra as they are packed), each pose drawn by its own type's model, its id the
 * pose's `model` (the roster's) or, before the roster lands, the one its asset's type flies (MODEL_OF). A type whose
 * model is not packed is drawn by the stand-in's arrowhead (src/render/standin/aircraft.ts, `isModelled`).
 *
 * Each with a pale blue rim, its level by its size on the screen, drawn at the houses' and vehicles' 1.5 and never
 * smaller than LEAST_PX nor larger than MOST_PX on the screen (so it is found from the play view and never hides the
 * target); banking into its turns, nose down when it falls (its flying on after its pass is the game's:
 * src/game/egress.ts); its spent stores hidden (the hud's rounds); a rotor spun about its own axis (extras.spin). The
 * drop line and the ground shadow stay the stand-in's.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { cameraPosition, float, max, normalView, normalWorld, normalize, positionViewDirection, positionWorld, uniform, vec3 } from 'three/tsl';
import { createGltfLoader } from '../core/ktx2';
import type { AircraftPose, Snapshot } from '../view';
import { aircraftSkin, glassUnderSky } from './aircraftSkin';
import { modelOf } from './modelIds';
import { holdStill, walkedWhileShown } from '../core/stillMatrices';
import { maskedMaterial, maskOf, mergeLevel } from './mergedStores';
import type { MetresPerPx } from '../types';

export { MODEL_OF, modelOf } from './modelIds';

/** The drawn size over the real aircraft's; the least and most length on the screen, px; the most while shown off (the
 * lead: "cap up to about 90 px on its pass from the play view with the sun glint, on rungs 0 to 2"). */
const SCALE = 1.5, LEAST_PX = 45, MOST_PX = 60, SHOWN_OFF_PX = 90;
/** The pale blue rim: its falloff from the silhouette (the facing's power) and strength. */
const RIM = { power: 5, strength: 1.2 } as const;
/** The camouflaged seen over the ground (the Cobra: dark olive a few tens of metres over the meadow, only its rotor disc
 * showed; the C-130: grey-green over the fields on its drop, hard to find on its run): a wider, stronger
 * rim and a larger least size on the screen, px. */
const LOW = { ids: ['ah1', 'c130'], power: 2.2, strength: 1.6, leastPx: 58 } as const;
/** The sun's glint on the skin: its sharpness (the half-vector's power) and strength. */
const GLINT = { power: 220, strength: 5 } as const;
/** The length on the screen from which the near level is drawn, and under which the far one, px. */
const LEVEL_PX = { near: 140, far: 40 } as const;
/** The most aircraft of one type drawn at once. */
const PER_TYPE = 4;
/** A rotor's turns a second (extras.spin's nodes: the Cobra's). */
const SPIN_HZ = 5;

/** One model's aircraft: its source prepared once (its materials rimmed), its real length, its pool of clones. */
interface Kind { real: number; leastPx: number; pool: { root: THREE.Object3D; levels: THREE.Object3D[]; stores: { node: THREE.Object3D; weapon: string; round: number }[]; spins: THREE.Object3D[]; heading: number;
  /** Each merged mesh's mask (mergedStores.ts) and its level's store nodes, their order its bits'. */
  masks: { mask: { value: number }; stores: THREE.Object3D[] }[] }[] }

/** A level's store nodes in their order (a merged mesh's bits): those with a weapon in extras, the gun's (always shown)
 * not among them. */
function storesIn(level: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  level.traverse(o => { const w = (o.userData as { weapon?: string }).weapon; if (w && w !== 'gau8') out.push(o); });
  return out;
}

/** The aircraft layer: each model in `urls` (by id) loaded, added to `scene` on camera layer `layer`, updated each
 * frame; `sun` the light whose glint they catch when shown off. A model that fails to load is left out (its type's
 * arrowhead stands in). */
export async function createLookAircraft(scene: THREE.Scene, urls: Readonly<Record<string, string>>, layer: number, sun?: THREE.DirectionalLight) {
  // The sun's glint (shown off only): a sharp warm flash where the skin's normal halves the sun and the eye.
  const glintOn = uniform(0), toSun = uniform(new THREE.Vector3(0, 1, 0));
  const half = normalize(toSun.add(normalize(cameraPosition.sub(positionWorld))));
  const glint = vec3(1, 0.93, 0.8).mul(max(normalWorld.dot(half), 0).pow(GLINT.power).mul(GLINT.strength).mul(glintOn));
  // (The rim on the silhouette only, RIM.power: at the least size a wide rim covered every surface and washed each
  // type's paint to the same chalk white; each type's own paint stays.)
  const rimOf = (power: number, strength: number) => vec3(0.55, 0.75, 0.95).mul(float(1).sub(normalView.dot(positionViewDirection).abs()).pow(power).mul(strength)).add(glint);
  const rim = rimOf(RIM.power, RIM.strength), lowRim = rimOf(LOW.power, LOW.strength);
  const isFlash = (m: THREE.Material) => m.name.endsWith('muzzle_flash');
  /** A rotor disc's material (the Cobra's): blended, kept as it is, unrimmed. */
  const isDisc = (m: THREE.Material) => m.name.endsWith('_disc');

  /** `source` (model `id`) made ready and cloned PER_TYPE times. */
  const kindOf = (id: string, source: THREE.Object3D): Kind => {
    const isLow = (LOW.ids as readonly string[]).includes(id);
    // Its materials with a pale blue rim (the aircraft's own colour, the overlay's edge chip's): dark camouflage over
    // dark woods was hard to find from the play view.
    const rimmed = new Map<THREE.Material, THREE.Material>();
    source.traverse(o => {
      const m = o as THREE.Mesh, src = m.material as THREE.MeshStandardMaterial;
      if (!m.isMesh || isFlash(src) || isDisc(src)) return;
      // (A blended material, a glass canopy's, kept as it is (copied it would draw opaque), with the sky probe so it
      // reads as glass: aircraftSkin.ts glassUnderSky. No model on main has one yet.)
      if (src.transparent) { glassUnderSky(src); return; }
      if (!rimmed.has(src)) {
        // (Painted metal under the day's sky probe: aircraftSkin.ts.)
        const material = aircraftSkin(src);
        material.emissiveNode = isLow ? lowRim : rim;
        rimmed.set(src, material);
      }
      m.material = rimmed.get(src)!;
    });
    // Its gear up, as it flies (each `gear_*` node turned about its +X to the far end of its `hingeLimits`, the legs up
    // and the doors shut; the cards' portraits fold it the same way): once, on the source, so its clones are alike and
    // the gear joins the merge.
    source.traverse(o => {
      const limits = (o.userData as { hingeLimits?: readonly number[] }).hingeLimits;
      if (o.name.startsWith('gear_') && limits) o.rotateX(THREE.MathUtils.degToRad(limits[1]!));
    });
    // Each level's still parts and stores one mesh a material, a store hidden by its bit (mergedStores.ts: a B-52 drew
    // 30 meshes, 24 of them bombs).
    for (const name of ['near', 'middle', 'far']) { const l = source.getObjectByName(name); if (l) mergeLevel(l, storesIn(l), isFlash); }
    const real = ((source.children[0]?.userData as { size?: { length: number } }).size?.length) ?? 16.26;
    const pool = Array.from({ length: PER_TYPE }, () => {
      const root = source.clone(true);
      root.traverse(o => {
        o.layers.set(layer);
        const m = o as THREE.Mesh;
        // (Receiving too: its stores' and wings' shadows on its own skin, where the rung draws the sun's shadows; its glass
        // casts none on the cockpit.)
        if (m.isMesh) { m.receiveShadow = true; m.castShadow = !(m.material as THREE.Material).transparent; if (isFlash(m.material as THREE.Material)) m.visible = false; }
      });
      const levels = ['near', 'middle', 'far'].map(n => root.getObjectByName(n)!).filter(Boolean);
      // (Its merged meshes each on a material of its own, its mask's: this aircraft's stores, not its kind's.)
      const masks: Kind['pool'][number]['masks'] = [];
      for (const l of levels) {
        const st = storesIn(l);
        l.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.name.includes('_merged_')) { const own = maskedMaterial(m.material as THREE.Material); m.material = own.material; masks.push({ mask: own.mask, stores: st }); } });
      }
      const stores: Kind['pool'][number]['stores'] = [], spins: THREE.Object3D[] = [];
      root.traverse(o => {
        const u = o.userData as { weapon?: string; round?: number; spin?: unknown };
        if (u.weapon && u.weapon !== 'gau8') stores.push({ node: o, weapon: u.weapon, round: u.round ?? 1 });
        if (u.spin) spins.push(o);
      });
      // A rotor turning at game rate is its disc, not its blades (a spinning bar strobes): the disc
      // lifted onto the rotor's parent where it stands and shown, the bladed rotor hidden. Where a level has no disc
      // (the far one) its blades spin.
      for (const r of [...spins]) {
        const disc = r.children.find(c => (c.userData as { hiddenByDefault?: boolean }).hiddenByDefault);
        if (!disc || !r.parent) continue;
        r.parent.attach(disc);
        disc.visible = true;
        r.visible = false;
        spins.splice(spins.indexOf(r), 1);
      }
      // (Its parts never move but its rotors: held still (stillMatrices.ts), the root too, composed where it is placed.)
      holdStill(root, o => spins.includes(o));
      root.visible = false;
      // (Passed over by the matrix walk while it is not flying: placed with its matrix composed when it is shown.)
      walkedWhileShown(root);
      scene.add(root);
      return { root, levels, stores, spins, heading: NaN, masks };
    });
    return { real, pool, leastPx: isLow ? LOW.leastPx : LEAST_PX };
  };
  const loaded = await Promise.all(Object.entries(urls).map(async ([id, url]) => {
    try { return [id, kindOf(id, (await createGltfLoader().loadAsync(url)).scene)] as const; } catch (e) { console.warn(`the ${id} model did not load: ${String(e)}`); return null; }
  }));
  const kinds = new Map(loaded.filter((k): k is readonly [string, Kind] => !!k));
  const e = new THREE.Euler(0, 0, 0, 'YXZ'), used = new Map<string, number>();
  let mostPx: number = MOST_PX;

  /** Draws pose `a` with clone `one` of a model `real` m long, never under `leastPx` on the screen. */
  const place = (one: Kind['pool'][number], real: number, leastPx: number, a: AircraftPose, s: Snapshot, metresPerPx: MetresPerPx) => {
    const mpp = metresPerPx(a.x, a.y, a.z);
    const size = THREE.MathUtils.clamp(real * SCALE, leastPx * mpp, Math.max(leastPx, a.health > 0 ? mostPx : MOST_PX) * mpp), shown = size / mpp;
    one.levels.forEach((l, j) => { l.visible = j === (shown >= LEVEL_PX.near ? 0 : shown < LEVEL_PX.far ? 2 : 1); });
    // Banking into its turn (from its heading's change), nose down falling; pitched as the pose gives it (a gun's dive).
    const turn = Number.isNaN(one.heading) ? 0 : Math.atan2(Math.sin(a.heading - one.heading), Math.cos(a.heading - one.heading));
    one.heading = a.heading;
    // (The rules' bank when the pose gives it: the break after the release.)
    const bank = a.health <= 0 ? 0.9 : a.bank ?? THREE.MathUtils.clamp(turn * 25, -1, 1), pitch = a.health <= 0 ? -0.7 : a.pitch ?? 0;
    one.root.position.set(a.x, a.z, -a.y);
    one.root.quaternion.setFromEuler(e.set(pitch, -a.heading, -bank, 'YXZ'));
    one.root.scale.setScalar(size / real);
    one.root.updateMatrix();
    one.root.visible = true;
    // Its spent stores hidden: a store shows while its weapon has at least its round left.
    const view = s.hud?.assets.find(v => v.spec.id === a.asset);
    const shows = (u: { weapon?: string; round?: number }) => !!view && u.weapon === view.weapon.spec.id && view.weapon.rounds >= (u.round ?? 1);
    for (const st of one.stores) st.node.visible = shows(st);
    // (The merged stores by their bits: the same rule, read off each store node's extras.)
    for (const m of one.masks) m.mask.value = maskOf(m.stores.flatMap((node, k) => (shows(node.userData as { weapon?: string; round?: number }) ? [k] : [])));
    // (About the axis its extras.spin names: the Cobra's main rotor +Y, its tail rotor +X.)
    for (const r of one.spins) r.rotation[String((r.userData as { spin?: string }).spin).toLowerCase().includes('x') ? 'x' : 'y'] = (s.clock.time * SPIN_HZ * 2 * Math.PI) % (2 * Math.PI);
  };

  return {
    /** Whether pose `a` is drawn by a model here (else the stand-in's arrowhead draws it). */
    hasModel: (a: AircraftPose) => { const id = modelOf(a); return !!id && kinds.has(id); },
    /** The model ids loaded. */
    ids: () => [...kinds.keys()],
    /** Draws the snapshot's aircraft; `metresPerPx(p)` the metres a pixel covers there. */
    update(s: Snapshot, metresPerPx: MetresPerPx) {
      if (sun) toSun.value.subVectors(sun.position, sun.target.position).normalize();
      used.clear();
      for (const a of s.aircraft) {
        const id = modelOf(a), kind = id ? kinds.get(id) : undefined;
        if (!id || !kind) continue;
        const k = used.get(id) ?? 0;
        if (k >= PER_TYPE) continue;
        used.set(id, k + 1);
        place(kind.pool[k]!, kind.real, kind.leastPx, a, s, metresPerPx);
      }
      // The clones not used this frame hidden (their bank forgotten).
      for (const [id, kind] of kinds) kind.pool.forEach((one, k) => { if (k >= (used.get(id) ?? 0)) { one.root.visible = false; one.heading = NaN; } });
    },
    /** Casting into the sun's shadows or not (not while the shadows are drawn once: staticSun.ts). */
    setCastShadow(on: boolean) { for (const kind of kinds.values()) for (const one of kind.pool) one.root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = on && !((o as THREE.Mesh).material as THREE.Material).transparent; }); },
    /** Shown off (the top rungs): larger on the screen on its pass, and catching the sun's glint. */
    setShowOff(on: boolean) { mostPx = on ? SHOWN_OFF_PX : MOST_PX; glintOn.value = on ? 1 : 0; },
    dispose() { for (const kind of kinds.values()) for (const one of kind.pool) scene.remove(one.root); },
  };
}
