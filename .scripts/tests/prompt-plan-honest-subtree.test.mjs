// An empty or unreadable tree of a snapshot's subfolder is an unreadable snapshot: record after, restore, apply, and
// revert say so with no stack trace, never as pruned, and write nothing. git 2.47.3 lists such a tree in rev-list as a
// whole one and only warns, so record runs also with a git that answers that way. A removed one stays a pruned one.

import assert from 'node:assert/strict';
import { chmodSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, run, startRepo } from './support.mjs';
import { gitThat } from './prompt-plan-git-fixture.mjs';
import { script, unreadable } from './prompt-plan-pruned-fixture.mjs';
import { from, noStack, ok, tree } from './prompt-plan-written-types-fixture.mjs';

// A fragment up to its before record, or to its after record, that changes kept.txt and, with sub, sub/file.txt, which is
// dirty at the before record, so each snapshot's tree of sub is loose in patch/objects only.
function fragment(t, { sub, after }) {
  const repo = startRepo(t, { 'kept.txt': 'before\n', 'sub/file.txt': 'one\n' });
  const made = { repo, ...patchPlan(repo, ['01']) };
  repo.write('sub/file.txt', 'dirty\n');
  ok(made.patch('record', '01', 'before'));
  made.before = readFileSync(join(made.plan, 'patch', '01.before'), 'utf8').split('\n')[0];
  repo.write('kept.txt', 'changed\n');
  if (sub) repo.write('sub/file.txt', 'two\n');
  if (after) {
    ok(made.patch('record', '01', 'after'));
    made.after = JSON.parse(readFileSync(join(made.plan, 'patch', '01.state'), 'utf8')).afterTree;
  }
  return made;
}
// The loose object of the tree of sub in the snapshot of one side.
function subtree(made, side) {
  const objects = join(made.plan, 'patch', 'objects');
  const env = { ...process.env, GIT_OBJECT_DIRECTORY: objects, GIT_ALTERNATE_OBJECT_DIRECTORIES: join(made.repo.dir, '.git', 'objects') };
  const id = run('git', ['rev-parse', `${made[side]}:sub`], { cwd: made.repo.dir, env }).stdout.trim();
  const file = join(objects, id.slice(0, 2), id.slice(2));
  assert.ok(existsSync(file), `the ${side} tree of sub is not loose in patch/objects`);
  return file;
}
const state = ({ repo, plan }) => [tree(repo.dir), readdirSync(join(plan, 'patch')).filter((name) => /^\d\d\./.test(name)).sort()
  .map((name) => [name, readFileSync(join(plan, 'patch', name), 'base64')])];
// Refuses with nothing written; returns what it said, without the folder's random name.
function refused(made, args, env = {}) {
  const held = state(made);
  const result = from(made.repo, '.', env, ...args);
  assert.deepEqual(state(made), held, `${result.stdout}${result.stderr}`);
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  noStack(result);
  return result.stderr.replaceAll(made.repo.dir, '<repo>');
}

const DAMAGE = {
  empty: [(file) => { chmodSync(file, 0o644); writeFileSync(file, ''); }, false],
  unreadable: [(file) => chmodSync(file, 0o000), unreadable],
};
const RECORD = [['after', 'that changes the subfolder', true], ['after', 'that leaves the subfolder', false], ['restore', 'that changes the subfolder', true]];
const WRITE = ['apply', 'revert'].flatMap((name) => ['before', 'after'].map((side) => [name, side]));
const whole = (result) => assert.match(result, /could not be read from patch\/objects or the repository/);
// A fragment recorded whole, reverted where apply is to run, with the tree of sub of one side damaged.
function recorded(t, name, side, damage) {
  const made = fragment(t, { sub: true, after: true });
  if (name === 'apply') ok(made.patch('revert', '01'));
  damage(subtree(made, side));
  return made;
}
const listed = (tree) => `case " $* " in
  *" rev-list "*"--missing=print"*" ${tree} "*) echo 'error: unable to open loose object' >&2; exit 0 ;;
esac`;

for (const [kind, [damage, skip]] of Object.entries(DAMAGE)) {
  for (const [phase, how, sub] of RECORD) {
    for (const answered of [false, true]) {
      test(`prompt-plan honest subtree: record ${phase} of a fragment ${how} refuses the ${kind} tree of the before snapshot, ${answered ? 'when rev-list lists it as whole' : 'with the git at hand'}`,
        { skip: skip || (answered && script) }, (t) => {
          const made = fragment(t, { sub, after: false });
          damage(subtree(made, 'before'));
          const said = refused(made, ['record', '01', phase], answered ? gitThat(made.repo, listed(made.before)) : {});
          whole(said);
          assert.doesNotMatch(said, /pruned/);
        });
    }
  }
  for (const [name, side] of WRITE) {
    test(`prompt-plan honest subtree: ${name} refuses the ${kind} tree of the ${side} snapshot`, { skip }, (t) => {
      const said = refused(recorded(t, name, side, damage), [name, '01']);
      whole(said);
      assert.doesNotMatch(said, /pruned/);
    });
  }
}

for (const [name, side] of WRITE) {
  test(`prompt-plan honest subtree: ${name} still writes the fragment with the tree of sub of the ${side} snapshot removed`, (t) => {
    const made = recorded(t, name, side, (file) => rmSync(file, { force: true }));
    ok(made.patch(name, '01'));
    assert.equal(readFileSync(join(made.repo.dir, 'sub', 'file.txt'), 'utf8'), name === 'apply' ? 'two\n' : 'dirty\n');
  });
}
for (const phase of ['after', 'restore']) {
  test(`prompt-plan honest subtree: record ${phase} says a removed tree of the subfolder was pruned`, (t) => {
    const made = fragment(t, { sub: true, after: false });
    rmSync(subtree(made, 'before'), { force: true });
    assert.match(refused(made, ['record', '01', phase]), /pruned/);
  });
}
