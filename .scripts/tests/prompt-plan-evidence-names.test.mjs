// A project may hold names that are no UTF-8, or with a colon or a backslash, and a submodule never initialized: a plan
// with the evidence helpers runs on it from its before record to its final run, with revert and apply, also where the
// fragment is what creates such a name.

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { WINDOWS } from './support.mjs';
import { commit, finalPasses, planned, put, submodule } from './prompt-plan-evidence-fixture.mjs';
import { linux, noStack, ok, tree } from './prompt-plan-written-types-fixture.mjs';

const LATIN = 'n\xe9.txt';
const COLON = 'a:b.txt';
const BACKSLASH = 'c\\d.txt';
const punctuated = WINDOWS && 'Windows takes no such file name';

const create = (...names) => (repo) => {
  for (const name of names) put(repo, name, 'one\n');
};
const edit = (...names) => (repo) => {
  for (const name of names) put(repo, name, 'two\n');
};
const tracked = (...names) => (repo) => {
  create(...names)(repo);
  commit(repo);
};
const staged = (change) => (repo) => {
  change(repo);
  ok(repo.git('add', '-A'));
};
const other = (repo) => repo.write('kept.txt', 'after\n');

// What skips the case, the project before the plan, the fragment's work, and the options of its record after.
const CASES = {
  'a tracked name that is no UTF-8': [linux, tracked(LATIN), edit(LATIN)],
  'an untracked name that is no UTF-8': [linux, create(LATIN), other],
  'a name that is no UTF-8 that the fragment creates': [linux, undefined, staged(create(LATIN))],
  'a tracked name with a colon': [punctuated, tracked(COLON), edit(COLON)],
  'a tracked name with a backslash': [punctuated, tracked(BACKSLASH), edit(BACKSLASH)],
  'names with a colon and a backslash that the fragment creates and adopts': [punctuated, undefined, create(COLON, BACKSLASH),
    ['--include', COLON, '--include', BACKSLASH]],
  'a submodule that was never initialized': [false, submodule, other],
};

// A file of check/ or build/ whose name the helpers refuse leaves no run current, so each refusal names it.
for (const file of ['check/a:b.txt', 'check/c\\d.txt', 'build/x:y.md']) {
  const odd = (t) => {
    const made = planned(t);
    writeFileSync(join(made.plan, file), 'one\n');
    ok(made.patch('record', '01', 'before'));
    other(made.repo);
    ok(made.node('01-check.mjs'));
    return made;
  };

  test(`prompt-plan evidence names: record after and the final run name ${file} of the plan as what stops them`, { skip: punctuated }, (t) => {
    const { patch, node } = odd(t);
    for (const result of [patch('record', '01', 'after'), node('all.mjs', '--final')]) {
      assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
      noStack(result);
      assert.ok(result.stderr.includes(file), result.stderr);
      assert.doesNotMatch(result.stderr, /\.\.(?=\s|$)/);
    }
  });

  test(`prompt-plan evidence names: the run of one number names ${file} of the plan as what stops it`, { skip: punctuated }, (t) => {
    const result = odd(t).node('all.mjs', '01');
    const said = `${result.stdout}${result.stderr}`;
    noStack(result);
    assert.ok(result.status, said);
    assert.ok(said.includes(file), said);
  });
}

for (const [what, [skip, setup, work, options = []]] of Object.entries(CASES)) {
  test(`prompt-plan evidence names: a plan runs from its before record to its final run with ${what}`, { skip }, (t) => {
    const made = planned(t, setup);
    const { repo, patch, node } = made;
    ok(patch('record', '01', 'before'));
    const original = tree(repo.dir);
    work(repo);
    const changed = tree(repo.dir);
    assert.notDeepEqual(changed, original);
    ok(node('01-check.mjs'));
    ok(patch('record', '01', 'after', ...options));
    for (const [script, expected] of [['revert', original], ['apply', changed]]) {
      ok(patch(script, '01'));
      assert.deepEqual(tree(repo.dir), expected, `after ${script}`);
    }
    finalPasses(made);
  });
}
