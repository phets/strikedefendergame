/**
 * pan.mjs <html> <outPrefix> <node_modules> <mission>: open a mission of the look build, wait, then pan the
 * camera with a middle-button drag and with the arrow keys; screenshot before and after each.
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
const out = process.argv[3];
await page.goto(pathToFileURL(process.argv[2]).href + '?mission=' + process.argv[5], { waitUntil: 'load', timeout: 180000 });
await page.waitForTimeout(30000);
await page.screenshot({ path: out + '-0-start.png' });
await page.mouse.move(640, 360); await page.mouse.down({ button: 'middle' }); await page.mouse.move(500, 300, { steps: 10 }); await page.mouse.up({ button: 'middle' });
await page.waitForTimeout(1500); await page.screenshot({ path: out + '-1-dragged.png' });
await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(1200); await page.keyboard.up('ArrowLeft');
await page.waitForTimeout(1500); await page.screenshot({ path: out + '-2-keys.png' });
console.log(process.argv[5], errs.join(' / ') || 'no errors');
await browser.close();
