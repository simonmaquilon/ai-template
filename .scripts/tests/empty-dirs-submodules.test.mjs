// Git leaves an empty folder for a submodule that is not initialized and counts the submodule as deleted when that folder
// is gone, so the empty-directory cleanup must keep it, and the next commit of every change cannot delete the submodule.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { run, startRepo } from './support.mjs';

// A clone of a repository that holds a submodule, which its index records as a commit, at each path: a string, or the bytes
// of one that is no UTF-8. It reads only its own ignore rules, not the user's global ones.
function cloneWith(t, paths) {
  const origin = startRepo(t);
  const input = Buffer.concat(paths.flatMap((path) => [Buffer.from(`160000 ${'1'.repeat(40)}\t`), Buffer.from(path), Buffer.from('\0')]));
  const index = run('git', ['update-index', '-z', '--index-info'], { cwd: origin.dir, input });
  assert.equal(index.status, 0, index.stderr);
  assert.equal(origin.git('commit', '-q', '-m', 'submodules').status, 0);
  const dir = join(origin.dir, '.temp', 'clone');
  const clone = run('git', ['clone', '-q', '-c', 'core.autocrlf=false', '-c', `core.excludesFile=${join(origin.dir, 'none')}`, origin.dir, dir]);
  assert.equal(clone.status, 0, clone.stderr);
  return dir;
}

const exists = (dir, path) => existsSync(typeof path === 'string' ? join(dir, path) : Buffer.concat([Buffer.from(`${dir}/`), path]));
const changes = (dir) => run('git', ['status', '--porcelain'], { cwd: dir }).stdout;
const cleanup = (dir, script = join(dir, '.scripts', 'check-empty-dirs.mjs')) => run(process.execPath, [script], { cwd: dir });

// Runs the cleanup in dir, where every submodule starts with its folder, and checks that none lost it.
function assertKept(dir, paths, script) {
  assert.deepEqual([paths.filter((path) => !exists(dir, path)), changes(dir)], [[], ''], 'before the cleanup');
  const { status, stdout, stderr } = cleanup(dir, script);
  assert.deepEqual({ status, stdout, stderr, changes: changes(dir) }, { status: 0, stdout: '', stderr: '', changes: '' });
  assert.deepEqual(paths.filter((path) => !exists(dir, path)), []);
}

const PLACES = {
  'at the root': ['lib'],
  'that is all its folders hold': ['deps/vendor/lib'],
  'with spaces or letters beyond ASCII in its path': ['my lib', 'librería ñ', 'módulos de 日本/ö x'],
};
for (const [place, paths] of Object.entries(PLACES)) {
  test(`empty-directory cleanup keeps the folder of an uninitialized submodule ${place}`, (t) => {
    assertKept(cloneWith(t, paths), paths);
  });
}

test('empty-directory cleanup keeps the folders of uninitialized submodules in a linked worktree', (t) => {
  const paths = ['lib', 'deps/vendor/my lib'];
  const clone = cloneWith(t, paths);
  const worktree = join(clone, '..', 'worktree');
  const added = run('git', ['worktree', 'add', '-q', '--detach', worktree], { cwd: clone });
  assert.equal(added.status, 0, added.stderr);
  assertKept(worktree, paths, join(clone, '.scripts', 'check-empty-dirs.mjs'));
});

test('empty-directory cleanup keeps the folder of an uninitialized submodule whose name is no UTF-8', { skip: process.platform !== 'linux' && 'only Linux stores such a name' }, (t) => {
  const paths = ['lib-\xff', 'deps/\xe9'].map((path) => Buffer.from(path, 'latin1'));
  assertKept(cloneWith(t, paths), paths);
});

test('empty-directory cleanup still removes the empty directories around an uninitialized submodule', (t) => {
  const clone = cloneWith(t, ['lib', 'deps/vendor/lib']);
  const empty = ['lib2', 'lib-old/inner', 'deps/lib', 'deps/vendor/lib old', 'deps/vendor/ñ', 'other/vendor/lib'];
  for (const path of empty) mkdirSync(join(clone, path), { recursive: true });
  const result = cleanup(clone);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual([...empty, 'lib-old', 'other'].filter((path) => exists(clone, path)), []);
});

test('empty-directory cleanup removes nothing when the index is damaged', (t) => {
  const clone = cloneWith(t, ['lib']);
  mkdirSync(join(clone, 'unused'));
  writeFileSync(join(clone, '.git', 'index'), 'damaged');
  const { status, stdout, stderr } = cleanup(clone);
  assert.deepEqual({ status, stdout, stderr }, { status: 0, stdout: '', stderr: '' });
  assert.deepEqual(['lib', 'unused'].filter((path) => !exists(clone, path)), []);
});

// Any empty directory may be a submodule then. Git still answers what the cleanup asks about the repository and its ignore
// rules, and fails every other question, such as which submodules the index holds.
const FAILURES = { 'git fails': "{ status: 128, stdout: '', stderr: 'fatal: index file corrupt' }", 'git does not end': "{ status: null, stdout: null, stderr: null, error: new Error('ENOBUFS') }" };
for (const [failure, answer] of Object.entries(FAILURES)) {
  test(`empty-directory cleanup removes nothing when ${failure} while it reads the submodules`, (t) => {
    const clone = cloneWith(t, ['lib']);
    mkdirSync(join(clone, 'unused'));
    const script = join(clone, '.git', 'failing.mjs');
    writeFileSync(script, `
import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
const spawn = cp.spawnSync;
const answered = ['rev-parse', 'check-ignore', '--others'];
cp.spawnSync = (command, args, ...rest) => (args.some((arg) => answered.includes(arg)) ? spawn(command, args, ...rest) : ${answer});
syncBuiltinESMExports();
await import('../.scripts/check-empty-dirs.mjs');
`);
    const { status, stdout, stderr } = cleanup(clone, script);
    assert.deepEqual({ status, stdout, stderr }, { status: 0, stdout: '', stderr: '' });
    assert.deepEqual(['lib', 'unused'].filter((path) => !exists(clone, path)), []);
  });
}
