// What the registered hooks decide, end to end, about a command behind a shell or wrapper in the spellings
// command-folding-fixture.mjs describes. The hooks only read the text; no test runs the command.

import assert from 'node:assert/strict';
import test from 'node:test';
import { BASH, HIDING, MKTEMP, NOT_HIDING, SUDO, XARGS, missed } from './command-folding-fixture.mjs';
import { project } from './protected-paths-fixture.mjs';
import { hookFor, makeRepo, runClientHook } from './support.mjs';
import { decision, scope } from './write-scope-fixture.mjs';

const EXEMPT = 'node .scripts/run-checks.mjs';

// Whether the registered hook `script` stops a command: it rejects it with exit status 2, or answers ask or deny.
function stops(client, repo, script) {
  const hook = hookFor(client, 'PreToolUse', script);
  return (command) => {
    const result = runClientHook(client, hook, repo, { input: { cwd: repo.dir, tool_name: 'Bash', tool_input: { command } } });
    if (result.status === 2) return true;
    assert.deepEqual([result.status, result.stderr], [0, ''], command);
    return result.stdout !== '' && ['ask', 'deny'].includes(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision);
  };
}

// Each hook with a command it stops and one of the same program that it lets through.
const HOOKS = {
  'check-protected-paths.mjs': ['rm -f docs/a.md', 'rm -f src/a.ts'],
  'check-bulk-staging.mjs': ['git add -A', 'git add src/a.ts'],
  'check-destructive-push.mjs': ['git push --force origin main', 'git push origin main'],
};
for (const client of ['claude', 'codex']) {
  for (const [script, [stopped, allowed]] of Object.entries(HOOKS)) {
    test(`${client}: ${script} stops its command behind each disguised shell and wrapper`, (t) => {
      const stop = stops(client, project(t), script);
      assert.deepEqual(missed(HIDING.map((hide) => hide(stopped)), stop), []);
    });

    test(`${client}: ${script} keeps stopping the plain command and letting the rest through`, (t) => {
      const stop = stops(client, project(t), script);
      for (const command of [stopped, `sudo ${stopped}`, `bash -c "${stopped}"`]) assert.equal(stop(command), true, command);
      const free = [...HIDING.map((hide) => hide(allowed)), ...NOT_HIDING.map((prefix) => prefix(stopped))];
      assert.deepEqual(free.filter(stop), []);
    });
  }

  test(`${client}: check-bulk-staging.mjs stops the paths a disguised xargs hands to git add`, (t) => {
    const stop = stops(client, project(t), 'check-bulk-staging.mjs');
    assert.deepEqual(missed([XARGS, 'XARGS', '/usr/bin/xargs'].map((name) => `git diff --name-only | ${name} git add`), stop), []);
  });

  test(`${client}: check-write-scope.mjs denies a disguised mktemp in a temporary folder, not one in .temp/`, (t) => {
    const { fire } = scope(t);
    const denied = (command) => decision(fire(client, 'Bash', { tool_name: 'Bash', tool_input: { command } }), command)?.decision === 'deny';
    assert.deepEqual([`${MKTEMP} .temp/x.XXXX`, `${MKTEMP}x`].filter(denied), []);
    assert.deepEqual(missed(['mktemp', MKTEMP, `/usr/bin/${MKTEMP} -d`], denied), []);
  });
}

// Codex on Windows may run the command in PowerShell, where NUL is the null device, so only Claude Code is asked.
test('claude: check-nul-redirect.mjs stops a redirection to NUL inside a disguised shell', (t) => {
  const stop = stops('claude', makeRepo(t), 'check-nul-redirect.mjs');
  assert.deepEqual(missed([`${BASH} -c 'x > NUL'`, `x | ${SUDO} tee NUL`, 'x | /usr/bin/env tee NUL'], stop), []);
});

test('claude: check-exempt-command.mjs rejects an exempt command behind a disguised prefix, and only that', (t) => {
  const repo = makeRepo(t);
  repo.write('.claude/settings.json', JSON.stringify({ sandbox: { enabled: true, excludedCommands: [`${EXEMPT} *`] } }));
  const stop = stops('claude', repo, 'check-exempt-command.mjs');
  assert.deepEqual([EXEMPT, `${SUDO}x ${EXEMPT}`, `sudoku ${EXEMPT}`, `EVAL ${EXEMPT}`, `${SUDO} npm test`].filter(stop), []);
  assert.deepEqual(missed(['sudo', SUDO, 'SUDO', 'XARGS', XARGS, '/usr/bin/sudo', '/usr/bin/xargs'].map((prefix) => `${prefix} ${EXEMPT}`), stop), []);
});
