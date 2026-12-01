// Each chapter's sand table pictured and measured (a video game; the owner's Harz table, 2026-12-01: its west edge
// streaked, the world laid in standing out as a dark block): the look's one file (tools/lookGame.mjs) opened from disk,
// headless on the GPU, with a save whose current chapter is each in turn (its first mission won, so its world is laid
// in), at each rung given; the overview and the next mission's view pictured once the world is laid in, and the table's frame times over FRAMES
// frames (window.__table.frames: the GPU waited for).
//
//   node tools/chapterTables.mjs <look file> <out folder> [label, shot] [chapters, harz,geisa,luebeck] [rungs, 0,5] [WxH, 1920x1080]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [file, out, label = 'shot', chapters = 'harz,geisa,luebeck', rungs = '0,5', size = '1920x1080'] = process.argv.slice(2);
if (!file || !out) throw new Error('chapterTables: node tools/chapterTables.mjs <look file> <out folder> [label] [chapters] [rungs] [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number), FRAMES = 120;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'] });
const won = { won: true, stars: [true, true, true], bestKills: 900 };
/** The save for chapter `c` current: every earlier chapter's missions won, its own first one won. */
const saveFor = c => {
  const order = ['geisa', 'luebeck', 'harz'], done = order.slice(0, order.indexOf(c)).flatMap(k => [1, 2, 3, 4].map(n => `${k}-${n}`));
  return { version: 1, currency: 2000, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: Object.fromEntries([...done, `${c}-1`].map(id => [id, won])) };
};
const report = { label, size, runs: [], errors: [] };
let code = 0;
try {
  for (const c of chapters.split(',')) for (const rung of rungs.split(',')) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on('pageerror', e => { report.errors.push(`${c} ${rung}: ${e}`); code = 1; });
    page.on('console', m => { if (m.type() === 'error') report.errors.push(`${c} ${rung} console: ${m.text().slice(0, 300)}`); });
    await page.addInitScript(sv => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('strikedefender.progress.v1', JSON.stringify(sv)); sessionStorage.setItem('seeded', '1'); } }, saveFor(c));
    await page.goto(`${pathToFileURL(resolve(file)).href}?rung=${rung}${process.env.TABLE_QUERY ?? ''}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__table?.ready, null, { timeout: 300000 });
    // (The world laid in: the lamp lit once it is.)
    await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 250 }).catch(() => report.errors.push(`${c} ${rung}: no world laid in`));
    await page.mouse.move(W - 4, 4);
    await page.waitForTimeout(1500);
    const png = join(out, `${label}-${c}-r${rung}.png`);
    await page.screenshot({ path: png });
    // (And the camera on the next mission, the world laid in round it: where a block would stand out.)
    await page.evaluate(id => window.__table.pick(id), `${c}-2`);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(out, `${label}-${c}-r${rung}-focus.png`) });
    await page.evaluate(() => window.__table.pick(null));
    await page.waitForTimeout(1500);
    const f = await page.evaluate(n => window.__table.frames(n), FRAMES);
    report.runs.push({ chapter: c, rung: Number(rung), cpuMs: +f.cpuMs.toFixed(2), worstMs: +f.worstMs.toFixed(2), gpuMs: f.gpuMs });
    await page.close();
  }
} catch (e) { report.errors.push(String(e)); code = 1; }
await browser.close();
writeFileSync(join(out, `${label}.json`), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
process.exit(code);
