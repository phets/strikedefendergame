// The map room's far tables' pictures (a video game; src/ui/table/relief.ts reliefOf): for each area a chapter plays,
// its look world pictured from straight above over the area's whole box, lit as the day is (src/render/look/reliefBake.ts), round
// the patch of the first chapter on it, written as assets/relief/<area>.png with its box in assets/relief/<area>.json;
// `npm run pack:assets` packs the picture to packed/relief/<area>.ktx2. The page served by vite, headless on the GPU.
//
//   node tools/bake/relief.mjs [area ...]      (every chapter's area when none is named)   LONG=2048: the long side, px
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const LONG = Number(process.env.LONG ?? 2048);
const chapters = JSON.parse(readFileSync('src/missions/outer.json', 'utf8')).chapters.map(id => JSON.parse(readFileSync(`src/missions/${id}/chapter.json`, 'utf8')));
/** Each area a chapter plays, with the patch of the first chapter on it. */
const places = [...new Map(chapters.map(c => [c.area, { area: c.area, patch: c.patch }])).values()].filter(p => !process.argv[2] || process.argv.slice(2).includes(p.area));
if (!places.length) throw new Error(`relief: no chapter plays ${process.argv.slice(2).join(', ')}`);
mkdirSync('assets/relief', { recursive: true });
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5399, strictPort: false, host: '127.0.0.1' } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'] });
let code = 0;
try {
  for (const place of places) {
    const page = await browser.newPage();
    page.on('pageerror', e => { console.error(`relief: page error: ${e}`); code = 1; });
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.error(`relief: ${m.text().slice(0, 300)}`); });
    // (A blank page of the server: the module is imported into it, nothing of the game runs.)
    await page.goto(`${server.resolvedUrls.local[0]}look/game.html?mission=none-relief`, { waitUntil: 'load', timeout: 180000 });
    const t0 = Date.now();
    const r = await page.evaluate(async ({ place, long }) => (await import('/src/render/look/reliefBake.ts')).reliefPicture(place, long), { place, long: LONG });
    writeFileSync(`assets/relief/${place.area}.png`, Buffer.from(r.png, 'base64'));
    writeFileSync(`assets/relief/${place.area}.json`, `${JSON.stringify({ box: r.box, width: r.width, height: r.height, patch: place.patch, lit: r.lit }, null, 1)}\n`);
    console.log(`relief: ${place.area} (round ${place.patch}): ${r.width} x ${r.height} px over ${((r.box.x1 - r.box.x0) / 1000).toFixed(1)} x ${((r.box.y1 - r.box.y0) / 1000).toFixed(1)} km, ${Math.round((Date.now() - t0) / 1000)} s`);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
