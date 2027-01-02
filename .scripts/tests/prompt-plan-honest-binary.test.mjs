// A binary patch holds a block forward and one back for each file, and git apply can do without the one back: going
// forward it never reads it, and back it takes the old contents from the object store. A patch that lost its last block
// back is cut all the same, so apply and revert refuse it before writing, also with objects pruned.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { prune } from './prompt-plan-pruned-fixture.mjs';
import { noStack, ok, remove } from './prompt-plan-written-types-fixture.mjs';

// Contents with a NUL, so git takes them for binary; the long ones differ little, so git writes their blocks as deltas.
const LONG = Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 7 ^ i >> 3) & 255));
// What z.bin, which the patch lists last, holds before and after the fragment, or null where it is absent.
const KINDS = {
  'modified, in literal blocks': [Buffer.from('\0one\0'), Buffer.from('\0two\0two\0'), 'literal'],
  'modified, in delta blocks': [LONG, Buffer.concat([LONG, Buffer.from('tail')]), 'delta'],
  created: [null, Buffer.from('\0new\0'), 'literal'],
  deleted: [Buffer.from('\0old\0'), null, 'literal'],
};
// A hash, so that a failure does not print the contents.
const binary = (repo) => {
  const file = join(repo.dir, 'z.bin');
  return existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : null;
};
function fragment(t, [was, is, block]) {
  const repo = startRepo(t);
  if (was) {
    writeFileSync(join(repo.dir, 'z.bin'), was);
    for (const args of [['add', '-A'], ['commit', '-q', '-m', 'binary']]) ok(repo.git(...args));
  }
  const made = { repo, ...patchPlan(repo, ['01']) };
  made.original = [binary(repo), 'before\n'];
  ok(made.patch('record', '01', 'before'));
  repo.write('kept.txt', 'changed\n');
  if (is) writeFileSync(join(repo.dir, 'z.bin'), is);
  else remove(repo, 'z.bin');
  if (!was) ok(repo.git('add', 'z.bin'));
  ok(made.patch('record', '01', 'after'));
  made.changed = [binary(repo), 'changed\n'];
  made.file = join(made.plan, 'patch', '01.patch');
  assert.match(readFileSync(made.file, 'latin1'), new RegExp(`^GIT binary patch\\n${block} \\d+$`, 'm'));
  return made;
}
const held = ({ repo }) => [binary(repo), readFileSync(join(repo.dir, 'kept.txt'), 'utf8')];
const state = (made) => [readdirSync(made.repo.dir).sort(), ...held(made)];
// Takes away, wherever it is loose, what z.bin held on one side.
function drop({ repo, plan }, side) {
  const id = JSON.parse(readFileSync(join(plan, 'patch', '01.state'), 'utf8')).files['z.bin'][side].split(' ')[1];
  const found = [join(repo.dir, '.git'), join(plan, 'patch')].map((store) => join(store, 'objects', id.slice(0, 2), id.slice(2))).filter(existsSync);
  assert.ok(found.length, `${id} is not loose`);
  for (const object of found) rmSync(object);
}
// The patch up to the blank line that closes the block forward of its last file, so that the block back is gone whole.
function cut({ file }) {
  const text = readFileSync(file, 'latin1');
  const end = text.indexOf('\n\n', text.lastIndexOf('\nGIT binary patch\n') + 1) + 2;
  assert.match(text.slice(end), /^(?:literal|delta) \d+\n/, 'the patch holds no block back');
  writeFileSync(file, text.slice(0, end), 'latin1');
}
// What is pruned, and the sides of z.bin that a kind must have for it.
const PRUNED = {
  'every object there': [() => {}, []],
  'the old contents pruned': [(made) => drop(made, 'before'), [0]],
  'the new contents pruned': [(made) => drop(made, 'after'), [1]],
  'both snapshot trees pruned': [(made) => prune(made, ['before', 'after']), []],
};

for (const [kind, sides] of Object.entries(KINDS)) {
  for (const script of ['apply', 'revert']) {
    for (const [what, [lose, needed]] of Object.entries(PRUNED)) {
      if (needed.some((side) => !sides[side])) continue;
      test(`prompt-plan honest binary: ${script} refuses a patch that lost its last block back, of a file ${kind}, with ${what}, and writes nothing`, (t) => {
        const made = fragment(t, sides);
        if (script === 'apply') ok(made.patch('revert', '01'));
        cut(made);
        lose(made);
        const before = state(made);
        const result = made.patch(script, '01');
        assert.deepEqual(state(made), before, `${result.stdout}${result.stderr}`);
        assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
        assert.doesNotMatch(result.stdout, /applied|reverted/);
        noStack(result);
      });
    }
  }
  for (const what of ['every object there', 'the old contents pruned']) {
    const [lose, needed] = PRUNED[what];
    if (needed.some((side) => !sides[side])) continue;
    test(`prompt-plan honest binary: the whole patch of a file ${kind} reverts and applies, with ${what}`, (t) => {
      const made = fragment(t, sides);
      lose(made);
      for (const [script, expected] of [['revert', made.original], ['apply', made.changed]]) {
        ok(made.patch(script, '01'));
        assert.deepEqual(held(made), expected);
      }
    });
  }
}
