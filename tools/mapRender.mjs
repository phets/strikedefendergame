/**
 * A big table rendered straight from above as one large picture, a map to draw on (in the strike video game; the
 * owner's "a render of the whole Geisa map that I can draw on", 2026-12-12): the game's own look world (no units,
 * marks, shelf or post chain: src/dev/look/mapPicture.ts) drawn tile by tile by an orthographic camera, north up, each
 * tile drawn at `ss` times the size and shrunk, then the tiles stitched. The page served by vite, headless on the GPU.
 *
 *   node tools/mapRender.mjs <out.png> [--place pointalpha-1985/patch-geisa-wide] [--box x0,y0,x1,y1] [--mpp 0.625]
 *        [--tile 1032] [--ss 2] [--sunEl 55] [--sunAz 315] [--sun 2.4] [--fill 1.3]
 *
 * --box: the area's metres east and north (the patch's own box when none); --mpp: metres a pixel of the picture;
 * --tile: a tile's side in the picture, px; --sunEl, --sunAz: the sun's height and bearing, degrees; --sun, --fill: the
 * sun's and the sky fill's strength. Beside the picture, <out>.json: its box, size and metres a pixel.
 *
 * @module
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const args = process.argv.slice(2), out = args[0];
if (!out || out.startsWith('--')) throw new Error('mapRender: node tools/mapRender.mjs <out.png> [--place area/patch] [--box x0,y0,x1,y1] [--mpp m] [--tile px] [--ss n]');
const opt = (name, fallback) => { const k = args.indexOf(`--${name}`); return k > 0 ? args[k + 1] : fallback; };
const [area, patch] = opt('place', 'pointalpha-1985/patch-geisa-wide').split('/');
const patchBox = JSON.parse(readFileSync(`areas/${area}/${patch}/patch.json`, 'utf8')).box;
const box = opt('box') ? Object.fromEntries(opt('box').split(',').map(Number).map((v, k) => [['x0', 'y0', 'x1', 'y1'][k], v])) : { x0: patchBox.x0, y0: patchBox.y0, x1: patchBox.x0 + (patchBox.w ?? patchBox.size), y1: patchBox.y0 + (patchBox.h ?? patchBox.size) };
const mpp = Number(opt('mpp', 0.625)), tile = Number(opt('tile', 1032)), ss = Number(opt('ss', 2));
const width = Math.round((box.x1 - box.x0) / mpp), height = Math.round((box.y1 - box.y0) / mpp);
const light = { px: tile * ss, sun: Number(opt('sun', 2.4)), fill: Number(opt('fill', 1.3)), shadowM: Number(opt('shadowM', 1100)), shadowPx: Number(opt('shadowPx', 8192)) };
// (Every tree within the tile's reach in three dimensions, casting: forest.ts's bands and budgets from the address.)
const query = new URLSearchParams({ sunEl: opt('sunEl', '55'), sunAz: opt('sunAz', '315'), middle: '8000', middleFar: '8000', middleBudget: '400000', farBudget: '400000' });
mkdirSync(dirname(out) || '.', { recursive: true });
const t0 = Date.now(), { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: light.px, height: light.px }, deviceScaleFactor: 1 });
  page.on('pageerror', e => { console.error(`mapRender: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error') console.error(`mapRender: ${m.text().slice(0, 300)}`); });
  await page.goto(`${origin}look/map.html?${query}`, { waitUntil: 'load', timeout: 180000 });
  const opened = await page.evaluate(async ([place, l]) => (await import('/src/dev/look/mapPicture.ts')).openMap(place, l), [{ area, patch }, light]);
  console.log(`mapRender: ${area}/${patch} built in ${Math.round((Date.now() - t0) / 1000)} s (${JSON.stringify(opened)})`);
  const cols = Math.ceil(width / tile), rows = Math.ceil(height / tile), tiles = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    // (Tile (i, j) from the picture's north-west corner; the last column and row may run past the box: cropped.)
    const x0 = box.x0 + i * tile * mpp, y1 = box.y1 - j * tile * mpp, b = { x0, y0: y1 - tile * mpp, x1: x0 + tile * mpp, y1 };
    const drawn = await page.evaluate(async t => (await import('/src/dev/look/mapPicture.ts')).drawTile(t), b);
    await page.waitForTimeout(150);
    const shot = await page.screenshot({ clip: { x: 0, y: 0, width: light.px, height: light.px } });
    const w = Math.min(tile, width - i * tile), h = Math.min(tile, height - j * tile);
    const input = await sharp(shot).resize(tile, tile, { kernel: 'lanczos3' }).extract({ left: 0, top: 0, width: w, height: h }).png().toBuffer();
    tiles.push({ input, left: i * tile, top: j * tile });
    console.log(`mapRender: tile ${i},${j} (${JSON.stringify(drawn.trees)})`);
  }
  await sharp({ create: { width, height, channels: 3, background: '#000' } }).composite(tiles).png({ compressionLevel: 6 }).toFile(out);
  writeFileSync(out.replace(/\.png$/, '.json'), `${JSON.stringify({ place: `${area}/${patch}`, box, width, height, mpp, northUp: true, sun: { el: Number(query.get('sunEl')), az: Number(query.get('sunAz')) } }, null, 1)}\n`);
  console.log(`mapRender: ${out}: ${width} x ${height} px, ${mpp} m a pixel, ${Math.round((Date.now() - t0) / 1000)} s`);
} catch (e) { console.error(`mapRender: ${e}`); code = 1; }
await browser.close();
await server.close();
process.exit(code);
