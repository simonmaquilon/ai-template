import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { SIMULATED, STEP, check, project, sections, stepLine } from './run-checks-simulated-fixture.mjs';
import { HOST_WINDOWS } from './support.mjs';

// On a system other than Windows, run-checks.mjs also runs the hook tests simulating Windows, in a step of its own right
// after the normal one, so that a Windows expectation that breaks shows before the continuous integration of Windows does.
// The simulation makes WINDOWS of support.mjs true and has runClientHook start the commandWindows form of a Codex hook, and
// reaches no process the tests start. Each case starts a throwaway project that holds a committed copy of the launcher,
// the real test helpers and registries, and the few test files it names, runs the launcher in it, and reads the step lines
// and the output of the fixture tests. The other steps of the run are not read.
const named = (name) => `import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('${name} ran', () => assert.ok(true));\n`;

// Each prints in its name what the process that runs it believes, so the output shows which step ran it how.
const PROBE = `import test from 'node:test';
import { WINDOWS, runClientHook } from './support.mjs';
const started = String(runClientHook('codex', { command: 'echo posix', commandWindows: 'echo windows' }, { dir: process.cwd() }).stdout).trim();
test('probe WINDOWS=' + WINDOWS, () => {});
test('probe codex starts ' + started, () => {});
`;
// A Windows expectation that is wrong: Codex on Windows reads cp as the PowerShell cmdlet, so it stops a cp that ends in the
// protected path, as protected-paths-target-directory.test.mjs expects. Elsewhere the hook lets the command through.
const COPY = "before('codex', project(t), 'cp -t out .scripts/x.mjs')";
const IMPORTS = "import assert from 'node:assert/strict';\nimport test from 'node:test';\n"
  + "import { before, project, silent } from './protected-paths-fixture.mjs';\nimport { WINDOWS } from './support.mjs';\n";
const BROKEN = `${IMPORTS}test('broken: codex lets cp -t out through', (t) => silent(${COPY}, 'cp -t out'));\n`;
const RIGHT = `${IMPORTS}test('right: codex stops cp -t out where PowerShell reads it', (t) => assert.equal(${COPY}.status, WINDOWS ? 2 : 0));\n`;

// Where the host is Windows the normal run already is Windows, so there is no step to read; inside the simulated step the
// cases that start a launcher of their own say nothing more about the simulation, and run once, in the normal step.
const offWindows = { skip: HOST_WINDOWS && 'on a Windows host the normal hook tests already run as Windows' };
const once = { skip: (HOST_WINDOWS && offWindows.skip) || (SIMULATED && 'a launcher started here does not depend on the simulated platform; the normal step runs it') };

test('the simulated step follows the hook tests and starts them as Windows, the normal step as the host', offWindows, (t) => {
  const { stdout } = check(project(t, { probe: PROBE }));
  const steps = stdout.split('\n').filter((row) => /^(?:PASS|FAIL|SKIP|BLOCKED) /.test(row)).map((row) => row.replace(/:.*/, ''));
  assert.deepEqual(steps.slice(0, 2), ['PASS hook tests', `PASS ${STEP}`], stdout);
  const { normal, simulated } = sections(stdout);
  assert.ok(normal.includes('probe WINDOWS=false') && normal.includes('probe codex starts posix'), `the normal step:\n${normal}`);
  assert.ok(!normal.includes('WINDOWS=true') && !normal.includes('starts windows'), `the simulation leaked into the normal step:\n${normal}`);
  assert.ok(simulated.includes('probe WINDOWS=true') && simulated.includes('probe codex starts windows'), `the simulated step:\n${simulated}`);
  assert.ok(!simulated.includes('WINDOWS=false') && !simulated.includes('starts posix'), `the simulated step:\n${simulated}`);
});

test('a Windows expectation that is wrong passes the normal step and fails the simulated one', once, (t) => {
  const { status, stdout } = check(project(t, { broken: BROKEN }));
  assert.equal(stepLine(stdout, 'hook tests'), 'PASS hook tests', stdout);
  assert.equal(stepLine(stdout, STEP), `FAIL ${STEP}`, stdout);
  assert.ok(sections(stdout).simulated.includes('broken: codex lets cp -t out through'), `the failing test is named:\n${stdout}`);
  assert.equal(status, 1);
});

test('a Windows expectation that is right passes both steps', once, (t) => {
  const { stdout } = check(project(t, { right: RIGHT }));
  assert.equal(stepLine(stdout, 'hook tests'), 'PASS hook tests', stdout);
  assert.equal(stepLine(stdout, STEP), `PASS ${STEP}`, stdout);
});

test('--only narrows the simulated step to the same test files', once, (t) => {
  const { stdout } = check(project(t, { 'alpha-one': named('alpha-one'), 'alpha-two': named('alpha-two') }), ['--only', 'alpha-one']);
  const { normal, simulated } = sections(stdout);
  assert.ok(normal.includes('alpha-one ran') && simulated.includes('alpha-one ran'), `both steps ran it:\n${stdout}`);
  assert.ok(!stdout.includes('alpha-two ran'), 'the other test did not run');
});

test('--only that names only prompt-plan files skips the simulated step as it skips the hook tests', once, (t) => {
  const { stdout } = check(project(t, { 'alpha-one': named('alpha-one'), 'prompt-plan-one': named('prompt-plan-one') }), ['--only', 'prompt-plan-one']);
  assert.equal(stepLine(stdout, 'hook tests'), 'SKIP hook tests: no hook test file matches --only');
  const line = stepLine(stdout, STEP);
  assert.ok(line?.startsWith(`SKIP ${STEP}: `) && line.includes('--only'), `${line}\n${stdout}`);
});

test('a run where git cannot create a repository blocks the simulated step as it blocks the hook tests', once, (t) => {
  const repo = project(t, { 'alpha-one': named('alpha-one') });
  repo.write('.temp/blocker', '');
  const { stdout } = check(repo, [], { env: { GIT_DIR: join(repo.dir, '.temp', 'blocker', 'git') } });
  assert.ok(stepLine(stdout, 'hook tests')?.startsWith('BLOCKED hook tests: '), stdout);
  assert.ok(stepLine(stdout, STEP)?.startsWith(`BLOCKED ${STEP}: `), stdout);
});

// Passes before the step exists and must keep passing: a launcher that runs on Windows has nothing to simulate.
test('where the launcher runs on Windows it adds no simulated step', { skip: SIMULATED && once.skip }, (t) => {
  const { stdout } = check(project(t, { 'alpha-one': named('alpha-one') }), [], { windowsLauncher: true });
  assert.equal(stepLine(stdout, 'hook tests'), 'PASS hook tests', stdout);
  const line = stepLine(stdout, STEP);
  assert.ok(line === undefined || line.startsWith('SKIP '), `${line}\n${stdout}`);
});
