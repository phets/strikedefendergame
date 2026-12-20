/**
 * The ops room's layout changed from the command line (in the strike video game; src/ui/room/opsLayout.json, the one
 * place a layout is changed: docs/roles/rendering.md "The ops room live"). A live page (`?room=ops&live=1` on the dev
 * server, tools/roomLive.mjs) shows the change within a second or two.
 *
 *   node tools/roomLayout.mjs show                       the layout
 *   node tools/roomLayout.mjs <path> <value>             set a value: cabinets.0.along 2.9, camera.fov 48
 *   node tools/roomLayout.mjs <path> +<d> | -<d>         move it by d: cabinets.0.along +0.5, walls.east -0.3
 *   node tools/roomLayout.mjs <path> =<value>            set a negative value: desk.x =-0.4
 *
 * Metres and degrees; places from the map's middle (x east, z south); `along` a wall: the north wall's x, the east
 * wall's z. Arrays take an index (troughs.2.x).
 *
 * @module
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FILE = resolve(import.meta.dirname, '../src/ui/room/opsLayout.json');
/** The widest a value is written on one line, characters. */
const LINE = 100;

/** `v` as the file writes it: the top level a key a line, each value on one line where it fits, else its own keys
 * a line (at `pad`). */
export function formatLayout(v, pad = '') {
  const one = JSON.stringify(v, null, 1).replace(/\s*\n\s*/g, ' ').replace(/\[ /g, '[').replace(/ \]/g, ']');
  if (pad && one.length + pad.length <= LINE) return one;
  if (v === null || typeof v !== 'object') return one;
  const inner = `${pad}  `, items = Array.isArray(v) ? v.map(x => inner + formatLayout(x, inner)) : Object.entries(v).map(([k, x]) => `${inner}${JSON.stringify(k)}: ${formatLayout(x, inner)}`);
  return Array.isArray(v) ? `[\n${items.join(',\n')}\n${pad}]` : `{\n${items.join(',\n')}\n${pad}}`;
}

/** `layout` with the value at dotted `path` set to `text` (a number, `+d`/`-d` to move it by d, or JSON). Returns the
 * old and new values. */
export function setLayout(layout, path, text) {
  const keys = path.split('.'), last = keys.pop();
  let at = layout;
  for (const k of keys) {
    if (at?.[k] === undefined) throw new Error(`roomLayout: no "${k}" in ${path}`);
    at = at[k];
  }
  if (!(last in at)) throw new Error(`roomLayout: no "${last}" in ${path}`);
  const was = at[last], isMove = /^[+-]/.test(text) && typeof was === 'number', set = text.replace(/^=/, '');
  const now = isMove ? Math.round((was + Number(text)) * 1e4) / 1e4 : (Number.isFinite(Number(set)) ? Number(set) : JSON.parse(set));
  if (isMove && !Number.isFinite(now)) throw new Error(`roomLayout: "${text}" is not a number`);
  at[last] = now;
  return { was, now };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const [path, value] = process.argv.slice(2), layout = JSON.parse(readFileSync(FILE, 'utf8'));
  if (!path || path === 'show') console.log(formatLayout(layout));
  else {
    if (value === undefined) throw new Error('roomLayout: node tools/roomLayout.mjs <path> <value | +d | -d>');
    const { was, now } = setLayout(layout, path, value);
    writeFileSync(FILE, `${formatLayout(layout)}\n`);
    console.log(`${path}: ${JSON.stringify(was)} -> ${JSON.stringify(now)}`);
  }
}
