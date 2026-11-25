/**
 * The stand-in's aircraft (until the engine track's models): each a flat arrowhead at its true height on its heading,
 * larger than life so it reads from far off (balance before realism), with a thin line straight down to its spot on
 * the ground, so low and high read at a glance. Blue-grey unhurt, darkening as it loses hit points.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** An aircraft as the picture is handed it: where (m; z its true height above sea level), its heading (rad, clockwise
 * from north), the ground under it (m), its hit points left as a share. */
export interface AircraftPose { id: string; x: number; y: number; z: number; ground: number; heading: number; health: number }

/** The most aircraft drawn at once. */
const MAX = 16;
/** The arrowhead's length and span, m (faked larger than life). */
const LENGTH = 70, SPAN = 60;

/** The aircraft layer: added to a scene, updated each frame. */
export function aircraftLayer(scene: THREE.Scene) {
  // An arrowhead pointing to −z (north at heading 0), flat in the horizontal plane, both faces drawn.
  const shape = new THREE.Shape([new THREE.Vector2(0, -LENGTH / 2), new THREE.Vector2(SPAN / 2, LENGTH / 2), new THREE.Vector2(0, LENGTH / 4), new THREE.Vector2(-SPAN / 2, LENGTH / 2)]);
  const geo = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
  const planes = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), MAX);
  planes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  // The drop line: a thin upright box from the ground to the aircraft, scaled to the height each frame.
  const drops = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xdfe9f5, transparent: true, opacity: 0.45 }), MAX);
  planes.frustumCulled = false; drops.frustumCulled = false;
  scene.add(planes, drops);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const unhurt = new THREE.Color(0xc9d6e6), hurt = new THREE.Color(0x3a3a40), c = new THREE.Color();
  return {
    /** Draws `aircraft`; `perPx(p)` is the metres a pixel covers there (the drop line keeps a pixel or two). */
    update(aircraft: readonly AircraftPose[], perPx: (x: number, y: number, z: number) => number) {
      const n = Math.min(MAX, aircraft.length);
      for (let k = 0; k < n; k++) {
        const a = aircraft[k]!;
        q.setFromEuler(e.set(0, -a.heading, 0));
        m.compose(p.set(a.x, a.z, -a.y), q, sc.set(1, 1, 1));
        planes.setMatrixAt(k, m);
        planes.setColorAt(k, c.copy(hurt).lerp(unhurt, Math.max(0, a.health)));
        const w = 1.5 * perPx(a.x, a.y, a.ground);
        m.compose(p.set(a.x, a.ground, -a.y), q.identity(), sc.set(w, Math.max(1, a.z - a.ground), w));
        drops.setMatrixAt(k, m);
      }
      planes.count = n; drops.count = n;
      planes.instanceMatrix.needsUpdate = true; drops.instanceMatrix.needsUpdate = true;
      if (planes.instanceColor) planes.instanceColor.needsUpdate = true;
    },
    dispose() { for (const o of [planes, drops]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } },
  };
}
