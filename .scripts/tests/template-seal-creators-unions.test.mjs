import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { runClientHook } from './support.mjs';
import { MARKER, derived, guard } from './template-seal-fixture.mjs';
import { scopeHook } from './write-scope-fixture.mjs';

const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const REASON = new RegExp(`^01-meta-guidelines\\.md: "${MARKER.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}" pauses, narrows, or turns off the template seal`);

// The Bash tool asks in Claude Code and is denied in Codex when the command creates the marker; `.temp` exists, as it does
// where the hooks keep their state. The PowerShell tool is Claude Code's only.
function guarded(t, command) {
  const repo = derived(t);
  mkdirSync(join(repo.dir, '.temp'), { recursive: true });
  const [decision, reason] = guard(repo, 'claude', bash(command)) ?? [];
  assert.equal(decision, 'ask', command);
  assert.match(reason, REASON, command);
  assert.equal(guard(repo, 'codex', bash(command))?.[0], 'deny', command);
}

function guardedPowerShell(t, command) {
  const repo = derived(t);
  mkdirSync(join(repo.dir, '.temp'), { recursive: true });
  const input = { cwd: repo.dir, hook_event_name: 'PreToolUse', tool_name: 'PowerShell', tool_input: { command } };
  const result = runClientHook('claude', scopeHook('claude', 'Bash|PowerShell'), repo, { input });
  assert.equal(result.status, 0, result.stderr);
  const { permissionDecision, permissionDecisionReason } = result.stdout === '' ? {} : JSON.parse(result.stdout).hookSpecificOutput;
  assert.equal(permissionDecision, 'ask', command);
  assert.match(permissionDecisionReason, REASON, command);
}

// macOS install takes a value for -B, -D, -f, -h, -l, -M, -N, and -T, and in a group the first such letter keeps the rest of
// the word, so in -Dt and -Btdir the t is part of the value, as BSD reads them, though GNU reads a -t folder there. BSD has the
// next word as its first operand, template-adoption, and the folder .temp, the last word, as its destination, where the file
// of that name, the marker, is created, whichever folder GNU reads.
const LETTERS = ['B', 'D', 'f', 'h', 'l', 'M', 'N', 'T'];
for (const command of LETTERS.flatMap((letter) => [`install -${letter}t template-adoption .temp`, `install -${letter}tdir template-adoption .temp`])) {
  test(`"${command}" creating the marker behind a letter that takes the t for its value asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

// cp is the alias of Copy-Item only on Windows, and mv of Move-Item: where the PowerShell tool runs elsewhere they are the
// programs of the system, so what they create is what the cmdlet reading, GNU's, and BSD's find together.
for (const command of ['cp -t .temp template-adoption', 'mv -t .temp template-adoption', 'cp --target-directory=.temp template-adoption',
  'mv --target-directory=.temp template-adoption', 'cp -Destination .temp template-adoption']) {
  test(`claude: PowerShell "${command}" creating the marker asks, whether cp and mv are cmdlets or programs`, (t) => guardedPowerShell(t, command));
}
