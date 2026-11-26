// The pre-made pictures of the HUD's style "console" (a video game's interface, src/ui/styles/console.css), baked in
// headless Chrome so the game draws them as plain images (no filter, no blur, no stack of shadows at run time):
//
// - the phosphor portraits: every card portrait (src/render/cards/portraits/*.webp) as a dithered picture on a CRT, its
//   outline bright, in green (ours, ready) and in red (too dear): src/ui/styles/console/portraits/<model>-g.png, -r.png.
//   A new aircraft gets its own by running this again;
// - the plates, 9-slice, at twice their drawn size: the consoles' housing (brushed dark metal, its lower edge its
//   thickness), a screen (CRT glass in a moulded bezel, its reflection in the glass), a window (an LED window's dark
//   glass), a key up, down and lit, and the scanlines' tile: src/ui/styles/console/plates/*.png.
//
//   node tools/consoleBake.mjs
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const FROM = 'src/render/cards/portraits', TO = 'src/ui/styles/console';
mkdirSync(join(TO, 'portraits'), { recursive: true });
mkdirSync(join(TO, 'plates'), { recursive: true });
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}) });

/** A portrait on phosphor (run in the page): the picture `url` drawn small and a little soft, its light spread over the
 * tube's few levels by an ordered dither, its outline at full light; one PNG a colour (the ramp from the phosphor's
 * body to its white core). */
async function phosphor(url) {
  const W = 208, H = 130, BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  const RAMPS = { g: [[64, 255, 150], [232, 255, 240]], r: [[255, 72, 52], [255, 224, 214]] };
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = canvas.getContext('2d', { willReadFrequently: true });
  const k = Math.min(W / img.width, H / img.height), w = img.width * k, h = img.height * k;
  ctx.filter = 'blur(0.5px)';
  ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  ctx.filter = 'none';
  const { data } = ctx.getImageData(0, 0, W, H), lum = new Float32Array(W * H), alpha = new Float32Array(W * H), solid = [];
  for (let i = 0; i < W * H; i++) {
    alpha[i] = data[i * 4 + 3] / 255;
    // (The canvas holds the colours as they are; a soft edge's are weak, so the light is read under its alpha.)
    lum[i] = (0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2]) / 255;
    if (alpha[i] > 0.6) solid.push(lum[i]);
  }
  solid.sort((p, q) => p - q);
  const lo = solid[Math.floor(solid.length * 0.03)] ?? 0, hi = solid[Math.floor(solid.length * 0.985)] ?? 1, light = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (alpha[i] < 0.5) continue;
    // The fill: dim, on the tube's few levels. The lines: the outline, and the shape's own edges (where its light
    // changes sharply), at full light: a line picture, as a vector display draws.
    const t = 0.16 + 0.42 * Math.min(1, Math.max(0, (lum[i] - lo) / Math.max(1e-6, hi - lo))) ** 0.85, q = t * 3;
    const at = (dx, dy) => { const xx = x + dx, yy = y + dy; return xx < 0 || yy < 0 || xx >= W || yy >= H || alpha[yy * W + xx] < 0.5 ? null : lum[yy * W + xx]; };
    const isOutline = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]].some(([dx, dy]) => at(dx, dy) === null);
    const gx = (at(1, 0) ?? lum[i]) - (at(-1, 0) ?? lum[i]), gy = (at(0, 1) ?? lum[i]) - (at(0, -1) ?? lum[i]);
    const isLine = Math.hypot(gx, gy) > 0.11 * Math.max(1e-6, hi - lo) + 0.045;
    light[i] = isOutline ? 1 : isLine ? 0.92 : (Math.floor(q) + (q - Math.floor(q) > (BAYER[y & 3][x & 3] + 0.5) / 16 ? 1 : 0)) / 3;
  }
  const out = {};
  for (const [name, [body, core]] of Object.entries(RAMPS)) {
    const px = ctx.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const t = light[i], m = t < 0.7 ? 0 : (t - 0.7) / 0.3;
      for (let c = 0; c < 3; c++) px.data[i * 4 + c] = Math.round(body[c] + (core[c] - body[c]) * m);
      px.data[i * 4 + 3] = Math.round(255 * Math.min(1, t * 1.15));
    }
    // The picture, then under it its own halo (the tube's bloom): the picture again, soft and faint.
    ctx.clearRect(0, 0, W, H);
    ctx.putImageData(px, 0, 0);
    const sharp = await createImageBitmap(canvas);
    ctx.clearRect(0, 0, W, H);
    ctx.filter = 'blur(3px)';
    ctx.globalAlpha = 0.32;
    ctx.drawImage(sharp, 0, 0);
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
    ctx.drawImage(sharp, 0, 0);
    out[name] = canvas.toDataURL('image/png');
  }
  return out;
}

/** The plates' page: each plate a block in a clear margin (its shadow is part of its picture), in CSS pixels; the
 * pictures are taken at twice that. */
const BRUSH = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='120'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.008 .9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .3 -.09'/></filter><rect width='300' height='120' filter='url(%23n)'/></svg>\")";
const PLATES = `<style>
  body { margin: 0; background: transparent; }
  .shot { display: inline-block; }
  .shot > i { display: block; }
  /* The housing: brushed dark metal, a lit upper edge, its thickness under it. 80 px, slice 20. */
  #housing { padding: 0 0 8px; }
  #housing > i { width: 80px; height: 72px; border-radius: 7px; background: ${[[8, 8], [72, 8], [8, 64], [72, 64]].map(([x, y]) => `linear-gradient(${x * 7 + y * 3}deg, transparent 44%, #0a0a0b 44% 56%, transparent 56%) ${x - 2.6}px ${y - 2.6}px / 5.2px 5.2px no-repeat, radial-gradient(circle at ${x}px ${y}px, #8a8e95 0, #4a4d53 1.7px, #101113 2.7px, rgba(255,255,255,.12) 3.3px, transparent 3.6px)`).join(', ')}, ${BRUSH}, linear-gradient(180deg, #33363d 0%, #24262b 55%, #191a1e 100%); box-shadow: inset 0 1.2px 0 rgba(255,255,255,.22), inset 0 -1.5px 0 rgba(0,0,0,.7), inset 0 0 0 1px rgba(0,0,0,.75), 0 4px 0 #0b0c0e, 0 7px 0 #050506; }
  /* A screen: CRT glass in a moulded bezel, the tube's dark corners, a reflection streak across the glass; lit, the
     phosphor's glow in the glass. 64 px, slice 22. */
  .screen > i { width: 64px; height: 64px; border-radius: 9px; background: linear-gradient(180deg, #111214, #2a2c31); box-shadow: inset 0 1px 0 rgba(0,0,0,.9), inset 0 -1px 0 rgba(255,255,255,.14); position: relative; }
  .screen > i::before { content: ""; position: absolute; inset: 4px; border-radius: 7px / 9px; background: linear-gradient(118deg, rgba(255,255,255,.1) 0%, rgba(255,255,255,.02) 17%, transparent 31%), radial-gradient(130% 130% at 50% 50%, #0b1410 0%, #070d0a 55%, #020403 100%); box-shadow: inset 0 0 6px 1px #000, 0 0 0 1px #050606; }
  #screen > i::before { background: linear-gradient(118deg, rgba(255,255,255,.3) 0%, rgba(255,255,255,.07) 15%, transparent 30%), linear-gradient(118deg, transparent 62%, rgba(200,255,225,.07) 66%, transparent 74%), radial-gradient(95% 90% at 50% 52%, rgba(53,245,138,.34) 0%, rgba(53,245,138,.14) 45%, rgba(3,10,6,0) 78%), radial-gradient(130% 130% at 50% 50%, #0f2218 0%, #091510 55%, #020403 100%); box-shadow: inset 0 0 5px 1px #000, 0 0 0 1px #050606, 0 0 3px 1px rgba(53,245,138,.25); }
  /* An LED window: dark smoked glass, sunk. 48 px, slice 14. */
  #window > i { width: 48px; height: 48px; border-radius: 5px; background: linear-gradient(118deg, rgba(255,255,255,.1) 0%, rgba(255,255,255,.02) 18%, transparent 30%), linear-gradient(180deg, #060707, #101213); box-shadow: inset 0 2px 4px #000, inset 0 0 0 1px #000, 0 1px 0 rgba(255,255,255,.14); }
  /* The keys: moulded caps; down, sunk and dark; lit, the lamp behind it on. 48 px, slice 14. */
  .key { padding: 0 0 6px; }
  .key > i { width: 48px; height: 44px; border-radius: 6px; background: linear-gradient(180deg, #50535a 0%, #2e3035 42%, #1a1b1f 100%); box-shadow: inset 0 1.2px 0 rgba(255,255,255,.34), inset 0 -4px 3px rgba(0,0,0,.55), inset 0 0 0 1px rgba(0,0,0,.5), 0 4px 0 #050506; }
  #key-down > i { margin-top: 3px; background: linear-gradient(180deg, #2c2e33 0%, #1c1d21 100%); box-shadow: inset 0 1px 0 rgba(255,255,255,.16), inset 0 3px 4px rgba(0,0,0,.7), inset 0 0 0 1px rgba(0,0,0,.6), 0 1px 0 #050506; }
  #key-down { padding: 0 0 3px; }
  #key-lit > i { margin-top: 3px; background: radial-gradient(circle at 50% 56%, rgba(255,171,46,.85), rgba(255,171,46,.22) 72%), linear-gradient(180deg, #4a4d54, #1a1b1f); box-shadow: inset 0 1.2px 0 rgba(255,255,255,.5), inset 0 -3px 3px rgba(0,0,0,.4), inset 0 0 0 1px rgba(0,0,0,.5), 0 1px 0 #050506; }
  #key-lit { padding: 0 0 3px; }
  /* The vents' tile: one slot, its far edge lit. 8 px wide. */
  #vents > i { width: 8px; height: 14px; background: linear-gradient(90deg, #020203 0 3px, rgba(255,255,255,.2) 3px 4px, transparent 4px); border-radius: 1.5px 0 0 1.5px; }
  /* The scanlines' tile: one dark line in three. */
  #scan > i { width: 3px; height: 3px; background: linear-gradient(180deg, rgba(0,0,0,.34) 0 33.4%, transparent 33.4%); }
</style>
<div class="shot" id="housing"><i></i></div><div class="shot screen" id="screen"><i></i></div><div class="shot screen" id="screen-off"><i></i></div><div class="shot" id="window"><i></i></div>
<div class="shot key" id="key-up"><i></i></div><div class="shot key" id="key-down"><i></i></div><div class="shot key" id="key-lit"><i></i></div><div class="shot" id="vents"><i></i></div><div class="shot" id="scan"><i></i></div>`;

try {
  const page = await browser.newPage({ viewport: { width: 800, height: 400 }, deviceScaleFactor: 2 });
  for (const file of readdirSync(FROM).filter(f => f.endsWith('.webp'))) {
    const out = await page.evaluate(phosphor, `data:image/webp;base64,${readFileSync(join(FROM, file)).toString('base64')}`);
    for (const [colour, url] of Object.entries(out)) writeFileSync(join(TO, 'portraits', `${file.replace('.webp', '')}-${colour}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
  await page.setContent(PLATES);
  for (const name of ['housing', 'screen', 'screen-off', 'window', 'key-up', 'key-down', 'key-lit', 'vents', 'scan']) await page.locator(`#${name}`).screenshot({ path: join(TO, 'plates', `${name}.png`), omitBackground: true });
  console.log(`consoleBake: ${readdirSync(join(TO, 'portraits')).length} portraits, ${readdirSync(join(TO, 'plates')).length} plates in ${TO}`);
} finally {
  await browser.close();
}
