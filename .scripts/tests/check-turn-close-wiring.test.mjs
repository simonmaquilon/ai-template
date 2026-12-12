// How the Stop hook check-turn-close.mjs is wired: Claude Code and Codex register it for Stop with the shape of the
// observation hook and neither registers it for SubagentStop; .readme/92-agent-hooks.md lists it in its table and
// explains it in a paragraph that cites the three rules it enforces and says that in Codex the background-tasks check
// says nothing; and AGENTS.md holds the closing-line rule. hook-registry.test.mjs compares the clients and the table
// generically; these assertions name this script, so a missing entry fails here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';
import { RULE_CLOSING, SCRIPT } from './check-turn-close-fixture.mjs';

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const settings = JSON.parse(read('.claude/settings.json'));
const codex = JSON.parse(read('.codex/hooks.json'));
const MODEL = 'check-observation.mjs';
const hooksOf = (config, event) => (config.hooks[event] ?? []).flatMap((group) => group.hooks);
const ownHooks = (config, event, name) => hooksOf(config, event).filter((hook) => JSON.stringify(hook).includes(name));
const eventsOf = (config, name) => Object.entries(config.hooks).filter(([, groups]) => JSON.stringify(groups).includes(name)).map(([event]) => event);
const swap = (value) => JSON.parse(JSON.stringify(value).replaceAll(MODEL, SCRIPT));
const hooksDoc = read('.readme/92-agent-hooks.md');
const paragraphOf = (name) => hooksDoc.split(/\r?\n\s*\r?\n/).find((block) => !block.startsWith('|') && block.includes(`.scripts/${name}`));

test('Claude Code registers the turn-close hook for Stop as node with the script path and a status message', () => {
  const own = ownHooks(settings, 'Stop', SCRIPT);
  assert.equal(own.length, 1);
  assert.equal(own[0].type, 'command');
  assert.equal(own[0].command, 'node');
  assert.deepEqual(own[0].args, [`\${CLAUDE_PROJECT_DIR}/.scripts/${SCRIPT}`]);
  assert.equal(typeof own[0].statusMessage, 'string');
  assert.notEqual(own[0].statusMessage.trim(), '');
  assert.deepEqual(Object.keys(own[0]), Object.keys(ownHooks(settings, 'Stop', MODEL)[0]));
});

test('Codex registers the turn-close hook for Stop with the launcher of the observation hook', () => {
  const own = ownHooks(codex, 'Stop', SCRIPT);
  assert.equal(own.length, 1);
  const model = swap(ownHooks(codex, 'Stop', MODEL)[0]);
  assert.deepEqual(Object.keys(own[0]), Object.keys(model));
  assert.equal(own[0].type, 'command');
  assert.equal(own[0].command, model.command);
  assert.equal(own[0].commandWindows, model.commandWindows);
  assert.ok(own[0].command.includes(`.scripts/${SCRIPT}`));
  assert.equal(typeof own[0].statusMessage, 'string');
  assert.notEqual(own[0].statusMessage.trim(), '');
});

test('neither client registers the turn-close hook for SubagentStop or any other event than Stop', () => {
  for (const config of [settings, codex]) {
    assert.ok(!JSON.stringify(config.hooks.SubagentStop ?? []).includes(SCRIPT));
    assert.deepEqual(eventsOf(config, SCRIPT), ['Stop']);
  }
});

test('.readme/92-agent-hooks.md lists the turn-close hook in its registry table under Stop with the rule of command execution and AGENTS.md', () => {
  assert.ok(hooksDoc.includes(`.scripts/${SCRIPT}`), `${SCRIPT} is not named`);
  const section = hooksDoc.split(/^## Registro\s*$/m)[1]?.split(/^## /m)[0] ?? '';
  const rows = section.split(/\r?\n/).filter((line) => line.startsWith('|') && line.includes(`\`.scripts/${SCRIPT}\``));
  assert.equal(rows.length, 1, 'exactly one row of the registry table names the script');
  const cells = rows[0].split('|');
  assert.ok(cells[2].includes('`Stop`') && !cells[2].includes('SubagentStop'), rows[0]);
  assert.ok(cells[3].includes('16-command-execution.md'), `the row does not cite rule 16: ${rows[0]}`);
  assert.ok(cells[3].includes('AGENTS.md'), `the row does not cite AGENTS.md: ${rows[0]}`);
});

test('.readme/92-agent-hooks.md explains the turn-close hook in a paragraph that cites its three rules and what Codex omits', () => {
  const paragraph = paragraphOf(SCRIPT);
  assert.ok(paragraph, 'no paragraph describes the script');
  assert.ok(paragraph.includes('16-command-execution.md'), 'the paragraph does not cite rule 16');
  assert.ok(paragraph.includes('AGENTS.md'), 'the paragraph does not cite AGENTS.md');
  assert.ok(paragraph.includes('.temp/'), 'the paragraph does not cite the .temp/ rule');
  assert.match(paragraph, /línea de cierre/i, 'the paragraph does not cite the closing-line rule');
  assert.ok(paragraph.includes('background_tasks'), 'the paragraph does not name the field');
  assert.ok(paragraph.includes('Codex'), 'the paragraph does not explain Codex');
  assert.ok(paragraph.includes('SubagentStop'), 'the paragraph does not explain SubagentStop');
});

test('the state-marker rule of AGENTS.md allows the markers in the lists and the closing line, and ❓ only in the closing line', () => {
  const rule = read('AGENTS.md').split(/\r?\n/).find((line) => line.startsWith('- For a change, report'));
  assert.ok(rule, 'no rule starts with "For a change, report"');
  assert.match(rule.split(';').at(-1), /^ use those markers only there and in the closing line, ❓ only in it\.$/, rule);
});

test('AGENTS.md holds the closing-line rule, with the four closings', () => {
  const rule = read('AGENTS.md').split(/\r?\n/).find((line) => line.startsWith(`- ${RULE_CLOSING}`));
  assert.ok(rule, `no rule starts with "${RULE_CLOSING}"`);
  for (const mark of ['✅', '⏳', '❌', '❓']) assert.ok(rule.includes(mark), `${mark} is missing from the rule: ${rule}`);
  assert.ok(rule.includes('?'), `the question mark is missing from the rule: ${rule}`);
});
