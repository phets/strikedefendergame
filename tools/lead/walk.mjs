/**
 * walk.mjs <html> <outPrefix> <node_modules>: open the look build, press Start 10 s after load (early, as an
 * impatient player), then sample frames every 2 s for up to 120 s; report when the dive began (the table frame
 * changes) and whether a #loading or navigation ever happened.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(process.argv[4] + '/');
const { chromium } = require('playwright');
const C = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(existsSync);
const browser = await chromium.launch({ headless: true, ...(C ? { executablePath: C } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', e => errs.push(String(e).slice(0, 200)));
let navs = 0; page.on('framenavigated', f => { if (f === page.mainFrame()) navs++; });
const out = process.argv[3];
const t0 = Date.now();
await page.goto(pathToFileURL(process.argv[2]).href, { waitUntil: 'load', timeout: 180000 });
await page.waitForSelector('[data-mission="geisa-hold"]', { timeout: 120000 });
await page.waitForTimeout(10000);
const navBefore = navs;
// (A press on the mission's area brings its briefing down on the wall; its START starts it: src/ui/table/tableBrief.ts.)
await page.click('[data-mission="geisa-hold"]', { force: true });
await page.click('[data-smoke="start"]', { timeout: 60000 });
const tClick = Date.now();
let battleAt = null;
for (let i = 1; i <= 60; i++) {
  await page.waitForTimeout(2000);
  const inBattle = await page.evaluate(() => !!document.querySelector('.hud') && getComputedStyle(document.querySelector('.hud')).visibility !== 'hidden' && !!window.__strike);
  if (i % 5 === 0 || (inBattle && battleAt === null)) await page.screenshot({ path: `${out}-${String(i * 2).padStart(3, '0')}s.png` });
  if (inBattle && battleAt === null) { battleAt = (Date.now() - tClick) / 1000; await page.waitForTimeout(3000); await page.screenshot({ path: `${out}-battle.png` }); break; }
}
console.log('page load to click', ((tClick - t0) / 1000).toFixed(0), 's | battle', battleAt === null ? 'not reached in 120 s' : `${battleAt.toFixed(0)} s after the press`, '| navigations', navs - navBefore, '|', errs.join(' / ') || 'no errors');
await browser.close();
