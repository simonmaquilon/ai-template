// Two new files of names that read alike and hold the same: NN.state lists one, and its entry fits the patch's part of
// either, so only the tree left, or the index without both trees, tells that a patch cut between them lost the last one.

import assert from 'node:assert/strict';
import { chmodSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { prune, unreadable } from './prompt-plan-pruned-fixture.mjs';
import { linux, noStack, ok, raw, tree } from './prompt-plan-written-types-fixture.mjs';

// The index keeps both names as the record has them after the fragment.
function twins(t) {
  const repo = startRepo(t);
  const { plan, patch } = patchPlan(repo, ['01']);
  const original = tree(repo.dir);
  ok(patch('record', '01', 'before'));
  for (const name of ['n\xe8.txt', 'n\xe9.txt']) writeFileSync(raw(repo, name), 'new\n');
  ok(repo.git('add', '--', 'n*'));
  ok(patch('record', '01', 'after'));
  return { repo, plan, patch, original, changed: tree(repo.dir), file: join(plan, 'patch', '01.patch') };
}
// apply starts from a revert made while the trees still stood.
function without(t, script, sides) {
  const made = twins(t);
  if (script === 'apply') ok(made.patch('revert', '01'));
  prune(made, sides);
  return made;
}
const state = (repo) => [tree(repo.dir), repo.git('ls-files', '-z', '-v', '--stage').stdout];
const PRUNED = { 'the before tree': ['before'], 'the after tree': ['after'], 'both trees': ['before', 'after'] };

for (const script of ['revert', 'apply']) {
  for (const [what, sides] of Object.entries(PRUNED)) {
    test(`prompt-plan pruned cut: ${script} writes a sound patch of two names that read alike, without ${what}`, { skip: linux }, (t) => {
      const made = without(t, script, sides);
      ok(made.patch(script, '01'));
      assert.deepEqual(tree(made.repo.dir), script === 'apply' ? made.changed : made.original);
    });
    test(`prompt-plan pruned cut: ${script} refuses a patch cut between two names that read alike, without ${what}, and writes nothing`, { skip: linux }, (t) => {
      const made = without(t, script, sides);
      const text = readFileSync(made.file, 'latin1');
      writeFileSync(made.file, text.slice(0, text.lastIndexOf('diff --git ')), 'latin1');
      const held = state(made.repo);
      const result = made.patch(script, '01');
      assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
      noStack(result);
      assert.match(result.stderr, /Fragment 01: its patch is incomplete/);
      assert.doesNotMatch(result.stderr, /filter/i);
      assert.deepEqual(state(made.repo), held);
    });
  }
}

// Without both trees the patch is what says which files the record's names are, so losing it must be told as such.
function single(t) {
  const repo = startRepo(t);
  const { plan, patch } = patchPlan(repo, ['01']);
  ok(patch('record', '01', 'before'));
  repo.write('kept.txt', 'after\n');
  ok(patch('record', '01', 'after'));
  return { repo, plan, patch, file: join(plan, 'patch', '01.patch') };
}
const LOST = { missing: [(file) => rmSync(file)], unreadable: [(file) => chmodSync(file, 0o000), unreadable] };

for (const script of ['revert', 'apply']) {
  for (const [what, [lose, skip]] of Object.entries(LOST)) {
    test(`prompt-plan pruned cut: ${script} says the fragment's patch is ${what}, without both trees, and writes nothing`, { skip }, (t) => {
      const made = single(t);
      if (script === 'apply') ok(made.patch('revert', '01'));
      prune(made, ['before', 'after']);
      lose(made.file);
      const held = state(made.repo);
      const result = made.patch(script, '01');
      const said = result.stderr.replaceAll(made.repo.dir, '<repo>');
      assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
      noStack(result);
      assert.doesNotMatch(said, /filter/i);
      assert.match(said, /Fragment 01|01\.patch/);
      assert.match(said, /patch[^\n]*(missing|read)|(missing|read)[^\n]*patch/i);
      assert.deepEqual(state(made.repo), held);
    });
  }
}
