// The closing-line check of the Stop hook check-turn-close.mjs does not take the question lines that check-plan-stop.mjs
// looks for in a plan run (- [P-01] …?, - Handoff [P-01] …? and - fragment NN …?) as a closing line: AGENTS.md requires
// the closing line after the questions, so a message that ends in one of them blocks, and the same message passes once
// a last line ❓ …? follows it.

import assert from 'node:assert/strict';
import test from 'node:test';
import { makeRepo } from './support.mjs';
import { silent, stop } from './check-turn-close-fixture.mjs';

const FENCE = '```';
const withMessage = (last_assistant_message, extra = {}) => ({ session_id: 's1', last_assistant_message, ...extra });
const CLOSING_QUESTION = '❓ Should we ship?';

const QUESTIONS = {
  'a plan question': '- [P-01] Should we ship?',
  'a handoff question': '- Handoff [P-02] Approve the release?',
  'a fragment question': '- fragment 03 Which option do we keep?',
  'a plan question after an asterisk bullet': '* [P-01] Should we ship?',
  'a plan question with the full-width mark': '- [P-01] ¿Lo publicamos？',
  'a plan question with a label': '- [P-01] [blocked] Should we ship?',
  'a plan question with up to three spaces of indent': '   - [P-01] Should we ship?',
  'a plan question followed by blank lines': '- [P-01] Should we ship?\n\n  \n',
  'a list of plan questions after a report': 'Report.\n\n- [P-01] First question here?\n- [P-02] Second question here?',
};

const NOT_CLOSINGS = {
  'a plan question without the question mark': '- [P-01] text without question mark',
  'a plan question that ends in a sentence after the mark': '- [P-01] Should we ship? Yes.',
  'a plan question without the bullet': '[P-01] Should we ship?',
  'a plan question only inside a code block': `All good.\n${FENCE}\n- [P-01] Should we ship?\n${FENCE}`,
};

function outcomes(t, table, input) {
  const repo = makeRepo(t);
  return Object.entries(table).map(([name, text]) => [name, text, stop(repo, input(text))]);
}

test('a final message that ends in a plan question line blocks, whether or not it is the last stop of the turn', (t) => {
  for (const extra of [{}, { stop_hook_active: true }]) {
    const table = { ...QUESTIONS, ...NOT_CLOSINGS };
    for (const [name, text, result] of outcomes(t, table, (text) => withMessage(text, extra))) {
      const label = `${name}${extra.stop_hook_active ? ' (active)' : ''}: ${JSON.stringify(text)}`;
      assert.notEqual(result.stdout.trim(), '', `an output was expected for ${label}`);
      const output = JSON.parse(result.stdout);
      if (extra.stop_hook_active) assert.equal(output.decision, undefined, label);
      else assert.equal(output.decision, 'block', label);
    }
  }
});

test('the same plan question lines pass once a closing line ❓ …? follows them', (t) => {
  const table = Object.fromEntries(Object.entries(QUESTIONS).map(([name, text]) => [name, `${text}\n\n${CLOSING_QUESTION}`]));
  for (const extra of [{}, { stop_hook_active: true }]) {
    for (const [name, text, result] of outcomes(t, table, (text) => withMessage(text, extra))) silent(result, `${name}: ${JSON.stringify(text)}`);
  }
});

test('a closing line ❓ without the question mark after plan questions still blocks', (t) => {
  const repo = makeRepo(t);
  const result = stop(repo, withMessage('- [P-01] Should we ship?\n\n❓ Should we ship'));
  assert.equal(JSON.parse(result.stdout).decision, 'block');
});
