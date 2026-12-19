/**
 * The chapter screen's post chain (a video game's endless table of sand tables, tableScreen.ts): the table's pass, the
 * world laid into the table's relief and lit by the lamp, ambient occlusion where the rung has it, the
 * look's grade and tilt-shift, then FXAA (the operations room: TRAA, tableTraa.ts, FXAA where it is held off). Graph building only: what it draws each frame
 * moves through the shared uniforms (tableUniforms.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { agxToneMapping, convertToTexture, diffuseColor, dot, float, max, mix, mrt, normalView, output, pass, positionWorld, renderOutput, smoothstep, step, toneMappingExposure, uniform, vec3, vec4 } from 'three/tsl';
import { isOpsRoom } from '../room/opsRoom';
import { hazed } from '../room/roomHaze';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { denoise } from 'three/addons/tsl/display/DenoiseNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { lookGrade } from '../../render/core/battleLook';
import { graded, grained, opsGraded } from '../../render/core/grade';
import { AIR_MARK, RELIEF_MARK, ROOM_MARK, WORLD_GAIN } from './relief';
import type { Room } from './room';
import { LAMP_SHARE, REACH, TABLE_BLUR, WORLD_FADE, WORLD_MATCH } from './tableUniforms';
import { roomTraa } from './tableTraa';

/** How far before the laid world's edge it fades into the bake, m. */
const WORLD_FEATHER_M = 400;
/** The most lamp light the world takes from the relief under it, per channel (its lamp-lit colour over its own): a
 * highlight's far more, the lamp's pool on matte paint under it. */
const LIGHT_MAX = 2.5;
/** The chapter screen's ambient occlusion: its resolution's share of the picture's, its reach, m, its samples and how
 * much of it darkens the picture (the rest left lit). */
const TABLE_AO = { scale: 0.5, radiusM: 0.6, samples: 8, share: 0.7 } as const;
/** The operations room's: full resolution, a metre's reach and nearly all of it, so the chairs, the cabinets and the
 * desk's things stand on the floor and the table (the AAA audit's gap 2, 2026-12-19: they floated); the felt seen
 * through the see-through map's pane at `paneShare`. */
const OPS_AO = { scale: 1, radiusM: 1, samples: 12, share: 0.9, paneShare: 0.75 } as const;
/** The operations room's bloom: its strength, its spread (0 to 1), the linear luminance it starts at and how soft that
 * start is (over that much more): above the projected menu's white, so its words stay sharp. */
const OPS_BLOOM = { strength: 0.22, radius: 0.5, threshold: 2.4, soft: 0.8 } as const;
/** Whether the graphics panel has the ops room's bloom on (its BLOOM). */
export const BLOOM_SWITCH = { on: true };
/** The least albedo luminance the lamp's light is read against (the darkest paint: water, woods). */
const LIGHT_FLOOR = 0.08;

/** What the chain is built from: the page's renderer, the endless table (its scene) and its camera, the
 * world's stand-in scene and camera (the world laid in later by swapping the world pass's scene), whether the rung has
 * ambient occlusion, and whether the world's pass draws this frame. */
interface ChainParts {
  renderer: THREE.Renderer;
  room: Pick<Room, 'scene'>;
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
  // machines), so the furniture, the models and the sheets sit in the room (TABLE_AO, OPS_AO).
  const lit = scenePass.getTextureNode('output').rgb, roomDepth = scenePass.getTextureNode('depth');
  const passes: { dispose(): void }[] = [];
  // (The surfaces' own colour beside the lit picture: the world laid on the relief takes the lamp's light from it, the
  // lit relief over its colour, so laying a world in changes nothing the room draws.)
  scenePass.setMRT(mrt(p.hasAo ? { output, normal: normalView, albedo: diffuseColor } : { output, albedo: diffuseColor }));
  // The world's pass, on an empty stand-in until a world is laid in (its scene swapped then: the chain and every one
  // of its pipelines made once, with the table).
  const worldPass = pass(p.worldHolder, p.worldCamera, { samples: 0 });
  // (Drawn only on a frame that asks for it (worldDue): the table's camera stands still most of the time, and the
  // world drawn again each frame cost about 16 ms on the 5080, half the table's frames over 16.6 ms. Its last
  // picture stays in its targets; the table, the flags and the rings, drawn by the other passes,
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
    const o = isOpsRoom() ? OPS_AO : TABLE_AO;
    occlusion.resolutionScale = o.scale; occlusion.radius.value = o.radiusM; occlusion.samples.value = o.samples;
    passes.push(occlusion);
  }
  // (In the operations room, the occlusion denoised (depth- and normal-aware): GTAO's per-pixel noise, unfiltered
  // without TRAA, laid a dark speckle over the cream walls and the bays' posts that read as mould (the owner,
  // 2026-12-19).)
  let aoTex: THREE.Node<'vec4'> | null = occlusion ? occlusion.getTextureNode() as unknown as THREE.Node<'vec4'> : null;
  if (occlusion && isOpsRoom()) {
    const clean = denoise(occlusion.getTextureNode(), roomDepth, scenePass.getTextureNode('normal'), camera);
    passes.push(clean); aoTex = clean as unknown as THREE.Node<'vec4'>;
  }
  // (The room's air (relief.ts AIR_MARK: the dust, the steam) never darkened by the occlusion: read from its own
  // normal, written over the surface's behind it, it would shade the wall seen through the steam.)
  const markNow = scenePass.getTextureNode('albedo').a, isAir = step(AIR_MARK - 0.06, markNow).mul(step(markNow, AIR_MARK + 0.06));
  // (Under the see-through map's clear pane (roomLights.ts: it writes nothing, alpha 0, over the chain's albedo) the
  // felt glowing behind it keeps the softer occlusion it was settled under: at the room's full strength the board's
  // deep frame put the felt's top in the dark.)
  const isUnderPane = float(1).sub(step(0.05, markNow));
  const aoShare = isOpsRoom() ? mix(float(OPS_AO.share), float(OPS_AO.paneShare), isUnderPane) : float(TABLE_AO.share);
  const roomLit = aoTex ? lit.mul(mix(aoTex.r.mul(aoShare).add(float(1).sub(aoShare)), float(1), isAir)) : lit;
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
  const worldLit = w.getTextureNode('output').rgb.mul(mix(vec3(1, 1, 1), lampLight.mul(WORLD_MATCH).mul(WORLD_GAIN), LAMP_SHARE));
  // (Faded in over the bake as it is laid in, and out as the camera leaves its table: WORLD_FADE.)
  const seen = mix(roomLit, worldLit, near.mul(WORLD_FADE));
  // (The operations room's stale smoke (roomHaze.ts) over the room, and over the world laid in while it lies on the
  // table (it is the table's top, in the same air as the bake it replaces); off it only as the dive takes it to the
  // battle's own light (LAMP_SHARE to 0). Left clear on the table, the map grew darker and harder as the world came in.)
  const seenAir = isOpsRoom() ? hazed(seen, roomDepth, camera, float(1).sub(near.mul(WORLD_FADE).mul(float(1).sub(LAMP_SHARE)))) : seen;
  // (The battle's own last grade over the table too (battleLook.ts: the lamp's tint and pool, the tilt-shift), its blur
  // the table's, closing to the battle's as the dive lands: one look from the table into the battle.)
  const look = lookGrade(vec4(graded(seenAir), 1), TABLE_BLUR, float(1).sub(LAMP_SHARE));
  // (The operations room: tone-mapped here, its own surfaces (marked: relief.ts ROOM_MARK) keeping their hue;
  // the renderer's own tone map and encoding then off.)
  const isOps = isOpsRoom();
  const isRoom = step(ROOM_MARK - 0.1, markAt).mul(step(markAt, ROOM_MARK + 0.1)).add(isAir);
  // (The ops room's practicals glowing into the air round them (the troughs, the lamps on the see-through map, the TV,
  // the phones' lamps, the screen's brightest white; the AAA audit's gap 4): a soft bloom of what is brighter than
  // OPS_BLOOM's threshold, added before the tone map. Switched by the graphics panel's BLOOM (BLOOM_SWITCH), live: held
  // off, its passes skip their draws.)
  let glowing: THREE.Node<'vec3'> = look.rgb;
  if (isOps) {
    const glow = bloom(look, OPS_BLOOM.strength, OPS_BLOOM.radius, OPS_BLOOM.threshold);
    glow.smoothWidth.value = OPS_BLOOM.soft;
    passes.push(glow);
    const own = glow.getUpdateBeforeType.bind(glow), share = uniform(1);
    glow.getUpdateBeforeType = () => { share.value = BLOOM_SWITCH.on ? 1 : 0; return BLOOM_SWITCH.on ? own() : 'none'; };
    glowing = look.rgb.add(glow.rgb.mul(share));
  }
  // (Then the ops room's film grade (grade.ts opsGraded): its split, black point and vignette here, its grain after
  // the anti-aliasing.)
  const toned = isOps ? vec4(opsGraded(renderOutput(vec4(roomToned(glowing, isRoom), 1), THREE.NoToneMapping).rgb, isRoom), 1) : look;
  if (isOps) pipeline.outputColorTransform = false;
  const tonedTex = convertToTexture(toned, null, null, { depthBuffer: false }), aa = fxaa(tonedTex);
  // (FXAA reads its input from a render target of its own: freed with the rest, as it kept two textures a trip.)
  passes.push({ dispose: () => (aa as unknown as { textureNode: { dispose(): void } }).textureNode.dispose() });
  // (The ops room: TRAA over the same picture where it is on (tableTraa.ts), FXAA where it is held off; the grain after.)
  const fxaaRgb = (aa as unknown as THREE.Node<'vec4'>).rgb;
  pipeline.outputNode = (isOps ? vec4(grained(roomTraa(tonedTex, fxaaRgb, roomDepth, camera, p.isWorldDue, passes)), 1) : aa) as unknown as THREE.Node;
  return { pipeline, scenePass, worldPass, passes };
}

/** How far into the highlights the room's colours keep their own hue (the tone map's luminance), and where they have
 * gone over wholly to its colour (its roll-off to white: the lit screens). */
const HUE_KEPT = { from: 0.55, to: 0.95 } as const;

/** Linear colour `c` tone-mapped by the renderer's AgX at its exposure, its hue kept where `share` (1 the room's own
 * things): AgX's toe takes a dark colour's weaker channels to nothing (the operations room's orange chair, lit by the
 * bounce alone, came out pure red, where Blender drew it orange: docs/roles/rendering.md, 2026-12-18), so there the
 * colour is the scene's own, scaled to the tone map's luminance (held in gamut), going over to AgX's in the
 * highlights. */
function roomToned(c: THREE.Node<'vec3'>, share: THREE.Node<'float'>): THREE.Node<'vec3'> {
  const LUMA = vec3(0.2126, 0.7152, 0.0722), t = agxToneMapping(c, toneMappingExposure) as unknown as THREE.Node<'vec3'>;
  const lt = dot(t, LUMA), kept = c.mul(lt.div(dot(c, LUMA).max(1e-6))), most = max(max(kept.r, kept.g), max(kept.b, 1));
  const hue = kept.div(most);
  return mix(t, mix(hue, t, smoothstep(HUE_KEPT.from, HUE_KEPT.to, lt)), share.clamp(0, 1));
}
