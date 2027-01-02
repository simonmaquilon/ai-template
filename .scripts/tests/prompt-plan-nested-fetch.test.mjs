// A nested repository cloned in part can lack an object that reading its state needs. Its configuration can name programs
// that a fetch of that object starts, so neither the stop hook, which runs unasked, nor the final run lets git fetch it:
// the state cannot be read, and the run says so. An object git needs for nothing changes nothing.

import assert from 'node:assert/strict';
import { cpSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';
import { close, identity, planned } from './prompt-plan-evidence-fixture.mjs';
import { partialNested } from './prompt-plan-nested-fixture.mjs';
import { noStack, ok } from './prompt-plan-written-types-fixture.mjs';

const BUNDLED = '.agents/skills/prompt-plan/scripts/node';
const LACKING = /lacks an object that reading its state needs/;

// A closed plan beside that nested repository, written in the session's turn, as the stop hook evaluates it.
function closed(t, prepare) {
  let nested;
  const made = planned(t, (repo) => {
    nested = partialNested(repo);
    prepare(repo);
  });
  const { repo, plan, patch, node } = made;
  ok(patch('record', '01', 'before'));
  repo.write('kept.txt', 'after\n');
  ok(node('01-check.mjs'));
  ok(patch('record', '01', 'after'));
  close(made);
  mkdirSync(join(repo.dir, BUNDLED), { recursive: true });
  for (const name of ['check-report.mjs', 'check-state.mjs']) cpSync(join(ROOT, BUNDLED, name), join(repo.dir, BUNDLED, name));
  const input = JSON.stringify({ session_id: 's1', hook_event_name: 'Stop' });
  const stop = (...args) => repo.script('check-plan-stop.mjs', args, input);
  ok(stop('--turn-start'));
  const past = new Date(Date.now() - 60_000);
  utimesSync(join(repo.dir, '.temp', 'check-plan-stop', 's1'), past, past);
  writeFileSync(join(plan, 'review', 'times.log'), '2026-11-16T10:00:00Z\t01\tStep\n');
  return { ...made, nested, stop };
}

const LOST = [
  ['the tree of a folder its sparse index leaves out', 'deep', () => {}, ['ls-files', '--stage']],
  ['the .gitignore it leaves off the disk in a folder that stands', 'deep/.gitignore',
    (repo) => repo.write('nested/deep/new.txt', 'new\n'), ['ls-files', '--others', '--exclude-standard']],
];

for (const [what, path, prepare, needs] of LOST) {
  test(`prompt-plan nested fetch: neither the stop hook nor the final run fetches ${what}`, (t) => {
    const { repo, node, nested, stop } = closed(t, prepare);
    nested.lose(path);
    const stopped = stop();
    ok(stopped);
    assert.equal(nested.fetch.ran(), false, `the stop hook let git fetch: ${stopped.stdout}`);
    assert.match(stopped.stdout, /final-run\.json/, 'the stop hook did not evaluate the plan');
    const final = node('all.mjs', '--final');
    assert.equal(nested.fetch.ran(), false, `the final run let git fetch: ${final.stderr}`);
    assert.equal(final.status, 1, `${final.stdout}${final.stderr}`);
    noStack(final);
    assert.match(final.stderr, LACKING);
    // What shows that git would fetch here, where nothing keeps it from it.
    repo.git('-C', 'nested', ...needs);
    assert.equal(nested.fetch.ran(), true, 'plain git fetches nothing here, so the test proves nothing');
  });
}

// With a full index, since git checks the objects of a sparse index as it expands it.
test('prompt-plan nested fetch: the state stays as it was without the blob of a .gitignore deleted from the disk', async (t) => {
  let nested;
  const made = planned(t, (repo) => {
    nested = partialNested(repo);
    nested.run('sparse-checkout', 'disable');
  });
  rmSync(join(made.repo.dir, 'nested', '.gitignore'));
  const state = await identity(made);
  const held = state();
  assert.equal(typeof held, 'string');
  nested.lose('.gitignore');
  assert.equal(state(), held);
  assert.equal(nested.fetch.ran(), false);
});
