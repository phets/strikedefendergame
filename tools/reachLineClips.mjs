/**
 * Clips of the air defence's fire (in the strike video game; the owner's look at PR #721's quieter AAA): the look's one
 * file on geisa-hold with ?swap=sa9, headless on the GPU, its frames taken by the browser's screencast (CDP) and saved
 * as numbered JPEGs with their times, for a contact sheet or an animated picture (`python` with PIL turns them into a
 * webp). Three clips: a Shilka at rest, an SA-9 at rest (silent: its reach is its line), and a Shilka firing at an
 * aircraft (an A-10's gun pass laid over it until it engages).
 *
 *   node tools/reachLineClips.mjs <look file> <out folder> [seconds, 8] [WxH, 1366x768]
 *
 * Run it through the heavy queue. Writes `<out>/<clip>/<n>.jpg` and `<out>/<clip>/times.json`.
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, lookFileUrl } from './lib/lookPage.mjs';

const [file, out, seconds = '8', size = '1366x768'] = process.argv.slice(2);
if (!file || !out) throw new Error('reachLineClips: node tools/reachLineClips.mjs <look file> <out folder> [seconds] [WxH]');
const [W, H] = size.split('x').map(Number), SECONDS = Number(seconds);
/** The camera's distance for a clip, m (close enough to see the tracer). */
const DIST = 320;
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const report = { clips: {}, errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => report.errors.push(String(e)));
  await page.goto(lookFileUrl(file, 'mission=geisa-hold&swap=sa9'), { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  await page.evaluate(() => window.__strike.setSpeed(4));
  await page.waitForFunction(() => window.__strike.time() >= 120 && window.__strike.aaPlaces().some(p => p.type === 'sa9'), null, { timeout: 300000, polling: 500 });
  await page.evaluate(() => window.__strike.setSpeed(1));
  await page.mouse.move(W - 4, 4);
  const cdp = await page.context().newCDPSession(page);
  /** Records `seconds` s of the screen into `<out>/<name>`, `follow` run before each frame is awaited. */
  const record = async (name, follow) => {
    const dir = join(out, name), times = [];
    mkdirSync(dir, { recursive: true });
    let n = 0;
    const onFrame = async ({ data, metadata, sessionId }) => {
      writeFileSync(join(dir, `${String(n).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
      times.push(metadata.timestamp); n++;
      await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    };
    cdp.on('Page.screencastFrame', onFrame);
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, everyNthFrame: 1 });
    const t0 = Date.now();
    while (Date.now() - t0 < SECONDS * 1000) { await follow(); await page.waitForTimeout(100); }
    await cdp.send('Page.stopScreencast');
    cdp.off('Page.screencastFrame', onFrame);
    writeFileSync(join(dir, 'times.json'), JSON.stringify(times));
    report.clips[name] = { frames: n, seconds: times.length > 1 ? times[times.length - 1] - times[0] : 0 };
  };
  const lookAt = type => page.evaluate(([t, d]) => { const s = window.__strike, p = s.aaPlaces().find(q => q.type === t); if (p) s.lookAtPoint(p.x, p.y, d); return !!p; }, [type, DIST]);
  await lookAt('zsu234'); await page.waitForTimeout(1500);
  await record('shilka-rest', () => lookAt('zsu234'));
  await lookAt('sa9'); await page.waitForTimeout(1500);
  await record('sa9-rest', () => lookAt('sa9'));
  // (An A-10's gun pass laid over the Shilka, again until the Shilka fires at it.)
  let engaged = false;
  for (let k = 0; k < 20 && !engaged; k++) {
    await page.evaluate(() => {
      const s = window.__strike, p = s.aaPlaces().find(q => q.type === 'zsu234');
      if (p) s.strikeLine('hog', { x: p.x - 150, y: p.y - 60 }, { x: p.x + 150, y: p.y + 60 });
      if (p) s.lookAtPoint(p.x, p.y, 520);
    });
    for (let w = 0; w < 30 && !engaged; w++) { await page.waitForTimeout(500); engaged = await page.evaluate(() => window.__strike.aaFiring().length > 0); }
  }
  report.engaged = engaged;
  const lookEngaged = () => page.evaluate(() => { const s = window.__strike, p = s.aaPlaces().find(q => q.type === 'zsu234'); if (p) s.lookAtPoint(p.x, p.y, 520); });
  await record('shilka-engaged', lookEngaged);
} catch (e) { report.errors.push(String(e)); code = 1; } finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report).slice(0, 600));
  await browser.close();
}
process.exit(code);
