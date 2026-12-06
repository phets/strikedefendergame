/**
 * The sand table's plates (a video game's chapter screen): the status plate's painting (the place and its year, the
 * funds' glass, the chapter's stars and its gate), the mission plate's (the mission picked, its three stars said), and
 * a plate standing on the table built round its painted face.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { ChapterModel, MissionTile } from '../../game/outerModel';
import { box, face, TYPEFACE, hasGlyph, INK, type Pen } from './tableArt';

/** The status plate: the place and its year, the funds' glass, the chapter's stars with its gate. `funds` the figure
 * the glass shows now (it counts toward the model's). */
export function drawStatus(p: Pen, m: ChapterModel, place: string, funds: number): void {
  p.ground('#4c5136', 0.1, 9);
  p.text(place, 52, 112, 150, INK.light, TYPEFACE.name, 'left', { most: 600 });
  if (m.year) p.text(`${m.year}`, p.w - 52, 118, 96, INK.light, TYPEFACE.num, 'right');
  p.line(40, 214, p.w - 40, 214, 'rgba(0,0,0,.4)', 4);
  p.rect(52, 250, p.w - 104, 220, '#07100c', 18);
  p.g.strokeStyle = '#1e2118'; p.g.lineWidth = 10; p.g.strokeRect(52, 250, p.w - 104, 220);
  p.glyph('currency', 150, 360, 130, INK.phos, 14);
  p.text(`${funds}`, p.w - 90, 366, 190, INK.phos, TYPEFACE.num, 'right', { glow: 16 });
  p.line(40, 510, p.w - 40, 510, 'rgba(0,0,0,.4)', 4);
  // Every star the chapter has to give, in rows of six; after the gate's count a red bar and a padlock (none once the
  // next chapter is open).
  const per = 6, gateShown = m.gate < m.slots && !m.next?.isOpen, at = (k: number) => [96 + (k % per) * 100, 610 + Math.floor(k / per) * 120] as const;
  for (let k = 0; k < m.slots; k++) { const [x, y] = at(k); p.star(x, y, 42, k < m.stars, INK.gold, 'rgba(235,230,208,.55)'); }
  if (gateShown) { const [x, y] = at(m.gate); p.line(x - 50, y - 52, x - 50, y + 52, INK.red, 10); p.glyph('lock', x - 50, y - 82, 46, INK.red); }
  p.text(`${m.stars}/${m.next ? m.next.need : m.slots}`, p.w - 48, 668, 112, INK.light, TYPEFACE.num, 'right', { most: 300 });
}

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
