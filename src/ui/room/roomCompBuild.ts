/**
 * A composition variant of the operations room built (in the strike video game; the ops-room main screen,
 * `?room=ops&comp=a|b|c`, roomComps.ts): 3D Models' shell laid out on the variant's walls (roomModules.ts), their props
 * at its spots (roomProps.ts), and its new props as grey boxes and cables (the comms corner, the tokens), each named.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { roomOf } from './roomModules';
import { propsOf } from './roomProps';
import type { CompPlan, MapPlace } from './roomComps';

/** The variant `plan` round the map `m`: the shell `shell` and the props `props` (the files' scenes), the grey boxes,
 * in a group named `name`. */
export function buildComp(plan: CompPlan, m: MapPlace, shell: THREE.Object3D, props: THREE.Object3D, name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const room = roomOf(shell, plan.layout, new THREE.Vector3(m.x, m.y, m.z));
  room.name = 'ops room (models)';
  g.add(room, propsOf(props, plan.spots), greyBoxes(plan));
  return g;
}

/** The variant's grey boxes and cables, one material a tone. */
function greyBoxes(plan: CompPlan): THREE.Group {
  const g = new THREE.Group(), mats = new Map<number, THREE.MeshStandardNodeMaterial>();
  g.name = 'ops room grey boxes';
  const mat = (c: number) => mats.get(c) ?? mats.set(c, new THREE.MeshStandardNodeMaterial({ color: c, roughness: 0.85, metalness: 0 })).get(c)!;
  for (const b of plan.boxes) {
    let mesh: THREE.Mesh;
    if ('path' in b) mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(b.path), 24, b.r, 6), mat(b.tone));
    else {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), mat(b.tone));
      mesh.position.copy(b.at).setY(b.at.y + b.h / 2); mesh.rotation.y = b.yaw;
    }
    mesh.name = b.name; mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}
