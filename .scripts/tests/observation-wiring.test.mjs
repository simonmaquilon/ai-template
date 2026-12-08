// How the observation launcher and its Stop hook are wired: the Claude Code sandbox settings, the hook entries of
// both clients, and the hook table of .readme/92-agent-hooks.md. hook-registry.test.mjs compares the clients and the
// table generically; these assertions name this script, so a missing entry fails here and says which.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const settings = JSON.parse(read('.claude/settings.json'));
const codex = JSON.parse(read('.codex/hooks.json'));
const SCRIPT = 'check-observation.mjs';
const hooksOf = (config, event) => (config.hooks[event] ?? []).flatMap((group) => group.hooks);
const mentions = (config) => Object.entries(config.hooks).filter(([, groups]) => JSON.stringify(groups).includes(SCRIPT)).map(([event]) => event);

test('the Claude Code sandbox exempts the observation launcher and denies writes to its configuration', () => {
  assert.ok(settings.sandbox.excludedCommands.includes('node .scripts/observe.mjs *'), settings.sandbox.excludedCommands.join(', '));
  assert.ok(settings.sandbox.filesystem.denyWrite.includes('.playwright/observe.config.json'), settings.sandbox.filesystem.denyWrite.join(', '));
});

test('Claude Code allows the observation launcher without asking, only as its start command, and asks before the file tools edit its configuration', () => {
  for (const tool of ['Bash', 'PowerShell']) {
    assert.ok(settings.permissions.allow.includes(`${tool}(node .scripts/observe.mjs start)`), `${tool} allow`);
  }
  assert.ok(settings.permissions.ask.includes('Edit(/.playwright/observe.config.json)'), settings.permissions.ask.join(', '));
  assert.deepEqual(settings.permissions.allow.filter((rule) => rule.includes('observe.mjs')),
    ['Bash(node .scripts/observe.mjs start)', 'PowerShell(node .scripts/observe.mjs start)'], 'no other form of the launcher is allowed');
});

test('Claude Code registers the observation hook for Stop only, as node with the script path and a status message', () => {
  assert.deepEqual(mentions(settings), ['Stop']);
  const own = hooksOf(settings, 'Stop').filter((hook) => JSON.stringify(hook).includes(SCRIPT));
  assert.equal(own.length, 1);
  assert.equal(own[0].type, 'command');
  assert.equal(own[0].command, 'node');
  assert.deepEqual(own[0].args, [`\${CLAUDE_PROJECT_DIR}/.scripts/${SCRIPT}`]);
  assert.equal(typeof own[0].statusMessage, 'string');
  assert.notEqual(own[0].statusMessage.trim(), '');
});

test('Codex registers the observation hook for Stop only, in the form of the plan-stop hook beside it', () => {
  assert.deepEqual(mentions(codex), ['Stop']);
  const stop = hooksOf(codex, 'Stop');
  const own = stop.filter((hook) => JSON.stringify(hook).includes(SCRIPT));
  const neighbor = stop.find((hook) => hook.command.includes('check-plan-stop.mjs'));
  assert.equal(own.length, 1);
  assert.equal(own[0].type, neighbor.type);
  assert.equal(own[0].command, neighbor.command.replaceAll('check-plan-stop.mjs', SCRIPT));
  assert.equal(own[0].commandWindows, neighbor.commandWindows.replaceAll('check-plan-stop.mjs', SCRIPT));
  assert.equal(typeof own[0].statusMessage, 'string');
  assert.notEqual(own[0].statusMessage.trim(), '');
});

test('.readme/92-agent-hooks.md names the observation hook in its registry table under Stop', () => {
  const text = read('.readme/92-agent-hooks.md');
  assert.ok(text.includes(`.scripts/${SCRIPT}`), `${SCRIPT} is not named`);
  const section = text.split(/^## Registro\s*$/m)[1]?.split(/^## /m)[0] ?? '';
  const row = section.split(/\r?\n/).find((line) => line.startsWith('|') && line.includes(`\`.scripts/${SCRIPT}\``));
  assert.ok(row, 'no row of the registry table names the script');
  assert.ok(row.split('|')[2].includes('`Stop`'), row);
});
