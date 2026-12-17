/**
 * The plain ground of the picture settings' low rungs (a video game; quality.ts liteGround): the patch's colour baked
 * once from above into a texture, then a plain lit material reading it (on a weak device the full ground's eight
 * layers, fields and edges were its largest cost); the houses' plain twins with it. The same bake is the far ground
 * of the full rungs (quality.ts bakedFar, G5: nearFarGround.ts). The bake is of the ground as the battle found it; the
 * battle's scorch is laid over it live.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { float, positionWorld, texture, vec2 } from 'three/tsl';
import { groundColourOf, type PatchFile } from '../../ground/patchGround';
import { waterDetail } from '../../ground/waterLook';
import type { Step } from '../../core/paced';
import { nearFarMaterial } from './nearFarGround';
import type { GroundDrawn } from '../../ground/nearFar';
import { steadyCaster } from '../../core/steadyCasters';

/** The ground's bake's texels a side (about 1 m each over the 2 km patch). */
const GROUND_BAKE = 2048;

/** The plain ground's bake, to be drawn (drawBake): the ground's colour from above into a texture (GROUND_BAKE texels a
 * side over the patch); the plain lit material reading it by the world's east and north (`material`), and the full
 * rungs' ground, full near and baked far (`nearFar`). */
interface GroundBake { scene: THREE.Scene; camera: THREE.OrthographicCamera; target: THREE.RenderTarget; material: THREE.MeshStandardNodeMaterial; nearFar: THREE.MeshStandardNodeMaterial }

/** `bake` drawn into its texture. */
function drawBake(renderer: THREE.WebGPURenderer, bake: GroundBake): void {
  const was = renderer.getRenderTarget(), tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(bake.target);
  // (The water baked with its plain sky, waterLook.ts.)
  const detail = waterDetail.value;
  waterDetail.value = 0;
  renderer.render(bake.scene, bake.camera);
  waterDetail.value = detail;
  renderer.setRenderTarget(was);
  renderer.toneMapping = tone;
}

/** The plain ground's bake of `ground` (its `full` material's colour before the scorch) over patch `p`, not yet drawn. */
function groundBake(ground: THREE.Mesh, full: THREE.MeshStandardNodeMaterial, p: PatchFile): GroundBake {
  const { x0, y0, w, h } = p.box, target = new THREE.RenderTarget(GROUND_BAKE, GROUND_BAKE, { type: THREE.HalfFloatType });
  target.texture.generateMipmaps = true;
  target.texture.name = 'groundBake';
  target.texture.minFilter = THREE.LinearMipmapLinearFilter;
  const flat = new THREE.MeshBasicNodeMaterial();
  const colour = groundColourOf.get(full);
  flat.colorNode = colour?.base ?? full.colorNode;
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(ground.geometry, flat), camera = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, -10000, 10000);
  scene.add(mesh);
  // Straight down over the patch's middle, north up the picture.
  camera.position.set(x0 + w / 2, 5000, -(y0 + h / 2));
  camera.up.set(0, 0, -1);
  camera.lookAt(x0 + w / 2, 0, -(y0 + h / 2));
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  // (A WebGPU render target's rows run from its top, the picture's north edge: north is v = 0. Read the other way the
  // ground came out mirrored north to south, fields and yards where they are not; seen as washed crops, pale blocks.)
  const baked = texture(target.texture, vec2(positionWorld.x.sub(x0).div(w), float(1).sub(positionWorld.z.negate().sub(y0).div(h)))).rgb;
  material.colorNode = colour ? baked.mul(colour.burnt) : baked;
  return { scene, camera, target, material, nearFar: nearFarMaterial(full, material.colorNode) };
}

/** The plain ground and houses of a scene. */
interface PlainGround {
  /** The ground drawn as `drawn`, and the houses plain or in full (`plainHouses`). */
  setGround(drawn: GroundDrawn, plainHouses: boolean): void;
  /** The ground's bake made ahead, its shader built by the GPU's compiler in the background (else baked at the first
   * setGround that needs it, in one frame: 1.4 s at a laptop rung on the 5080, its pipeline made at once). */
  prepareBake(): Promise<void>;
  /** The ground's materials made so far (freed with the scene). */
  materials(): THREE.Material[];
}

/** A bake whose shader the GPU's compiler is building (startGroundBake). */
interface EarlyBake { bake: GroundBake; compiled: Promise<void> }

/** The bake of `ground` (its material now, the full one) over patch `p` made now and its shader sent to the GPU's
 * compiler, not waited for: started as the world's build begins, the compile (some 3 s on the 3070 at preset 5,
 * 2026-12-09, the main thread idle meanwhile) runs while the rest of the world is built. (The bake's target set only
 * round the call: three reads it at once, and a target left set over the wait would take the page's other draws.) */
export function startGroundBake(renderer: THREE.WebGPURenderer, ground: THREE.Mesh, p: PatchFile): EarlyBake {
  const bake = groundBake(ground, ground.material as THREE.MeshStandardNodeMaterial, p), was = renderer.getRenderTarget();
  renderer.setRenderTarget(bake.target);
  let compiled: Promise<unknown>;
  try { compiled = renderer.compileAsync(bake.scene, bake.camera); } finally { renderer.setRenderTarget(was); }
  return { bake, compiled: compiled.then(() => undefined, () => undefined) };
}

/** The plain ground of `ground` over patch `p`, and the houses' plain twins `houseMats`, drawn by `renderer`; `early`, its
 * bake already started (startGroundBake). */
export function plainGround(renderer: THREE.WebGPURenderer, ground: THREE.Mesh, p: PatchFile, houseMats: readonly { mesh: THREE.Mesh; full: THREE.Material; plain: THREE.Material }[], step?: Step, early?: EarlyBake): PlainGround {
  let full: THREE.Material | null = null, baked: GroundBake | null = null;
  // (The near and far ground reads a 17th texture in its fragment stage, the bake: only where the device was given room
  // for it, src/game/gpu.ts; elsewhere the full ground is drawn.)
  const hasRoom = ((renderer.backend as unknown as { device?: { limits?: { maxSampledTexturesPerShaderStage?: number } } }).device?.limits?.maxSampledTexturesPerShaderStage ?? 16) > 16;
  return {
    setGround(drawn, plainHouses) {
      full ??= ground.material as THREE.Material;
      if (drawn !== 'full' && !baked) { const b = early?.bake ?? groundBake(ground, full as THREE.MeshStandardNodeMaterial, p); drawBake(renderer, b); baked = b; }
      ground.material = drawn === 'plain' ? baked!.material : drawn === 'nearFar' && hasRoom ? baked!.nearFar : full;
      // (The water's detail by the rung's ground: the plain rungs' fewer waves, waterLook.ts.)
      waterDetail.value = drawn === 'plain' ? 0 : 1;
      for (const h of houseMats) h.mesh.material = plainHouses ? h.plain : h.full;
      // (Each material put in given the shadow casters' test now (steadyCasters.ts), not by the view's sweep up to 2 s
      // later: its shader changed then, and the ground was left out of the frames while it was built again (the full
      // ground after a press to preset 1, ~2 s of white ground on the 5080, 2026-12-17).)
      for (const m of [ground, ...houseMats.map(h => h.mesh)]) if (m.castShadow) steadyCaster(m.material);
    },
    async prepareBake() {
      full ??= ground.material as THREE.Material;
      if (baked) return;
      const b = early?.bake ?? groundBake(ground, full as THREE.MeshStandardNodeMaterial, p);
      if (early) await early.compiled;
      else {
        // (The bake's target set only round the call, as startGroundBake's: three r187's compileAsync waits its turn
        // (serialCompile.ts) and its own steps, and a target left set over the wait took the table's frames, a blank
        // chapter screen on the 5080.)
        const was = renderer.getRenderTarget();
        renderer.setRenderTarget(b.target);
        let compiled: Promise<unknown>;
        try { compiled = renderer.compileAsync(b.scene, b.camera); } finally { renderer.setRenderTarget(was); }
        await compiled;
      }
      await step?.();
      if (baked) return;
      drawBake(renderer, b);
      baked = b;
    },
    materials: () => [full, baked?.material, baked?.nearFar, ...(early && !baked ? [early.bake.material, early.bake.nearFar] : [])].filter((m): m is THREE.Material => !!m),
  };
}
