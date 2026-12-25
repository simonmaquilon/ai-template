import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const rules = read('.agents/instructions/14-delegation.md').split('\n').filter((line) => line.startsWith('- '));

test('14-delegation.md gives each ready independent task its own subagent without a fixed count', () => {
  const rule = rules.find((line) => line.startsWith('- Give each independent task that is ready its own subagent'));
  assert.equal(
    rule,
    '- Give each independent task that is ready its own subagent, once the contracts and shared files they build on are fixed; group into one brief only same-tier tasks of a few tool calls each, and never independent verification.',
  );
  assert.ok(!/\bat most four\b/.test(rules.join('\n')), 'no rule caps the subagents at a fixed number');
});

test('14-delegation.md starts read-only discovery for queued requests while a change waits, right after the rule on waiting for a subagent', () => {
  const at = rules.findIndex((line) => line.startsWith('- When the client does not let the session wait for a subagent'));
  assert.notEqual(at, -1, 'the rule on waiting for a subagent exists');
  assert.equal(
    rules[at + 1],
    '- While a change waits on a step that cannot be split, delegate read-only discovery for requests the user queued behind it and confirm what it found against the closed change; never start their tests or edits before then.',
  );
});

test('the agent-subagents document keeps that no limit is set and leaves both rules to 14-delegation.md', () => {
  const doc = read('.readme/97-agent-subagents.md');
  assert.ok(!doc.includes('hasta cuatro a la vez'), 'the fixed count is gone');
  assert.ok(doc.includes('La plantilla no fija ningún límite del número de subagentes, concurrentes ni totales'), 'the document says that no limit is set');
  for (const rule of ['va a su propio subagente', 'las peticiones que el usuario dejó en cola']) assert.ok(!doc.includes(rule), `97 repeats a rule of 14-delegation.md: «${rule}»`);
});
