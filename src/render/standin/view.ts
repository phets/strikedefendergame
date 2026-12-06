/**
 * The stand-in picture (src/render/standin): the ground, the roads, the units and the aircraft drawn plainly, behind
 * the same `View` the look's picture gives. Split from src/render/view.ts (the code review's R15).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { Area } from '../../area/area';
import type { CameraState } from '../snapshot';
import type { View } from '../view';
import { groundMesh } from './ground';
import { roadsMesh } from './roads';
import { createUnitsLayer } from './units';
import { createAircraftLayer } from './aircraft';

/** The camera placed where the state says, kept above the ground. */
function placeCamera(camera: THREE.PerspectiveCamera, v: CameraState, area: Area): void {
  const z = area.heightAt(v.at.x, v.at.y), h = Math.cos(v.el) * v.dist;
  const x = v.at.x - Math.sin(v.az) * h, y = v.at.y - Math.cos(v.az) * h, up = z + Math.sin(v.el) * v.dist;
  camera.position.set(x, Math.max(up, area.heightAt(x, y) + 20), -y);
  camera.lookAt(v.at.x, z, -v.at.y);
}

/** The picture over `area`, drawing into `canvas`. */
export async function createView(area: Area, canvas: HTMLCanvasElement, hints: { renderer?: THREE.WebGPURenderer; overlayParts?: readonly THREE.Object3D[] } = {}): Promise<View> {
  // (The page's renderer when it hands one, src/game/gpu.ts: kept when the view is freed.)
  const isOwn = !hints.renderer;
  const renderer = hints.renderer ?? new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: false });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight, false);
  renderer.toneMapping = THREE.NoToneMapping;
  if (isOwn) await renderer.init();
  // WebGPU only (the owner's choice of 2026-11-25): three would fall back to WebGL2; the game does not.
  if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) throw new Error('WebGPU is required');
  const backend = 'webgpu';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb9cfe0);
  scene.fog = new THREE.Fog(0xb9cfe0, 15000, 45000);
  scene.add(new THREE.HemisphereLight(0xdde8f0, 0x4a5a3a, 1.2));
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
  sun.position.set(-0.5, 0.8, 0.4);
  const ground = groundMesh(area);
  scene.add(sun, ground, roadsMesh(area));
  const units = createUnitsLayer(scene), planes = createAircraftLayer(scene);
  const camera = new THREE.PerspectiveCamera(35, 1, 10, 80000);
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), v = new THREE.Vector3(), w = new THREE.Vector3();
  /** The metres one pixel covers at a point of the rules' frame. */
  const metresPerPx = (x: number, y: number, z: number) => (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.distanceTo(w.set(x, z, -y))) / Math.max(1, canvas.clientHeight);

  const overlay = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(70, innerWidth / Math.max(1, innerHeight), 0.05, 50) };
  for (const o of hints.overlayParts ?? []) overlay.scene.add(o);
  // What the page stands in the world (the next wave's sign), as the look's view has it.
  const props = new THREE.Group(); scene.add(props);
  const view: View = {
    backend, overlay, props,
    draw(s) {
      placeCamera(camera, s.camera, area);
      camera.updateMatrixWorld();
      units.update(s.units, s.bursts, s.marks, s.clock.time, metresPerPx);
      planes.update(s.aircraft, metresPerPx);
      renderer.render(scene, camera);
      // The overlay over it (the stopwatch): the picture kept, the depth cleared.
      if (overlay.scene.children.length) { renderer.autoClearColor = false; renderer.render(overlay.scene, overlay.camera); renderer.autoClearColor = true; }
    },
    resize(w, h) {
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      overlay.camera.aspect = camera.aspect; overlay.camera.updateProjectionMatrix();
    },
    groundAt(px, py) {
      const r = canvas.getBoundingClientRect();
      ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObject(ground)[0];
      return hit ? { x: hit.point.x, y: -hit.point.z, z: hit.point.y } : null;
    },
    project(p) {
      const r = canvas.getBoundingClientRect();
      v.set(p.x, p.z, -p.y).project(camera);
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, isVisible: v.z < 1 && v.z > -1 };
    },
    metresPerPx: p => metresPerPx(p.x, p.y, p.z),
    dispose() {
      units.dispose();
      planes.dispose();
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      if (isOwn) renderer.dispose();
    },
  };
  view.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
  return view;
}
