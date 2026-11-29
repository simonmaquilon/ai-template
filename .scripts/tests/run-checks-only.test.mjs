import assert from 'node:assert/strict';
import test from 'node:test';
import { run, startRepo } from './support.mjs';

// run-checks.mjs --only <prefix> runs just the test files whose name starts with a prefix, besides every step that is
// not a test step. Each case starts a throwaway repository that holds a committed copy of the launcher and small test
// files, runs the launcher in it, and reads the step lines, the stderr, and the output of the tests that ran. Every
// fixture test prints its own name when it runs, so the output shows which files were selected; the failing ones
// would turn the step into FAIL if the option selected them by mistake. The other steps of the run are not read.
const testFile = (name, passes, tail = '') => `import assert from 'node:assert/strict';\nimport test from 'node:test';\n`
  + `test('${name} ran', () => assert.ok(${passes}));\n${tail}`;
const FILES = {
  '.scripts/tests/alpha-one.test.mjs': testFile('alpha-one', true),
  '.scripts/tests/alpha-two.test.mjs': testFile('alpha-two', true),
  '.scripts/tests/beta-fails.test.mjs': testFile('beta-fails', false),
  '.scripts/tests/gamma-fails.test.mjs': testFile('gamma-fails', false),
  '.scripts/tests/prompt-plan-one.test.mjs': testFile('prompt-plan-one', true),
  '.scripts/tests/prompt-plan-bad.test.mjs': testFile('prompt-plan-bad', false),
  '.scripts/tests/support.mjs': 'export const a = 1;\n',
};
const TOTAL = 6;
const STEP_LINE = /^(?:PASS|FAIL|SKIP|BLOCKED) /m;

function check(repo, args) {
  // CI=true would always run the prompt-plan step, and a test runner's own variable would make a nested node --test act
  // as its child.
  const env = { ...process.env, CI: 'false' };
  delete env.NODE_TEST_CONTEXT;
  return run(process.execPath, ['.scripts/run-checks.mjs', ...args], { cwd: repo.dir, env });
}

const stepLine = (stdout, step) => stdout.split('\n').find((row) => new RegExp(`^(?:SKIP|BLOCKED|PASS|FAIL) ${step}`).test(row));

test('--only with one prefix runs the files that start with it and not the others', (t) => {
  const { stdout } = check(startRepo(t, FILES), ['--only', 'alpha-one']);
  assert.ok(stdout.includes('alpha-one ran'), `the selected test ran:\n${stdout}`);
  for (const other of ['alpha-two', 'beta-fails', 'gamma-fails']) assert.ok(!stdout.includes(`${other} ran`), `${other} did not run`);
  assert.equal(stepLine(stdout, 'hook tests'), 'PASS hook tests');
});

test('--only given twice runs the files of both prefixes and no other', (t) => {
  const { stdout } = check(startRepo(t, FILES), ['--only', 'alpha-two', '--only', 'beta']);
  assert.ok(stdout.includes('alpha-two ran'), `the first prefix ran:\n${stdout}`);
  assert.ok(stdout.includes('beta-fails ran'), 'the second prefix ran');
  for (const other of ['alpha-one', 'gamma-fails']) assert.ok(!stdout.includes(`${other} ran`), `${other} did not run`);
  assert.equal(stepLine(stdout, 'hook tests'), 'FAIL hook tests');
});

test('--only ends the output with the PARTIAL line with the selected and total test files', (t) => {
  const { stdout } = check(startRepo(t, FILES), ['--only', 'alpha']);
  const last = stdout.trimEnd().split('\n').at(-1);
  assert.equal(last, `PARTIAL: selected 2 of ${TOTAL} test files; run without --only before closing a change`);
});

test('a run without --only prints no PARTIAL line', (t) => {
  const { stdout } = check(startRepo(t, FILES), []);
  assert.ok(!stdout.includes('PARTIAL'), stdout);
});

test('a prefix that matches no test file exits with 1 before any step runs', (t) => {
  const { status, stdout, stderr } = check(startRepo(t, FILES), ['--only', 'alpha-one', '--only', 'zzz']);
  assert.equal(status, 1);
  assert.ok(stderr.includes('--only: no test file starts with "zzz"'), stderr);
  assert.ok(!STEP_LINE.test(stdout), `no step was reported:\n${stdout}`);
  assert.ok(!stdout.includes('alpha-one ran'), 'no test ran');
});

test('--only as the last argument without a value exits with 1 before any step runs', (t) => {
  const { status, stdout, stderr } = check(startRepo(t, FILES), ['--only', 'alpha-one', '--only']);
  assert.equal(status, 1);
  assert.ok(stderr.includes('--only needs a test-file name prefix'), stderr);
  assert.ok(!STEP_LINE.test(stdout), `no step was reported:\n${stdout}`);
  assert.ok(!stdout.includes('alpha-one ran'), 'no test ran');
});

test('--only followed by an empty string exits with 1 before any step runs', (t) => {
  const { status, stdout, stderr } = check(startRepo(t, FILES), ['--only', '']);
  assert.equal(status, 1);
  assert.ok(stderr.includes('--only needs a test-file name prefix'), stderr);
  assert.ok(!STEP_LINE.test(stdout), `no step was reported:\n${stdout}`);
  assert.ok(!stdout.includes('alpha-one ran'), 'no test ran');
});

test('--only and its values are not passed to the source-file limit check, but --base is', (t) => {
  const repo = startRepo(t, FILES);
  // A stand-in that prints the arguments it receives, so the test reads exactly what the launcher forwards.
  repo.write('.scripts/check-file-length.mjs', "console.log(`ARGS ${JSON.stringify(process.argv.slice(2))}`);\n");
  for (const args of [['--only', 'alpha-one', '--base', 'HEAD'], ['--base', 'HEAD', '--only', 'alpha-one']]) {
    const { stdout } = check(repo, args);
    assert.ok(stdout.includes('ARGS ["--base","HEAD"]\n'), `${args.join(' ')}:\n${stdout}`);
  }
});

test('--only skips the hook tests when only a prompt-plan prefix is named', (t) => {
  const { stdout } = check(startRepo(t, FILES), ['--only', 'prompt-plan-one']);
  assert.equal(stepLine(stdout, 'hook tests'), 'SKIP hook tests: no hook test file matches --only');
});

test('--only skips the prompt-plan skill tests when no prompt-plan file is selected', (t) => {
  const repo = startRepo(t, FILES);
  // An uncommitted change keeps the local-run skip out of the way, so only the selection can skip the step.
  repo.write('.scripts/tests/prompt-plan-one.test.mjs', testFile('prompt-plan-one', true, '// changed\n'));
  const { stdout } = check(repo, ['--only', 'alpha-one']);
  assert.equal(stepLine(stdout, 'prompt-plan skill tests'), 'SKIP prompt-plan skill tests: no prompt-plan test file matches --only');
});

test('--only runs a prompt-plan file it names although the prompt-plan paths have no uncommitted change', (t) => {
  const { stdout } = check(startRepo(t, FILES), ['--only', 'prompt-plan-one']);
  assert.ok(stdout.includes('prompt-plan-one ran'), `the selected test ran:\n${stdout}`);
  assert.ok(!stdout.includes('prompt-plan-bad ran'), 'the other prompt-plan test did not run');
  assert.equal(stepLine(stdout, 'prompt-plan skill tests'), 'PASS prompt-plan skill tests');
});
