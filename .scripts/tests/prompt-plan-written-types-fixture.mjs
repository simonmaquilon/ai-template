// Fixtures of the prompt-plan-written-* tests: a repository with links and executables, and its working tree as a list,
// which a revert must give back entry for entry, with no temporary left and no link's target touched. A name is a string
// of one character per byte, so \xe9 names a file that is no UTF-8.

import assert from 'node:assert/strict';
import { chmodSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, symlinkSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { WINDOWS, patchPlan, run, startRepo } from './support.mjs';

export const skip = WINDOWS && 'symbolic links need privileges and execute bits a POSIX file system';
export const unwritable = (WINDOWS || process.getuid?.() === 0) && 'needs a folder its owner cannot write';
export const ok = (result) => assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
export const noStack = (result) => assert.doesNotMatch(result.stderr, /^\s+at /m, 'the refusal carries a stack trace');
// A partial write: exit 1, saying so, and no message of success.
export function partial(result) {
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  assert.match(result.stderr, /may now hold part of that fragment's patch/);
  assert.doesNotMatch(result.stdout, /reverted|restored|applied/);
  noStack(result);
}

// Links to a folder, to a file, to nothing, and from a nested folder; two executables; and a plain file holding the very
// bytes of a link's target, which must stay a file.
export const LINKS = { docs: 'site/docs', lib: 'site/lib.txt', gone: 'no/where', 'deep/er/up': '../../site/docs' };
export const RUNS = ['tool.sh', 'run.sh'];
const FILES = { 'kept.txt': 'before\n', 'site/docs/x.md': 'x\n', 'site/lib.txt': 'lib\n', 'tool.sh': 'tool\n', 'run.sh': 'run\n', 'note.txt': 'site/docs' };

export function linkRepo(t) {
  const repo = startRepo(t, FILES);
  for (const [path, target] of Object.entries(LINKS)) {
    mkdirSync(dirname(join(repo.dir, path)), { recursive: true });
    symlinkSync(target, join(repo.dir, path));
  }
  for (const path of RUNS) chmodSync(join(repo.dir, path), 0o755);
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'links']]) ok(repo.git(...args));
  return { repo, ...patchPlan(repo, ['01']) };
}

// The bytes of a path of the repository.
export const raw = (repo, path) => Buffer.concat([Buffer.from(`${repo.dir}/`), Buffer.from(path, 'latin1')]);
export const remove = (repo, ...paths) => {
  for (const path of paths) unlinkSync(raw(repo, path));
};
// Each name replaced by a folder of its own, whose file the fragment adopts.
export const folders = (...names) => (repo) => names.map((name) => {
  remove(repo, name);
  repo.write(`${name}/a.md`, 'a\n');
  return `${name}/a.md`;
});
// Records fragment 01, which changes kept.txt and what change does, adopting the files change returns.
export function record({ repo, patch }, change) {
  ok(patch('record', '01', 'before'));
  const included = change(repo) ?? [];
  repo.write('kept.txt', 'changed\n');
  ok(patch('record', '01', 'after', ...included.flatMap((path) => ['--include', path])));
}

// Runs a script of the plan from a folder of the repository, so that a path resolved against that folder would miss.
export const from = (repo, folder, env, script, ...args) => run(process.execPath,
  [join(repo.dir, '.temp', 'plans', 'p', 'patch', `${script}.mjs`), ...args], { cwd: join(repo.dir, folder), env: { ...process.env, ...env } });

// Runs a script of fragment 01 while the folder ro can lose no file.
export function locked(repo, env, script) {
  chmodSync(join(repo.dir, 'ro'), 0o555);
  try {
    return from(repo, '.', env, script, '01');
  } finally {
    chmodSync(join(repo.dir, 'ro'), 0o755);
  }
}
export const linux = process.platform !== 'linux' && 'only Linux takes a file name that is no UTF-8';

// Every entry of the working tree but .git, .temp, and .scripts: a link with its target, a folder, or a file with its
// execute bits and its text.
export function tree(dir, at = '') {
  const full = (path) => raw({ dir }, path);
  return readdirSync(full(at), { withFileTypes: true, encoding: 'buffer' })
    .map((entry) => [entry, entry.name.toString('latin1')])
    .filter(([, name]) => at || !['.git', '.temp', '.scripts'].includes(name))
    .flatMap(([entry, name]) => {
      const path = at ? `${at}/${name}` : name;
      if (entry.isSymbolicLink()) return [`${path} -> ${readlinkSync(full(path))}`];
      if (entry.isDirectory()) return [`${path}/`, ...tree(dir, path)];
      return [`${path} ${(lstatSync(full(path)).mode & 0o111).toString(8)} ${JSON.stringify(readFileSync(full(path), 'utf8'))}`];
    }).sort();
}
// A tree list with the entries at and under a name replaced.
export const swapped = (list, name, ...lines) => [...list.filter((line) => !line.startsWith(`${name} `) && !line.startsWith(`${name}/`)), ...lines].sort();
