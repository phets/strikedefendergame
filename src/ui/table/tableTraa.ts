/**
 * The operations room's temporal anti-aliasing (in the strike video game; the AAA audit's gap 10, 2026-12-19): three's
 * TRAA over the toned room, so the board's grid, the cords, the frames' edges and the projected marks stop crawling.
 * It reprojects by the camera's own motion, from the depth (as the battle's chain does, src/render/look/postChain.ts):
 * what moves by itself (the dust, the steam, the clock's hands, the TV) is held by TRAA's clamp to its neighbourhood.
 *
 * Held off, FXAA drawn instead and the camera not jittered, while the camera moves with a world laid into the table and
 * through the dive's landing (`isHeldOff`): the world's own pass is drawn unjittered, on frames of its own, and the
 * relief under it flattens, so its history would smear. Its history starts afresh from the frame it comes back on.
 * Off by the graphics panel's TRAA too (`TRAA_SWITCH`), live: no shader built again.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { convertToTexture, float, mix, screenUV, uniform, vec2, vec4 } from 'three/tsl';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { LAMP_SHARE, WORLD_FADE } from './tableUniforms';

/** Whether the graphics panel has TRAA on (else FXAA alone). */
export const TRAA_SWITCH = { on: true };

/** What the TRAA's switch reads each frame: the panel's switch, the world laid in's share, whether its pass draws this
 * frame (the camera moved), and the lamp's share of the world's light (under 1 in the dive's landing). */
interface Held { isOn: boolean; worldFade: number; isWorldDue: boolean; lampShare: number }

/** Whether TRAA is held off this frame (FXAA drawn): switched off, or the camera moving over a laid world, or the dive
 * landing. */
export function isHeldOff(h: Held): boolean {
  return !h.isOn || (h.worldFade > 0 && h.isWorldDue) || h.lampShare < 1;
}

/** Three's TRAA node, with the parts of it the switch drives. */
interface TraaParts {
  setViewOffset(w: number, h: number): void; clearViewOffset(): void;
  getUpdateBeforeType(): string; updateBefore(frame: unknown): unknown;
  _historyRenderTarget: THREE.RenderTarget; dispose(): void;
}

/** The room's anti-aliased picture: TRAA over `beauty` (a texture of the toned room) by the room's `depth` and
 * `camera`, or `fallback` (FXAA over the same) where it is held off; `isWorldDue` says whether the world's pass draws
 * this frame. Its nodes with targets of their own in `passes`. */
export function roomTraa(beauty: THREE.Node, fallback: THREE.Node<'vec3'>, depth: THREE.TextureNode, camera: THREE.PerspectiveCamera, isWorldDue: () => boolean, passes: { dispose(): void }[]): THREE.Node<'vec3'> {
  // The camera's motion at each pixel, as three's velocity (this frame's NDC less the last's, unjittered): the point
  // under the pixel (from the depth, by this frame's inverse view-projection) seen by the last frame's.
  const viewProjLast = uniform(new THREE.Matrix4()), viewProjInverse = uniform(new THREE.Matrix4());
  const ndc = vec2(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)));
  const world = viewProjInverse.mul(vec4(ndc, depth.sample(screenUV).x, 1)), last = viewProjLast.mul(vec4(world.xyz.div(world.w), 1));
  const motion = convertToTexture(vec4(ndc.sub(last.xy.div(last.w)), 0, 1));
  const t = traa(beauty, depth, motion, camera), parts = t as unknown as TraaParts;
  passes.push(parts, { dispose: () => (motion as unknown as { dispose(): void }).dispose() });
  const share = uniform(0), viewProj = new THREE.Matrix4(), held: Held = { isOn: true, worldFade: 0, isWorldDue: false, lampShare: 1 };
  let isOn = false, wasOn = false;
  const ownSet = parts.setViewOffset.bind(parts), ownClear = parts.clearViewOffset.bind(parts), ownType = parts.getUpdateBeforeType.bind(parts), ownBefore = parts.updateBefore.bind(parts);
  const motionNode = motion as unknown as { getUpdateBeforeType(): string }, motionType = motionNode.getUpdateBeforeType.bind(motionNode);
  // (Before the frame's draw, the camera not jittered yet: on or held off, and this frame's matrices kept.)
  parts.setViewOffset = (w, h) => {
    held.isOn = TRAA_SWITCH.on; held.worldFade = WORLD_FADE.value; held.isWorldDue = isWorldDue(); held.lampShare = LAMP_SHARE.value;
    isOn = !isHeldOff(held); share.value = isOn ? 1 : 0;
    camera.updateMatrixWorld();
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    // (Coming back on: no motion from the frame it was last on, its history started afresh from this frame's picture.)
    if (isOn && !wasOn) { viewProjLast.value.copy(viewProj); parts._historyRenderTarget.setSize(1, 1); }
    viewProjInverse.value.copy(viewProj).invert();
    wasOn = isOn;
    if (isOn) ownSet(w, h);
  };
  parts.clearViewOffset = () => { if (isOn) ownClear(); viewProjLast.value.copy(viewProj); };
  parts.getUpdateBeforeType = () => (isOn ? ownType() : 'none');
  motionNode.getUpdateBeforeType = () => (isOn ? motionType() : 'none');
  parts.updateBefore = frame => ownBefore(frame);
  return mix(fallback, (t as unknown as THREE.Node<'vec4'>).rgb, share);
}
