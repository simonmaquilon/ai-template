// The release hook runs before the user allows anything, and reads the commit of a tag or release in the folder a
// command names, which can be a nested repository cloned in part that lacks it. Its configuration can name programs that
// a fetch of the commit starts, so the hook fetches nothing there and asks with the commit unresolved.

import assert from 'node:assert/strict';
import test from 'node:test';
import { fakeGh, withEnv } from './fake-gh.mjs';
import { TRANSPORTS, lose, olderGit, partialClone, transport, witness } from './prompt-plan-nested-fixture.mjs';
import { ok } from './prompt-plan-written-types-fixture.mjs';
import { LACKING, lackingSide, project } from './release-lacking-fixture.mjs';
import { WINDOWS, hookFor, runClientHook } from './support.mjs';

// Either would replace the ssh command of the repository's configuration.
delete process.env.GIT_SSH;
delete process.env.GIT_SSH_COMMAND;

const UNRESOLVED = /\(commit unresolved\), but the CI of that commit could not be verified/;
const COMMANDS = ['git -C n push --tags', 'cd n && gh release create v1', 'git -C n push origin main:refs/tags/v2', 'git -C n push origin v1'];

// Each command is asked about with no commit, and starts nothing; the control shows that git alone, reading the commit
// that is lacking, would start it. gh answers that the CI of any commit it is asked about is as runs says.
function asked(t, repo, witnessed, commands, { runs = [], lacking = 'HEAD' } = {}) {
  const gh = fakeGh(t, { runs });
  for (const command of commands) {
    const result = withEnv(gh.vars, () => runClientHook('claude', hookFor('claude', 'PreToolUse', 'check-release-ci.mjs'), repo,
      { input: { cwd: repo.dir, tool_input: { command } } }));
    ok(result);
    assert.equal(witnessed.ran(), false, `the hook let git start a program for: ${command}`);
    assert.notEqual(result.stdout, '', `the hook passed in silence: ${command}`);
    const { permissionDecision, permissionDecisionReason } = JSON.parse(result.stdout).hookSpecificOutput;
    assert.equal(permissionDecision, 'ask', command);
    assert.match(permissionDecisionReason, UNRESOLVED, command);
  }
  repo.git('-C', 'n', 'rev-parse', '--verify', `${lacking}^{commit}`);
  assert.equal(witnessed.ran(), true, 'plain git starts nothing here, so the test proves nothing');
}

test('the release hook starts no ssh command of a nested clone that lacks the commit', (t) => {
  const repo = project(t);
  const ssh = witness(repo, 'ssh');
  partialClone(repo, 'n', { 'remote.origin.url': 'ssh://host.invalid/x', 'core.sshCommand': ssh.command });
  lose(repo, 'n');
  asked(t, repo, ssh, COMMANDS);
});

test('the release hook starts no ssh command of a nested clone that lacks the published commit beside a sound HEAD', (t) => {
  const repo = project(t);
  const id = lackingSide(repo);
  const ssh = witness(repo, 'ssh');
  partialClone(repo, 'n', { 'remote.origin.url': 'ssh://host.invalid/x', 'core.sshCommand': ssh.command });
  asked(t, repo, ssh, Object.values(LACKING).map((command) => command(id)),
    { runs: [{ status: 'completed', conclusion: 'success' }], lacking: id });
});

for (const [what, named] of Object.entries(TRANSPORTS)) {
  test(`the release hook starts no alias that ${what} names in a nested clone that lacks the commit`, { skip: WINDOWS && 'the older git is a POSIX script' }, (t) => {
    olderGit(t);
    const repo = project(t);
    const { alias, settings } = transport(repo, named);
    partialClone(repo, 'n', settings);
    lose(repo, 'n');
    asked(t, repo, alias, COMMANDS.slice(0, 1));
  });
}
