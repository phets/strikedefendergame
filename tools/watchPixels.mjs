/**
 * The stopwatch found in the battle's own pixels (a video game's check; the owner's laptop, 2026-11-28: its hotspots
 * stood off the drawn watch, and a check that read the placing maths agreed with the wrong answer). With the clock
 * paused, two pictures of the corner, the watch's card shown and hidden (the page's hook, __strike.watchShown): what
 * differs is the watch as drawn. Its box is compared with the hit areas' (the host's block over the watch).
 *
 * @module
 */
import sharp from 'sharp';

/** How far the drawn watch's box may stand from the hit areas' box, each edge, as a share of the box's height: the
 * model's own margin inside its picture is about 3 % (10 px at 1440x900); a watch drawn off its hit areas, 25 % (75 px). */
export const WATCH_SLACK = 0.05;

/** The drawn watch's box and the hit areas' box on `page` (paused), CSS px, the largest gap between their edges, and
 * whether it is within WATCH_SLACK. */
export async function watchDrawnBox(page) {
  const hits = await page.evaluate(() => { const r = document.querySelector('.watch > div').getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; });
  const vw = await page.evaluate(() => innerWidth), vh = await page.evaluate(() => innerHeight);
  // (The corner round the hit box, with room for a watch drawn well off it.)
  const pad = 220, clip = { x: Math.max(0, Math.floor(hits.left - pad)), y: 0, width: 0, height: 0 };
  clip.width = Math.min(vw, Math.ceil(hits.right + pad)) - clip.x; clip.height = Math.min(vh, Math.ceil(hits.bottom + pad));
  const shot = async on => { await page.evaluate(o => window.__strike.watchShown(o), on); await page.waitForTimeout(400); return page.screenshot({ clip, scale: 'css' }); };
  const a = await sharp(await shot(true)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(await shot(false)).removeAlpha().raw().toBuffer();
  await page.evaluate(() => window.__strike.watchShown(true));
  const { width: w, height: h } = a.info, mask = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) {
    const j = k * 3;
    mask[k] = Math.max(Math.abs(a.data[j] - b[j]), Math.abs(a.data[j + 1] - b[j + 1]), Math.abs(a.data[j + 2] - b[j + 2])) > 40 ? 1 : 0;
  }
  // The watch: the patch of differing pixels joined to the one nearest the hit box's middle (whatever else changed in
  // the corner meanwhile, a mark or a lamp, stands apart from it).
  const cx = Math.round((hits.left + hits.right) / 2 - clip.x), cy = Math.round((hits.top + hits.bottom) / 2 - clip.y);
  let seed = -1, near = Infinity;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { const d = (x - cx) ** 2 + (y - cy) ** 2; if (d < near) { near = d; seed = y * w + x; } }
  if (seed < 0) return { drawn: null, hits, gap: Infinity, isOn: false };
  const stack = [seed], seen = new Uint8Array(w * h);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  seen[seed] = 1;
  while (stack.length) {
    const k = stack.pop(), x = k % w, y = (k - x) / w;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    // (Joined across gaps of up to two pixels: the dial's printing differs little from what lies behind the watch.)
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const nx = x + dx, ny = y + dy, q = ny * w + nx;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && mask[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
    }
  }
  const drawn = { left: clip.x + x0, top: clip.y + y0, right: clip.x + x1 + 1, bottom: clip.y + y1 + 1 };
  const gap = Math.max(...['left', 'top', 'right', 'bottom'].map(e => Math.abs(drawn[e] - hits[e])));
  return { drawn, hits, gap, isOn: gap <= WATCH_SLACK * (hits.bottom - hits.top) };
}

/** How many pixels inside the watch's silhouette the page's layers may change (its rim's soft edge), CSS px. */
export const OVER_WATCH_PX = 30;

/** Whether anything the page draws (its battle layers, `.battle`) shows over the stopwatch on `page` (paused), in the
 * picture's own pixels (the owner, 2026-11-28: "EVERYTHING ... has to be behind the watch"): three pictures of the
 * corner, everything; the layers hidden; the layers and the watch hidden. The last two give the watch's silhouette;
 * inside it the first two must not differ. Returns the pixels that differ there and the silhouette's size. */
export async function domOverWatch(page, saveTo = '') {
  const hits = await page.evaluate(() => { const r = document.querySelector('.watch > div').getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; });
  const pad = 40, clip = { x: Math.max(0, Math.floor(hits.left - pad)), y: Math.max(0, Math.floor(hits.top - pad)) };
  Object.assign(clip, { width: Math.ceil(hits.right + pad) - clip.x, height: Math.ceil(hits.bottom + pad) - clip.y });
  clip.width = Math.min(clip.width, (await page.evaluate(() => innerWidth)) - clip.x);
  const shot = async (layers, watch) => {
    await page.evaluate(([l, w]) => { document.querySelector('.battle').style.visibility = l ? '' : 'hidden'; window.__strike.watchShown(w); }, [layers, watch]);
    await page.waitForTimeout(400);
    return (await sharp(await page.screenshot({ clip, scale: 'css' })).removeAlpha().raw().toBuffer({ resolveWithObject: true }));
  };
  // (Paused by the game's own clock: a hand or a figure moving between the pictures would read as the page over it.)
  if (!(await page.evaluate(() => window.__strike.isPaused()))) { await page.keyboard.press('KeyP'); await page.waitForTimeout(300); }
  const all = await shot(true, true), bare = await shot(false, true), none = await shot(false, false);
  await page.evaluate(() => { document.querySelector('.battle').style.visibility = ''; window.__strike.watchShown(true); });
  const { width: w, height: h } = all.info, d = (a, b, k) => Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2]));
  let silhouette = 0, over = 0;
  for (let k = 0; k < w * h * 3; k += 3) {
    if (d(bare.data, none.data, k) <= 40) continue;
    silhouette++;
    if (d(all.data, bare.data, k) > 40) over++;
  }
  const isClear = silhouette > 1000 && over <= OVER_WATCH_PX;
  // (Its three pictures kept where asked when it fails, to see what showed over the watch.)
  if (saveTo && !isClear) for (const [name, p] of [['all', all], ['bare', bare], ['none', none]]) await sharp(p.data, { raw: { width: w, height: h, channels: 3 } }).png().toFile(`${saveTo}-${name}.png`);
  const mask = isClear ? null : await page.evaluate(() => { const b = document.querySelector('.battle'), r = b.getBoundingClientRect(), st = b.style; return { box: [r.left, r.top, r.width, r.height], image: st.maskImage.slice(0, 60), position: st.maskPosition, size: st.maskSize, composite: st.maskComposite, clip: st.maskClip, computed: getComputedStyle(b).maskImage.slice(0, 60) }; });
  return { over, silhouette, isClear, mask };
}
