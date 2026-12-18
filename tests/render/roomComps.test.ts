/**
 * The operations room's composition variants (src/ui/room/roomComps.ts, `?room=ops&comp=a|b|c`; the owner, 2026-12-18:
 * the camera down to the commander at the table, the map facing it, the two screens flanking the far end, a camera for
 * each state of the front end): which state each menu sheet frames, and each variant's room and shots.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { compPlan, stateOf, type CompId } from '../../src/ui/room/roomComps';

// A map 2.79 x 2.07 m (the map table's well) with its middle at the origin, its level 0.9 m over the floor at 0.
const m = { x: 0, z: 0, hx: 1.394, hz: 1.037, y: 0.9, floor: 0 };

describe('the camera\'s state for the menu\'s sheet', () => {
  it('frames the right screen for UNITS and UPGRADES, the left for the menu\'s other sheets, the table otherwise', () => {
    expect(stateOf('units')).toBe('units'); expect(stateOf('upgrades')).toBe('units');
    for (const s of ['options', 'graphics', 'controls', 'chapters', 'reset']) expect(stateOf(s)).toBe('menu');
    expect(stateOf(null)).toBe('mission'); expect(stateOf('top')).toBe('mission');
  });
});

describe.each(['a', 'b', 'c'] as CompId[])('variant %s', id => {
  const plan = compPlan(id, m);
  const fabric = (name: string) => plan.spots.find(s => s.keep === `ops room ${name} screen fabric`)!;

  it('stands the MISSION camera on the map\'s south side, on its middle line, looking down at it (names upright)', () => {
    const s = plan.shots.mission;
    expect(s.pos.z).toBeGreaterThan(m.hz); expect(s.pos.x).toBeCloseTo(0); expect(s.look.x).toBeCloseTo(0);
    expect(s.look.z).toBeLessThan(s.pos.z); expect(s.look.y).toBeLessThan(s.pos.y);
  });
  it('hangs the left screen left of the table and the right one right of it, both beyond its far edge, facing it', () => {
    const l = fabric('left'), r = fabric('middle');
    expect(l.at.x).toBeLessThan(0); expect(r.at.x).toBeGreaterThan(0);
    for (const s of [l, r]) {
      expect(s.at.z).toBeLessThan(-m.hz);
      // (Its front turned toward the table: south, and inward.)
      const front = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw)), toTable = new THREE.Vector3(-s.at.x, 0, -s.at.z).normalize();
      expect(front.dot(toTable)).toBeGreaterThan(0.6);
    }
  });
  it('turns UNITS toward the right screen and MENU toward the left one, from the table\'s near side', () => {
    expect(plan.shots.units.look.x).toBeGreaterThan(plan.shots.units.pos.x);
    expect(plan.shots.menu.look.x).toBeLessThan(plan.shots.menu.pos.x);
    for (const s of [plan.shots.units, plan.shots.menu]) expect(s.pos.z).toBeGreaterThan(m.hz);
  });
  it('closes the room round the table: every wall run turns its face inward, toward the map', () => {
    for (const w of plan.layout.walls) {
      const dx = w.b.x - w.a.x, dz = w.b.z - w.a.z, mid = { x: (w.a.x + w.b.x) / 2, z: (w.a.z + w.b.z) / 2 };
      expect(-dz * (0 - mid.x) + dx * (0 - mid.z)).toBeGreaterThan(0);
    }
  });
  it('builds the comms corner: a rack, a radio set, a corkboard, briefing files and cables', () => {
    for (const name of ['comms rack', 'radio set', 'corkboard', 'briefing file', 'comms cable']) expect(plan.boxes.some(b => b.name === name)).toBe(true);
  });
});
