/**
 * The ops room's recon TV's picture (in the strike video game; the ops-room main screen, `?room=ops`; the owner,
 * 2026-12-19: "instead of the printer in the corner, put a tv set showing aerial reconnaissance images"): the black-
 * and-white recon prints of our own ground round Geisa (assets/room/recon/recon-atlas.png, tools/reconFrames.mjs and
 * tools/reconAtlas.py: the battle's terrain shot from above, grained, vignetted, fiducials and a data block burned in)
 * shown on its glass (3D Models' `tv_screen`, its UV 0..1 over the glass, v down) as an old monitor would: each print
 * held a few seconds, then a vertical roll up into the next through a burst of static (aliveTimes.ts tvAt); scan lines,
 * a faint phosphor glow, moving grain and a slight unsteadiness in its light. Drawn unlit, dim, as the room's light
 * allows. Nothing allocated a frame.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, fract, mix, select, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import atlasUrl from '../../../assets/room/recon/recon-atlas.png?url';
import { tvAt, type TvState } from './aliveTimes';
import type { Moving } from './roomMachines';

/** The atlas's grid of prints (columns, rows: tools/reconAtlas.py). */
const GRID = { cols: 3, rows: 2 } as const;
/** The glass's look: its scan lines, how bright it is drawn, its phosphor's tint, the grain's strength, the static's,
 * and the light's unsteadiness (share). */
const GLASS = { lines: 240, light: 0.85, tint: [0.86, 0.95, 1], grain: 0.04, noise: 0.4, waver: 0.025 } as const;

/** The uv of print `k` (a float node) at the glass's `at` (0..1, v down) in the atlas (its rows top to bottom). */
function cellUv(k: THREE.Node<'float'>, at: THREE.Node<'vec2'>): THREE.Node<'vec2'> {
  const col = k.mod(GRID.cols), row = k.sub(col).div(GRID.cols).floor();
  return vec2(col.add(at.x).div(GRID.cols), row.add(at.y).div(GRID.rows));
}

/** A cheap hash of `p` in 0..1. */
const hash = (p: THREE.Node<'vec2'>) => fract(sin(p.x.mul(127.1).add(p.y.mul(311.7))).mul(43758.5453));

/** The recon TV's glass in `room` (`tv_screen`) showing the recon prints; null without it. */
export function createReconTv(room: THREE.Object3D): Moving | null {
  let glass: THREE.Mesh | null = null;
  room.traverse(o => { if (!glass && (o as THREE.Mesh).isMesh && o.name.includes('tv_screen')) glass = o as THREE.Mesh; });
  if (!glass) return null;
  const mesh = glass as THREE.Mesh, atlas = new THREE.TextureLoader().load(atlasUrl);
  atlas.flipY = false; atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4;
  const time = uniform(0), shown = uniform(0), next = uniform(1), roll = uniform(0), noise = uniform(0);
  // (The roll: the picture carried up, the next coming in under it, a dark bar between them.)
  const at = uv(), v = at.y.add(roll), isNext = v.greaterThan(1), within = vec2(at.x, fract(v));
  const pic = texture(atlas, cellUv(select(isNext, next, shown) as THREE.Node<'float'>, within)).r;
  const bar = smoothstep(0, 0.04, within.y).mul(smoothstep(1, 0.96, within.y));
  const grainAt = at.mul(vec2(320, 240)).floor().add(vec2(time.mul(24).floor(), 0));
  const snow = hash(grainAt);
  const lines = sin(at.y.mul(GLASS.lines * Math.PI * 2)).mul(0.12).add(0.88);
  const waver = sin(time.mul(7.3)).mul(sin(time.mul(2.9))).mul(GLASS.waver).add(1);
  const edge = smoothstep(0, 0.035, at.x).mul(smoothstep(1, 0.965, at.x)).mul(smoothstep(0, 0.04, at.y)).mul(smoothstep(1, 0.96, at.y));
  const signal = mix(pic.mul(bar), snow, noise.mul(GLASS.noise)).add(snow.sub(0.5).mul(GLASS.grain));
  const material = new THREE.MeshBasicNodeMaterial({ fog: false });
  material.colorNode = vec3(...GLASS.tint).mul(signal.max(0)).mul(lines).mul(waver).mul(edge).mul(float(GLASS.light)).add(vec3(0.004, 0.006, 0.008));
  material.name = 'ops room recon tv glass';
  const was = mesh.material;
  mesh.material = material; mesh.castShadow = false;
  const state: TvState = { shown: 0, next: 1, roll: 0, noise: 0 };
  return {
    set(tS) {
      tvAt(tS, state);
      time.value = tS; shown.value = state.shown; next.value = state.next; roll.value = state.roll; noise.value = state.noise;
    },
    dispose() { mesh.material = was; material.dispose(); atlas.dispose(); },
  };
}
