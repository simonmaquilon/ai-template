// What a refusal blames must be what is at fault: damaged contents in the repository are not the working tree's fault, and
// a file named as a hash is no damaged binary one. A tree of the last commit that git cannot read brings no stack trace.

import assert from 'node:assert/strict';
import { chmodSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { patchPlan, run, startRepo } from './support.mjs';
import { unreadable } from './prompt-plan-pruned-fixture.mjs';
import { linux, noStack, ok, raw, tree } from './prompt-plan-written-types-fixture.mjs';

const object = (repo, revision) => {
  const id = repo.git('rev-parse', revision).stdout.trim();
  return join(repo.dir, '.git', 'objects', id.slice(0, 2), id.slice(2));
};
const DAMAGE = {
  missing: [(file) => rmSync(file), false],
  corrupt: [(file) => { chmodSync(file, 0o644); writeFileSync(file, 'damaged'); }, false],
  unreadable: [(file) => chmodSync(file, 0o000), unreadable],
};
const commit = (repo) => { for (const args of [['add', '-A'], ['commit', '-q', '-m', 'more']]) ok(repo.git(...args)); };
// Refuses with nothing written in the working tree.
function refused({ repo, patch }, script) {
  const held = tree(repo.dir);
  const result = patch(script, '01');
  assert.deepEqual(tree(repo.dir), held, `${result.stdout}${result.stderr}`);
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  noStack(result);
  return result.stderr;
}

for (const [script, revision] of [['apply', ':z.bin'], ['revert', 'HEAD:z.bin']]) {
  for (const how of ['corrupt', 'unreadable']) {
    const [damage, skip] = DAMAGE[how];
    test(`prompt-plan honest blame: ${script} blames the ${how} contents of a binary file in the repository, not the working tree`, { skip }, (t) => {
      const repo = startRepo(t);
      writeFileSync(join(repo.dir, 'z.bin'), '\0one\0');
      commit(repo);
      const made = { repo, ...patchPlan(repo, ['01']) };
      ok(made.patch('record', '01', 'before'));
      writeFileSync(join(repo.dir, 'z.bin'), '\0two\0two\0');
      ok(repo.git('add', 'z.bin'));
      ok(made.patch('record', '01', 'after'));
      if (script === 'apply') ok(made.patch('revert', '01'));
      damage(object(repo, revision));
      const [said] = refused(made, script).split('\n');
      assert.match(said, /^Fragment 01: [^\n]*\bcontents?\b[^\n]*\b(?:damaged|unreadable|corrupt)\b/);
      assert.doesNotMatch(said, /working tree/);
    });
  }
}

test('prompt-plan honest blame: revert over a text file named as the hash of its contents says nothing of damaged binary ones', (t) => {
  const repo = startRepo(t);
  const id = run('git', ['hash-object', '--stdin'], { cwd: repo.dir, input: 'one\n' }).stdout.trim();
  repo.write(id, 'one\n');
  commit(repo);
  const made = { repo, ...patchPlan(repo, ['01']) };
  ok(made.patch('record', '01', 'before'));
  ok(repo.git('rm', '-q', id));
  ok(made.patch('record', '01', 'after'));
  repo.write(id, 'other\n');
  const said = refused(made, 'revert');
  // The reason git gives names the file, and so the hash the record holds for its contents.
  assert.match(said, new RegExp(`error: ${id}: already exists in working directory`));
  assert.match(said, /^Fragment 01: its patch does not revert from the working tree/);
  assert.doesNotMatch(said, /\bbinary\b|\bdamaged\b/);
});

for (const how of ['missing', 'unreadable']) {
  const [damage, skip] = DAMAGE[how];
  test(`prompt-plan honest blame: record before says the tree of the last commit is ${how}, with no stack trace, and records nothing`, { skip }, (t) => {
    const repo = startRepo(t);
    const { plan, patch } = patchPlan(repo, ['01']);
    damage(object(repo, 'HEAD^{tree}'));
    const result = patch('record', '01', 'before');
    assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
    noStack(result);
    assert.match(result.stderr, /^Fragment 01 [^\n]*\btree\b[^\n]*\b(?:missing|read)\b/);
    assert.deepEqual(readdirSync(join(plan, 'patch')).filter((name) => /^01\./.test(name)), []);
  });

  test(`prompt-plan honest blame: record after over an untracked list of 25.0.2 writes the whole record with that tree ${how}`, { skip: linux || skip }, (t) => {
    const repo = startRepo(t);
    const { plan, patch } = patchPlan(repo, ['01']);
    const of = (name) => join(plan, 'patch', name);
    writeFileSync(raw(repo, 'n\xe8.txt'), 'mine\n');
    // A change at the before record, so that its snapshot has a tree of its own, which stays whole.
    repo.write('kept.txt', 'dirty\n');
    ok(patch('record', '01', 'before'));
    assert.notEqual(readFileSync(of('01.before'), 'utf8').split('\n')[0], repo.git('rev-parse', 'HEAD^{tree}').stdout.trim());
    // As 25.0.2 wrote the list: each name as text, and none byte for byte after a NUL.
    const names = JSON.parse(gunzipSync(readFileSync(of('01.untracked'))))
      .map((name) => (name.startsWith('\0') ? Buffer.from(name.slice(1), 'latin1').toString() : name));
    writeFileSync(of('01.untracked'), gzipSync(JSON.stringify(names)));
    repo.write('kept.txt', 'changed\n');
    damage(object(repo, 'HEAD^{tree}'));
    const result = patch('record', '01', 'after');
    ok(result);
    noStack(result);
    assert.doesNotMatch(result.stdout, /are gone now/);
    assert.match(readFileSync(of('01.patch'), 'latin1'), /^diff --git a\/kept\.txt b\/kept\.txt$/m);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(of('01.state'), 'utf8')).files), ['kept.txt']);
  });
}
