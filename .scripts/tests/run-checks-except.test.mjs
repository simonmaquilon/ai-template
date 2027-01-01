import assert from 'node:assert/strict';
import test from 'node:test';
import { check, project, stepLine } from './run-checks-simulated-fixture.mjs';
import { HOST_WINDOWS } from './support.mjs';

// run-checks.mjs --except <prefix> is the mirror of --only: it leaves out the test files whose name starts with a prefix
// and runs the rest, besides every step that is not a test step. Continuous integration splits the tests between two jobs,
// one with --only and the other with --except of the same prefix, so together they must run every file. Each case runs the
// launcher in a throwaway repository of small test files that print their own name, so the output shows which ones ran.
const testFile = (name, tail = '') => `import test from 'node:test';\ntest('${name} ran', () => {});\n${tail}`;
const NAMES = ['alpha-one', 'alpha-two', 'beta-one', 'prompt-plan-one', 'prompt-plan-two'];
const TESTS = Object.fromEntries(NAMES.map((name) => [name, testFile(name)]));
const HOOKS = NAMES.filter((name) => !name.startsWith('prompt-plan-'));
const PLAN = 'prompt-plan skill tests';
const SIMULATED = 'hook tests (simulated Windows)';
const ON_WINDOWS = 'the hook tests above already run as Windows';
const UNCHANGED = 'no uncommitted change in .agents/skills/prompt, .agents/skills/prompt-plan, .scripts/safe-fs.mjs, '
  + '.scripts/tests/support.mjs or .scripts/tests/prompt-plan-*.mjs; CI=true runs them';
const CI = { env: { CI: 'true' } };

const ran = (stdout) => NAMES.filter((name) => stdout.includes(`${name} ran`));
const steps = (stdout) => stdout.split('\n').filter((row) => /^(?:PASS|FAIL|SKIP|BLOCKED) /.test(row));
const otherSteps = (stdout) => steps(stdout).map((row) => row.replace(/^\S+ /, '').replace(/:.*/, ''))
  .filter((name) => ![PLAN, SIMULATED, 'hook tests'].includes(name));
const changePlanTest = (repo) => repo.write('.scripts/tests/prompt-plan-one.test.mjs', testFile('prompt-plan-one', '// changed\n'));

test('--except prompt-plan- runs every other test file and every step that is not a test step', (t) => {
  const repo = project(t, TESTS);
  const { stdout } = check(repo, ['--except', 'prompt-plan-']);
  assert.deepEqual(ran(stdout), HOOKS, stdout);
  assert.equal(stepLine(stdout, 'hook tests'), 'PASS hook tests', stdout);
  assert.equal(stepLine(stdout, SIMULATED), HOST_WINDOWS ? `SKIP ${SIMULATED}: ${ON_WINDOWS}` : `PASS ${SIMULATED}`, stdout);
  assert.equal(stepLine(stdout, PLAN), `SKIP ${PLAN}: no prompt-plan test file is left by --except`, stdout);
  assert.deepEqual(otherSteps(stdout), otherSteps(check(repo, []).stdout));
});

test('--except prompt-plan- skips the prompt-plan skill tests despite uncommitted changes and CI=true', (t) => {
  const repo = project(t, TESTS);
  changePlanTest(repo);
  const { stdout } = check(repo, ['--except', 'prompt-plan-'], CI);
  assert.equal(stepLine(stdout, PLAN), `SKIP ${PLAN}: no prompt-plan test file is left by --except`, stdout);
  assert.deepEqual(ran(stdout), HOOKS, stdout);
});

test('--except given twice leaves out both prefixes and ends with the PARTIAL line', (t) => {
  const { stdout } = check(project(t, TESTS), ['--except', 'alpha', '--except', 'prompt-plan-two'], CI);
  assert.deepEqual(ran(stdout), ['beta-one', 'prompt-plan-one'], stdout);
  assert.equal(stepLine(stdout, PLAN), `PASS ${PLAN}`, stdout);
  const last = stdout.trimEnd().split('\n').at(-1);
  assert.equal(last, 'PARTIAL: selected 2 of 5 test files; run without --except before closing a change');
});

test('with prompt-plan files left, a local run runs them only when their paths have uncommitted changes', (t) => {
  const repo = project(t, TESTS);
  const clean = check(repo, ['--except', 'prompt-plan-two']).stdout;
  assert.equal(stepLine(clean, PLAN), `SKIP ${PLAN}: ${UNCHANGED}`, clean);
  changePlanTest(repo);
  const changed = check(repo, ['--except', 'prompt-plan-two']).stdout;
  assert.equal(stepLine(changed, PLAN), `PASS ${PLAN}`, changed);
  assert.deepEqual(ran(changed), [...HOOKS, 'prompt-plan-one'], changed);
});

test('--except that leaves no hook file skips both hook steps instead of running an empty test list', (t) => {
  const { stdout } = check(project(t, TESTS), ['--except', 'alpha', '--except', 'beta'], CI);
  const none = 'no hook test file is left by --except';
  assert.equal(stepLine(stdout, 'hook tests'), `SKIP hook tests: ${none}`, stdout);
  assert.equal(stepLine(stdout, SIMULATED), `SKIP ${SIMULATED}: ${HOST_WINDOWS ? ON_WINDOWS : none}`, stdout);
  assert.deepEqual(ran(stdout), ['prompt-plan-one', 'prompt-plan-two'], stdout);
});

test('--only and --except of one prefix share no test file and together run all of them', (t) => {
  const repo = project(t, TESTS);
  for (const prefix of ['prompt-plan-', 'alpha']) {
    const [only, except] = ['--only', '--except'].map((flag) => ran(check(repo, [flag, prefix], CI).stdout));
    assert.deepEqual([...only, ...except].sort(), NAMES, `${prefix}: --only ran ${only}; --except ran ${except}`);
  }
});

const ERRORS = {
  '--except as the last argument': [['--except', 'alpha', '--except'], '--except needs a test-file name prefix'],
  '--except with an empty value': [['--except', ''], '--except needs a test-file name prefix'],
  'an --except prefix that no file starts with': [['--except', 'alpha', '--except', 'zzz'], '--except: no test file starts with "zzz"'],
  '--only before --except': [['--only', 'alpha', '--except', 'beta'], '--only and --except cannot be combined'],
  '--except before --only': [['--except', 'beta', '--only', 'alpha'], '--only and --except cannot be combined'],
};

for (const [name, [args, message]] of Object.entries(ERRORS)) {
  test(`${name} exits with 1 before any step runs`, (t) => {
    const { status, stdout, stderr } = check(project(t, TESTS), args, CI);
    assert.equal(status, 1);
    assert.ok(stderr.includes(message), `stderr lacks "${message}":\n${stderr}`);
    assert.deepEqual([...steps(stdout), ...ran(stdout)], [], stdout);
  });
}

test('--except and its values are not passed to the source-file limit check, but --base is', (t) => {
  const repo = project(t, TESTS);
  // A stand-in that prints the arguments it receives, so the test reads exactly what the launcher forwards.
  repo.write('.scripts/check-file-length.mjs', "console.log(`ARGS ${JSON.stringify(process.argv.slice(2))}`);\n");
  for (const args of [['--except', 'alpha', '--base', 'HEAD', '--except', 'beta'], ['--base', 'HEAD', '--except', 'alpha']]) {
    const { stdout } = check(repo, args);
    assert.ok(stdout.includes('ARGS ["--base","HEAD"]\n'), `${args.join(' ')}:\n${stdout}`);
  }
});
