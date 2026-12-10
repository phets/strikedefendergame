/**
 * Dust in the projector's beam (the table-kit mock-up `?frontlook=projector`, in the strike video game; the owner's
 * list of 2026-12-10, "Overhead / Light-Table Projection"): a few motes drifting slowly in the light round the camera's
 * target, each a faint soft speck under two px wide, seen only now and then as it turns into the light and glints
 * (the owner, 2026-12-10: "it looks like it's snowing ... Make that effect much subtler": never snow or rain). The
 * marks themselves are the marks' shader's (src/render/marks/projector.ts).
 *
 * One instanced draw of DUST.count quads turned to the camera; their drift and glint in the vertex shader.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { cameraPosition, cross, float, fract, instancedBufferAttribute, length, normalize, positionLocal, sin, smoothstep, time, uniform, uv, vec3 } from 'three/tsl';
import { PROJECTOR } from '../../render/marks/projector';
import { ZONES } from '../../render/marks/frontZones';

/** The motes: how many, how high over the ground they float (m), their width on the screen (px), their drift (m/s),
 * their light at a glint's top, the share of the time a mote is lit at all, and the box round the camera's target they
 * float in (its half over the camera's distance). */
const DUST = { count: 48, lowM: 40, highM: 360, px: 1.7, driftM: 0.7, light: 0.3, lit: 0.35, reach: 0.7 } as const;

/** The dust in `props`; `draw(perMetre, groundZ, at, dist)` each frame (`perMetre` the metres a px covers for each metre
 * away, `groundZ` the ground's height at the camera's target `at`, m, `dist` the camera's distance, m). */
export function createProjectorDust(props: THREE.Group) {
  const seeds = new Float32Array(DUST.count * 4);
  for (let k = 0; k < DUST.count; k++) { seeds[k * 4] = Math.random(); seeds[k * 4 + 1] = Math.random(); seeds[k * 4 + 2] = Math.random(); seeds[k * 4 + 3] = Math.random(); }
  const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4)) as unknown as THREE.Node<'vec4'>;
  const box = uniform(new THREE.Vector4()), base = uniform(0), size = uniform(1);
  // (Each mote's place in the box over the front, drifting slowly and wrapping round.)
  const drift = time.mul(DUST.driftM), wrap = (s: THREE.Node<'float'>, speed: number) => fract(s.add(drift.mul(speed).div(box.z.sub(box.x).max(1))));
  const x = box.x.add(wrap(seed.x, 1).mul(box.z.sub(box.x))), y = box.y.add(wrap(seed.y, 0.6).mul(box.w.sub(box.y)));
  const z = base.add(float(DUST.lowM).add(seed.z.mul(DUST.highM - DUST.lowM))).add(sin(time.mul(0.3).add(seed.w.mul(40))).mul(6));
  const centre = vec3(x, z, y.negate()), toCamera = cameraPosition.sub(centre), right = normalize(vec3(toCamera.z, float(0), toCamera.x.negate())), upward = cross(normalize(toCamera), right);
  // (A px wide wherever it floats: its size from its distance.)
  const w = size.mul(length(toCamera)).mul(seed.w.mul(0.6).add(0.7));
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  material.positionNode = centre.add(right.mul(positionLocal.x.mul(w))).add(upward.mul(positionLocal.y.mul(w)));
  // (Lit only near the top of its slow turn: most motes are unseen at any moment, each fades in and out over seconds.)
  const r = length(uv().sub(0.5)).mul(2), turn = sin(time.mul(seed.z.mul(0.5).add(0.15)).add(seed.x.mul(30))).mul(0.5).add(0.5);
  const glint = smoothstep(1 - DUST.lit, 1, turn);
  material.colorNode = vec3(1, 0.95, 0.86).mul(smoothstep(1, 0, r).pow(2)).mul(glint).mul(DUST.light);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, DUST.count);
  mesh.frustumCulled = false; mesh.renderOrder = 10; mesh.name = 'kit: projector dust';
  props.add(mesh);
  return {
    draw(perMetre: number, groundZ: number, at: { x: number; y: number }, dist: number): void {
      const on = (PROJECTOR.on.value as number) > 0.5 || (ZONES.u.on.value as number) > 0.5;
      mesh.visible = on;
      if (!on) return;
      const half = Math.max(200, dist * DUST.reach);
      box.value.set(at.x - half, at.y - half, at.x + half, at.y + half); base.value = groundZ;
      // (A px's metres for each metre away.)
      size.value = DUST.px * perMetre;
    },
    dispose(): void { props.remove(mesh); },
  };
}
