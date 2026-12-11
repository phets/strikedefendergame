/**
 * The battle's picture onto the canvas, and the cross-fade from the sand table over it (a video game: the one-page
 * seam; lookView.ts).
 *
 * - The battle's picture is drawn into a target of its own (the warm-up's format), then laid onto the canvas by a plain
 *   quad: the chain's last quad onto the canvas (the canvas's own format) could not be built behind the table without
 *   drawing on it, and was built at once on the battle's first frame (125 to 290 ms); this quad is, drawn unseen
 *   (opacity 0) by the warm-up, as the fade's is.
 * - The fade: the table's last frame over the battle's, fading over its seconds from the first frame drawn after it is
 *   asked for, laid over the finished picture, untouched by the tone mapping (the table's frame is finished already).
 * - The battle landed (the HUD comes in only then, never over the dive): the fade done, or a battle's first frame where
 *   there was none: 'strike:landed' on the window, once a battle.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { texture, uniform } from 'three/tsl';
import { emitStrike } from '../../../contract/events';

/** The battle's picture on the canvas and the fade over it. */
interface CrossFade {
  /** The battle's target at the canvas's drawing size, to draw the frame into. */
  battleTarget(): THREE.RenderTarget;
  /** A drawn frame shown: laid onto the canvas, the fade over it, the battle landed when there is none. */
  show(): void;
  /** The table's last frame `from` faded out over the battle's over `seconds`, from the next frame shown. */
  start(from: THREE.RenderTarget, seconds: number): void;
  /** The copy's and the fade's quads drawn once, unseen, so their pipelines are built before the battle's first frame. */
  warm(): void;
  /** Frees the quads' materials and the battle's target. */
  dispose(): void;
}

/** The cross-fade on `renderer`; each fade's strength logged into `report.fadeLog` when a measure puts an array there. */
export function createCrossFade(renderer: THREE.WebGPURenderer, report: Record<string, unknown>): CrossFade {
  const fade: { quad: THREE.QuadMesh | null; material: THREE.MeshBasicNodeMaterial | null; at: number; seconds: number } = { quad: null, material: null, at: NaN, seconds: 0.4 };
  // (Its strength a uniform of its own: the material's opacity, set between frames, did not reach the quad's draw.)
  const fadeLeft = uniform(1);
  // (A new fade, the next battle's, waits for its own end.)
  let hasLanded = false;
  const land = () => { if (hasLanded || fade.quad) return; hasLanded = true; emitStrike('strike:landed', { at: performance.now() }); };
  const copy = { target: new THREE.RenderTarget(1, 1), opacity: uniform(1), quad: null as THREE.QuadMesh | null };
  copy.target.texture.name = 'crossFadeCopy';
  {
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    // (The chain's picture as the screen shows it, put out as it is: see `start`.)
    material.colorNode = texture(copy.target.texture).rgb;
    material.opacityNode = copy.opacity;
    copy.quad = new THREE.QuadMesh(material);
  }
  /** `quad` drawn once onto the canvas (`clear`: the canvas cleared first): as three's own render pipeline draws its last
   * quad, straight onto the canvas, its colour put out in the shader (with the renderer's tone mapping on, three drew it
   * through a frame buffer of its own, copied over the battle's picture whole). */
  const onCanvas = (quad: THREE.QuadMesh, clear: boolean) => {
    const was = renderer.autoClear, target = renderer.getRenderTarget(), tone = renderer.toneMapping, space = renderer.outputColorSpace;
    renderer.autoClear = clear;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.ColorManagement.workingColorSpace;
    renderer.setRenderTarget(null);
    quad.render(renderer);
    renderer.setRenderTarget(target);
    renderer.toneMapping = tone;
    renderer.outputColorSpace = space;
    renderer.autoClear = was;
  };
  const fadeOverOnce = () => { if (fade.quad) onCanvas(fade.quad, false); };
  const fadeOver = () => {
    if (!fade.quad || !fade.material) return;
    const now = performance.now();
    if (Number.isNaN(fade.at)) fade.at = now;
    const left = 1 - (now - fade.at) / (fade.seconds * 1000);
    if (left <= 0) { fade.material.dispose(); fade.quad = fade.material = null; return; }
    fadeLeft.value = left;
    (report.fadeLog as number[] | undefined)?.push(+left.toFixed(2));
    fadeOverOnce();
  };
  const sizeBuffer = new THREE.Vector2();
  const start = (from: THREE.RenderTarget, seconds: number) => {
    fade.material?.dispose();
    fade.material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    // (The picture as the screen showed it: graded, tone-mapped and encoded already by the table's chain, so drawn as it
    // is, with the renderer's output left linear: encoded again here it came out washed out, a pale cream.)
    fade.material.colorNode = texture(from.texture).rgb;
    fade.material.opacityNode = fadeLeft;
    fade.quad = new THREE.QuadMesh(fade.material);
    fade.at = NaN;
    fade.seconds = seconds;
    hasLanded = false;
  };
  return {
    battleTarget() {
      renderer.getDrawingBufferSize(sizeBuffer);
      const w = Math.max(1, sizeBuffer.x), h = Math.max(1, sizeBuffer.y);
      if (copy.target.width !== w || copy.target.height !== h) copy.target.setSize(w, h);
      return copy.target;
    },
    show() { onCanvas(copy.quad!, true); fadeOver(); land(); },
    start,
    warm() {
      // The copy's quad onto the canvas drawn once, unseen (opacity 0), its pipeline built now.
      copy.opacity.value = 0;
      onCanvas(copy.quad!, false);
      copy.opacity.value = 1;
      // The cross-fade's quad drawn once, unseen (opacity 0, over the canvas as it will be): its pipeline built now, not
      // on the battle's first frame.
      const probe = new THREE.RenderTarget(1, 1);
      probe.texture.name = 'crossFadeProbe';
      start(probe, 1e-6);
      if (fade.material) { fade.at = performance.now(); fadeLeft.value = 0; fadeOverOnce(); fade.material.dispose(); fade.quad = fade.material = null; }
      probe.dispose();
    },
    dispose() {
      fade.material?.dispose();
      copy.target.dispose();
      (copy.quad?.material as THREE.Material | undefined)?.dispose();
    },
  };
}
