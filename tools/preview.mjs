/**
 * The owner's preview (docs/HOUSE-RULES.md 5): the game built on this computer as one HTML file
 * (dist/strikedefendergame.html, npm run build) and published as the GitHub pre-release `preview-<branch>`, replacing the
 * last, with its link printed and put on the branch's pull request. He downloads it and opens it in Chrome or Edge.
 * GitHub Actions are not used. Needs `gh`, signed in; the branch committed and pushed.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' }).trim();
const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']), sha = run('git', ['rev-parse', 'HEAD']);
if (run('git', ['status', '--porcelain'])) throw new Error('preview: commit first; the preview is built from a commit');
if (!run('git', ['ls-remote', 'origin', `refs/heads/${branch}`]).startsWith(sha)) throw new Error('preview: push the branch first');

execFileSync('npm', ['run', 'build'], { stdio: 'inherit', shell: true });
// With --look, the game on the look too (tools/lookGame.mjs), published beside it.
const withLook = process.argv.includes('--look');
if (withLook) execFileSync('node', ['tools/lookGame.mjs'], { stdio: 'inherit' });
const tag = `preview-${branch.replace(/[^A-Za-z0-9._-]/g, '-')}`, name = 'strikedefendergame.html';
try { run('gh', ['release', 'delete', tag, '--yes', '--cleanup-tag']); } catch { /* none yet */ }
run('gh', ['release', 'create', tag, `dist/${name}`, ...(withLook ? ['dist/strikedefendergame-look.html'] : []), '--prerelease', '--target', sha, '--title', `Preview of ${branch}`,
  '--notes', `The game built from ${sha.slice(0, 7)} on this computer: download ${name} and open it in Chrome or Edge.`]);
const repo = run('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']);
const link = `https://github.com/${repo}/releases/download/${tag}/${name}`;
console.log(`preview: ${link}`);
const pr = run('gh', ['pr', 'list', '--head', branch, '--state', 'open', '--json', 'number', '-q', '.[0].number']);
if (pr) run('gh', ['pr', 'comment', pr, '--body', `**Preview** of ${sha.slice(0, 7)}: [${name}](${link}). Download it and open it in Chrome or Edge (WebGPU required).`]);
