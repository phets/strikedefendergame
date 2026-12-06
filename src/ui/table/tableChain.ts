/**
 * The chapter screen's post chain (a video game's map room of sand tables, tableScreen.ts): the room's pass, the lamps'
 * haze, the world laid into the table's relief and lit by the lamp, ambient occlusion where the rung has it, the
 * upgrade tree's focus blur, the look's grade and tilt-shift, then FXAA. Graph building only: what it draws each frame
 * moves through the shared uniforms (tableUniforms.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { convertToTexture, diffuseColor, dot, mix, mrt, normalView, output, pass, positionWorld, smoothstep, step, vec3, vec4 } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { lookGrade } from '../../render/core/battleLook';
import { graded } from '../../render/core/grade';
import { RELIEF_MARK, WORLD_GAIN } from './relief';
import type { Room } from './room';
import { focusBlur } from './treeFocus';
import { LAMP_SHARE, REACH, TABLE_BLUR, WORLD_FADE } from './tableUniforms';

/** How far before the laid world's edge it fades into the bake, m. */
const WORLD_FEATHER_M = 400;
/** The most lamp light the world takes from the relief under it, per channel (its lamp-lit colour over its own): a
 * highlight's far more, the lamp's pool on matte paint under it. */
const LIGHT_MAX = 2.5;
/** The least albedo luminance the lamp's light is read against (the darkest paint: water, woods). */
const LIGHT_FLOOR = 0.08;

/** What the chain is built from: the page's renderer, the room (its scene and its lamps' haze) and its camera, the
 * world's stand-in scene and camera (the world laid in later by swapping the world pass's scene), whether the rung has
 * ambient occlusion, and whether the world's pass draws this frame. */
interface ChainParts {
  renderer: THREE.Renderer;
  room: Pick<Room, 'scene' | 'haze'>;
  camera: THREE.PerspectiveCamera;
  worldHolder: THREE.Scene;
  worldCamera: THREE.PerspectiveCamera;
  hasAo: boolean;
  isWorldDue: () => boolean;
}

/** The chain built: the pipeline to render, the room's and the world's passes, and the other passes (their render
 * targets freed with it). */
interface TableChain {
  pipeline: THREE.RenderPipeline;
  scenePass: ReturnType<typeof pass>;
  worldPass: ReturnType<typeof pass>;
  passes: { dispose(): void }[];
}

/** Builds the table's post chain over the room from `p`. */
export function buildChain(p: ChainParts): TableChain {
  const { renderer, room, camera } = p;
  // (GTAO reads the depth single-sampled: with it, FXAA after the grade stands in for MSAA.)
  // (Single-sampled: the world's pass is laid in by comparing the two depths.)
  const scenePass = pass(room.scene, camera, { samples: 0 });
  const pipeline = new THREE.RenderPipeline(renderer);
  // The look's grade over the room; ambient occlusion where the rung has it (the battle's ladder: the strong
  // machines), so the furniture, the models and the sheets sit in the room: half resolution, 8 samples, reaching
  // 0.6 m, at 70 %.
  // The lamps' haze drawn on its own and added over the room (room.ts `haze`).
  const lit = scenePass.getTextureNode('output').rgb, roomDepth = scenePass.getTextureNode('depth'), hazePass = pass(room.haze, camera), haze = hazePass.getTextureNode('output').rgb;
  const passes: { dispose(): void }[] = [hazePass];
  // (The surfaces' own colour beside the lit picture: the world laid on the relief takes the lamp's light from it, the
  // lit relief over its colour, so laying a world in changes nothing the room draws.)
  scenePass.setMRT(mrt(p.hasAo ? { output, normal: normalView, albedo: diffuseColor } : { output, albedo: diffuseColor }));
  // The world's pass, on an empty stand-in until a world is laid in (its scene swapped then: the chain and every one
  // of its pipelines made once, with the table).
  const worldPass = pass(p.worldHolder, p.worldCamera, { samples: 0 });
  // (Drawn only on a frame that asks for it (worldDue): the table's camera stands still most of the time, and the
  // world drawn again each frame cost about 16 ms on the 5080, half the table's frames over 16.6 ms. Its last
  // picture stays in its targets; the room, the flags, the rings and the lamp's haze, drawn by the other passes,
  // move every frame.)
  const own = worldPass.getUpdateBeforeType.bind(worldPass);
  worldPass.getUpdateBeforeType = () => (p.isWorldDue() ? own() : 'none');
  // (What the world drew, as 1: its pass's colour is cleared to the renderer's, so it cannot tell.)
  // (Its cover: 1 where the world drew, falling to 0 over WORLD_FEATHER_M before the edge of its ground's reach (the
  // laid world's REACH, its middle and half side, m in three's axes), so it meets the bake round it without a seam.)
  const inside = REACH.z.sub(positionWorld.x.sub(REACH.x).abs().max(positionWorld.z.sub(REACH.y).abs()));
  worldPass.setMRT(mrt({ output, cover: vec4(smoothstep(0, WORLD_FEATHER_M, inside), 0, 0, 1) }));
  passes.push(worldPass);
  let occlusion: ReturnType<typeof ao> | null = null;
  if (p.hasAo) {
    occlusion = ao(roomDepth, scenePass.getTextureNode('normal'), camera);
    occlusion.resolutionScale = 0.5; occlusion.radius.value = 0.6; occlusion.samples.value = 8;
    passes.push(occlusion);
  }
  const roomLit = occlusion ? lit.mul(occlusion.getTextureNode().r.mul(0.7).add(0.3)) : lit;
  // The world laid in where it is nearer and drawn (a mask, every texture read outside any branch: read inside a
  // select's branches, the room's own picture came out black), lit by the lamp's light on the relief beneath it.
  const w = worldPass, roomNow = scenePass.getTextureNode('output').rgb, albedo = scenePass.getTextureNode('albedo').rgb;
  // (Wherever the room sees the relief's top (relief.ts RELIEF_MARK) and the world drew: what stands on the top (the
  // flags, the rings, the models) writes its own pixels and stays. Laid by the two depths, the world's low ground went
  // past the model's edges over the plinth.)
  const markAt = scenePass.getTextureNode('albedo').a, onTop = step(RELIEF_MARK - 0.25, markAt).mul(step(markAt, RELIEF_MARK + 0.25));
  const near = w.getTextureNode('cover').r.mul(onTop);
  // (Lamp-lit on the table; over the dive's last 0.8 s, LAMP_SHARE to 0, its own sun's light, the battle's.)
  // (The lamp's light read off the relief, held under LIGHT_MAX: the varnish's highlight over its dark paint (the woods)
  // made the light many times the lamp's, and the woods under it flashed white in the dive.)
  // (Its colour the per-channel ratio's, its strength the luminances' ratio over a floor: on a lit bake's dark water a
  // channel's albedo is a few hundredths, and the varnish's highlight over it made that channel's light many times the
  // lamp's, the river white through the dive.)
  const LUMA = vec3(0.2126, 0.7152, 0.0722), tint = roomNow.div(albedo.max(0.05)), strength = dot(roomNow, LUMA).div(dot(albedo, LUMA).max(LIGHT_FLOOR)).min(LIGHT_MAX);
  const lampLight = tint.div(dot(tint, LUMA).max(1e-3)).mul(strength);
  const worldLit = w.getTextureNode('output').rgb.mul(mix(vec3(1, 1, 1), lampLight.mul(WORLD_GAIN), LAMP_SHARE));
  // (Faded in over the bake as it is laid in, and out as the camera leaves its table: WORLD_FADE.)
  const seen = mix(roomLit, worldLit, near.mul(WORLD_FADE));
  // (The battle's own last grade over the table too (battleLook.ts: the lamp's tint and pool, the tilt-shift), its blur
  // the table's, closing to the battle's as the dive lands: one look from the table into the battle.)
  // (An upgrade tree up: everything else blurred (treeFocus.ts), the tree and its unit sharp.)
  const planes = scenePass as unknown as { _cameraNear: THREE.Node<'float'>; _cameraFar: THREE.Node<'float'> };
  const focused = focusBlur(seen, scenePass.getTextureNode('depth'), planes._cameraNear, planes._cameraFar);
  passes.push(focused.texture);
  const aa = fxaa(convertToTexture(lookGrade(vec4(graded(focused.node.add(haze.mul(LAMP_SHARE))), 1), TABLE_BLUR), null, null, { depthBuffer: false }));
  // (FXAA reads its input from a render target of its own: freed with the rest, as it kept two textures a trip.)
  passes.push({ dispose: () => (aa as unknown as { textureNode: { dispose(): void } }).textureNode.dispose() });
  pipeline.outputNode = aa as unknown as THREE.Node;
  return { pipeline, scenePass, worldPass, passes };
}
