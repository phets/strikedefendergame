/**
 * The comparison sheet of the movement's cues on the units' zones (in the strike video game; the mock-ups'
 * pictures, tools/frontLookVariants.mjs with SET=u): a row a cue, its still from the play camera and its close
 * still, captioned with its name and how it shows movement.
 *
 *   node tools/frontLookSheet.mjs <folder of the stills> <out.png>
 *
 * @module
 */
import { join } from 'node:path';
import sharp from 'sharp';

const [dir, out] = process.argv.slice(2);
const ROWS = [
  ['pulse', 'A · PULSE', "Crests of light in the advancing side's ground lap at the shared border; calm where it stands."],
  ['pressure', 'B · PRESSURE', "The advancing side's colour glows at the border and bleeds across it, breathing; its line the bolder."],
  ['wake', 'C · WAKE', "The border's place of 15 s ago stays as a ghost; the ground between takes the gainer's colour."],
  ['creep', 'D · CREEPING EDGE', "Wet tongues of the advancing side's colour creep across the border and draw back."],
];
const W = 1000, H = Math.round((W * 9) / 16), CAP = 70, GAP = 10;
const parts = [];
for (const [k, [file, name, line]] of ROWS.entries()) {
  const top = k * (CAP + H + GAP);
  const caption = `<svg xmlns="http://www.w3.org/2000/svg" width="${2 * W + GAP}" height="${CAP}"><rect width="100%" height="100%" fill="#1b1a17"/><text x="18" y="45" font-family="Consolas, monospace" font-weight="bold" font-size="30" fill="#f0d6a0">${name}</text><text x="380" y="44" font-family="Segoe UI, Arial, sans-serif" font-size="24" fill="#e8e4da">${line.replace(/&/g, '&amp;')}</text></svg>`;
  parts.push({ input: Buffer.from(caption), left: 0, top });
  parts.push({ input: await sharp(join(dir, `u-${file}-still.png`)).resize(W, H).toBuffer(), left: 0, top: top + CAP });
  parts.push({ input: await sharp(join(dir, `u-${file}-close.png`)).resize(W, H).toBuffer(), left: W + GAP, top: top + CAP });
}
await sharp({ create: { width: 2 * W + GAP, height: ROWS.length * (CAP + H + GAP) - GAP, channels: 3, background: '#1b1a17' } }).composite(parts).png().toFile(out);
console.log(`frontLookSheet: ${out}`);
