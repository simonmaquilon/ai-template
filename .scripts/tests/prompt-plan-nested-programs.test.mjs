// A submodule's configuration can name programs, such as a file system monitor or a clean filter, that git status there
// starts. The before record and an interim run leave them alone, and the after record says of a submodule it did not ask
// that it may hold uncommitted work.

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { planned } from './prompt-plan-evidence-fixture.mjs';
import { programs } from './prompt-plan-nested-fixture.mjs';
import { ok } from './prompt-plan-written-types-fixture.mjs';

function recording(t) {
  const repo = startRepo(t);
  const witnesses = programs(repo);
  return { repo, ...witnesses, ...patchPlan(repo, ['01']) };
}

test('prompt-plan nested programs: record before starts no program that a submodule names', (t) => {
  const { patch, started, control } = recording(t);
  ok(patch('record', '01', 'before'));
  assert.deepEqual(started(), []);
  control();
});

test('prompt-plan nested programs: an interim run starts no program that a submodule names', (t) => {
  let witnesses;
  const { plan, node } = planned(t, (repo) => {
    witnesses = programs(repo);
  });
  writeFileSync(join(plan, 'check', '02-check.mjs'), "import { condition, runChecks } from './lib.mjs';\nrunChecks('02', [condition('C2', 'holds', true)]);\n");
  writeFileSync(join(plan, 'build', '02-step.md'), '# 02\n<!-- check: required -->\n');
  witnesses.touch();
  ok(node('all.mjs', '02'));
  assert.deepEqual(witnesses.started(), []);
  witnesses.control();
});

test('prompt-plan nested programs: record after says a clean submodule with a filter attribute may hold uncommitted work', (t) => {
  const { repo, patch, touch, started } = recording(t);
  ok(patch('record', '01', 'before'));
  repo.write('kept.txt', 'after\n');
  touch();
  const result = patch('record', '01', 'after');
  ok(result);
  // The one submodule listed there, and neither is said to have work.
  assert.match(result.stdout, /nested repositories that may hold uncommitted work of their own[^\n]*:\n {2}vendor\/filter\n(?! )/);
  assert.doesNotMatch(result.stdout, /nested repositories with uncommitted work of their own/);
  assert.deepEqual(started(), []);
});
