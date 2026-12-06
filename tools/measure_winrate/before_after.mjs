// One command for "how did this branch change the difficulty?": measures main and the current branch with the same tools
// and the same date, and writes the two comparison pages. Nothing in the working tree is touched: main is checked out in a
// temporary folder, with this folder's tools copied over it so both sides are measured by the same code.
//   node tools/measure_winrate/before_after.mjs --date YYYY-MM-DD [--base origin/main] [--out compare] [--runs 2000]
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const date = arg('date', null), base = arg('base', 'origin/main'), out = resolve(arg('out', 'compare')), runs = arg('runs', '2000');
if (!date) { console.error('Give the day the change starts (or one after): --date YYYY-MM-DD'); process.exit(1); }
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const root = git('rev-parse', '--show-toplevel'), tools = join(root, 'tools', 'measure_winrate'), tmp = mkdtempSync(join(tmpdir(), 'before-'));
const node = (cwd, ...a) => execFileSync(process.execPath, a, { cwd, stdio: 'inherit' });
mkdirSync(out, { recursive: true });

git('fetch', '-q', 'origin');
git('worktree', 'add', '--detach', join(tmp, 'base'), base);
try {
  const old = join(tmp, 'base');
  cpSync(tools, join(old, 'tools', 'measure_winrate'), { recursive: true });
  console.log('== ' + base + ' (before)');
  node(old, 'tools/measure_winrate/winrate.mjs', '--date', date, '--runs', runs, '--save', join(out, 'before_runs.json'), '--out', join(tmp, 'x.html'));
  node(old, 'tools/measure_winrate/clearance.mjs', '--date', date, '--save', join(out, 'before_room.json'), '--out', join(tmp, 'y.html'));
  console.log('\n== this branch (after)');
  node(root, 'tools/measure_winrate/winrate.mjs', '--date', date, '--runs', runs, '--compare', join(out, 'before_runs.json'), '--out', join(out, 'winrate.html'));
  node(root, 'tools/measure_winrate/clearance.mjs', '--date', date, '--compare', join(out, 'before_room.json'), '--out', join(out, 'room.html'));
  console.log('\nOpen ' + join(out, 'winrate.html') + ' and ' + join(out, 'room.html'));
} finally {
  git('worktree', 'remove', '--force', join(tmp, 'base'));
  rmSync(tmp, { recursive: true, force: true });
}
