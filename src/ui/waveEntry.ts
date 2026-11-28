/**
 * The next wave announced where it enters the map (the lead, 2026-11-26: "a marker in the scene at the entry with the
 * countdown and the mix as vehicle silhouettes, sized to stay readable from far, and an edge-of-screen pointer when the
 * entry is off screen"), with no words (docs/HOUSE-RULES.md 0b):
 *
 * - **at the entry**: a warning board standing beside the road, in the scene's perspective, leaning back with its face
 *   to the camera, its shadow on the ground: the wave's vehicles as dark silhouettes (src/render/cards/portraits.ts,
 *   drawn side-on) with each type's count, over its countdown stamped on a paper strip; its red rim beats faster as
 *   the wave nears and glows in its last seconds;
 * - **on the road**: red chevrons painted along it from the entry inward, flowing in the way the column will come;
 * - **off the screen**: a small plate held inside the screen's edge toward the entry, an arrow pointing to it, the
 *   countdown and the mix.
 *
 * Its size on the screen is held (like the spots' boards, src/ui/spots.ts) so it reads from any distance. Drawing only:
 * the rules decide the wave (src/rules/battle.ts).
 *
 * @module
 */
import { edgePoint, keptOut, pushOut } from './edgeChip';
import type { XY } from '../rules/pattern';
import { portraitOf } from '../render/cards/portraits';
import { bezel, CONSOLE, consoleDefs, isConsole, scanLines, segments } from './consoleBoard';
import { marksNow } from './marks';

/** What drawing the marker needs of the page: the camera's heading (rad, clockwise from north) among it. */
export interface WaveEntryContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  az(): number;
  view(): { w: number; h: number };
}

/** The next wave: where it enters (and the way its road runs in, a unit vector), its seconds to come, its vehicles'
 * types, and which of them are air defence and of what kind (src/balance.json types[].aa). */
export interface WaveEntryView { at: XY; along: XY; inS: number; mix: readonly string[]; aa?: Readonly<Record<string, 'gun' | 'missile'>> }

/** One type in the wave: its id, how many, its air defence's kind (null: armour). */
interface Count { type: string; n: number; kind: 'gun' | 'missile' | null }

/** The board: its width on the screen at 1080 px high, px, its lean back from the upright, rad, its distance beside the
 * road over its width and in metres, how far back from the entry over its width; the chevrons' width on the screen,
 * px, their spacing over their width, how many, and how fast they flow, a spacing a second; the seconds under which
 * the rim glows; the edge plate's margin when the board is held on the screen, px; how far clear of the stopwatch the
 * board is pushed, px. */
const MARK = { px: 190, lean: 0.5, beside: 0.2, clearM: 35, behind: 0.6, chevronPx: 60, spacing: 1.6, chevrons: 4, flow: 0.8, urgentS: 10, margin: 70, watchGap: 12 } as const;
/** The board's drawing in its own frame, units: its width and height, the silhouettes' band's height. */
const BOARD = { w: 512, h: 340, band: 220 } as const;
/** The enemy's red, its dark, and the paper's colour. */
const RED = '#d03a2a', DARK = '#2a0c08', PAPER = '#e8dcb8';

/** The next wave's marker as SVG for this frame, `now` the page's clock (s, for the beat and the flow). */
export function waveEntrySvg(c: WaveEntryContext, wave: WaveEntryView | null, now: number): string {
  if (!wave) return '';
  const z = c.heightAt(wave.at.x, wave.at.y), at = c.project({ x: wave.at.x, y: wave.at.y, z });
  const { w: vw, h: vh } = c.view(), m = MARK.margin;
  const isOn = at.isVisible && at.x >= m && at.x <= vw - m && at.y >= m && at.y <= vh - m;
  const counts: Count[] = [...wave.mix.reduce((n, t) => n.set(t, (n.get(t) ?? 0) + 1), new Map<string, number>())].map(([type, n]) => ({ type, n, kind: wave.aa?.[type] ?? null }));
  // The beat: once every 2 s far off, four times a second at the end; a glow in the last seconds.
  const inS = Math.max(0, wave.inS), rate = 0.5 + 3.5 * Math.max(0, 1 - inS / 40), beat = 0.5 + 0.5 * Math.sin(now * rate * 2 * Math.PI);
  const isUrgent = inS < MARK.urgentS;
  const defs = `<defs><filter id="wave-sil"><feFlood flood-color="${DARK}"/><feComposite in2="SourceAlpha" operator="in"/></filter><filter id="wave-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter><filter id="wave-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="14"/></filter>${(['gun', 'missile', 'armour'] as const).map(k => `<filter id="wave-${k}"><feFlood flood-color="${tones()[k]}"/><feComposite in2="SourceAlpha" operator="in"/></filter>`).join('')}</defs>`;
  return defs + (isConsole() ? consoleDefs() : '') + (isOn ? chevronsSvg(c, wave, at, now) + boardSvg(c, wave, at, counts, inS, beat, isUrgent) : edgeSvg(c, at, counts, inS, beat));
}

/** The metres a pixel covers at `p` (projected `q`), across the view. */
function metresPerPx(c: WaveEntryContext, p: XY, z: number, q: { x: number; y: number }): number {
  const az = c.az(), t = c.project({ x: p.x + Math.cos(az) * 10, y: p.y - Math.sin(az) * 10, z });
  return 10 / Math.max(1, Math.hypot(t.x - q.x, t.y - q.y));
}

/** The chevrons on the road from the entry inward, flowing in. */
function chevronsSvg(c: WaveEntryContext, wave: WaveEntryView, at: { x: number; y: number }, now: number): string {
  const z = c.heightAt(wave.at.x, wave.at.y), mpp = metresPerPx(c, wave.at, z, at);
  const w = MARK.chevronPx * (c.view().h / 1080) * mpp, gap = w * MARK.spacing, d = wave.along, side = { x: d.y, y: -d.x };
  const flow = (now * MARK.flow) % 1, watch = keptOut();
  let svg = '';
  for (let k = 0; k < MARK.chevrons; k++) {
    const s = (k + flow) * gap, fade = Math.sin(Math.PI * Math.min(1, (k + flow) / MARK.chevrons));
    // A chevron: its tip ahead along the road, its arms back to either side, its notch between them.
    const pt = (a: number, b: number) => { const x = wave.at.x + d.x * (s + a) + side.x * b, y = wave.at.y + d.y * (s + a) + side.y * b; const q = c.project({ x, y, z: c.heightAt(x, y) + 0.5 }); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; };
    // (None drawn under the stopwatch: the road's chevrons are the page's until they move into the world.)
    const mid = c.project({ x: wave.at.x + d.x * s, y: wave.at.y + d.y * s, z: c.heightAt(wave.at.x + d.x * s, wave.at.y + d.y * s) });
    if (watch && mid.x > watch.left && mid.x < watch.right && mid.y > watch.top && mid.y < watch.bottom) continue;
    svg += `<polygon points="${pt(w * 0.5, 0)} ${pt(-w * 0.1, w * 0.5)} ${pt(-w * 0.35, w * 0.5)} ${pt(w * 0.15, 0)} ${pt(-w * 0.35, -w * 0.5)} ${pt(-w * 0.1, -w * 0.5)}" fill="${RED}" fill-opacity="${(0.95 * fade).toFixed(2)}" stroke="${DARK}" stroke-opacity="${(0.7 * fade).toFixed(2)}" stroke-width="1.5"/>`;
  }
  return svg;
}

/** The warning board beside the road at the entry. */
function boardSvg(c: WaveEntryContext, wave: WaveEntryView, at: { x: number; y: number }, counts: readonly Count[], inS: number, beat: number, isUrgent: boolean): string {
  const z = c.heightAt(wave.at.x, wave.at.y), mpp = metresPerPx(c, wave.at, z, at);
  const az = c.az(), right = { x: Math.cos(az), y: -Math.sin(az) }, away = { x: Math.sin(az), y: Math.cos(az) };
  const w = MARK.px * (c.view().h / 1080) * mpp, h = (w * BOARD.h) / BOARD.w;
  // Beside the road, off the lane the first call is drawn on (a newcomer found it standing over the road mid-screen):
  // to the side of the road's way in that is the screen's right, MARK.clearM m and a share of its width clear of it,
  // and back toward the map's edge by MARK.behind of its width, so the road ahead of the entry stays open.
  const across = { x: wave.along.y, y: -wave.along.x }, sign = across.x * right.x + across.y * right.y >= 0 ? 1 : -1;
  const off = w * (0.5 + MARK.beside) + MARK.clearM, back0 = w * MARK.behind;
  const mx = wave.at.x + across.x * sign * off - wave.along.x * back0, my = wave.at.y + across.y * sign * off - wave.along.y * back0;
  const bl = { x: mx - (right.x * w) / 2, y: my - (right.y * w) / 2 }, br = { x: mx + (right.x * w) / 2, y: my + (right.y * w) / 2 };
  const back = Math.sin(MARK.lean) * h, tall = Math.cos(MARK.lean) * h;
  const g = (p: XY, dz: number, dt: number) => c.project({ x: p.x + away.x * dt, y: p.y + away.y * dt, z: c.heightAt(p.x, p.y) + dz });
  const pbl = g(bl, 0, 0), pbr = g(br, 0, 0), ptl = g(bl, tall, back), s1 = g(br, 0, back + h * 0.5), s0 = g(bl, 0, back + h * 0.5);
  if (!pbl.isVisible || !pbr.isVisible || !ptl.isVisible) return '';
  // Never under the stopwatch (the lead, 2026-11-28: the board drew over its dial; the world's marks go under it, this
  // board stays the page's until it moves into the world): its box on the screen, its shadow with it, pushed out of the
  // watch's the shorter way, MARK.watchGap px clear (src/ui/edgeChip.ts pushOut).
  const ptr = { x: pbr.x + ptl.x - pbl.x, y: pbr.y + ptl.y - pbl.y }, xs = [pbl.x, pbr.x, ptl.x, ptr.x], ys = [pbl.y, pbr.y, ptl.y, ptr.y];
  const { w: vw, h: vh } = c.view(), { dx, dy } = pushOut({ left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }, MARK.watchGap, vw, vh);
  const matrix = [(pbr.x - pbl.x) / BOARD.w, (pbr.y - pbl.y) / BOARD.w, (pbl.x - ptl.x) / BOARD.h, (pbl.y - ptl.y) / BOARD.h, ptl.x + dx, ptl.y + dy].map(v => v.toFixed(4)).join(' ');
  const shadow = `<polygon points="${[pbl, pbr, s1, s0].map(p => `${(p.x + dx).toFixed(1)},${(p.y + dy).toFixed(1)}`).join(' ')}" fill="rgba(8,10,6,0.36)" filter="url(#wave-soft)"/>`;
  return shadow + `<g class="pane wave-entry" transform="matrix(${matrix})">${plateSvg(BOARD.w, BOARD.h, BOARD.band, counts, inS, beat, isUrgent)}</g>`;
}

/** The plate's drawing, `w` × `h` units, its silhouettes' band `band` high over its countdown strip. */
function plateSvg(w: number, h: number, band: number, counts: readonly Count[], inS: number, beat: number, isUrgent: boolean): string {
  if (isConsole()) return consolePlateSvg(w, h, band, counts, inS, beat, isUrgent);
  const rim = isUrgent ? 10 + 6 * beat : 6 + 4 * beat, sil = mixSvg(16, 16, w - 32, band - 16, counts, 'bold {px}px monospace');
  const s = Math.ceil(inS), clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  return (isUrgent ? `<rect x="-20" y="-20" width="${w + 40}" height="${h + 40}" rx="30" fill="${RED}" opacity="${(0.25 + 0.45 * beat).toFixed(2)}" filter="url(#wave-glow)"/>` : '')
    // Its thickness, its plate (a warning plate's dull red over dark), its silhouettes' field.
    + `<rect x="10" y="14" width="${w}" height="${h}" rx="14" fill="#140806"/>`
    + `<rect width="${w}" height="${h}" rx="14" fill="#5a1d15" stroke="${RED}" stroke-width="${rim.toFixed(1)}"/>`
    + `<rect x="16" y="16" width="${w - 32}" height="${band - 16}" rx="6" fill="#1c0d0a"/>${sil}`
    // The countdown stamped on a paper strip.
    + `<rect x="16" y="${band + 8}" width="${w - 32}" height="${h - band - 24}" rx="6" fill="${PAPER}"/>`
    + `<text x="${w / 2}" y="${band + (h - band) / 2 + 24}" text-anchor="middle" fill="${isUrgent ? '#a01a10' : '#1d1f16'}" style="font:bold 72px monospace">${clock}</text>`;
}

/** The plate at the screen's edge toward an entry off the screen, its arrow pointing to it. */
function edgeSvg(c: WaveEntryContext, at: { x: number; y: number; isVisible: boolean }, counts: readonly Count[], inS: number, beat: number): string {
  const { w: vw, h: vh } = c.view();
  // Held in by its own size and its arrow's, so the arrow stays on the screen.
  const scale = (0.24 * vh) / 1080, pw = 512 * scale, ph = 340 * scale, r = Math.hypot(pw, ph) / 2 + 6, m = r + 26;
  let dx = at.x - vw / 2, dy = at.y - vh / 2;
  if (!at.isVisible) { dx = -dx; dy = -dy; }
  const { x, y } = edgePoint(dx, dy, vw, vh, m), a = Math.atan2(dy, dx);
  // The arrow out of the plate toward the entry, beating.
  const tip = r + 14 + 6 * beat, arrow = [[tip, 0], [r - 4, 14], [r - 4, -14]].map(([u, v]) => `${(x + Math.cos(a) * u! - Math.sin(a) * v!).toFixed(1)},${(y + Math.sin(a) * u! + Math.cos(a) * v!).toFixed(1)}`).join(' ');
  return `<g class="pane wave-entry"><polygon points="${arrow}" fill="${RED}"/>`
    + `<g transform="translate(${(x - pw / 2).toFixed(1)},${(y - ph / 2).toFixed(1)}) scale(${scale.toFixed(4)})">${plateSvg(512, 340, 220, counts, inS, beat, inS < MARK.urgentS)}</g></g>`;
}

/** The plate as a console module (the `console` style, src/ui/consoleBoard.ts): a dark bezel, the wave's vehicles red
 * phosphor silhouettes with their counts on dark glass, the countdown amber in a seven-segment window, red in its last
 * seconds, the bezel's rim beating red. */
function consolePlateSvg(w: number, h: number, band: number, counts: readonly Count[], inS: number, beat: number, isUrgent: boolean): string {
  const inset = 18, sil = mixSvg(inset, inset, w - 2 * inset, band - inset, counts, "{px}px Kit, 'Share Tech Mono', monospace");
  const s = Math.ceil(inS), clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const rim = `rgba(255,68,51,${(0.35 + 0.65 * beat).toFixed(2)})`;
  return bezel(w, h, inset, rim) + sil + scanLines(inset, inset, w - 2 * inset, band - inset)
    + segments(inset + 30, band + 6, w - 2 * inset - 60, h - band - 24, clock, isUrgent ? CONSOLE.red : CONSOLE.amber);
}

/** The colours of the wave's kinds, as the world's marks have them in the style in use (src/ui/marks.ts): the gun's
 * amber, the missile's violet, the armour's red. */
function tones(): Record<'gun' | 'missile' | 'armour', string> {
  const e = marksNow().enemy;
  return { gun: `rgb(${e.gun})`, missile: `rgb(${e.missile})`, armour: `rgb(${e.rgb})` };
}

/** The wave's mix in a `w` × `h` field at (x, y) (the owner's pick, playtest 2026-11-28, Gameplay's board B: only the
 * threat stands out): each air-defence type first and large, in its colour, its reach as a dashed arc over it (a gun's
 * short dashes, a missile's long), its count when more than one; then the armour, one small silhouette (its most
 * numerous type) under its count. With no air defence, the armour has the field. `font` is the face, {px} its size. */
function mixSvg(x: number, y: number, w: number, h: number, counts: readonly Count[], font: string): string {
  const tone = tones(), aa = counts.filter(c => c.kind), armour = counts.filter(c => !c.kind);
  const total = armour.reduce((n, c) => n + c.n, 0), lead = [...armour].sort((a, b) => b.n - a.n)[0];
  const aaW = aa.length ? Math.min(w * 0.5, (w * 0.72) / aa.length) : 0, restX = x + aaW * aa.length, restW = w - aaW * aa.length;
  const sil = (type: string, sx: number, sy: number, sw: number, sh: number, filter: string) => { const url = portraitOf(type); return url ? `<image href="${url}" x="${sx.toFixed(1)}" y="${sy.toFixed(1)}" width="${sw.toFixed(1)}" height="${sh.toFixed(1)}" filter="url(#wave-${filter})" preserveAspectRatio="xMidYMid meet"/>` : ''; };
  const text = (tx: number, ty: number, size: number, fill: string, t: string) => `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" fill="${fill}" style="font:${font.replace('{px}', String(Math.round(size)))}">${t}</text>`;
  let svg = '';
  aa.forEach((c, k) => {
    const cx = x + aaW * (k + 0.5), r = Math.min(aaW * 0.46, h * 0.5), base = y + h * 0.92, colour = tone[c.kind!];
    svg += `<path d="M${(cx - r).toFixed(1)},${base.toFixed(1)} A${r.toFixed(1)},${r.toFixed(1)} 0 0 1 ${(cx + r).toFixed(1)},${base.toFixed(1)}" fill="none" stroke="${colour}" stroke-width="${(h * 0.035).toFixed(1)}" stroke-linecap="round" stroke-dasharray="${c.kind === 'gun' ? `${h * 0.03} ${h * 0.05}` : `${h * 0.1} ${h * 0.05}`}"/>`;
    svg += sil(c.type, cx - r * 0.92, base - h * 0.56, r * 1.84, h * 0.54, c.kind!);
    if (c.n > 1) svg += text(cx + r * 1.02, y + h * 0.24, h * 0.24, colour, `${c.n}`);
  });
  if (lead) {
    const big = !aa.length, cx = restX + restW / 2, sw = Math.min(restW * (big ? 0.62 : 0.8), big ? w * 0.5 : w * 0.3);
    svg += text(big ? cx + sw * 0.62 : cx, big ? y + h * 0.62 : y + h * 0.46, h * (big ? 0.36 : 0.38), tone.armour, `${total}`);
    svg += sil(lead.type, big ? cx - sw * 0.75 : cx - sw / 2, big ? y + h * 0.3 : y + h * 0.55, sw, big ? h * 0.5 : h * 0.36, 'armour');
  }
  return svg;
}
