import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { recorded } from './prompt-plan-red-fixture.mjs';

test('prompt-plan red: tests-only work matches the before state and preserves full redacted process output', (t) => {
  const { names, outcome, plan, red } = recorded(t);
  const result = red();
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  const json = outcome();
  assert.equal(json.status, 'red');
  assert.equal(json.exit, 1);
  assert.equal(json.before, json.after);
  assert.deepEqual(json.testPaths, ['behavior.test.mjs']);
  const log = readFileSync(join(plan, 'review', names().find((name) => name.endsWith('.log'))), 'utf8');
  assert.match(log, /BEGIN full stdout\ntoken=\[REDACTED\]/);
  assert.match(log, /EXPECTED behavior assertion\nEND full stderr/);
  assert.doesNotMatch(log, /synthetic-red-token/);
});

test('prompt-plan record: cannot finish a fragment whose required check is missing', (t) => {
  const { after, plan } = recorded(t, { change: false });
  writeFileSync(join(plan, 'build', '01-step.md'), '# 01\n<!-- check: required -->\n');
  rmSync(join(plan, 'check', '01-check.mjs'));
  const result = after();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /required check.*missing/);
  assert.equal(existsSync(join(plan, 'patch', '01.state')), false);
});

test('prompt-plan red: refuses a product change or test path outside the declared test files before running', (t) => {
  const { names, red, repo } = recorded(t);
  assert.equal(red('EXPECTED behavior assertion', 'kept.txt').status, 2);
  repo.write('kept.txt', 'feature already changed');
  const result = red();
  assert.equal(result.status, 2, result.stdout);
  assert.match(result.stderr, /before state/);
  assert.deepEqual(names(), []);
});

test('prompt-plan red: a different failure is preserved as unverified evidence', (t) => {
  const { outcome, red } = recorded(t);
  const result = red('UNRELATED error');
  assert.equal(result.status, 1);
  assert.equal(outcome().status, 'unverified');
});

test('prompt-plan red: a test declaration added after record before cannot exclude implementation changes', (t) => {
  const { names, plan, red, repo } = recorded(t, { change: false });
  writeFileSync(join(plan, 'build', '01-step.md'), '# 01\n<!-- test-path: kept.txt -->\n');
  repo.write('kept.txt', 'implementation already changed');
  const result = red('EXPECTED behavior assertion', 'kept.txt');
  assert.equal(result.status, 2);
  assert.match(result.stderr, /test path declarations changed/);
  assert.deepEqual(names(), []);
});

test('prompt-plan record: an earlier passing check cannot mark an edited tree done with versioned evidence', (t) => {
  const { after, node, plan, repo } = recorded(t, { change: false });
  // The declared test path is no part of this test, so the fragment declares none and needs no red receipt.
  writeFileSync(join(plan, 'build', '01-step.md'), '# 01\n');
  assert.equal(node('01-check.mjs').status, 0);
  repo.write('kept.txt', 'changed after the check');
  const stale = after();
  assert.equal(stale.status, 1, `${stale.stdout}${stale.stderr}`);
  assert.match(stale.stderr, /stale/);
  assert.equal(existsSync(join(plan, 'patch', '01.state')), false);
  assert.equal(node('01-check.mjs').status, 0);
  const fresh = after();
  assert.equal(fresh.status, 0, `${fresh.stdout}${fresh.stderr}`);
});

// Fragment 01's check script, replaced by one that runs the given lines.
const withLines = (plan, lines, imports = '') => writeFileSync(join(plan, 'check', '01-check.mjs'),
  `import { condition, pending, runChecks${imports} } from './lib.mjs';\nrunChecks('01', [${lines}]);\n`);

test('prompt-plan record: a run whose lines pass or report pending records with versioned evidence', (t) => {
  const { after, node, plan } = recorded(t, { change: false });
  writeFileSync(join(plan, 'build', '01-step.md'), '# 01\n');
  withLines(plan, "condition('C1', 'ok', true), pending('C2', 'waits on a person')");
  const run = node('01-check.mjs');
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
  assert.match(run.stdout, /PENDING C2/);
  const done = after();
  assert.equal(done.status, 0, `${done.stdout}${done.stderr}`);
  assert.ok(existsSync(join(plan, 'patch', '01.state')));
});

test('prompt-plan record: a failing or skipped line still refuses with versioned evidence, a pending one beside it or not', (t) => {
  const { after, node, plan } = recorded(t, { change: false });
  writeFileSync(join(plan, 'build', '01-step.md'), '# 01\n');
  withLines(plan, "condition('C1', 'fails', false), pending('C2', 'waits on a person')");
  assert.equal(node('01-check.mjs').status, 1);
  assert.equal(after().status, 1);
  withLines(plan, "slow(condition('C1', 'slow', true)), pending('C2', 'waits on a person')", ', slow');
  const skipped = node('01-check.mjs', [], { PROMPT_PLAN_SKIP_SLOW: '1' });
  assert.equal(skipped.status, 0, `${skipped.stdout}${skipped.stderr}`);
  assert.match(skipped.stdout, /SKIPPED C1/);
  const refused = after();
  assert.equal(refused.status, 1, `${refused.stdout}${refused.stderr}`);
  assert.match(refused.stderr, /stale or incomplete evidence, or did not pass/);
  assert.equal(existsSync(join(plan, 'patch', '01.state')), false);
});
