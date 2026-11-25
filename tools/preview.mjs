// The owner's preview (docs/HOUSE-RULES.md): the desktop app built on this computer as one portable Windows .exe and
// published as the GitHub pre-release `preview-<branch>`, replacing the last, with its link printed (and put on the
// branch's pull request when it has one). GitHub Actions are not used. Needs `gh`, signed in.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', shell: process.platform === 'win32', ...opts }).trim();
const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']), sha = run('git', ['rev-parse', 'HEAD']);
if (run('git', ['status', '--porcelain'])) throw new Error('preview: commit first; the preview is built from a commit');
if (!run('git', ['ls-remote', 'origin', `refs/heads/${branch}`]).startsWith(sha)) throw new Error('preview: push the branch first');

execFileSync('npm', ['run', 'build'], { stdio: 'inherit', shell: true });
execFileSync('npx', ['electron-builder', '--win', 'portable', '--publish', 'never'], { stdio: 'inherit', shell: true });
const exe = readdirSync('release').find(f => f.endsWith('.exe'));
if (!exe) throw new Error('preview: no .exe in release/');

const tag = `preview-${branch.replace(/[^A-Za-z0-9._-]/g, '-')}`, name = 'StrikeDefender-preview.exe';
try { run('gh', ['release', 'delete', tag, '--yes', '--cleanup-tag']); } catch { /* none yet */ }
run('gh', ['release', 'create', tag, `${join('release', exe)}#${name}`, '--prerelease', '--target', sha, '--title', `Preview of ${branch}`,
  '--notes', `The desktop app built from ${sha.slice(0, 7)} on this computer. Download it and double-click it.`]);
const repo = run('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']);
const link = `https://github.com/${repo}/releases/download/${tag}/${name}`;
console.log(`preview: ${link}`);
const pr = run('gh', ['pr', 'list', '--head', branch, '--state', 'open', '--json', 'number', '-q', '.[0].number']);
if (pr) run('gh', ['pr', 'comment', pr, '--body', `**Preview** of ${sha.slice(0, 7)}: [${name}](${link}). Download it and double-click it.`]);
