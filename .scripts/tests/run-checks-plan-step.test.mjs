import assert from 'node:assert/strict';
import test from 'node:test';
import { run, startRepo } from './support.mjs';

// run-checks.mjs reports the prompt-plan skill tests as skipped in a local run that has no uncommitted change in the skill,
// those tests, or the helpers they share. Each case starts a throwaway repository that holds a committed copy of the
// launcher, changes one path, and reads whether the launcher skipped that step; the other steps of the run are not read.
const STEP = 'prompt-plan skill tests';
const PASSING = "import test from 'node:test';\ntest('passes', () => {});\n";
const FILES = {
  '.scripts/tests/other.test.mjs': PASSING,
  '.scripts/tests/support.mjs': 'export const a = 1;\n',
  '.scripts/tests/prompt-plan-one.test.mjs': PASSING,
  '.scripts/tests/prompt-plan-red-fixture.mjs': 'export const a = 1;\n',
  '.scripts/tests/prompt-plan-cache-plan.mjs': 'export const a = 1;\n',
  '.scripts/tests/notes.md': 'notes\n',
  '.agents/skills/prompt-plan/SKILL.md': 'skill\n',
  '.agents/skills/other/SKILL.md': 'skill\n',
};

function skipped(repo) {
  // CI=true would always run the step, and a test runner's own variable would make a nested node --test act as its child.
  const env = { ...process.env, CI: 'false' };
  delete env.NODE_TEST_CONTEXT;
  const { stdout } = run(process.execPath, ['.scripts/run-checks.mjs'], { cwd: repo.dir, env });
  const line = stdout.split('\n').find((row) => new RegExp(`^(?:SKIP|BLOCKED|PASS|FAIL) ${STEP}`).test(row));
  assert.ok(line, `the step is reported:\n${stdout}`);
  return line.startsWith('SKIP ');
}

const change = {
  'a modified test': (repo) => repo.write('.scripts/tests/prompt-plan-one.test.mjs', `${PASSING}// changed\n`),
  'a new test': (repo) => repo.write('.scripts/tests/prompt-plan-two.test.mjs', PASSING),
  'a modified helper': (repo) => repo.write('.scripts/tests/prompt-plan-red-fixture.mjs', 'export const a = 2;\n'),
  'a new helper': (repo) => repo.write('.scripts/tests/prompt-plan-new-fixture.mjs', 'export const a = 1;\n'),
  'a deleted helper': (repo) => repo.git('rm', '-q', '--', '.scripts/tests/prompt-plan-cache-plan.mjs'),
  'the shared support module': (repo) => repo.write('.scripts/tests/support.mjs', 'export const a = 2;\n'),
  'a file of the skill': (repo) => repo.write('.agents/skills/prompt-plan/SKILL.md', 'changed\n'),
};

for (const [name, edit] of Object.entries(change)) {
  test(`a local run does not skip the prompt-plan skill tests when ${name} has an uncommitted change`, (t) => {
    const repo = startRepo(t, FILES);
    assert.equal(skipped(repo), true, 'a clean tree skips them');
    edit(repo);
    assert.equal(skipped(repo), false);
  });
}

test('a local run skips the prompt-plan skill tests when only other paths have uncommitted changes', (t) => {
  const repo = startRepo(t, FILES);
  repo.write('.scripts/tests/other.test.mjs', `${PASSING}// changed\n`);
  repo.write('.scripts/tests/notes.md', 'changed\n');
  repo.write('.scripts/tests/prompt-plan-notes.md', 'new\n');
  repo.write('.scripts/tests/other-fixture.mjs', 'export const a = 1;\n');
  repo.write('.scripts/other.mjs', 'export const a = 1;\n');
  repo.write('.agents/skills/other/SKILL.md', 'changed\n');
  assert.equal(skipped(repo), true);
});
