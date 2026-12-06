/**
 * A burning house's flames (in the strike video game; the lead, 2026-12-02: "flames licking out of the roof holes and
 * windows, with embers"): the blasts' baked looping flame (explosions/blastLayers.ts frame, the fxlab's flame sheet) played
 * on upright cards at each fire point its staged bake carries (3D Models' fire_0, fire_1, fire_2: the blown wall, the
 * crumbling gable, the roof's hole; collapse.ts fires), each its own pace and size, swaying; and embers rising from
 * them, drifting downwind and dying. One draw, the cards placed on the CPU (a few dozen at most).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { attribute, float, mix, positionGeometry, time, uniform, uv, vec3, vec4 } from 'three/tsl';
import { baked, frame } from './explosions/blastLayers';
import { WIND } from './explosions/gpuFx';

/** A fire point as the flames are handed it: where (three's axes), its size, m, and how hard it burns, 0 to 1. */
export interface FirePoint { x: number; y: number; z: number; size: number; heat: number }

/** The cards at most (flames and embers), embers a flame, and an ember's life, s, rise, m/s, and size, m; a flame's
 * height over its width. */
const MAX = 96, EMBERS = { each: 2, life: 2.4, rise: 3.2, size: 0.45 } as const, TALL = 1.6;
/** The smoke's albedo under the flames (the blasts' own). */
const SOOT = vec3(0.035, 0.032, 0.03);

/** The flames' layer, added to `scene`, drawn from the blasts' flame sheet `flame`. */
export function createHouseFlames(scene: THREE.Scene, flame: THREE.Texture) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry);
  // (Each card: its foot's middle and size; its pace, heat, height over width and kind: 0 a flame, 1 an ember.)
  const at = new Float32Array(MAX * 4), look = new Float32Array(MAX * 4);
  geometry.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
  geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4));
  geometry.instanceCount = 0;
  const right = uniform(new THREE.Vector3(1, 0, 0)), A = attribute<'vec4'>('aAt', 'vec4'), L = attribute<'vec4'>('aLook', 'vec4');
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, premultipliedAlpha: true, side: THREE.DoubleSide });
  // Upright cards turned to the camera about the vertical (flames rise straight), their foot at the point.
  const p = positionGeometry;
  material.positionNode = A.xyz.add(right.mul(p.x.mul(A.w))).add(vec3(0, p.y.add(0.5).mul(A.w).mul(L.z), 0));
  const q = uv().mul(2).sub(1), isEmber = L.w.greaterThan(0.5);
  const s = frame(flame, q, time.mul(float(0.8).add(L.x.mul(0.4))).add(L.x).fract(), true), c = baked(s, SOOT, 0.7);
  const flameRgb = c.emit.mul(L.y).add(c.lit.mul(L.y).mul(0.35)), flameA = s.w.mul(L.y).mul(0.6);
  const dot = float(1).sub(q.length().smoothstep(0, 1)).pow(2), emberRgb = vec3(1, 0.42, 0.1).mul(dot).mul(L.y).mul(3);
  material.colorNode = mix(flameRgb, emberRgb, isEmber.select(float(1), float(0)));
  material.opacityNode = isEmber.select(float(0), flameA);
  material.outputNode = vec4(material.colorNode as THREE.Node<'vec3'>, material.opacityNode as THREE.Node<'float'>);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  mesh.name = 'house flames';
  scene.add(mesh);
  const put = (k: number, x: number, y: number, z: number, size: number, pace: number, heat: number, tall: number, isEmber: boolean) => {
    at[4 * k] = x; at[4 * k + 1] = y; at[4 * k + 2] = z; at[4 * k + 3] = size;
    look[4 * k] = pace; look[4 * k + 1] = heat; look[4 * k + 2] = tall; look[4 * k + 3] = isEmber ? 1 : 0;
  };
  return {
    mesh,
    /** Each frame: the fire points burning now, the page's clock (s: the embers' flight) and the camera. */
    update(fires: readonly FirePoint[], now: number, camera: THREE.Camera): void {
      right.value.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
      let k = 0;
      for (const [j, f] of fires.entries()) {
        if (k >= MAX || f.heat <= 0) continue;
        const pace = (Math.sin(f.x * 12.9898 + f.z * 78.233) * 43758.5453) % 1, sway = 0.85 + 0.15 * Math.sin(now * 3.1 + j * 1.7);
        put(k++, f.x, f.y - f.size * 0.15, f.z, f.size * sway, Math.abs(pace), f.heat, TALL, false);
        for (let e = 0; e < EMBERS.each && k < MAX; e++) {
          const life = ((now / EMBERS.life) + Math.abs(pace) + e / EMBERS.each) % 1, a = life * EMBERS.life;
          put(k++, f.x + WIND[0] * a * 0.6 + Math.sin(e * 5 + j) * f.size * 0.2, f.y + f.size * 0.6 + EMBERS.rise * a, f.z - WIND[1] * a * 0.6, EMBERS.size, 0, f.heat * (1 - life), 1, true);
        }
      }
      geometry.instanceCount = k;
      for (const name of ['aAt', 'aLook']) { const b = geometry.getAttribute(name) as THREE.InstancedBufferAttribute; b.needsUpdate = true; b.clearUpdateRanges(); b.addUpdateRange(0, k * 4); }
    },
    dispose() { scene.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}
