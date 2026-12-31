// A damaged pack or loose file may still hold the objects: restore must say they are unreadable, never that git gc
// pruned them, and must go on saying pruned for what gc or prune did take from sound packs.

import assert from 'node:assert/strict';
import { chmodSync, existsSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { gitThat } from './prompt-plan-git-fixture.mjs';
import { recorded, refused, script, silentlyMissing, unreadable } from './prompt-plan-pruned-fixture.mjs';
import { from, noStack, ok, skip } from './prompt-plan-written-types-fixture.mjs';

// The before record of a clean tree, which is the last commit's.
function before(repo) {
  const made = patchPlan(repo, ['01']);
  ok(made.patch('record', '01', 'before'));
  return { repo, ...made, tree: readFileSync(join(made.plan, 'patch', '01.before'), 'utf8').split('\n')[0] };
}
const packs = (repo) => join(repo.dir, '.git', 'objects', 'pack');
// A repository whose history is one pack, which alone holds the before tree, and then a change a restore would undo.
function packed(t) {
  const repo = startRepo(t, { 'kept.txt': 'before\n', 'd/x.txt': 'x\n' });
  ok(repo.git('gc', '-q'));
  const made = before(repo);
  for (const store of [join(repo.dir, '.git'), join(made.plan, 'patch')]) {
    assert.equal(existsSync(join(store, 'objects', made.tree.slice(0, 2), made.tree.slice(2))), false, 'the before tree is loose');
  }
  repo.write('kept.txt', 'changed\n');
  const file = (end) => join(packs(repo), readdirSync(packs(repo)).find((name) => name.endsWith(end)));
  return { ...made, file };
}
const restore = (made, env = {}) => from(made.repo, '.', env, 'record', '01', 'restore');
const unread = (result, made) => assert.doesNotMatch(refused(result, made, /could not be read/), /pruned/);
const damage = (made, end, change) => {
  const bytes = change(readFileSync(made.file(end)));
  chmodSync(made.file(end), 0o644);
  writeFileSync(made.file(end), bytes);
};
// Zeroes the first byte of the compressed data, past its type and size, of what the before tree holds at path.
const spoil = (made, path) => damage(made, '.pack', (bytes) => {
  const id = made.repo.git('rev-parse', `${made.tree}:${path}`).stdout.trim();
  const row = made.repo.git('verify-pack', '-v', made.file('.idx')).stdout.split('\n').map((line) => line.split(/\s+/)).find(([first]) => first === id);
  assert.equal(row?.length, 5, `${path || 'the tree'} is not stored whole in the pack`);
  let at = Number(row[4]);
  while (bytes[at] & 0x80) at += 1;
  bytes[at + 1] = 0;
  return bytes;
});
// The index then names another object where the tree was, of which rev-list says nothing; verify-pack refuses it.
const renamed = (made) => damage(made, '.idx', (bytes) => {
  bytes[bytes.indexOf(Buffer.from(made.tree, 'hex')) + 19] ^= 1;
  return bytes;
});
const DAMAGE = {
  'an empty pack': (made) => damage(made, '.pack', () => Buffer.alloc(0)),
  'a pack with an empty index': (made) => damage(made, '.idx', () => Buffer.alloc(0)),
  'a pack cut to half': (made) => damage(made, '.pack', (bytes) => bytes.subarray(0, bytes.length >> 1)),
  'a pack cut to its header': (made) => damage(made, '.pack', (bytes) => bytes.subarray(0, 12)),
  'a pack of garbage': (made) => damage(made, '.pack', (bytes) => Buffer.alloc(bytes.length, 7)),
  'a pack with an index of garbage': (made) => damage(made, '.idx', (bytes) => Buffer.alloc(bytes.length, 7)),
  'a pack whose index holds another name for it': renamed,
  'a pack that lost its index': (made) => rmSync(made.file('.idx')),
  'a pack that left its index alone': (made) => rmSync(made.file('.pack')),
  'a pack where it is corrupt': (made) => spoil(made, ''),
  'a pack where a folder of it is corrupt': (made) => spoil(made, 'd'),
};

for (const [what, harm] of Object.entries(DAMAGE)) {
  test(`prompt-plan pruned packs: a before tree in ${what} is unreadable, not pruned`, (t) => {
    const made = packed(t);
    harm(made);
    unread(restore(made), made);
  });
}

test('prompt-plan pruned packs: a corrupt packed file of the before tree is refused as unreadable, with no stack trace', (t) => {
  const made = packed(t);
  spoil(made, 'kept.txt');
  const result = restore(made);
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  noStack(result);
  assert.match(result.stderr, /could not be read|unable to read/);
  assert.doesNotMatch(result.stderr, /pruned/);
  assert.equal(readFileSync(join(made.repo.dir, 'kept.txt'), 'utf8'), 'changed\n');
});

for (const answered of [false, true]) {
  const git = answered ? 'when rev-list lists it as missing' : 'with the git at hand';
  for (const end of ['.pack', '.idx']) {
    test(`prompt-plan pruned packs: a before tree in a pack whose ${end} nobody can read is unreadable, not pruned, ${git}`,
      { skip: unreadable || (answered && script) }, (t) => {
        const made = packed(t);
        chmodSync(made.file(end), 0o000);
        unread(restore(made, answered ? gitThat(made.repo, silentlyMissing(made.tree)) : {}), made);
      });
  }
  test(`prompt-plan pruned packs: a before tree whose loose file is a link to nothing is unreadable, not pruned, ${git}`,
    { skip: skip || (answered && script) }, (t) => {
      const made = recorded(t);
      rmSync(made.object, { force: true });
      symlinkSync('nowhere', made.object);
      unread(restore(made, answered ? gitThat(made.repo, silentlyMissing(made.tree)) : {}), made);
    });
}

// A git that fails for another reason than the tree, with the status it answers a bad object with.
test('prompt-plan pruned packs: a before tree that rev-list fails to walk for another reason is unreadable, not pruned', { skip: script }, (t) => {
  const made = packed(t);
  const failing = `case " $* " in
  *" rev-list "*"--missing=print"*" ${made.tree} "*) echo 'fatal: unable to read another object' >&2; exit 128 ;;
esac`;
  const said = refused(restore(made, gitThat(made.repo, failing)), made, /unable to read another object/);
  assert.doesNotMatch(said, /pruned/);
});

test('prompt-plan pruned packs: a before tree that git gc pruned beside healthy packs is still said to be pruned', (t) => {
  const repo = startRepo(t);
  repo.write('kept.txt', 'second\n');
  ok(repo.git('commit', '-q', '-a', '-m', 'second'));
  const made = before(repo);
  repo.write('kept.txt', 'third\n');
  for (const args of [['commit', '-q', '-a', '--amend', '-m', 'third'], ['reflog', 'expire', '--expire=now', '--all'], ['gc', '-q', '--prune=now']]) ok(repo.git(...args));
  assert.notEqual(repo.git('cat-file', '-e', made.tree).status, 0, 'gc kept the before tree');
  assert.ok(readdirSync(packs(repo)).some((name) => name.endsWith('.pack')), 'no pack stands');
  repo.write('kept.txt', 'changed\n');
  refused(restore(made), made, /pruned/);
});

test('prompt-plan pruned packs: a staged file that git pruned beside two healthy packs is still said to be pruned', (t) => {
  const repo = startRepo(t);
  ok(repo.git('gc', '-q'));
  repo.write('kept.txt', 'second\n');
  for (const args of [['commit', '-q', '-a', '-m', 'second'], ['repack', '-q']]) ok(repo.git(...args));
  repo.write('staged.txt', 'staged\n');
  ok(repo.git('add', 'staged.txt'));
  const made = before(repo);
  const blob = repo.git('rev-parse', ':staged.txt').stdout.trim();
  for (const args of [['rm', '-q', '-f', 'staged.txt'], ['prune', '--expire=now']]) ok(repo.git(...args));
  assert.notEqual(repo.git('cat-file', '-e', blob).status, 0, 'prune kept the staged file');
  assert.equal(readdirSync(packs(repo)).filter((name) => name.endsWith('.pack')).length, 2);
  repo.write('kept.txt', 'changed\n');
  refused(restore(made), made, new RegExp(`pruned[\\s\\S]*${blob}`));
});
