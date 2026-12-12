/**
 * Renders radio calls to WAV files without playing them aloud (in the strike video game): recorded voice clips said
 * through today's radio set and through the 1985 one (`?radio=1985`, src/audio/radio1985.ts), side by side, for the
 * owner's ear. The radio's modules bundled with esbuild and run in headless, muted Chromium in an OfflineAudioContext,
 * each call through the game's limiter, written to `<out>/radio-<clip>-<today|1985>.wav`.
 * Usage: node tools/radioRender.mjs <out folder> [clip file ...] (the clips in src/audio/voices; three by default).
 *
 * @module
 */
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser } from './lib/lookPage.mjs';

const [out = 'release/radio', ...asked] = process.argv.slice(2);
const files = asked.length ? asked : ['vo-buff31-checkin-1.mp3', 'vo-ctl-aa-sa9-1.mp3', 'vo-cobra61-kill2-1.mp3'];
mkdirSync(out, { recursive: true });
const clips = Object.fromEntries(files.map(f => [f.replace(/\.mp3$/, ''), readFileSync(join('src', 'audio', 'voices', f)).toString('base64')]));
const entry = `
import { makeRadioSet } from '../src/audio/radioVoice';
const RATE = 44100, CLIPS = ${JSON.stringify(clips)};
function wav(buf) {
  const n = buf.length, data = new DataView(new ArrayBuffer(44 + n * 2)), x = buf.getChannelData(0);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); data.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); data.setUint32(16, 16, true);
  data.setUint16(20, 1, true); data.setUint16(22, 1, true); data.setUint32(24, RATE, true); data.setUint32(28, RATE * 2, true);
  data.setUint16(32, 2, true); data.setUint16(34, 16, true); w(36, 'data'); data.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  let s = ''; const b = new Uint8Array(data.buffer); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
const bytesOf = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer;
window.renderAll = async () => {
  const r = {};
  for (const [name, b64] of Object.entries(CLIPS)) {
    const probe = new OfflineAudioContext(1, RATE, RATE), clip = await probe.decodeAudioData(bytesOf(b64));
    for (const style of ['today', '1985']) {
      const ctx = new OfflineAudioContext(1, Math.ceil(RATE * (clip.duration + 1)), RATE);
      // The game's master limiter (src/audio/audio.ts makeBuses).
      const lim = ctx.createDynamicsCompressor();
      lim.threshold.value = -6; lim.knee.value = 3; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.2;
      lim.connect(ctx.destination);
      makeRadioSet(ctx, lim, style).say(clip, () => {});
      r[name + '-' + style] = wav(await ctx.startRendering());
    }
  }
  return r;
};
`;
// Vite's import.meta.glob (the voices' URLs, unused here) stood in for by an empty list.
const bundle = await build({
  stdin: { contents: entry, resolveDir: join(process.cwd(), 'tools'), loader: 'ts' }, bundle: true, write: false, format: 'iife',
  define: { 'import.meta.glob': 'globalThis.__noGlob' }, banner: { js: 'globalThis.__noGlob = () => ({});' },
});
// Headless and muted (as tools/audioRender.mjs): nothing is played aloud.
const browser = await launchBrowser([], { gpu: false });
try {
  const page = await browser.newPage();
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const rendered = await page.evaluate(() => window.renderAll());
  for (const [name, b64] of Object.entries(rendered)) writeFileSync(join(out, `radio-${name.replace(/^vo-/, '')}.wav`), Buffer.from(b64, 'base64'));
  console.log(`wrote ${Object.keys(rendered).length} files to ${out}`);
} finally { await browser.close(); }
