// Two names that are no UTF-8 can read as the same text, and neither may pass for the other: apply, revert, and record
// before say what is true of both. The same cases with UTF-8 names, which read apart, hold what must be kept.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { linux, noStack, ok, raw, remove, tree } from './prompt-plan-written-types-fixture.mjs';

// e grave and e acute: two bytes each in UTF-8, and one byte each that is no UTF-8, which text reads as the same.
const NAMES = [['UTF-8', 'n\xc3\xa8.txt', 'n\xc3\xa9.txt', false], ['no UTF-8', 'n\xe8.txt', 'n\xe9.txt', linux]];
const read = (repo, name) => (existsSync(raw(repo, name)) ? readFileSync(raw(repo, name), 'utf8') : null);
const put = (repo, name, text) => writeFileSync(raw(repo, name), text);

// A repository that commits files, whose fragment 01 creates the names and stages them by a pattern, since git takes
// no name that is no UTF-8 as an argument.
function recorded(t, files, names, text) {
  const repo = startRepo(t);
  for (const [name, held] of Object.entries(files)) put(repo, name, held);
  for (const args of [['add', '-A'], ['commit', '-q', '--allow-empty', '-m', 'named']]) ok(repo.git(...args));
  const made = { repo, ...patchPlan(repo, ['01', '02']) };
  ok(made.patch('record', '01', 'before'));
  for (const name of names) put(repo, name, text);
  ok(repo.git('add', '--', 'n*'));
  ok(made.patch('record', '01', 'after'));
  return made;
}
function says(made, script, message) {
  const result = made.patch(script, '01');
  ok(result);
  assert.match(result.stdout, message);
}
function cannotStart(made) {
  const result = made.patch('record', '02', 'before');
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  assert.match(result.stderr, /Fragment 02 cannot start/);
  noStack(result);
  assert.equal(existsSync(join(made.plan, 'patch', '02.before')), false);
}
const pair = (t, names) => recorded(t, {}, names, 'new\n');
// The first name is committed and holds what the fragment writes into the second, which is then reverted.
function beside(t, first, second) {
  const made = recorded(t, { [first]: 'same\n' }, [second], 'same\n');
  says(made, 'revert', /01: reverted\./);
  assert.deepEqual([read(made.repo, first), read(made.repo, second)], ['same\n', null]);
  return made;
}

const CASES = [
  ...[0, 1].flatMap((gone) => [
    [`apply does not call applied a fragment whose ${gone ? 'second' : 'first'} of two created names is gone`, (t, ...names) => {
      const made = pair(t, names);
      remove(made.repo, names[gone]);
      const held = tree(made.repo.dir);
      const result = made.patch('apply', '01');
      assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
      assert.doesNotMatch(result.stdout, /applied/);
      noStack(result);
      assert.deepEqual(tree(made.repo.dir), held);
    }],
    [`record before refuses to start while the ${gone ? 'second' : 'first'} of two created names is gone`, (t, ...names) => {
      const made = pair(t, names);
      remove(made.repo, names[gone]);
      cannotStart(made);
    }],
  ]),
  ['two created names revert, apply, and are told in each state', (t, ...names) => {
    const made = pair(t, names);
    for (const [script, done, again] of [['revert', /reverted\./, /already reverted/], ['apply', /applied\./, /already applied/]]) {
      says(made, script, done);
      says(made, script, again);
    }
    assert.deepEqual(names.map((name) => read(made.repo, name)), ['new\n', 'new\n']);
  }],
  ['apply creates a file beside one that holds the same', (t, first, second) => {
    const made = beside(t, first, second);
    says(made, 'apply', /01: applied\./);
    assert.deepEqual([read(made.repo, first), read(made.repo, second)], ['same\n', 'same\n']);
  }],
  ['a second revert says reverted beside a file that holds the same', (t, first, second) => {
    says(beside(t, first, second), 'revert', /already reverted/);
  }],
  ['record before refuses to start beside a file that holds the same', (t, first, second) => {
    cannotStart(beside(t, first, second));
  }],
];

for (const [kind, first, second, skip] of NAMES) {
  for (const [title, run] of CASES) test(`prompt-plan honest alike: ${title}, names ${kind}`, { skip }, (t) => run(t, first, second));
}
