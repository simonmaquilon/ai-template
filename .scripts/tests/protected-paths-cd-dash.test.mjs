import assert from 'node:assert/strict';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { PROTECTED, before, project, reason, silent } from './protected-paths-fixture.mjs';

// After cd -, which goes back to the folder the shell came from, the folder is not known, so the relative paths that follow
// are not judged (.readme/92-agent-hooks.md), as before the lone dash became an operand: it is not a folder named - below the
// current one. A path anchored at $CLAUDE_PROJECT_DIR does not depend on the folder, so it is still judged.
const UNKNOWN = ['cd - && rm ../.scripts/x', 'cd - ; rm ../.scripts/x', 'pushd - && rm ../.scripts/x'];
const ROOTED = 'cd - && rm $CLAUDE_PROJECT_DIR/.scripts/x';
const MESSAGE = new RegExp('^AGENTS\\.md: this command writes ".scripts", which the project protects '
  + '\\(permissions\\.deny or sandbox\\.filesystem\\.denyWrite in \\.claude/settings\\.json or \\.claude/settings\\.local\\.json\\); changing it needs the user\'s explicit authorization\\.$');

const run = (command, repo) => shellWrites(command, { readings: [false], cwd: repo.dir, root: repo.dir, paths: PROTECTED });

for (const command of UNKNOWN) {
  test(`"${command}" leaves the relative path after the dash unjudged`, (t) => assert.equal(run(command, project(t)), null, command));
  // Claude Code asks, with the reason on stdout and exit status 0; Codex cannot ask, so its --deny hook rejects with status 2 and the reason on stderr.
  for (const client of ['claude', 'codex']) {
    test(`${client}: the protected-paths hook lets "${command}" through`, (t) => silent(before(client, project(t), command), command));
  }
}

test('a cd inside a project script named as a wrapper does not move the command after it', (t) => {
  const repo = project(t);
  repo.write('tools/env', '#!/bin/sh\ncd /\n');
  assert.equal(run('./tools/env rm .scripts/x', repo), '.scripts');
});

test('a .ps1 file run by path moves the command after it when PowerShell runs it, and not from another shell or pwsh', (t) => {
  const repo = project(t);
  repo.write('go.ps1', 'Set-Location web\n');
  const powershell = (command) => shellWrites(command, { readings: [true], cwd: repo.dir, root: repo.dir, paths: PROTECTED });
  assert.equal(powershell('./go.ps1; rm ../.scripts/x'), '.scripts');
  assert.equal(powershell('./go.ps1; rm .scripts/x'), null);
  assert.equal(powershell('pwsh -File go.ps1; rm .scripts/x'), '.scripts');
  assert.equal(run('./go.ps1; rm .scripts/x', repo), '.scripts');
});

test(`"${ROOTED}" still judges the path anchored at the project folder`, (t) => assert.equal(run(ROOTED, project(t)), '.scripts', ROOTED));
for (const client of ['claude', 'codex']) {
  test(`${client}: the protected-paths hook stops "${ROOTED}"`, (t) => {
    assert.match(reason(client, before(client, project(t), ROOTED), ROOTED), MESSAGE, ROOTED);
  });
}
