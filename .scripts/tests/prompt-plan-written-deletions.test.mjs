// git apply only warns that it cannot delete a file in a folder its owner cannot write, and exits 0, so revert and apply
// must find each file they delete gone, also one of a name that is no UTF-8, whose bytes its text does not give back.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { from, linux, locked, ok, partial, raw, record, remove, unwritable } from './prompt-plan-written-types-fixture.mjs';

const NAME = 'ro/caf\xe9.txt';
// A repository whose fragment 01 adds NAME, which revert then deletes, or with deletes one whose fragment deletes NAME
// and was reverted, which apply then deletes; others are committed files the fragment leaves alone.
function deletable(t, deletes, others = []) {
  const repo = startRepo(t, { 'kept.txt': 'before\n', 'ro/stay.txt': 'stay\n' });
  for (const name of others) writeFileSync(raw(repo, name), 'other\n');
  if (deletes) writeFileSync(raw(repo, NAME), 'one\n');
  for (const args of [['add', '-A'], ['commit', '-q', '--allow-empty', '-m', 'ro']]) ok(repo.git(...args));
  const made = { repo, ...patchPlan(repo, ['01']) };
  record(made, () => {
    if (deletes) {
      remove(repo, NAME);
    } else {
      writeFileSync(raw(repo, NAME), 'one\n');
      // Staged, since --include cannot pass a name that is no UTF-8.
      ok(repo.git('add', '--', 'ro'));
    }
  });
  if (deletes) ok(from(repo, '.', {}, 'revert', '01'));
  return made;
}

for (const [script, deletes, success] of [['revert', false, /01: reverted\./], ['apply', true, /01: applied\./]]) {
  test(`prompt-plan written deletions: ${script} says that a file of a name that is no UTF-8, which git could not delete, still stands`, { skip: linux || unwritable }, (t) => {
    const made = deletable(t, deletes);
    const result = locked(made.repo, {}, script);
    partial(result);
    assert.match(result.stderr, /still stand:[\s\S]*ro\/caf/);
    assert.equal(readFileSync(raw(made.repo, NAME), 'utf8'), 'one\n');
  });

  test(`prompt-plan written deletions: ${script} deletes a file of a name that is no UTF-8`, { skip: linux }, (t) => {
    const made = deletable(t, deletes);
    const result = from(made.repo, '.', {}, script, '01');
    ok(result);
    assert.match(result.stdout, success);
    assert.equal(existsSync(raw(made.repo, NAME)), false);
  });
}

// Both names read as the same text. apply then refuses what would follow, so only revert deletes one beside the other.
test('prompt-plan written deletions: revert takes no other name that reads alike for the file it deletes', { skip: linux }, (t) => {
  const made = deletable(t, false, ['ro/caf\xe8.txt']);
  const reverted = from(made.repo, '.', {}, 'revert', '01');
  ok(reverted);
  assert.match(reverted.stdout, /01: reverted\./);
  assert.equal(existsSync(raw(made.repo, NAME)), false);
  assert.equal(readFileSync(raw(made.repo, 'ro/caf\xe8.txt'), 'utf8'), 'other\n');
});
