/**
 * The tool scripts' shared headless browser start-up (a video game's shot and check scripts, `tools/*Shots.mjs`,
 * `tools/*Check.mjs`): the Chrome to run, headless on the GPU (never SwiftShader by default, never a visible window),
 * the game's page served by vite, a save seeded before the page loads, and the page's errors collected. Each script
 * keeps only its own steps (the shots); a new GPU flag or a new save version is one edit here.
 *
 * playwright and vite load only when a script asks for a browser or a server, so a script that needs neither (or a
 * test of the save helpers) stays light.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The installed Chrome (`CHROME` in the environment first), or undefined for playwright's own. */
export const CHROME_PATH = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe']
  .find(p => p && existsSync(p));

/** Headless on the GPU (ANGLE on Direct3D 11, the GPU block list ignored), muted: every script's base. */
export const GPU_FLAGS = ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'];
/** Frames and timers at full rate in a page nobody looks at (the headless page counts as in the background). */
export const AWAKE_FLAGS = ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'];
/** With AWAKE_FLAGS: a page counted as covered by another window is kept drawing too. */
export const COVERED_AWAKE_FLAG = '--disable-backgrounding-occluded-windows';
/** No wait for the screen's refresh: frame times as fast as the GPU goes (timing scripts only). */
export const UNCAPPED_FLAGS = ['--disable-gpu-vsync', '--disable-frame-rate-limit'];
/** WebGPU on, where Chrome would still hold it back on this GPU. */
export const WEBGPU_FLAG = '--enable-unsafe-webgpu';

/** Chrome flags a machine adds to every launch, from `SDG_EXTRA_FLAGS` (space-separated; the owner's laptop picks its
 * GPU with `--use-adapter-luid=<luid>`, since Windows' per-app choice beats `--force_low_power_gpu`). */
const EXTRA_FLAGS = (process.env.SDG_EXTRA_FLAGS ?? '').split(/\s+/).filter(Boolean);

/**
 * Headless Chrome on the GPU: GPU_FLAGS, then `flags` (AWAKE_FLAGS and the others above, or a script's own), then the
 * machine's own (`SDG_EXTRA_FLAGS`). `gpu: false` starts it with only `--mute-audio` (the scripts that draw nothing).
 */
export async function launchBrowser(flags = [], { gpu = true } = {}) {
  const { chromium } = await import('playwright');
  return chromium.launch({ headless: true, ...(CHROME_PATH ? { executablePath: CHROME_PATH } : {}), args: [...(gpu ? GPU_FLAGS : ['--mute-audio']), ...flags, ...EXTRA_FLAGS] });
}

/**
 * Counts the page's GPU memory (in the strike video game): textures and buffers made, less those destroyed, in
 * `globalThis.__gpu` (`bytes`, `peak`; a texture by its size, format and mips, a compressed one at a byte a pixel), and
 * the adapter's name in `__gpu.adapter`. Call before the page loads.
 */
export async function trackGpuBytes(page) {
  await page.addInitScript(() => {
    const g = globalThis, A = g.GPUAdapter?.prototype, D = g.GPUDevice?.prototype;
    if (!A || !D) return;
    g.__gpu = { bytes: 0, peak: 0, adapter: null };
    const live = new WeakMap(), add = (o, n) => { live.set(o, n); g.__gpu.bytes += n; g.__gpu.peak = Math.max(g.__gpu.peak, g.__gpu.bytes); };
    const drop = o => { g.__gpu.bytes -= live.get(o) ?? 0; live.set(o, 0); };
    const ask = A.requestDevice;
    A.requestDevice = async function (...a) {
      const info = this.info ?? {};
      g.__gpu.adapter = [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' ');
      return ask.apply(this, a);
    };
    const texBytes = { r8unorm: 1, rg8unorm: 2, r16float: 2, rgba8unorm: 4, 'rgba8unorm-srgb': 4, bgra8unorm: 4, rgba16float: 8, rg16float: 4, r32float: 4, rgba32float: 16, depth24plus: 4, 'depth24plus-stencil8': 4, depth32float: 4, depth16unorm: 2 };
    const makeTexture = D.createTexture, makeBuffer = D.createBuffer;
    D.createTexture = function (desc) {
      const t = makeTexture.call(this, desc), s = desc.size, w = s.width ?? s[0], h = s.height ?? s[1] ?? 1, l = s.depthOrArrayLayers ?? s[2] ?? 1;
      add(t, Math.round(w * h * l * (texBytes[desc.format] ?? 1) * (desc.mipLevelCount > 1 ? 1.333 : 1) * (desc.sampleCount ?? 1)));
      const kill = t.destroy; t.destroy = function () { drop(t); return kill.call(this); };
      return t;
    };
    D.createBuffer = function (desc) {
      const b = makeBuffer.call(this, desc); add(b, desc.size);
      const kill = b.destroy; b.destroy = function () { drop(b); return kill.call(this); };
      return b;
    };
  });
}

/**
 * The repo served by vite on 127.0.0.1, for the look's pages (`look/game.html`, `look/*.html`); `origin` ends in `/`.
 * By default without the repo's vite config (plain files, any path on the disk allowed, so `/@fs/` works), on `port`
 * (0: any free one; a taken one moves to the next). `config: true` uses vite.config.ts as `npm run dev` does.
 */
export async function startVite({ port = 0, config = false, root = '.', hmr = true } = {}) {
  const { createServer } = await import('vite');
  const server = await createServer(config
    ? { root, logLevel: 'error', server: { port, strictPort: false } }
    : { configFile: false, root, base: './', publicDir: false, logLevel: 'warn', server: { port, strictPort: false, host: '127.0.0.1', fs: { strict: false }, hmr } });
  await server.listen();
  const origin = config ? server.resolvedUrls.local[0] : `http://127.0.0.1:${server.httpServer.address().port}/`;
  return { server, origin };
}

/** The address of the look's one file on disk (`tools/lookGame.mjs` builds it), with `query` (no leading `?`). */
export function lookFileUrl(file, query = '') {
  return `${pathToFileURL(resolve(file)).href}${query ? `?${query}` : ''}`;
}

/** The game's save key in localStorage: `SAVE_KEY` in src/game/save.ts (a test keeps the two equal). */
export const SAVE_KEY = 'strikedefender.progress.v1';

/** A mission's record when won with every star (the scripts' seeded saves). */
export const WON = { won: true, stars: [true, true, true], bestKills: 10 };

/** A save with `missionIds` won with every star, `currency` to spend and nothing unlocked. */
export function wonSave(missionIds, { currency = 2000, unlocked = [] } = {}) {
  return { version: 1, currency, unlocked, missions: Object.fromEntries(missionIds.map(id => [id, WON])) };
}

/**
 * `save` written into the page's localStorage before the game reads it, on the page's first load only (a reload keeps
 * what the game saved since). `clear: false` keeps the rest of localStorage (settings) as it was.
 */
export function seedSave(page, save, { clear = true } = {}) {
  return page.addInitScript(([key, s, wipe]) => {
    if (!sessionStorage.getItem('seeded')) { if (wipe) localStorage.clear(); localStorage.setItem(key, JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); }
  }, [SAVE_KEY, save, clear]);
}

/** The browser's own noise, not the game's: a resource that failed to load (a missing optional file). */
const LOAD_NOISE = /Failed to load resource/;

/**
 * The page's errors, collected: a thrown error fails the run (`failed` turns true) and is logged as
 * `<tag>: page error: ...`; a console error is logged as `<tag>: ...` and kept, cut to `limit` characters, but does not
 * fail it. Both go into `errors` (a report's list) when one is given. Failed resource loads are ignored.
 */
export function watchErrors(page, { tag, errors, limit = 400 }) {
  const watch = { failed: false };
  page.on('pageerror', e => { watch.failed = true; errors?.push(String(e)); console.error(`${tag}: page error: ${e}`); });
  page.on('console', m => {
    if (m.type() !== 'error' || LOAD_NOISE.test(m.text())) return;
    const text = m.text().slice(0, limit);
    errors?.push(text);
    console.error(`${tag}: ${text}`);
  });
  return watch;
}
