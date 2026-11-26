/**
 * The boards standing in the scene (the next wave's at its entry, src/ui/waveEntry.ts; the choices at a spot,
 * src/ui/spots.ts) drawn as small console modules when the `console` style is in use (the lead, 2026-11-26: style C,
 * "1985 command post": phosphor CRT glass in dark console bezels): a dark moulded bezel with its thickness, a dark
 * glass with faint scan lines, the vehicles as phosphor silhouettes (ours green, theirs red), the numbers amber in a
 * seven-segment window with their ghost segments; too dear red. One table of values, CONSOLE; the other styles keep the
 * boards' own drawing. Plain SVG: two colour filters, one line pattern, no blur.
 *
 * @module
 */

/** The console's values: the bezel's light and dark, the glass, the phosphor green and its core, amber, red, the scan
 * lines' strength. */
export const CONSOLE = { bezelHi: '#32353c', bezelLo: '#131417', glass: '#06140c', green: '#35f58a', core: '#c4ffdc', amber: '#ffab2e', red: '#ff4433', scan: 0.16 } as const;

/** Whether the `console` style is in use (src/ui/style.ts: the root's data-style). */
export const isConsole = (): boolean => globalThis.document?.documentElement.dataset.style === 'console';

/** The console boards' shared definitions (once per overlay frame is enough; repeated ids are harmless). */
export function consoleDefs(): string {
  return `<defs><linearGradient id="con-bezel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${CONSOLE.bezelHi}"/><stop offset="1" stop-color="${CONSOLE.bezelLo}"/></linearGradient>`
    + `<pattern id="con-scan" patternUnits="userSpaceOnUse" width="8" height="8"><rect width="8" height="3" fill="#000" fill-opacity="${CONSOLE.scan}"/></pattern>`
    + `<filter id="con-sil-green"><feFlood flood-color="${CONSOLE.green}"/><feComposite in2="SourceAlpha" operator="in"/></filter>`
    + `<filter id="con-sil-red"><feFlood flood-color="${CONSOLE.red}"/><feComposite in2="SourceAlpha" operator="in"/></filter><filter id="con-phos"><feColorMatrix type="matrix" values="0.06 0.12 0.02 0 0  0.4 0.8 0.16 0 0.06  0.14 0.28 0.06 0 0.01  0 0 0 1 0"/></filter></defs>`;
}

/** A bezel `w` × `h` units with its thickness and a glass inset `inset`, its rim lit in `rim` (or none). */
export function bezel(w: number, h: number, inset: number, rim?: string): string {
  return `<rect x="8" y="12" width="${w}" height="${h}" rx="18" fill="#060708"/>`
    + `<rect width="${w}" height="${h}" rx="18" fill="url(#con-bezel)" stroke="${rim ?? '#08090b'}" stroke-width="${rim ? 7 : 5}"/>`
    + `<rect x="${inset}" y="${inset}" width="${w - 2 * inset}" height="${h - 2 * inset}" rx="10" fill="${CONSOLE.glass}" stroke="${CONSOLE.green}" stroke-opacity="0.22" stroke-width="2"/>`;
}

/** The scan lines over a glass `w` × `h` at (x, y). */
export const scanLines = (x: number, y: number, w: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#con-scan)"/>`;

/** A seven-segment window `w` × `h` units at (x, y) showing `text` in `colour`, its ghost segments behind (the kit's
 * digit face, Kit). */
export function segments(x: number, y: number, w: number, h: number, text: string, colour: string): string {
  const f = h * 0.78, mid = x + w / 2, base = y + h * 0.8, ghost = text.replace(/[0-9]/g, '8');
  const style = `font:${f.toFixed(0)}px Kit, 'Share Tech Mono', monospace`;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#0d0904" stroke="#000" stroke-width="3"/>`
    + `<text x="${mid}" y="${base}" text-anchor="middle" fill="${colour}" fill-opacity="0.1" style="${style}">${ghost}</text>`
    + `<text x="${mid}" y="${base}" text-anchor="middle" fill="none" stroke="${colour}" stroke-opacity="0.3" stroke-width="7" style="${style}">${text}</text>`
    + `<text x="${mid}" y="${base}" text-anchor="middle" fill="${colour}" style="${style}">${text}</text>`;
}
