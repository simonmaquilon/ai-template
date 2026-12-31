// A store that a repository borrows objects from, as git clone --shared leaves it, may still hold what git cannot read
// there once it is damaged: restore must say it is unreadable, never that git gc pruned it.

import assert from 'node:assert/strict';
import { chmodSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, run, startRepo } from './support.mjs';
import { gitThat } from './prompt-plan-git-fixture.mjs';
import { refused, script, silentlyMissing } from './prompt-plan-pruned-fixture.mjs';
import { from, ok } from './prompt-plan-written-types-fixture.mjs';

const damage = (path, change) => {
  const bytes = change(readFileSync(path));
  chmodSync(path, 0o644);
  writeFileSync(path, bytes);
};
// The object store of the source: whether it is packed, and the damage of what holds the before tree there.
const DAMAGE = {
  'an empty loose object': [false, (objects, tree) => damage(join(objects, tree.slice(0, 2), tree.slice(2)), () => '')],
  'a pack cut to half': [true, (objects) => {
    const pack = readdirSync(join(objects, 'pack')).find((name) => name.endsWith('.pack'));
    damage(join(objects, 'pack', pack), (bytes) => bytes.subarray(0, bytes.length >> 1));
  }],
};

// A clone that shares its source's objects, with a before record of its clean tree, which only the source holds, and
// then a change that a restore would undo.
function borrowed(t, packed) {
  const source = startRepo(t, { 'kept.txt': 'before\n', 'd/x.txt': 'x\n' });
  if (packed) ok(source.git('gc', '-q'));
  const dir = join(source.dir, '.temp', 'clone');
  ok(run('git', ['clone', '-q', '--shared', '-c', 'core.autocrlf=false', source.dir, dir]));
  const { plan, patch } = patchPlan({ dir }, ['01']);
  ok(patch('record', '01', 'before'));
  const tree = readFileSync(join(plan, 'patch', '01.before'), 'utf8').split('\n')[0];
  writeFileSync(join(dir, 'kept.txt'), 'changed\n');
  return { repo: { dir }, tree, objects: join(source.dir, '.git', 'objects') };
}

for (const [what, [packed, harm]] of Object.entries(DAMAGE)) {
  for (const answered of [false, true]) {
    test(`prompt-plan pruned borrowed: a before tree in ${what} of a borrowed store is unreadable, not pruned, ${answered ? 'when rev-list lists it as missing' : 'with the git at hand'}`,
      { skip: answered && script }, (t) => {
        const made = borrowed(t, packed);
        harm(made.objects, made.tree);
        const env = answered ? gitThat(made.repo, silentlyMissing(made.tree)) : {};
        assert.doesNotMatch(refused(from(made.repo, '.', env, 'record', '01', 'restore'), made, /could not be read/), /pruned/);
      });
  }
}
