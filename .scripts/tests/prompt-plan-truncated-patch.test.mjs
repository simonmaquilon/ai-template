// A fragment's patch that lost its last file, or every file, must not be written: the record holds what the fragment
// changes, so apply and revert refuse it and leave the working tree and the index as they were.

import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { linux, noStack, ok, raw, remove, tree } from './prompt-plan-written-types-fixture.mjs';

// A recorded fragment that edits a.txt, deletes gone.txt, and creates the files added, which the patch lists last.
function fragment(t, added) {
  const repo = startRepo(t, { 'a.txt': 'before\n', 'gone.txt': 'gone\n' });
  const made = { repo, ...patchPlan(repo, ['01']) };
  const original = tree(repo.dir);
  ok(made.patch('record', '01', 'before'));
  repo.write('a.txt', 'after\n');
  remove(repo, 'gone.txt');
  for (const name of added) writeFileSync(raw(repo, name), 'new\n');
  // Staged, since --include cannot pass a name that is no UTF-8.
  ok(repo.git('add', '--', 'n*'));
  ok(made.patch('record', '01', 'after'));
  return { ...made, original, changed: tree(repo.dir), file: join(made.plan, 'patch', '01.patch') };
}
const state = (repo) => [tree(repo.dir), repo.git('ls-files', '-z', '-v', '--stage').stdout];

const CUTS = { 'before its last file': (text) => text.lastIndexOf('diff --git '), 'before its first file': (text) => text.indexOf('diff --git ') };
// The last case adds two names that read as the same text, so the record's list of files names them once.
const NAMES = [
  [['new.txt'], 'a file', false],
  [['n\xe9w.txt'], 'a file of a name that is no UTF-8', linux],
  [['n\xe8w.txt', 'n\xe9w.txt'], 'two files whose names read alike', linux],
];

for (const [added, what, skip] of NAMES) {
  for (const script of ['revert', 'apply']) {
    for (const [cut, end] of Object.entries(CUTS)) {
      test(`prompt-plan truncated patch: ${script} refuses a patch cut ${cut}, of a fragment creating ${what}, and writes nothing`, { skip }, (t) => {
        const made = fragment(t, added);
        if (script === 'apply') ok(made.patch('revert', '01'));
        const whole = readFileSync(made.file);
        const short = whole.subarray(0, end(whole.toString('latin1')));
        // Without its last file the patch still holds a.txt, gone.txt, and the added files but one.
        assert.equal(short.toString('latin1').split('diff --git ').length - 1, cut === 'before its first file' ? 0 : added.length + 1);
        writeFileSync(made.file, short);
        const before = state(made.repo);
        const result = made.patch(script, '01');
        assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
        assert.doesNotMatch(result.stdout, /reverted|applied/);
        noStack(result);
        assert.deepEqual(state(made.repo), before);
      });
    }
  }

  test(`prompt-plan truncated patch: the whole patch of a fragment creating ${what} reverts and applies`, { skip }, (t) => {
    const made = fragment(t, added);
    for (const [script, message, expected] of [['revert', /01: reverted\./, made.original], ['apply', /01: applied\./, made.changed]]) {
      const result = made.patch(script, '01');
      ok(result);
      assert.match(result.stdout, message);
      assert.deepEqual(tree(made.repo.dir), expected);
    }
  });
}
