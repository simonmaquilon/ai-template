// What apply, revert, and record say of a fragment must be true of the files on disk, also of a name that is no UTF-8:
// a file the index no longer tracks still counts, and two names that only read alike as text are two files where the
// file system keeps them apart. The same cases with a UTF-8 name hold what must be kept.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { linux, noStack, ok, raw, tree } from './prompt-plan-written-types-fixture.mjs';

// e acute: two bytes in UTF-8, and one byte that is no UTF-8.
const NAMES = [['UTF-8', 'n\xc3\xa9.txt', false], ['no UTF-8', 'n\xe9.txt', linux]];
const read = (repo, name) => (existsSync(raw(repo, name)) ? readFileSync(raw(repo, name), 'utf8') : null);
const put = (repo, name, text) => writeFileSync(raw(repo, name), text);
// git takes no name that is no UTF-8 as an argument, so it gets a pattern that only the name here matches.
const git = (repo, ...args) => ok(repo.git(...args, '--', 'n*'));

// A repository that commits files, whose fragment 01 makes change.
function recorded(t, files, change) {
  const repo = startRepo(t);
  for (const [name, text] of Object.entries(files)) put(repo, name, text);
  for (const args of [['add', '-A'], ['commit', '-q', '--allow-empty', '-m', 'named']]) ok(repo.git(...args));
  const made = { repo, ...patchPlan(repo, ['01', '02']) };
  ok(made.patch('record', '01', 'before'));
  change(repo);
  ok(made.patch('record', '01', 'after'));
  return made;
}
function says(made, script, message, arg = '01') {
  const result = made.patch(script, arg);
  ok(result);
  assert.match(result.stdout, message);
}
const kept = (made) => read(made.repo, 'kept.txt');

// Fragment 01 removes the name with git rm, with also changing kept.txt too; revert writes it back, untracked.
const removed = (t, name, also) => recorded(t, { [name]: 'one\n' }, (repo) => {
  git(repo, 'rm', '-q');
  if (also) repo.write('kept.txt', 'changed\n');
});
function reverted(t, name, also) {
  const made = removed(t, name, also);
  says(made, 'revert', /01: reverted\./);
  assert.equal(read(made.repo, name), 'one\n');
  return made;
}

const CASES = [
  ['apply right after the record of a file git rm removed says it is applied', (t, name) => {
    says(removed(t, name, false), 'apply', /already applied/);
  }],
  ['record before refuses to start while a file git rm removed is back', (t, name) => {
    const made = reverted(t, name, false);
    const result = made.patch('record', '02', 'before');
    assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /Fragment 02 cannot start/);
    noStack(result);
    assert.equal(existsSync(join(made.plan, 'patch', '02.before')), false);
  }],
  ...[[false, 'alone'], [true, 'with another file']].flatMap(([also, how]) => [
    [`apply deletes again a file git rm removed and revert wrote back, ${how}`, (t, name) => {
      const made = reverted(t, name, also);
      says(made, 'apply', /01: applied\./);
      assert.deepEqual([read(made.repo, name), kept(made)], [null, also ? 'changed\n' : 'before\n']);
      says(made, 'apply', /already applied/);
    }],
    [`a second revert of a file git rm removed says it is reverted, ${how}`, (t, name) => {
      const made = reverted(t, name, also);
      says(made, 'revert', /already reverted/);
      assert.deepEqual([read(made.repo, name), kept(made)], ['one\n', 'before\n']);
    }],
    [`revert deletes a file the fragment created that git rm --cached took out of the index, ${how}`, (t, name) => {
      const made = recorded(t, {}, (repo) => {
        put(repo, name, 'one\n');
        git(repo, 'add');
        if (also) repo.write('kept.txt', 'changed\n');
      });
      git(made.repo, 'rm', '-q', '--cached');
      says(made, 'revert', /01: reverted\./);
      assert.deepEqual([read(made.repo, name), kept(made)], [null, 'before\n']);
      says(made, 'revert', /already reverted/);
    }],
  ]),
  ['apply all after revert all deletes again a file git rm removed, before a fragment that changes another', (t, name) => {
    const made = removed(t, name, false);
    ok(made.patch('record', '02', 'before'));
    made.repo.write('kept.txt', 'changed\n');
    ok(made.patch('record', '02', 'after'));
    ok(made.patch('revert', 'all'));
    says(made, 'apply', /01: applied\.[\s\S]*02: applied\./, 'all');
    assert.deepEqual([read(made.repo, name), kept(made)], [null, 'changed\n']);
  }],
];

for (const [kind, name, skip] of NAMES) {
  for (const [title, run] of CASES) test(`prompt-plan honest names: ${title}, name ${kind}`, { skip }, (t) => run(t, name));
}

// Where the file system does take two tracked spellings for one file, prompt-plan-case-history holds what is said.
test('prompt-plan honest names: record after refuses a change to one of two tracked names that read alike, without calling them one file', { skip: linux }, (t) => {
  const repo = startRepo(t);
  put(repo, 'n\xe8', 'one\n');
  put(repo, 'n\xe9', 'two\n');
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'alike']]) ok(repo.git(...args));
  const { plan, patch } = patchPlan(repo, ['01']);
  ok(patch('record', '01', 'before'));
  put(repo, 'n\xe9', 'changed\n');
  const written = () => [tree(repo.dir), repo.git('ls-files', '--stage').stdout, readdirSync(join(plan, 'patch'), { recursive: true }).sort()];
  const held = written();
  const result = patch('record', '01', 'after');
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  noStack(result);
  assert.match(result.stderr, /^Refusing to record fragment 01: /);
  assert.deepEqual(written(), held);
  assert.doesNotMatch(result.stderr, /\btakes (?:them )?for (?:one|the same) file\b/);
});
