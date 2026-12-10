/** A quick grid of pictures for the mock-up front looks' review (in the strike video game): node tools/frontLookGrid.mjs <out.png> <columns> <cell width> <files...> @module */
import sharp from 'sharp';
const [out, cols, width, ...files] = process.argv.slice(2), n = Number(cols), w = Number(width);
const cells = await Promise.all(files.map(f => sharp(f).resize(w).png().toBuffer({ resolveWithObject: true })));
const h = cells[0].info.height, rows = Math.ceil(cells.length / n);
await sharp({ create: { width: w * n, height: h * rows, channels: 3, background: '#111' } }).composite(cells.map((c, k) => ({ input: c.data, left: (k % n) * w, top: Math.floor(k / n) * h }))).png().toFile(out);
