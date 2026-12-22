// Text tests of the agent-operated observation rules: the lines of the instruction modules that require observing a
// web surface in the running application and starting it through the repository's observation launcher. They read
// repository files only, so they start no git and no process.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

const MODULES = '.agents/instructions/';
const rows = (name) => readFileSync(join(ROOT, MODULES, name), 'utf8').split(/\r?\n/);

const CRITERION = '- When the change touches a web surface and `.docs/plan.md` records the adoption of the agent-operated browser capability, include a criterion whose check is a runtime observation of that surface in the running application, with its route, state, and viewport.';
const CLOSING_RUN = "- Before closing, run every check the change's criteria name that still has no result and that the environment and the authorization held allow, and report as not verified only the rest, naming what prevented each; at the session's close, a limit any agent of this session wrote in a brief or a plan prevents nothing, and a subagent keeps the limits of its brief.";
const CLOSING_SURFACE = '- Before closing a change to a web surface, observe it in the running application through the agent-operated browser capability when `.docs/plan.md` records its adoption, as a task of its own after the implementation, stating route, state, and viewport; otherwise report the gap.';
const LAUNCHER = "- Start the application an observation needs through the repository's observation launcher when the project declares its command, never through an ad-hoc server command, and stop it before closing the task.";

// The line must exist exactly once.
function once(name, line) {
  const found = rows(name).filter((row) => row === line);
  assert.equal(found.length, 1, `${MODULES}${name} must hold exactly once the line: ${line}`);
}
// The only line that begins with prefix must be this one: the old wording is replaced, not kept beside the new.
function replaces(name, prefix, line) {
  assert.deepEqual(rows(name).filter((row) => row.startsWith(prefix)), [line], `${MODULES}${name}: lines that start with "${prefix}"`);
}

test('02-change-workflow.md requires a criterion that observes a web surface in the running application', () => {
  once('02-change-workflow.md', CRITERION);
});

test('04-validation-and-testing.md runs every named check the environment and authorization allow, and a limit any agent of this session wrote prevents nothing', () => {
  once('04-validation-and-testing.md', CLOSING_RUN);
  replaces('04-validation-and-testing.md', '- Before closing, run every check', CLOSING_RUN);
});

test('07-interface.md observes a web surface as a task after the implementation and starts it through the observation launcher', () => {
  once('07-interface.md', CLOSING_SURFACE);
  replaces('07-interface.md', '- Before closing a change to a web surface', CLOSING_SURFACE);
  once('07-interface.md', LAUNCHER);
});
