// The evidence of a final run goes stale with any change to a file whose name is no UTF-8, or holds a colon or a
// backslash, also between two names that read alike, and when a submodule never initialized is initialized or moved.

import assert from 'node:assert/strict';
import { mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { WINDOWS } from './support.mjs';
import { close, commit, identity, planned, put, stale, submodule } from './prompt-plan-evidence-fixture.mjs';
import { linux, ok, raw, remove } from './prompt-plan-written-types-fixture.mjs';

const [FIRST, LAST] = ['n\xe8.txt', 'n\xe9.txt'];
const move = (repo, from, to) => renameSync(raw(repo, from), raw(repo, to));
const punctuated = WINDOWS && 'Windows takes no such file name';

// Each group: what skips it, the files the project holds before the plan, and the changes made one after another.
const GROUPS = {
  'names that are no UTF-8 and read alike': [linux, [FIRST], [
    ['renaming one to the other', (repo) => move(repo, FIRST, LAST)],
    ['creating the other with the same contents', (repo) => put(repo, FIRST, 'one\n')],
    ['modifying the first of the two', (repo) => put(repo, FIRST, 'two\n')],
    ['exchanging their contents', (repo) => { put(repo, FIRST, 'one\n'); put(repo, LAST, 'two\n'); }],
    ['modifying the last of the two', (repo) => put(repo, LAST, 'three\n')],
    ['deleting the first of the two', (repo) => remove(repo, FIRST)],
    ['deleting the other', (repo) => remove(repo, LAST)],
  ]],
  'names with a colon or a backslash': [punctuated, ['a:b.txt', 'c\\d.txt'], [
    ['modifying the name with a colon', (repo) => put(repo, 'a:b.txt', 'two\n')],
    ['renaming it', (repo) => move(repo, 'a:b.txt', 'a:c.txt')],
    ['deleting it', (repo) => remove(repo, 'a:c.txt')],
    ['modifying the name with a backslash', (repo) => put(repo, 'c\\d.txt', 'two\n')],
    ['moving it to the path its name would spell', (repo) => { mkdirSync(join(repo.dir, 'c')); move(repo, 'c\\d.txt', 'c/d.txt'); }],
    ['creating a name with a colon', (repo) => put(repo, 'e:f.txt', 'one\n')],
    ['creating a name with a backslash', (repo) => put(repo, 'g\\h.txt', 'one\n')],
    ['deleting that one', (repo) => remove(repo, 'g\\h.txt')],
  ]],
};

// Runs the changes after a passed final run; the report calls it stale from the first, and no change leaves the identity.
async function each(made, changes) {
  close(made);
  const current = await identity(made);
  let last = current();
  assert.ok(last, 'the project has no identity');
  assert.equal(current(), last);
  for (const [i, [what, change]] of changes.entries()) {
    change(made.repo);
    const next = current();
    assert.ok(next, `${what} leaves the project with no identity`);
    assert.notEqual(next, last, `${what} goes unseen`);
    if (!i) stale(made);
    last = next;
  }
}

for (const [what, [skip, names, changes]] of Object.entries(GROUPS)) {
  for (const tracked of [true, false]) {
    test(`prompt-plan evidence stale: every change to ${tracked ? 'tracked' : 'untracked'} ${what} is seen`, { skip }, async (t) => {
      const made = planned(t, (repo) => {
        for (const name of names) put(repo, name, 'one\n');
        if (tracked) commit(repo);
      });
      await each(made, changes);
    });
  }
}

test('prompt-plan evidence stale: a submodule never initialized that is then initialized is seen', async (t) => {
  await each(planned(t, submodule), [['initializing it',
    (repo) => ok(repo.git('-c', 'protocol.file.allow=always', 'submodule', 'update', '-q', '--init'))]]);
});

test('prompt-plan evidence stale: another commit in the index for a submodule never initialized is seen', async (t) => {
  await each(planned(t, submodule), [['moving it in the index',
    (repo) => ok(repo.git('update-index', '--cacheinfo', `160000,${'1'.repeat(40)},vendor/lib`))]]);
});
