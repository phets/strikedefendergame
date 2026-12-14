/**
 * The dust in the wall projector's beam (in the strike video game; the owner, 2026-12-13: "Yes, build it"; the art
 * director's mock-up art-direction/projector-dust/): a handful of motes hanging in the cone of light between the
 * projector's lens (in front of the screen and below, out of frame) and the light's pool on the screen, lit only inside
 * it. They barely show against the lit screen and only faintly against the dark room. **Still** (the owner,
 * 2026-12-14: the wall's view "breathing", "I don't want that"): they drifted and twinkled on a 3-6 s sine, the only
 * thing that moved while a slide lay on the screen; each now holds its place and its light.
 *
 * Cost: one draw of MOTES camera-facing quads (added light, no depth), their places set on the CPU each frame the
 * screen is out (a few dozen numbers); none while it is away.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, length, smoothstep, uv, vec3 } from 'three/tsl';
import { seeded } from '../table/slideArt';

/** How many motes, and each one's least and most size (px on a 1000 px high view: the mock-up's), its light (added
 * before the picture's tone map, which flattens it: faint once shown), and how much of it shows where the lit screen is
 * behind it. */
const MOTE = { n: 26, px: [1.2, 2.4], light: [0.1, 0.2], onScreen: 0.15 } as const;

/** Where the lens stands in the rig's frame: how far from the screen toward the camera (a share of the camera's
 * distance), and how far below the view's foot at that depth (a share of the view's half height there): well below,
 * so the beam's lower part crosses the dark room under the screen, as in the mock-up. */
const LENS = { toward: 0.6, below: 0.9 } as const;

/** Where along the beam the motes hang (0 the lens, 1 the screen). */
const ALONG = { from: 0.3, to: 0.93 } as const;

/** How bright a mote is against its `light` (the mean of the twinkle it had, so the dust reads as before, held). */
const HELD = 0.8;

/** One mote: its place along the beam (`a`) and across it (`b`, `c`: -1 to 1 of the pool's half sizes), its size and
 * light. */
interface Mote { a: number; b: number; c: number; px: number; light: number }

/** The beam's motes for a screen whose light's pool is `hx` by `hy` m about its middle (half sizes), the wall's foot
 * `floorY` m under that middle (below it the table and the shelf: no mote is seen over them): their mesh (added to the
 * screen's rig), placed each frame by `place`. */
export function createBeamMotes(pool: { hx: number; hy: number; floorY: number }) {
  const rnd = seeded(1985), lerp = (r: readonly [number, number] | readonly number[], t: number) => r[0]! + (r[1]! - r[0]!) * t;
  // (The seeded draws as when they drifted, the three drifts' and the two turn's skipped: the same places and lights.)
  const skip = (n: number) => { for (let k = 0; k < n; k++) rnd(); };
  const list: Mote[] = Array.from({ length: MOTE.n }, () => {
    const a = lerp([ALONG.from, ALONG.to], rnd()), b = rnd() * 2 - 1, c = rnd() * 2 - 1;
    skip(3);
    const q = { a, b, c, px: lerp(MOTE.px, rnd()), light: lerp(MOTE.light, rnd()) };
    skip(2);
    return q;
  });
  // A soft round speck: out of focus, brightest in its middle. Light added, the alpha left as it is: the battle's
  // overlay pass is laid over the world by its alpha (src/render/look/postChain.ts), and additive blending's alpha
  // over 1 took the world out from under each quad (a dark square).
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const spot = float(1).sub(smoothstep(0, 0.5, length(uv().sub(0.5)))).pow(1.6);
  mat.colorNode = vec3(1, 0.97, 0.92).mul(spot);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, MOTE.n);
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4(), col = new THREE.Color(), cam = new THREE.Vector3(), lens = new THREE.Vector3(), at = new THREE.Vector3(), onPool = new THREE.Vector3();
  for (let k = 0; k < MOTE.n; k++) mesh.setColorAt(k, col.setRGB(0, 0, 0));
  return {
    mesh,
    /** The motes placed for the camera `camera` looking at the rig `rig` (its frame: the screen's middle at its origin,
     * facing +z), on a view `viewPx` high. */
    place(rig: THREE.Object3D, camera: THREE.PerspectiveCamera, viewPx: number): void {
      // (The camera in the rig's frame; the lens between it and the screen, just under the view's foot there.)
      rig.worldToLocal(camera.getWorldPosition(cam));
      const tanHalf = Math.tan((camera.fov * Math.PI) / 360), lz = cam.z * LENS.toward, viewAt = (cam.z - lz) * tanHalf;
      lens.set(cam.x * 0.2, cam.y - viewAt * (1 + LENS.below), lz);
      for (let k = 0; k < MOTE.n; k++) {
        const q = list[k]!;
        // (Its place in the cone: from the lens toward the point it is over on the pool.)
        at.set(q.b * pool.hx, q.c * pool.hy, 0).sub(lens).multiplyScalar(q.a).add(lens);
        // (Its size: px over the view's height at its depth; lit only well inside the cone, fading at its sides and ends.)
        const depth = Math.max(1e-3, cam.z - at.z), perPx = (2 * depth * tanHalf) / Math.max(1, viewPx), size = q.px * 4 * (viewPx / 1000) * perPx;
        const side = 1 - smoothstep01(0.75, 1, Math.max(Math.abs(q.b), Math.abs(q.c))), ends = smoothstep01(ALONG.from, ALONG.from + 0.08, q.a) * (1 - smoothstep01(ALONG.to - 0.08, ALONG.to, q.a));
        // (Where it lies over the lit screen as the camera sees it, it barely shows.)
        onPool.copy(at).sub(cam).multiplyScalar(cam.z / depth).add(cam);
        const overPool = (Math.abs(onPool.x) < pool.hx && Math.abs(onPool.y) < pool.hy ? MOTE.onScreen : 1) * smoothstep01(pool.floorY, pool.floorY + 0.08, onPool.y);
        m.makeScale(size, size, 1).setPosition(at);
        mesh.setMatrixAt(k, m);
        mesh.setColorAt(k, col.setScalar(q.light * HELD * side * ends * overPool));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose(): void { mesh.geometry.dispose(); mat.dispose(); mesh.dispose(); },
  };
}

/** `x` eased from 0 at `a` to 1 at `b`. */
function smoothstep01(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
