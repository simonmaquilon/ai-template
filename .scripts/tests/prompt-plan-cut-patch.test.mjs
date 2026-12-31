// A fragment's patch cut inside its last file, in a header, inside a hunk, or between two hunks, must not be written:
// apply and revert refuse it and leave the working tree and the index as they were.

import assert from 'node:assert/strict';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { noStack, ok, remove, skip, tree } from './prompt-plan-written-types-fixture.mjs';

const LINES = Array.from({ length: 30 }, (_, i) => `line ${i + 1}\n`);
// What z.txt, which the patch lists last, holds before and after the fragment, or null where it is absent.
const KINDS = {
  modified: [LINES.join(''), LINES.map((line, i) => (i === 1 || i === 27 ? `edited ${line}` : line)).join('')],
  created: [null, 'one\ntwo\nthree\n'],
  deleted: ['one\ntwo\nthree\n', null],
};
function fragment(t, kind) {
  const [was, is] = KINDS[kind];
  const repo = startRepo(t, { 'a.txt': 'before\n', ...(was === null ? {} : { 'z.txt': was }) });
  const made = { repo, ...patchPlan(repo, ['01']) };
  const original = tree(repo.dir);
  ok(made.patch('record', '01', 'before'));
  repo.write('a.txt', 'after\n');
  if (is === null) remove(repo, 'z.txt');
  else repo.write('z.txt', is);
  if (was === null) ok(repo.git('add', 'z.txt'));
  ok(made.patch('record', '01', 'after'));
  return { ...made, original, changed: tree(repo.dir), file: join(made.plan, 'patch', '01.patch') };
}
const state = (repo) => [tree(repo.dir), repo.git('ls-files', '-z', '-v', '--stage').stdout];

// Where the part of z.txt starts, and where its line that starts with prefix does.
const part = (text) => text.lastIndexOf('diff --git ');
const line = (text, prefix) => text.indexOf(`\n${prefix}`, part(text)) + 1;
const firstLine = ['after its first line', (text) => text.indexOf('\n', part(text)) + 1];
const modeLine = ['after its line of modes', (text) => line(text, 'index ')];
const inHunk = (prefix) => ['inside a hunk', (text) => line(text, prefix) + 2];
const CUTS = {
  modified: [firstLine, ['inside its index line', (text) => line(text, 'index ') + 10], inHunk('+edited line 28'),
    ['between its two hunks', (text) => text.lastIndexOf('\n@@ ') + 1]],
  created: [firstLine, modeLine, inHunk('+two')],
  deleted: [firstLine, modeLine, inHunk('-two')],
};

// Only git apply -R of git 2.47 writes an executable as a plain file, which is given back; a patch that says so is damaged.
test('prompt-plan cut patch: apply refuses a patch that creates an executable as a plain file, and writes nothing', { skip }, (t) => {
  const repo = startRepo(t);
  const { plan, patch } = patchPlan(repo, ['01']);
  ok(patch('record', '01', 'before'));
  repo.write('tool.sh', 'run\n');
  chmodSync(join(repo.dir, 'tool.sh'), 0o755);
  ok(repo.git('add', 'tool.sh'));
  ok(patch('record', '01', 'after'));
  ok(patch('revert', '01'));
  const file = join(plan, 'patch', '01.patch');
  const whole = readFileSync(file, 'utf8');
  assert.match(whole, /^new file mode 100755$/m);
  writeFileSync(file, whole.replace('new file mode 100755', 'new file mode 100644'));
  const before = state(repo);
  const result = patch('apply', '01');
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  noStack(result);
  assert.deepEqual(state(repo), before);
});

for (const [kind, cuts] of Object.entries(CUTS)) {
  for (const script of ['revert', 'apply']) {
    for (const [where, end] of cuts) {
      test(`prompt-plan cut patch: ${script} refuses a patch cut ${where}, of a fragment whose last file is ${kind}, and writes nothing`, (t) => {
        const made = fragment(t, kind);
        if (script === 'apply') ok(made.patch('revert', '01'));
        const whole = readFileSync(made.file, 'utf8');
        const short = whole.slice(0, end(whole));
        assert.ok(short.length > part(whole) && short.length < whole.length, 'the cut is outside the part of z.txt');
        writeFileSync(made.file, short);
        const before = state(made.repo);
        const result = made.patch(script, '01');
        assert.deepEqual(state(made.repo), before, `${result.stdout}${result.stderr}`);
        assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
        assert.doesNotMatch(result.stdout, /reverted|applied/);
        noStack(result);
      });
    }
  }

  test(`prompt-plan cut patch: the whole patch of a fragment whose last file is ${kind} reverts and applies`, (t) => {
    const made = fragment(t, kind);
    for (const [script, expected] of [['revert', made.original], ['apply', made.changed]]) {
      ok(made.patch(script, '01'));
      assert.deepEqual(tree(made.repo.dir), expected);
    }
  });
}
