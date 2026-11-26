/**
 * The aircraft in the world on the look (the lead: "the real aircraft model in place of the arrowhead in the main
 * view too ... so the window and the world show the same aircraft"): 3D MODELS' A-10 (packed/aircraft/a10.glb), with a
 * pale blue rim, at each
 * AircraftPose, its level by its size on the screen, drawn at the houses' and vehicles' 1.5 and never smaller than
 * LEAST_PX nor larger than MOST_PX on the screen (so it is found from the play view and never hides the target);
 * banking into its turns, nose down when it falls (its flying on after its pass is the game's: src/game/egress.ts); its
 * spent stores hidden (the hud's rounds). The drop line and the
 * ground shadow stay the stand-in's (src/render/standin/aircraft.ts).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { cameraPosition, float, max, normalView, normalWorld, normalize, positionViewDirection, positionWorld, uniform, vec3 } from 'three/tsl';
import { gltfLoader } from '../look/ktx2';
import { aircraftType } from '../standin/aircraft';
import type { AircraftPose, Snapshot } from '../view';

/** The drawn size over the real aircraft's; the least and most length on the screen, px; the most while shown off (the
 * lead: "cap up to about 90 px on its pass from the play view with the sun glint, on rungs 0 to 2"). */
const SCALE = 1.5, LEAST_PX = 45, MOST_PX = 60, SHOWN_OFF_PX = 90;
/** The sun's glint on the skin: its sharpness (the half-vector's power) and strength. */
const GLINT = { power: 220, strength: 5 } as const;
/** The length on the screen from which the near level is drawn, and under which the far one, px. */
const LEVEL_PX = { near: 140, far: 40 } as const;
/** The most aircraft drawn at once. */
const MAX = 8;

/** Whether the model draws aircraft `a`: the A-10's is the HOG's; the other types fly as the stand-in's arrowheads
 * until 3D MODELS delivers theirs (src/render/standin/aircraft.ts). */
export const hasModel = (a: AircraftPose): boolean => aircraftType(a.asset) === 'hog';

/** The aircraft layer: added to `scene` on camera layer `layer`, updated each frame; `sun` the light whose glint it
 * catches when shown off. */
export async function lookAircraft(scene: THREE.Scene, url: string, layer: number, sun?: THREE.DirectionalLight) {
  const gltf = await gltfLoader().loadAsync(url), source = gltf.scene;
  // Its materials with a pale blue rim (the aircraft's own colour, the overlay's edge chip's): dark camouflage over dark
  // woods was hard to find from the play view.
  const rimmed = new Map<THREE.Material, THREE.Material>();
  // The sun's glint (shown off only): a sharp warm flash where the skin's normal halves the sun and the eye.
  const glintOn = uniform(0), toSun = uniform(new THREE.Vector3(0, 1, 0));
  const half = normalize(toSun.add(normalize(cameraPosition.sub(positionWorld))));
  const glint = vec3(1, 0.93, 0.8).mul(max(normalWorld.dot(half), 0).pow(GLINT.power).mul(GLINT.strength).mul(glintOn));
  source.traverse(o => {
    const m = o as THREE.Mesh, src = m.material as THREE.MeshStandardMaterial;
    if (!m.isMesh || src.name === 'a10_muzzle_flash') return;
    if (!rimmed.has(src)) {
      const mat = new THREE.MeshStandardNodeMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, aoMap: src.aoMap });
      mat.emissiveNode = vec3(0.55, 0.75, 0.95).mul(float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2).mul(1.4)).add(glint);
      rimmed.set(src, mat);
    }
    m.material = rimmed.get(src)!;
  });
  const real = ((source.children[0]?.userData as { size?: { length: number } }).size?.length) ?? 16.26;
  /** One aircraft's model: its levels, its stores (by weapon and round), its last heading (for its bank). */
  const make = () => {
    const root = source.clone(true);
    root.traverse(o => {
      o.layers.set(layer);
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.castShadow = true; if ((m.material as THREE.Material).name === 'a10_muzzle_flash') m.visible = false; }
    });
    const levels = ['near', 'middle', 'far'].map(n => root.getObjectByName(n)!);
    const stores: { node: THREE.Object3D; weapon: string; round: number }[] = [];
    root.traverse(o => { const u = o.userData as { weapon?: string; round?: number }; if (u.weapon && u.weapon !== 'gau8') stores.push({ node: o, weapon: u.weapon, round: u.round ?? 1 }); });
    root.visible = false;
    scene.add(root);
    return { root, levels, stores, heading: NaN };
  };
  const pool = Array.from({ length: MAX }, make), e = new THREE.Euler(0, 0, 0, 'YXZ');
  let mostPx: number = MOST_PX;

  return {
    /** Draws the snapshot's aircraft; `perPx(p)` the metres a pixel covers there. */
    update(s: Snapshot, perPx: (x: number, y: number, z: number) => number) {
      const all = s.aircraft.filter(hasModel);
      if (sun) toSun.value.subVectors(sun.position, sun.target.position).normalize();
      pool.forEach((one, k) => {
        const a: AircraftPose | undefined = all[k];
        one.root.visible = !!a;
        if (!a) { one.heading = NaN; return; }
        const mpp = perPx(a.x, a.y, a.z);
        const size = THREE.MathUtils.clamp(real * SCALE, LEAST_PX * mpp, (a.health > 0 ? mostPx : MOST_PX) * mpp), shown = size / mpp;
        one.levels.forEach((l, j) => { l.visible = j === (shown >= LEVEL_PX.near ? 0 : shown < LEVEL_PX.far ? 2 : 1); });
        // Banking into its turn (from its heading's change), nose down falling.
        const turn = Number.isNaN(one.heading) ? 0 : Math.atan2(Math.sin(a.heading - one.heading), Math.cos(a.heading - one.heading));
        one.heading = a.heading;
        // (The rules' bank when the pose gives it: the break after the release.)
        const given = (a as AircraftPose & { bank?: number }).bank, bank = a.health <= 0 ? 0.9 : given ?? THREE.MathUtils.clamp(turn * 25, -1, 1), pitch = a.health <= 0 ? -0.7 : 0;
        one.root.position.set(a.x, a.z, -a.y);
        one.root.quaternion.setFromEuler(e.set(pitch, -a.heading, -bank, 'YXZ'));
        one.root.scale.setScalar(size / real);
        // Its spent stores hidden: a store shows while its weapon has at least its round left.
        const view = s.hud?.assets.find(v => v.spec.id === a.asset);
        for (const st of one.stores) st.node.visible = !!view && st.weapon === view.weapon.spec.id && view.weapon.rounds >= st.round;
      });
    },
    /** Casting into the sun's shadows or not (not while the shadows are drawn once: staticSun.ts). */
    setCastShadow(on: boolean) { for (const one of pool) one.root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = on; }); },
    /** Shown off (the top rungs): larger on the screen on its pass, and catching the sun's glint. */
    setShowOff(on: boolean) { mostPx = on ? SHOWN_OFF_PX : MOST_PX; glintOn.value = on ? 1 : 0; },
    dispose() { for (const one of pool) scene.remove(one.root); },
  };
}

