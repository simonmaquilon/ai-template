// A line of cat-file drops a carriage return that ends it, so a name that is no UTF-8 and ends in one cannot go on it: the
// checkout of the shorter name must not pass for the file's, whose filter hides bytes that writing would overwrite.

import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { from, linux, noStack, ok, raw, record, tree } from './prompt-plan-written-types-fixture.mjs';

const NAME = '\xe9.dat\r';
// The filter of NAME keeps only the first line. That of the name without the return writes a second one at checkout.
function filter(repo) {
  for (const [key, command] of [['first.clean', 'sed -n 1p'], ['first.smudge', 'cat'], ['second.smudge', 'cat; echo two']]) {
    ok(repo.git('config', `filter.${key}`, command));
  }
  writeFileSync(join(repo.dir, '.git', 'info', 'attributes'), Buffer.from('*.dat? filter=first\n/\xe9.dat filter=second\n', 'latin1'));
}
function named(t, filtered) {
  const repo = startRepo(t);
  if (filtered) filter(repo);
  writeFileSync(raw(repo, NAME), 'before\n');
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'named']]) ok(repo.git(...args));
  return { repo, ...patchPlan(repo, ['01']) };
}
const write = (made, text) => writeFileSync(raw(made.repo, NAME), text);
const run = (made, ...args) => from(made.repo, '.', {}, ...args);
// Each script, what leaves the file ready for it, what it writes over the file, and its message of success.
const SCRIPTS = {
  revert: [(made) => record(made, () => write(made, 'changed\n')), ['revert', '01'], 'changed\n', 'before\n', /01: reverted\./],
  apply: [(made) => {
    record(made, () => write(made, 'changed\n'));
    ok(run(made, 'revert', '01'));
  }, ['apply', '01'], 'before\n', 'changed\n', /01: applied\./],
  restore: [(made) => {
    ok(made.patch('record', '01', 'before'));
    write(made, 'changed\n');
  }, ['record', '01', 'restore'], 'changed\n', 'before\n', /restored to its initial state/],
};

for (const [phase, [ready, args, held, written, success]] of Object.entries(SCRIPTS)) {
  test(`prompt-plan return names: ${phase} refuses hidden bytes of a file of a name that is no UTF-8 and ends in a carriage return`, { skip: linux }, (t) => {
    const made = named(t, true);
    ready(made);
    write(made, `${held}two\n`);
    const state = () => [tree(made.repo.dir), made.repo.git('ls-files', '-z', '-v', '--stage').stdout];
    const before = state();
    const result = run(made, ...args);
    assert.deepEqual(state(), before, `${result.stdout}${result.stderr}`);
    assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /hides bytes/);
    noStack(result);
  });

  test(`prompt-plan return names: ${phase} writes a file of a name that is no UTF-8 and ends in a carriage return, with no filter`, { skip: linux }, (t) => {
    const made = named(t, false);
    ready(made);
    const result = run(made, ...args);
    ok(result);
    assert.match(result.stdout, success);
    assert.equal(readFileSync(raw(made.repo, NAME), 'utf8'), written);
  });
}
