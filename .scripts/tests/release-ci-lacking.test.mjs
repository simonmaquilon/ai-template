// A command that publishes a commit the repository it names lacks is asked about with the commit unresolved, although
// HEAD stands there and its CI passed; only a command that names no commit here takes HEAD's. The remote of that clone
// in part is a folder that does not exist, so nothing here names a program.

import assert from 'node:assert/strict';
import test from 'node:test';
import { fakeGh, withEnv } from './fake-gh.mjs';
import { partialClone } from './prompt-plan-nested-fixture.mjs';
import { ok } from './prompt-plan-written-types-fixture.mjs';
import { LACKING, lackingSide, project } from './release-lacking-fixture.mjs';
import { hookFor, runClientHook } from './support.mjs';

const GREEN = { runs: [{ status: 'completed', conclusion: 'success' }] };
const UNRESOLVED = /\(commit unresolved\), but the CI of that commit could not be verified/;

function fired(t, command) {
  const repo = project(t);
  const id = lackingSide(repo);
  partialClone(repo, 'n', { 'remote.origin.url': '../gone' });
  ok(repo.git('-C', 'n', 'rev-parse', '--verify', 'HEAD^{commit}'));
  const gh = fakeGh(t, GREEN);
  const line = typeof command === 'function' ? command(id) : command;
  const result = withEnv(gh.vars, () => runClientHook('claude', hookFor('claude', 'PreToolUse', 'check-release-ci.mjs'), repo,
    { input: { cwd: repo.dir, tool_input: { command: line } } }));
  ok(result);
  return { result, gh, repo };
}

for (const [what, command] of Object.entries(LACKING)) {
  test(`the release hook asks about ${what} whose commit a clone in part lacks, although the CI of HEAD passed`, (t) => {
    const { result } = fired(t, command);
    assert.notEqual(result.stdout, '', 'the hook passed it in silence');
    const { permissionDecision, permissionDecisionReason } = JSON.parse(result.stdout).hookSpecificOutput;
    assert.equal(permissionDecision, 'ask');
    assert.match(permissionDecisionReason, UNRESOLVED);
  });
}

const OF_HEAD = {
  'a release of a new tag': 'cd n && gh release create v9',
  'a release whose target does not exist here': 'cd n && gh release create v9 --target nowhere',
  'a tag whose commit is here': 'git -C n push origin v1',
};

for (const [what, command] of Object.entries(OF_HEAD)) {
  test(`the release hook checks the commit at hand for ${what} in a clone in part, and passes in silence`, (t) => {
    const { result, gh, repo } = fired(t, command);
    assert.equal(`${result.stdout}${result.stderr}`, '');
    assert.equal(gh.calls()[0]?.[3], repo.git('-C', 'n', 'rev-parse', 'HEAD').stdout.trim());
  });
}
