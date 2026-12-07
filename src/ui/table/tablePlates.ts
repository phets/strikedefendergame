/**
 * The sand table's plates (a video game's chapter screen): the mission plate's painting (the mission picked, its three
 * stars said), and a plate standing on the table built round its painted face.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { MissionTile } from '../../game/outerModel';
import { box, face, TYPEFACE, hasGlyph, INK, type Pen } from './tableArt';

/** The mission plate: the mission's number, name and stars on paper, its three stars said below (lamp lit once got). */
export function drawMission(p: Pen, t: MissionTile | undefined): void {
  p.ground('#4c5136', 0.1, 5);
  if (!t) return;
  p.rect(40, 36, p.w - 80, 190, '#d9d0b4', 10);
  p.text(`${t.n}`, 62, 132, 150, INK.dark, TYPEFACE.num);
  p.text(t.name === `${t.n}` ? '' : t.name.toUpperCase(), 170, 92, 76, INK.dark, TYPEFACE.name, 'left', { most: p.w - 230 });
  t.stars.forEach((s, k) => p.star(196 + k * 80, 172, 28, s, '#b8860b', INK.dark));
  p.line(40, 262, p.w - 40, 262, 'rgba(0,0,0,.4)', 4);
  t.starViews.slice(0, 3).forEach((v, k) => {
    const y = 290 + 170 * (k + 0.5), picto = hasGlyph(v.picto) ? v.picto : hasGlyph(`cond-${v.picto}`) ? `cond-${v.picto}` : 'cond-position';
    p.lamp(94, y, 29, v.state === 'failed' ? INK.red : INK.phos, v.state !== 'open');
    p.glyph(picto, 206, y, 120, INK.light);
    p.text(v.label, 290, y + 4, 78, INK.light, TYPEFACE.name, 'left', { most: 330 });
    p.text(v.target, p.w - 56, y + 4, 74, INK.light, TYPEFACE.num, 'right', { most: 300 });
  });
}

/** A plate standing on the table: olive metal with thickness, leaning back on a prop, its painted face (and what
 * shines on it). */
export function standingPlate(w: number, h: number, lit: THREE.Texture, glow?: THREE.Texture): THREE.Group {
  const g = new THREE.Group(), body = box(w, h, 0.028, 0x4c5136, { rough: 0.7, metal: 0.25, r: 0.008 });
  const front = face(w * 0.96, h * 0.96, lit), prop = box(0.03, h * 0.8, 0.03, 0x2a2c22);
  body.position.y = front.position.y = h / 2;
  front.position.z = 0.0145;
  prop.position.set(0, h * 0.38, -0.11); prop.rotation.x = 0.45;
  g.add(body, front, prop);
  if (glow) { const shine = face(w * 0.96, h * 0.96, glow, 1.1); shine.position.set(0, h / 2, 0.0155); g.add(shine); }
  return g;
}
