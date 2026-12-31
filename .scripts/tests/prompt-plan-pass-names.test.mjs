// A file replaced by a folder is written in two passes, and a folder replaced by a file needs every entry of it told
// apart: both go by the bytes of the names, and a failure tells both a file left standing and a link not given back.

import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, rmdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { damaging, faulty, lost } from './prompt-plan-git-fixture.mjs';
import { from, linkRepo, linux, locked, ok, partial, raw, record, remove, skip, tree, unwritable } from './prompt-plan-written-types-fixture.mjs';

const put = (repo, name, text) => {
  mkdirSync(raw(repo, dirname(name)), { recursive: true });
  writeFileSync(raw(repo, name), text);
};
// A fragment that replaces each of these files by a folder of its name holding under, and creates the added files.
function replaced(t, files, under, added = []) {
  const repo = startRepo(t);
  for (const name of files) put(repo, name, 'before\n');
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'files']]) ok(repo.git(...args));
  const made = { repo, ...patchPlan(repo, ['01']) };
  const original = tree(repo.dir);
  record(made, () => {
    remove(repo, ...files);
    for (const name of files) for (const file of under) put(repo, `${name}/${file}`, 'under\n');
    for (const name of added) put(repo, name, 'added\n');
    // Staged, since --include cannot pass a name that is no UTF-8.
    ok(repo.git('add', '-A'));
  });
  return { ...made, original, changed: tree(repo.dir) };
}

// \xc3\xa9 is é in UTF-8, and \xe9 alone is no UTF-8.
for (const [what, e, only] of [['not ASCII', '\xc3\xa9', skip], ['no UTF-8', '\xe9', linux]]) {
  test(`prompt-plan pass names: revert and apply swap a file and a folder whose names are ${what}`, { skip: only }, (t) => {
    const made = replaced(t, [`d${e}`], [`x${e}.txt`, `su${e}/y${e}.txt`]);
    for (const [script, message, expected] of [['revert', /01: reverted\./, made.original], ['apply', /01: applied\./, made.changed]]) {
      const result = from(made.repo, '.', {}, script, '01');
      ok(result);
      assert.match(result.stdout, message);
      assert.deepEqual(tree(made.repo.dir), expected);
      // The index still holds the folder, and apply does not find an untracked file of a name that is no UTF-8.
      ok(made.repo.git('add', '-A'));
    }
  });
}

// ro/g\xe9 and ro/g\xea read as the same text: the first goes before the rest is written, and the second is new.
test('prompt-plan pass names: apply leaves nothing written when git cannot delete a file beside one whose name reads alike', { skip: linux || unwritable }, (t) => {
  const made = replaced(t, ['a/f', 'ro/g\xe9'], ['x.txt'], ['ro/g\xea']);
  ok(from(made.repo, '.', {}, 'revert', '01'));
  assert.deepEqual(tree(made.repo.dir), made.original);
  const applied = locked(made.repo, {}, 'apply');
  partial(applied);
  assert.match(applied.stderr, /still stand:\s+ro\/g/);
  assert.deepEqual(tree(made.repo.dir), made.original);
});

// The patch holds a file turned into a link in two parts, a deletion and an addition, which a pass must take both.
test('prompt-plan pass names: revert and apply turn a file into a link beside a file of a name that is no UTF-8 turned into a folder', { skip: linux }, (t) => {
  const repo = startRepo(t, { 'kept.txt': 'before\n', 'turned.txt': 'before\n' });
  put(repo, 'd\xe9', 'before\n');
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'files']]) ok(repo.git(...args));
  const made = { repo, ...patchPlan(repo, ['01']) };
  const original = tree(repo.dir);
  record(made, () => {
    remove(repo, 'd\xe9', 'turned.txt');
    put(repo, 'd\xe9/x.txt', 'under\n');
    symlinkSync('kept.txt', join(repo.dir, 'turned.txt'));
    ok(repo.git('add', '-A'));
  });
  const changed = tree(repo.dir);
  for (const [script, expected] of [['revert', original], ['apply', changed]]) {
    ok(from(repo, '.', {}, script, '01'));
    assert.deepEqual(tree(repo.dir), expected);
    ok(repo.git('add', '-A'));
  }
});

// Runs revert while the folder of this name can lose no file.
function reverted(repo, folder) {
  chmodSync(raw(repo, folder), 0o555);
  try {
    return from(repo, '.', {}, 'revert', '01');
  } finally {
    chmodSync(raw(repo, folder), 0o755);
  }
}

// a\xe8/d and a\xe9/d read as the same text, and revert deletes both before it writes what was under them.
test('prompt-plan pass names: revert puts back a file it deleted beside one whose name reads alike and git cannot delete', { skip: linux || unwritable }, (t) => {
  const repo = startRepo(t);
  const names = ['a\xe8/d', 'a\xe9/d'];
  put(repo, 'a\xe8/d/x', 'x\n');
  put(repo, 'a\xe9/d/y', 'y\n');
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'folders']]) ok(repo.git(...args));
  const made = { repo, ...patchPlan(repo, ['01']) };
  record(made, () => {
    remove(repo, 'a\xe8/d/x', 'a\xe9/d/y');
    for (const name of names) rmdirSync(raw(repo, name));
    for (const name of names) put(repo, name, 'file\n');
    ok(repo.git('add', '-A'));
  });
  const changed = tree(repo.dir);
  partial(reverted(repo, 'a\xe8'));
  assert.deepEqual(tree(repo.dir), changed);
});

// ro\xe8/f, which revert writes back, reads as the same text as ro\xe9/f, which it deletes.
test('prompt-plan pass names: revert reports a file git cannot delete beside one it writes whose name reads alike', { skip: linux || unwritable }, (t) => {
  const repo = startRepo(t);
  put(repo, 'ro\xe8/f', 'held\n');
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'held']]) ok(repo.git(...args));
  const made = { repo, ...patchPlan(repo, ['01']) };
  record(made, () => {
    remove(repo, 'ro\xe8/f');
    put(repo, 'ro\xe9/f', 'new\n');
    ok(repo.git('add', '-A'));
  });
  const result = reverted(repo, 'ro\xe9');
  partial(result);
  assert.match(result.stderr, /still stand:\s+ro/);
});

test('prompt-plan pass names: revert tells both a file git cannot delete and a link it cannot give back', { skip: skip || unwritable }, (t) => {
  const made = linkRepo(t);
  record(made, (repo) => {
    remove(repo, 'docs');
    repo.write('ro/new.txt', 'new\n');
    return ['ro/new.txt'];
  });
  const reverted = locked(made.repo, { ...damaging(made.repo), ...faulty(made.repo, { fail: ['symlinkSync'] }) }, 'revert');
  lost(made.repo, 'docs');
  partial(reverted);
  assert.match(reverted.stderr, /still stand:\s+ro\/new\.txt/);
  assert.match(reverted.stderr, /could not be given back:\s+docs: EPERM/);
});
