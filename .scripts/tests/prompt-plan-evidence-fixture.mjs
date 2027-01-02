// A plan as the skill lays it out, with its real patch scripts and check helpers, one required check, and its closing
// fragment, on a repository that setup leaves as the project is before the plan.

import assert from 'node:assert/strict';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, makeRepo, patchPlan, run, startRepo } from './support.mjs';
import { ok, raw } from './prompt-plan-written-types-fixture.mjs';

const BUNDLED = join(ROOT, '.agents', 'skills', 'prompt-plan', 'scripts', 'node');
const CHECK = "import { condition, runChecks } from './lib.mjs';\nrunChecks('01', [condition('C1', 'holds', true)]);\n";

// A name given byte for byte, one character for each byte.
export const put = (repo, name, text) => writeFileSync(raw(repo, name), text);
export const commit = (repo) => {
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'more']]) ok(repo.git(...args));
};
// A submodule in vendor/lib that is committed and then left as a clone without it leaves it: an empty folder.
export function submodule(repo, t) {
  const lib = makeRepo(t);
  lib.write('lib.txt', 'one\n');
  commit(lib);
  ok(repo.git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib.dir, 'vendor/lib'));
  commit(repo);
  ok(repo.git('submodule', 'deinit', '-q', '-f', 'vendor/lib'));
}

export function planned(t, setup = () => {}) {
  const repo = startRepo(t);
  setup(repo, t);
  const made = { repo, ...patchPlan(repo, ['01']) };
  const check = join(made.plan, 'check');
  mkdirSync(check);
  for (const name of ['lib', 'all', 'evidence', 'state', 'report']) cpSync(join(BUNDLED, `check-${name}.mjs`), join(check, `${name}.mjs`));
  writeFileSync(join(check, '01-check.mjs'), CHECK);
  writeFileSync(join(made.plan, 'build', '01-step.md'), '# 01\n<!-- check: required -->\n<!-- check: final -->\n');
  writeFileSync(join(made.plan, 'build', '00-index.md'), '| [Step](01-step.md) | pending |\n');
  const env = { ...process.env };
  delete env.PROMPT_PLAN_RUN;
  delete env.PROMPT_PLAN_SKIP_SLOW;
  made.node = (script, ...args) => run(process.execPath, [join(check, script), ...args], { cwd: repo.dir, env });
  return made;
}

// The final run passes, and the report takes it as the evidence of the closed plan.
export function finalPasses({ node }) {
  const final = node('all.mjs', '--final');
  ok(final);
  assert.match(final.stdout, /^Final run: passed\./m, final.stderr);
  assert.equal(node('report.mjs').stderr, '');
}
export function close(made) {
  writeFileSync(join(made.plan, 'build', '00-index.md'), '| [Step](01-step.md) | done |\n');
  finalPasses(made);
}
export const stale = ({ node }) => assert.match(node('report.mjs').stderr, /needs fresh passing review\/final-run\.json evidence/);

// The identity of the project and the checks, as the plan's own helper computes it each time.
export async function identity({ repo, plan }) {
  const { captureState } = await import(pathToFileURL(join(plan, 'check', 'state.mjs')).href);
  return () => captureState(repo.dir, plan);
}
