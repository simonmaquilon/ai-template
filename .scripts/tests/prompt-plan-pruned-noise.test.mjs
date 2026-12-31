// What git says beside its answer, such as a broken line of objects/info/alternates or the trace GIT_TRACE asks for, must
// neither hide that a tree was pruned nor refuse a healthy clone, and a folder of objects nobody can enter is no pruning.

import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { patchPlan, run, startRepo } from './support.mjs';
import { gitThat } from './prompt-plan-git-fixture.mjs';
import { REASON, badObject, recorded, refused, script, unreadable } from './prompt-plan-pruned-fixture.mjs';
import { from, ok } from './prompt-plan-written-types-fixture.mjs';

function breakAlternates(dir) {
  mkdirSync(join(dir, '.git', 'objects', 'info'), { recursive: true });
  writeFileSync(join(dir, '.git', 'objects', 'info', 'alternates'), '/nonexistent-ppl/objects\n');
}

test('prompt-plan pruned: a healthy partial clone restores although a line of its alternates is broken', (t) => {
  const source = startRepo(t, { 'in/i.txt': 'in\n', 'out/o.txt': 'out\n' });
  ok(source.git('config', 'uploadpack.allowFilter', 'true'));
  const dir = join(source.dir, '.temp', 'clone');
  ok(run('git', ['clone', '-q', '-c', 'core.autocrlf=false', '--filter=blob:none', '--sparse', pathToFileURL(source.dir).href, dir]));
  ok(run('git', ['sparse-checkout', 'set', 'in'], { cwd: dir }));
  breakAlternates(dir);
  const { plan, patch } = patchPlan({ dir }, ['01']);
  ok(patch('record', '01', 'before'));
  const tree = readFileSync(join(plan, 'patch', '01.before'), 'utf8').split('\n')[0];
  const listed = run('git', ['rev-list', '--objects', '--missing=print', tree], { cwd: dir });
  assert.match(listed.stdout, /^\?/m, 'no object is missing from the clone');
  assert.match(listed.stderr, /^error: [^\n]*nonexistent-ppl/m, 'git says nothing about the broken line');
  writeFileSync(join(dir, 'in', 'i.txt'), 'changed\n');
  const restored = patch('record', '01', 'restore');
  ok(restored);
  assert.match(restored.stdout, /restored to its initial state/);
  assert.equal(readFileSync(join(dir, 'in', 'i.txt'), 'utf8'), 'in\n');
});

test('prompt-plan pruned: a removed before tree is said to be pruned although a line of the alternates is broken', (t) => {
  const made = recorded(t);
  breakAlternates(made.repo.dir);
  rmSync(made.object, { force: true });
  refused(from(made.repo, '.', {}, 'record', '01', 'restore'), made, /pruned/);
});

test('prompt-plan pruned: an empty before tree is not said to be pruned although a line of the alternates is broken', (t) => {
  const made = recorded(t);
  breakAlternates(made.repo.dir);
  chmodSync(made.object, 0o644);
  writeFileSync(made.object, '');
  assert.doesNotMatch(refused(from(made.repo, '.', {}, 'record', '01', 'restore'), made, REASON), /pruned/);
});

for (const answered of [false, true]) {
  const git = answered ? 'when rev-list calls it a bad object' : 'with the git at hand';
  test(`prompt-plan pruned: a removed before tree is said to be pruned with GIT_TRACE=1, ${git}`, { skip: answered && script }, (t) => {
    const made = recorded(t);
    rmSync(made.object, { force: true });
    const env = { ...(answered ? gitThat(made.repo, badObject(made.tree)) : {}), GIT_TRACE: '1' };
    refused(from(made.repo, '.', env, 'record', '01', 'restore'), made, /pruned/);
  });

  test(`prompt-plan pruned: a before tree in a folder nobody can enter is not said to be pruned, ${git}`, { skip: unreadable || (answered && script) }, (t) => {
    const made = recorded(t);
    const env = answered ? gitThat(made.repo, badObject(made.tree)) : {};
    chmodSync(dirname(made.object), 0o000);
    let result;
    try {
      result = from(made.repo, '.', env, 'record', '01', 'restore');
    } finally {
      chmodSync(dirname(made.object), 0o755);
    }
    const said = refused(result, made, /./);
    assert.doesNotMatch(said, /pruned/);
    assert.match(said, /could not be read|permission denied|EACCES/i);
  });
}
