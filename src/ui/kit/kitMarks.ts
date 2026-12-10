/**
 * The table kit's 3D pieces for one battle (the mock-ups of src/ui/kit/kitLook.ts, in the strike video game): the
 * front's strings and pins or the projector's dust, the call's dividers or rubber band, the post's pennant, made for
 * the look the page asks for and drawn each frame from what the marks draw (battleMarks.ts). Nothing when the page
 * asks for none.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';
import { offset, type Laid } from '../../rules/pattern';
import { ZONES } from '../../render/marks/frontZones';
import { callLook, flagLook, frontLook } from './kitLook';
import { createFrontString } from './frontString';
import { createProjectorDust } from './projectorDust';
import { createCallTool } from './callTools';
import { createPennant } from './pennant';

/** What the kit needs of the view: its props group, the metres a px at a point. */
interface KitView { props?: THREE.Group; metresPerPx(p: { x: number; y: number; z: number }): number }

/** The kit for a battle on `view` over the ground `heightAt`; null when no look asks for a piece. */
export function createKit(view: KitView, heightAt: (x: number, y: number) => number, camera: { at: { x: number; y: number }; dist: number }) {
  const props = view.props;
  if (!props) return null;
  const front = frontLook(), call = callLook(), flag = flagLook();
  const string = front === 'string' ? createFrontString(props, heightAt) : null, dust = front === 'projector' ? createProjectorDust(props) : null;
  const tool = call === 'dividers' || call === 'band' ? createCallTool(call, props, heightAt) : null, pennant = flag === 'pennant' ? createPennant(props, heightAt) : null;
  if (!string && !dust && !tool && !pennant) return null;
  const mppAt = (x: number, y: number) => view.metresPerPx({ x, y, z: heightAt(x, y) });
  return {
    pennant,
    /** The front's pieces this frame (`time` the battle's, s). */
    front(time: number): void {
      if (!string && !dust) return;
      const b = ZONES.u.box.value as THREE.Vector4, x = (b.x + b.z) / 2, y = (b.y + b.w) / 2, now = performance.now() / 1000, mpp = mppAt(x, y);
      string?.draw(time, now, mpp);
      // (The metres a px over the distance, the same everywhere: the camera's target's.)
      dust?.draw(mppAt(camera.at.x, camera.at.y) / Math.max(1, camera.dist), heightAt(x, y));
    },
    /** The call being drawn (`laid` null: none). */
    call(laid: Laid | null): void {
      if (!tool) return;
      const run = laid && laid.length > 1 ? { a: laid.start, b: offset(laid.start, laid.heading, laid.length, 0) } : null;
      tool.draw(run, run ? mppAt((run.a.x + run.b.x) / 2, (run.a.y + run.b.y) / 2) : 1, performance.now() / 1000);
    },
    /** The post's pennant (`at` null: none). */
    flag(at: { x: number; y: number } | null, rgb: string, hold: number): void {
      if (!pennant) return;
      const foot = at ? pennant.footOf(at) : null;
      pennant.draw(at, rgb, hold, foot ? mppAt(foot.x, foot.y) : 1);
    },
  };
}
