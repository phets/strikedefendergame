/**
 * The graphics settings' profile on this machine (in the strike video game; the presets' retuning, 2026-12-07: the
 * owner's laptop runs exactly what the desktop runs). It runs `presetGpu.mjs` over one mission at one size, then prints
 * the table and writes it beside the readings (`<out dir>/<mission>-<size>@<dpr>-<what>.md` and `.json`):
 *   - `settings` (the default): each graphics setting alone from the full look, what it saves of the frame pace, ms;
 *   - `presets`: each preset's frame pace (median, p90, worst) and the GPU memory it holds.
 * The sun's shadow maps are drawn every frame, as in play (presetGpu.mjs). Run it through the heavy queue.
 *
 *   node tools/presetProfile.mjs <out dir> <mission> [WxH, 1920x1080] [dpr, 1] [settings|presets]
 *   e.g. node tools/presetProfile.mjs ../profile harz-2 1366x768 1 settings
 *
 * Missions: `harz-2` (the DAM wave, the lead column's camera) and `geisa-hold` (the battle camera). In the environment:
 * `SDG_EXTRA_FLAGS` the machine's own Chrome flags (a laptop's `--use-adapter-luid=<luid>`), `ROUNDS` (default 2).
 *
 * @module
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [outDir, mission, size = '1920x1080', dprArg = '1', what = 'settings'] = process.argv.slice(2);
if (!outDir || !mission || !['settings', 'presets'].includes(what)) throw new Error('presetProfile: node tools/presetProfile.mjs <out dir> <mission> [WxH] [dpr] [settings|presets]');
/** Each setting alone, from the full look: its name in the table and its change. */
const SETTINGS = {
  'HI-DPI off': 'hiDpi=0', 'RESOLUTION 0.75': 'scale=0.75', 'RESOLUTION 0.5': 'scale=0.5', 'SHARPEN on': 'sharpen=1', 'TRAA off': 'traa=0',
  'FXAA (TRAA off)': 'traa=0,fxaa=1', 'SHADOWS off': 'shadows=0', 'SHADOWS ONCE': 'shadows=0,staticShadows=1', 'AO off': 'ao=0',
  'TREE SHADOWS off': 'standInShadows=0', 'SMOKE SHADOWS off': 'smokeShadows=0', 'FIRE LIGHTS 1': 'fireLights=1', 'FIRE LIGHTS 0': 'fireLights=0',
  'TREES 0.5': 'trees=0.5', 'TREES 0': 'trees=0', 'FLAT TREES': 'standInsOnly=1', 'SMALL PIECES off': 'pieces=0', 'GRASS off': 'grass=0',
  'PLAIN GROUND': 'liteGround=1', 'BAKED FAR': 'bakedFar=1', 'PLAIN HOUSES': 'liteHouses=1', 'ROOMS off': 'rooms=0', 'AIRCRAFT off': 'showOff=0',
};
const names = Object.keys(SETTINGS), variantName = k => `v${k}`;
const variants = what === 'settings' ? names.map((n, k) => `${variantName(k)}:${SETTINGS[n]}`) : ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'];
mkdirSync(outDir, { recursive: true });
const prefix = join(outDir, `${mission}-${what}`), tool = resolve(dirname(fileURLToPath(import.meta.url)), 'presetGpu.mjs');
const run = spawnSync(process.execPath, [tool, prefix, mission, ...variants], { stdio: 'inherit', env: { ...process.env, SIZE: size, DPR: dprArg } });
if (run.status !== 0) throw new Error(`presetProfile: presetGpu.mjs ended ${run.status}`);
const report = JSON.parse(readFileSync(`${prefix}-${size}@${dprArg}.json`, 'utf8'));
const rows = report.readings, fullAt = rows.map((x, k) => (x.name === 'full' ? k : -1)).filter(k => k >= 0);
const middle = a => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)];
const full = rows.filter(x => x.name === 'full');
/** What a reading saved: the mean of the full look's readings either side of it, less it. */
const savedAt = k => { const before = Math.max(...fullAt.filter(j => j < k)), after = Math.min(...fullAt.filter(j => j > k)); return (rows[before].pace.median + rows[after].pace.median) / 2 - rows[k].pace.median; };
const lines = [
  `${mission} at ${size} DPR ${dprArg}, ${report.adapter ?? 'adapter unknown'}; ${report.struck} calls, paused at ${report.time} s; peak GPU memory ${report.peakGpuMb} MB; errors ${report.errors.length}`,
  '',
  `Full look: pace ${middle(full.map(x => x.pace.median))} ms (p90 ${middle(full.map(x => x.pace.p90))}, worst ${Math.max(...full.map(x => x.pace.worst))}), GPU memory ${middle(full.map(x => x.gpuMb))} MB, draws ${middle(full.map(x => x.draws))}`,
  '',
];
if (what === 'settings') {
  lines.push('| setting | saved, ms (each reading) |', '|---|---|');
  const saved = names.map((n, k) => { const s = rows.map((x, j) => (x.name === variantName(k) ? savedAt(j) : null)).filter(v => v !== null); return { n, s, mean: s.reduce((p, q) => p + q, 0) / s.length }; });
  for (const r of saved.sort((p, q) => q.mean - p.mean)) lines.push(`| ${r.n} | ${r.mean.toFixed(1)} (${r.s.map(v => v.toFixed(1)).join(' / ')}) |`);
} else {
  lines.push('| preset | pace ms, median (p90, worst) | GPU memory MB | draws |', '|---|---|---|---|');
  for (const [name, label] of [['full', '0'], ['p1', '1'], ['p2', '2'], ['p3', '3'], ['p4', '4'], ['p5', '5'], ['p6', 'L70'], ['p7', 'L100']]) {
    const r = rows.filter(x => x.name === name);
    lines.push(`| ${label} | ${middle(r.map(x => x.pace.median))} (${Math.max(...r.map(x => x.pace.p90))}, ${Math.max(...r.map(x => x.pace.worst))}) | ${middle(r.map(x => x.gpuMb))} | ${middle(r.map(x => x.draws))} |`);
  }
}
const text = lines.join('\n');
writeFileSync(`${prefix}-${size}@${dprArg}.md`, `${text}\n`);
console.log(text);
