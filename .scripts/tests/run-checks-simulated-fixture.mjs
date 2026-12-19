// A throwaway project for the tests of the simulated-Windows step of run-checks.mjs. The launcher and the scripts the
// hooks start come from the repository's .scripts/, as startRepo copies them; the test helpers and the hook registries of
// both clients are copied as they are, so the step starts the hooks of a fixture test exactly as it does the repository's
// own; each case adds the test files it needs.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOST_WINDOWS, ROOT, WINDOWS, run, startRepo } from './support.mjs';

const TESTS = join(ROOT, '.scripts', 'tests');
const text = (path) => readFileSync(path, 'utf8');
const HELPERS = Object.fromEntries(readdirSync(TESTS).filter((name) => /\.[cm]js$/.test(name) && !name.endsWith('.test.mjs'))
  .map((name) => [`.scripts/tests/${name}`, text(join(TESTS, name))]));
const REGISTRIES = Object.fromEntries(['.claude/settings.json', '.codex/hooks.json'].map((path) => [path, text(join(ROOT, path))]));
// A preload that makes the launcher believe it runs on Windows, as the prompt-plan tests do for the library they load.
const WINDOWS_LAUNCHER = `data:text/javascript,${encodeURIComponent('Object.defineProperty(process, "platform", { value: "win32" })')}`;

export const STEP = 'hook tests (simulated Windows)';
// Whether the test file that imports this runs inside the simulated step, where support.mjs says WINDOWS on another system.
export const SIMULATED = WINDOWS && !HOST_WINDOWS;

// A committed project holding the helpers, the registries, and the given test files, by name without .test.mjs.
export const project = (t, tests) => startRepo(t, {
  ...HELPERS, ...REGISTRIES,
  ...Object.fromEntries(Object.entries(tests).map(([name, source]) => [`.scripts/tests/${name}.test.mjs`, source])),
});

// A local run of the launcher in the project. A launcher that sees win32 stands for a run on a Windows host; its children
// still run on the real system.
export function check(repo, args = [], { windowsLauncher = false, env: extra = {} } = {}) {
  // CI=true would always run the prompt-plan step, and a test runner's own variable would make a nested node --test act as its child.
  const env = { ...process.env, CI: 'false', ...extra };
  delete env.NODE_TEST_CONTEXT;
  const preload = windowsLauncher ? ['--import', WINDOWS_LAUNCHER] : [];
  return run(process.execPath, [...preload, '.scripts/run-checks.mjs', ...args], { cwd: repo.dir, env });
}

// The line that reports a step, in any of its four forms.
export const stepLine = (stdout, step) => stdout.split('\n')
  .find((row) => row === `PASS ${step}` || row === `FAIL ${step}` || row.startsWith(`SKIP ${step}: `) || row.startsWith(`BLOCKED ${step}: `));

// The output of the normal hook tests and, after it, of the simulated ones, each up to its own step line.
export function sections(stdout) {
  const rows = stdout.split('\n');
  const first = rows.findIndex((row) => row === 'PASS hook tests' || row === 'FAIL hook tests');
  const second = rows.findIndex((row) => row === `PASS ${STEP}` || row === `FAIL ${STEP}`);
  return { normal: rows.slice(0, first + 1).join('\n'), simulated: second < first ? '' : rows.slice(first + 1, second + 1).join('\n') };
}
