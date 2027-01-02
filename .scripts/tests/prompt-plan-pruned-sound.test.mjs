// What git gc takes from the repository after a fragment's records, its trees or its files' contents, must not stop
// apply and revert: the patch is sound, and the record and the working tree hold what they need.

import assert from 'node:assert/strict';
import { chmodSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { prune } from './prompt-plan-pruned-fixture.mjs';
import { linux, noStack, ok, raw, remove, tree } from './prompt-plan-written-types-fixture.mjs';

// A recorded fragment that edits a file, deletes one, and creates one, over a clean tree, whose tree and files the last
// commit alone holds.
function recorded(t) {
  const repo = startRepo(t, { 'kept.txt': 'before\n', 'gone.txt': 'gone\n' });
  const { patch } = patchPlan(repo, ['01']);
  const id = (name) => repo.git('rev-parse', name).stdout.trim();
  const held = { top: id('HEAD^{tree}'), blobs: [id('HEAD:kept.txt'), id('HEAD:gone.txt')] };
  const original = tree(repo.dir);
  ok(patch('record', '01', 'before'));
  repo.write('kept.txt', 'after\n');
  repo.write('new.txt', 'new\n');
  remove(repo, 'gone.txt');
  ok(repo.git('add', 'new.txt'));
  ok(patch('record', '01', 'after'));
  return { repo, patch, ...held, original, changed: tree(repo.dir) };
}
const drop = (repo, ids) => {
  for (const id of ids) rmSync(join(repo.dir, '.git', 'objects', id.slice(0, 2), id.slice(2)));
  return ids;
};
// Each takes objects away and names them.
const PRUNED = {
  "the record's tree": ({ repo, top }) => drop(repo, [top]),
  'the contents its files had before': ({ repo, blobs }) => drop(repo, blobs),
  'what git gc prunes once the history is rewritten': ({ repo, top, blobs }) => {
    for (const args of [['add', '-A'], ['commit', '-q', '--amend', '-m', 'after'], ['reflog', 'expire', '--expire=now', '--all'], ['gc', '-q', '--prune=now']]) ok(repo.git(...args));
    return [top, ...blobs];
  },
  // A damaged pack that could hold it says nothing against a tree the patch stands in for.
  "the record's tree, beside a pack that lost its index": ({ repo, top }) => {
    writeFileSync(join(repo.dir, '.git', 'objects', 'pack', `pack-${'0'.repeat(40)}.pack`), 'garbage');
    return drop(repo, [top]);
  },
};

for (const [what, take] of Object.entries(PRUNED)) {
  test(`prompt-plan pruned sound: revert and apply write a sound patch without ${what}`, (t) => {
    const made = recorded(t);
    for (const id of take(made)) assert.notEqual(made.repo.git('cat-file', '-e', id).status, 0, `${id} is still there`);
    for (const [script, expected] of [['revert', made.original], ['apply', made.changed]]) {
      ok(made.patch(script, '01'));
      assert.deepEqual(tree(made.repo.dir), expected);
    }
  });
}

// A previous content that still stands in the repository, damaged: git writes it anew only where it cannot see it there.
test('prompt-plan pruned sound: revert and apply write a sound patch with the previous contents damaged, not pruned', (t) => {
  const made = recorded(t);
  for (const id of made.blobs) {
    const object = join(made.repo.dir, '.git', 'objects', id.slice(0, 2), id.slice(2));
    chmodSync(object, 0o644);
    writeFileSync(object, 'damaged');
    assert.notEqual(made.repo.git('cat-file', '-p', id).status, 0, `${id} can still be read`);
  }
  for (const [script, expected] of [['revert', made.original], ['apply', made.changed]]) {
    ok(made.patch(script, '01'));
    assert.deepEqual(tree(made.repo.dir), expected);
  }
});

// Without the before tree the patch says the names, quoted and escaped where they hold a tab or a byte that is no UTF-8.
test("prompt-plan pruned sound: revert and apply write a sound patch without the record's tree, of a name with a tab that is no UTF-8", { skip: linux }, (t) => {
  const repo = startRepo(t);
  writeFileSync(raw(repo, 'a\tb\xe9.txt'), 'one\n');
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'held']]) ok(repo.git(...args));
  const { plan, patch } = patchPlan(repo, ['01']);
  const original = tree(repo.dir);
  ok(patch('record', '01', 'before'));
  writeFileSync(raw(repo, 'a\tb\xe9.txt'), 'two\n');
  ok(patch('record', '01', 'after'));
  const changed = tree(repo.dir);
  prune({ repo, plan }, ['before']);
  for (const [script, expected] of [['revert', original], ['apply', changed]]) {
    ok(patch(script, '01'));
    assert.deepEqual(tree(repo.dir), expected);
  }
});

// A file held before, whose mode alone the fragment changes, and one it creates, of names that read alike, so NN.state
// lists only the one sorting last.
function alike(t, [held, added]) {
  const repo = startRepo(t);
  writeFileSync(raw(repo, held), 'held\n');
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'held']]) ok(repo.git(...args));
  const { plan, patch } = patchPlan(repo, ['01']);
  const original = tree(repo.dir);
  ok(patch('record', '01', 'before'));
  writeFileSync(raw(repo, added), 'added\n');
  chmodSync(raw(repo, held), 0o755);
  ok(repo.git('add', '--', 'n*'));
  ok(patch('record', '01', 'after'));
  return { repo, plan, patch, original, changed: tree(repo.dir), file: join(plan, 'patch', '01.patch') };
}
// The same with the record's trees of those sides pruned; apply starts from a revert made while they still stood.
function without(t, script, names, sides = ['before']) {
  const made = alike(t, names);
  if (script === 'apply') ok(made.patch('revert', '01'));
  prune(made, sides);
  return made;
}
const PRUNED_TREES = { "the record's before tree": ['before'], "the record's after tree": ['after'], 'both trees of the record': ['before', 'after'] };
const FIRST = ['the new one sorting first', ['n\xe9.sh', 'n\xe8.sh']];
const LAST = ['the new one sorting last', ['n\xe8.sh', 'n\xe9.sh']];
const CUTS = { 'before its last file': (text) => text.lastIndexOf('diff --git '), 'before its first file': (text) => text.indexOf('diff --git ') };
const state = (repo) => [tree(repo.dir), repo.git('ls-files', '-z', '-v', '--stage').stdout];

for (const [script, [order, names]] of [['revert', FIRST], ['revert', LAST], ['apply', FIRST]]) {
  const what = `a mode change and a new file of names that read alike, ${order}`;
  for (const [trees, sides] of Object.entries(PRUNED_TREES)) {
    test(`prompt-plan pruned sound: ${script} writes a sound patch without ${trees}, of ${what}`, { skip: linux }, (t) => {
      const made = without(t, script, names, sides);
      ok(made.patch(script, '01'));
      assert.deepEqual(tree(made.repo.dir), script === 'apply' ? made.changed : made.original);
    });
  }
  for (const [cut, at] of Object.entries(CUTS)) {
    test(`prompt-plan pruned sound: ${script} refuses a patch cut ${cut}, and writes nothing, of ${what}`, { skip: linux }, (t) => {
      const made = without(t, script, names);
      const text = readFileSync(made.file, 'latin1');
      writeFileSync(made.file, text.slice(0, at(text)), 'latin1');
      const held = state(made.repo);
      const result = made.patch(script, '01');
      assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
      noStack(result);
      assert.deepEqual(state(made.repo), held);
    });
  }
}
