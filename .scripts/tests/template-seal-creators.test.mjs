import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { MARKER, derived, guard } from './template-seal-fixture.mjs';

const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const escaped = (path) => path.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// A command that writes a path the seal guards asks in Claude Code and is denied in Codex, naming that path, whatever
// else the command touches; `.temp` exists, as it does where the hooks keep their state.
function guarded(t, command, path = MARKER) {
  const repo = derived(t);
  mkdirSync(join(repo.dir, '.temp'), { recursive: true });
  const [decision, reason] = guard(repo, 'claude', bash(command)) ?? [];
  assert.equal(decision, 'ask', command);
  assert.match(reason, new RegExp(`^01-meta-guidelines\\.md: "${escaped(path)}" pauses, narrows, or turns off the template seal`), command);
  assert.equal(guard(repo, 'codex', bash(command))?.[0], 'deny', command);
}

const INTO_FOLDER = [
  'cp -t .temp template-adoption', 'mv template-adoption .temp/', 'install template-adoption .temp', 'ln -s ../template-adoption .temp',
];
for (const command of INTO_FOLDER) {
  test(`"${command}" creating the marker in a folder asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

for (const command of ['cp /dev/null AGENTS.md && touch .temp/template-adoption', 'touch AGENTS.md .temp/template-adoption']) {
  test(`"${command}" creating the marker beside a sealed file asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

test('a command that names a path the guard cannot resolve still asks in Claude Code and is denied in Codex for the marker it creates', (t) => {
  guarded(t, `touch ${'a'.repeat(300)} .temp/template-adoption`);
});

for (const path of ['.github/workflows/template-checks.yml', '.readme/94-template-ci.md']) {
  test(`touch of the template CI file ${path} asks in Claude Code and is denied in Codex, as a file tool's write does`, (t) => guarded(t, `touch ${path}`, path));
}

// A copy into another folder, a move out of the marker, and a touch that only reads it as a time reference create nothing.
for (const command of ['cp x .temp/otro/', 'mv .temp/template-adoption x', 'touch -r .temp/template-adoption x']) {
  test(`"${command}" does not create the marker and stays unguarded`, (t) => {
    const repo = derived(t);
    for (const client of ['claude', 'codex']) assert.equal(guard(repo, client, bash(command)), null, `${client}: ${command}`);
  });
}
