// The closing-line check of the Stop hook check-turn-close.mjs never takes a line with a bullet (- or *) as the closing
// line, whatever mark it carries and in bold or not: AGENTS.md keeps the lists of states apart from the closing line,
// which is a line of its own. A message that ends in such a line blocks, with stop_hook_active it only warns, and the
// same list passes once a closing line of its own follows it.

import assert from 'node:assert/strict';
import test from 'node:test';
import { makeRepo } from './support.mjs';
import { RULE_CLOSING, silent, stop } from './check-turn-close-fixture.mjs';

const withMessage = (last_assistant_message, extra = {}) => ({ session_id: 's1', last_assistant_message, ...extra });
const LIST = '- ⚠️ One risk remains.\n- ✅ Tests pass.';

const BULLETED = {
  'a done line after a bullet dash': '- ✅ Done.',
  'a pending line after a bullet asterisk': '* ⏳ Waiting.',
  'a failed line after a bullet dash': '- ❌ The check failed.',
  'a question after a bullet': '- ❓ Shall I proceed?',
  'a done line in bold and after a bullet': '- **✅ Done.**',
  'a question after a bullet with the mark in bold': '* **❓** Shall I proceed？',
  'the last item of a status list': `Report.\n\n${LIST}`,
  'a status list that ends in a failed item': '- ✅ Tests pass.\n- ❌ Lint failed.',
};

const CLOSED = {
  'a done line': '✅ Done.',
  'a done line in bold': '**✅ Done.**',
  'a pending line with the mark in bold': '**⏳** Waiting for the fix.',
  'a failed line': '❌ The lint failed; fix it next.',
  'a question': '❓ Shall I proceed?',
};

test('a final message that ends in a bulleted line blocks with the rule, and with stop_hook_active it only warns', (t) => {
  const repo = makeRepo(t);
  for (const [name, text] of Object.entries(BULLETED)) {
    const label = `${name}: ${JSON.stringify(text)}`;
    const output = JSON.parse(stop(repo, withMessage(text)).stdout || '{}');
    assert.equal(output.decision, 'block', label);
    assert.ok(output.reason.includes(RULE_CLOSING), label);
    const active = JSON.parse(stop(repo, withMessage(text, { stop_hook_active: true })).stdout || '{}');
    assert.equal(active.decision, undefined, label);
    assert.match(active.systemMessage ?? '', /closing line/, label);
  }
});

test('the same status list passes once a closing line of its own follows it, as a list of bullets with bold marks does', (t) => {
  const repo = makeRepo(t);
  for (const [name, closing] of Object.entries(CLOSED)) {
    for (const list of [LIST, '* **✅** Tests pass.\n* **⚠️** One risk remains.']) {
      const text = `${list}\n\n${closing}`;
      silent(stop(repo, withMessage(text)), `${name}: ${JSON.stringify(text)}`);
    }
  }
});
