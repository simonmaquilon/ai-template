// A file adopted with --include whose name holds U+FFFD, which a patch cut before it loses: without both trees, and with
// no such file in the index, the record alone can tell that the patch is not whole. With a later name in the index that
// reads like one of the patch's, what revert and apply write, and what a refusal proposes.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, run, startRepo } from './support.mjs';
import { prune } from './prompt-plan-pruned-fixture.mjs';
import { linux, noStack, ok, raw, tree } from './prompt-plan-written-types-fixture.mjs';

const ADOPTED = 'n\ufffd.txt';
// The file the patch keeps beside the adopted one. The one that reads like it sorts before it and holds the same, so what
// the record lists of the adopted file fits it too, and the adopted list is what says that a later such name is missing.
const BESIDE = [['another file', 'kept.txt', false], ['a name that reads alike', 'n\xe8.txt', linux]];

// A recorded fragment that writes the file beside, which the index tracks, and adopts the other.
function adopted(t, beside) {
  const repo = startRepo(t);
  const { plan, patch } = patchPlan(repo, ['01']);
  const original = tree(repo.dir);
  ok(patch('record', '01', 'before'));
  writeFileSync(raw(repo, beside), 'new\n');
  ok(repo.git('add', '-A'));
  repo.write(ADOPTED, 'new\n');
  ok(patch('record', '01', 'after', '--include', ADOPTED));
  return { repo, plan, patch, original, changed: tree(repo.dir), file: join(plan, 'patch', '01.patch') };
}
const state = (repo) => [tree(repo.dir), repo.git('ls-files', '-z', '-v', '--stage').stdout];

// A later name that only reads like one of the patch's and holds something else in the index makes no patch incomplete.
test('prompt-plan pruned adopted: revert and apply write an intact patch beside a later name in the index that reads alike and holds something else, without both trees', { skip: linux }, (t) => {
  const repo = startRepo(t);
  const { plan, patch } = patchPlan(repo, ['01']);
  const add = (name, text) => {
    writeFileSync(raw(repo, name), text);
    ok(repo.git('add', '--', 'n*'));
  };
  ok(patch('record', '01', 'before'));
  add('n\xe8.txt', 'new\n');
  ok(patch('record', '01', 'after'));
  add('n\xe9.txt', 'other\n');
  const changed = tree(repo.dir);
  prune({ repo, plan }, ['before', 'after']);
  for (const [script, expected] of [['revert', changed.filter((line) => !line.startsWith('n\xe8'))], ['apply', changed]]) {
    ok(patch(script, '01'));
    assert.deepEqual(tree(repo.dir), expected);
  }
});

// Where that later name holds what the fragment left, the refusal says to take it out of the index. What it proposes, a
// command or a name for the command it gives, must work as a shell takes it and run nothing the name holds.
const OFFERED = [
  ['a name that is no UTF-8', 'n\xe8.txt', 'n\xe9.txt'],
  ['a name with U+FFFD that holds a shell command', '$(touch PWNED) x\xe8', '$(touch PWNED) x\xef\xbf\xbd'],
  ['a name with U+FFFD that git would read as pathspec magic', ':(x) y\xe8', ':(x) y\xef\xbf\xbd'],
];

for (const [what, mine, twin] of OFFERED) {
  test(`prompt-plan pruned adopted: what a refusal proposes for ${what} works in a shell, and revert then writes the fragment`, { skip: linux }, (t) => {
    const repo = startRepo(t);
    const { plan, patch } = patchPlan(repo, ['01']);
    const add = (name) => {
      writeFileSync(raw(repo, name), 'new\n');
      ok(repo.git('add', '-A'));
    };
    const indexed = () => run('git', ['ls-files', '-z'], { cwd: repo.dir, encoding: 'latin1' }).stdout.split('\0').filter(Boolean);
    ok(patch('record', '01', 'before'));
    add(mine);
    ok(patch('record', '01', 'after'));
    const index = indexed();
    add(twin);
    const both = tree(repo.dir);
    prune({ repo, plan }, ['before', 'after']);
    const { status, stderr } = patch('revert', '01');
    assert.equal(status, 1, stderr);
    const lines = stderr.trimEnd().split('\n');
    const offered = lines.slice(lines.findLastIndex((line) => line.endsWith(':')) + 1).map((line) => line.trim());
    const given = stderr.match(/(git [^\n<]*)<file>/)?.[1] ?? '';
    assert.ok(offered.length, `no command or name to run:\n${stderr}`);
    for (const line of offered) {
      const command = line.includes('git ') ? line : `${given}${line}`;
      const done = run('bash', ['-c', command], { cwd: repo.dir });
      assert.equal(existsSync(join(repo.dir, 'PWNED')), false, `the shell ran what the name holds: ${command}`);
      assert.equal(done.status, 0, `${command}\n${done.stderr}`);
    }
    assert.deepEqual([indexed(), tree(repo.dir)], [index, both]);
    ok(patch('revert', '01'));
    assert.deepEqual(tree(repo.dir), both.filter((line) => !line.startsWith(`${mine} `)));
  });
}

for (const [what, beside, skip] of BESIDE) {
  test(`prompt-plan pruned adopted: revert and apply write an intact patch of an adopted U+FFFD name beside ${what}, without both trees`, { skip }, (t) => {
    const made = adopted(t, beside);
    prune(made, ['before', 'after']);
    for (const [script, expected] of [['revert', made.original], ['apply', made.changed]]) {
      ok(made.patch(script, '01'));
      assert.deepEqual(tree(made.repo.dir), expected);
    }
  });

  for (const script of ['revert', 'apply']) {
    test(`prompt-plan pruned adopted: ${script} refuses a patch that lost an adopted U+FFFD name beside ${what}, without both trees, and writes nothing`, { skip }, (t) => {
      const made = adopted(t, beside);
      // apply starts from a revert made while the trees still stood.
      if (script === 'apply') ok(made.patch('revert', '01'));
      prune(made, ['before', 'after']);
      const text = readFileSync(made.file, 'latin1');
      writeFileSync(made.file, text.slice(0, text.lastIndexOf('diff --git ')), 'latin1');
      const held = state(made.repo);
      const result = made.patch(script, '01');
      assert.deepEqual(state(made.repo), held, `${result.stdout}${result.stderr}`);
      assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
      noStack(result);
      assert.match(result.stderr, /^Fragment 01: its patch [^\n]*\b(?:damaged|incomplete|missing|corrupt|cannot be read)\b/);
    });
  }
}
