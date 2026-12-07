/**
 * Where the main thread's frame goes (in the strike video game; the presets' retuning, 2026-12-07: on the owner's
 * laptop the lower presets wait on the CPU). The game served by vite (so the functions keep their names), a mission
 * played fast with 30 calls on the lead column, then the game run at x1 (or paused with the sun's shadow maps drawn
 * every frame, as in play) at a preset, and a sampled JS profile of SECONDS seconds: the frames drawn and each source
 * file's and function's own time, ms a frame. Run it through the heavy queue.
 *
 *   node tools/cpuProfile.mjs <out .txt> [preset, 5] [play|paused, play] [mission, harz-2]
 *
 * In the environment: `SIZE=WxH` (default 1920x1080), `DPR` (default 1), `SDG_EXTRA_FLAGS` the machine's own Chrome
 * flags (lookPage.mjs). three's own work shows as its bundled chunks (node_modules/.vite/deps/chunk-*.js); the WebGPU
 * calls (writeBuffer, submit, ...) by their names; "(program)" is the browser's own native work.
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [out, presetArg = '5', mode = 'play', mission = 'harz-2'] = process.argv.slice(2);
if (!out || !['play', 'paused'].includes(mode)) throw new Error('cpuProfile: node tools/cpuProfile.mjs <out .txt> [preset] [play|paused] [mission]');
const DPR = Number(process.env.DPR ?? 1), [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number), SECONDS = 5;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = ['pig', 'buff', 'hog', 'viper', 'heavy', 'light'];
const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
try {
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR })).newPage();
  await page.goto(`${base}/look/game.html?mission=${mission}&testSpeed=8&rung=${presetArg}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.keyboard.press(']');
  await page.evaluate(async types => {
    let done = 0, next = 0, k = 0;
    while (done < 30 && window.__strike.time() < 300) {
      await new Promise(r => setTimeout(r, 100));
      const t = window.__strike.time();
      if (t < next) continue;
      next = t + 3;
      window.__strike.setMoney(99999);
      if (window.__strike.strikeLead(types[k++ % types.length])) done++;
    }
  }, TYPES);
  await page.keyboard.press('[');
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__strike.lookAtLead());
  if (mode === 'paused') {
    await page.keyboard.press('KeyP');
    await page.evaluate(async () => { const { markShadowsChanged } = await import('/src/render/core/shadowWatch.ts'); const each = () => { markShadowsChanged(); requestAnimationFrame(each); }; each(); });
  }
  await page.waitForTimeout(2000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  const firstFrame = await page.evaluate(() => window.__strike.frames());
  await cdp.send('Profiler.start');
  await page.waitForTimeout(SECONDS * 1000);
  const { profile } = await cdp.send('Profiler.stop');
  const frames = (await page.evaluate(() => window.__strike.frames())) - firstFrame;
  const nodeOf = new Map(profile.nodes.map(n => [n.id, n])), own = new Map();
  profile.samples.forEach((id, k) => own.set(id, (own.get(id) ?? 0) + (profile.timeDeltas[k] ?? 0)));
  const byFile = new Map(), byFunction = new Map();
  for (const [id, us] of own) {
    const call = nodeOf.get(id).callFrame;
    const file = (call.url || call.functionName || '(native)').replace(/^.*\/(src|node_modules)\//, '$1/').replace(/\?.*$/, '');
    if (file === '(idle)') continue;
    byFile.set(file, (byFile.get(file) ?? 0) + us);
    const name = `${call.functionName || '(anonymous)'} ${file}:${call.lineNumber}`;
    byFunction.set(name, (byFunction.get(name) ?? 0) + us);
  }
  const perFrame = us => (us / 1000 / frames).toFixed(2), busy = [...byFile.values()].reduce((p, q) => p + q, 0);
  const lines = [`${mission} preset ${presetArg} ${mode}, ${W}x${H} at DPR ${DPR}: ${frames} frames in ${SECONDS} s (${(SECONDS * 1000 / frames).toFixed(1)} ms a frame), the main thread busy ${perFrame(busy)} ms a frame`, '', 'ms a frame by file:'];
  for (const [file, us] of [...byFile].sort((p, q) => q[1] - p[1]).slice(0, 30)) lines.push(`${perFrame(us)}  ${file}`);
  lines.push('', 'ms a frame by function:');
  for (const [name, us] of [...byFunction].sort((p, q) => q[1] - p[1]).slice(0, 40)) lines.push(`${perFrame(us)}  ${name}`);
  writeFileSync(out, `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
} finally {
  await browser.close();
  await server.close();
}
