// The closing-line check of the Stop hook check-turn-close.mjs (the rule of AGENTS.md that starts "End every turn's
// final message with one closing line"): it removes the fenced code blocks of last_assistant_message and takes the last
// non-empty line. That line is valid when, once ** formatting is removed, it starts with ✅, ⏳ or ❌, or starts with ❓ and
// ends in ? or ？. A line with a bullet is never valid (check-turn-close-list.test.mjs). Otherwise the hook blocks, unless
// stop_hook_active is true, and then it only adds the warning to systemMessage. A missing or empty message says nothing.
// Warnings of the other checks share the same JSON, and the exit status is always 0.

import assert from 'node:assert/strict';
import test from 'node:test';
import { makeRepo } from './support.mjs';
import { RULE_16, RULE_CLOSING, closed, message, silent, startTurn, stop, task } from './check-turn-close-fixture.mjs';

const FENCE = '```';
const withMessage = (last_assistant_message, extra = {}) => ({ session_id: 's1', last_assistant_message, ...extra });

const VALID = {
  'a done line': '✅ Done.',
  'a pending line': '⏳ Waiting for the build.',
  'a failed line': '❌ The check failed.',
  'a question with the ascii mark': '❓ Shall I proceed with the migration?',
  'a question with the full-width mark': '❓ ¿Sigo con la migración？',
  'a failed line in bold': '**❌ The check failed.**',
  'a question with the mark in bold': '**❓** Shall I proceed?',
  'a closing line after a long body': 'Report.\n\nMore detail on the change.\n\n✅ Done.',
  'a closing line followed by blank lines': '✅ Done.\n\n  \n\n',
  'a closing line followed by a code block': `✅ Done.\n${FENCE}js\nconst a = 1;\n${FENCE}`,
  'a closing line between code blocks, the last one holding prose': `Text.\n${FENCE}\n✕ not a close\n${FENCE}\n✅ Done.\n${FENCE}sh\nnpm test\n${FENCE}`,
};

const INVALID = {
  'plain prose': 'All the tests pass.',
  'prose after an earlier valid line': '✅ Done.\nAll the tests pass.',
  'a marker that is not at the start': 'All done ✅',
  'a bullet with prose': '- All the tests pass.',
  'a question without the mark': 'Shall I proceed?',
  'a full-width question without the mark': '¿Sigo con la migración？',
  'a bullet question without the mark': '- Shall I proceed?',
  'the mark without a question mark at the end': '❓ Shall I proceed',
  'the mark with text after the question mark': '❓ Shall I proceed? Yes.',
  'a done line only inside a code block': `Result:\n${FENCE}\n✅ ok\n${FENCE}`,
  'a question only inside a code block': `Result:\n${FENCE}\n❓ ok?\n${FENCE}`,
  'prose followed by a code block that holds the marker': `All good.\n${FENCE}\n✅ Done.\n${FENCE}`,
};

// Each message runs in its own hook process, in a repository with nothing stray.
function outcomes(t, table, input = withMessage) {
  const repo = makeRepo(t);
  return Object.entries(table).map(([name, text]) => [name, text, stop(repo, input(text))]);
}

function blocked(result, label) {
  assert.notEqual(result.stdout.trim(), '', `a block was expected for ${label}`);
  const output = JSON.parse(result.stdout);
  assert.equal(output.decision, 'block', label);
  assert.equal(typeof output.reason, 'string');
  return output;
}

test('a final message whose closing line is valid prints nothing', (t) => {
  for (const [name, text, result] of outcomes(t, VALID)) silent(result, `${name}: ${JSON.stringify(text)}`);
});

test('a final message whose last line is not a closing line blocks with a reason that gives the rule and the four closings', (t) => {
  for (const [name, text, result] of outcomes(t, INVALID)) {
    const output = blocked(result, `${name}: ${JSON.stringify(text)}`);
    assert.ok(output.reason.includes(RULE_CLOSING), output.reason);
    for (const mark of ['✅', '⏳', '❌', '❓', '?']) assert.ok(output.reason.includes(mark), `${mark} is missing: ${output.reason}`);
    assert.equal(output.systemMessage, undefined, 'a block alone has no systemMessage');
  }
});

test('with stop_hook_active the same messages do not block: they only warn, citing the rule', (t) => {
  for (const [name, text, result] of outcomes(t, INVALID, (text) => withMessage(text, { stop_hook_active: true }))) {
    const output = JSON.parse(result.stdout || '{}');
    assert.equal(output.decision, undefined, `${name}: ${JSON.stringify(text)}`);
    assert.deepEqual(Object.keys(output), ['systemMessage'], name);
    assert.ok(output.systemMessage.includes('AGENTS.md'), output.systemMessage);
    assert.match(output.systemMessage, /closing line/, output.systemMessage);
  }
});

test('with stop_hook_active a valid closing line still prints nothing, and a false value blocks like a missing one', (t) => {
  const repo = makeRepo(t);
  silent(stop(repo, withMessage('✅ Done.', { stop_hook_active: true })), 'valid and active');
  silent(stop(repo, withMessage('✅ Done.', { stop_hook_active: false })), 'valid and not active');
  for (const extra of [{ stop_hook_active: false }, {}]) blocked(stop(repo, withMessage('All good.', extra)), JSON.stringify(extra));
});

test('a message that is empty, missing or null says nothing, even with stop_hook_active', (t) => {
  const repo = makeRepo(t);
  for (const extra of [{}, { stop_hook_active: true }]) {
    silent(stop(repo, withMessage('', extra)), 'empty');
    silent(stop(repo, withMessage(null, extra)), 'null');
    silent(stop(repo, { session_id: 's1', ...extra }), 'missing');
  }
  silent(stop(repo, null, '{}'), 'empty object');
});

test('empty or invalid stdin says nothing about the closing line', (t) => {
  const repo = makeRepo(t);
  silent(stop(repo, null, ''), 'empty stdin');
  silent(stop(repo, null, '{ not json'), 'invalid JSON');
  silent(stop(repo, null, 'null'), 'null input');
});

test('a missing message silences an empty input, not a missing session_id: a message without it blocks unless stop_hook_active', (t) => {
  const repo = makeRepo(t);
  assert.equal(JSON.parse(stop(repo, { last_assistant_message: 'All good.' }).stdout).decision, 'block');
  assert.equal(JSON.parse(stop(repo, { last_assistant_message: 'All good.', stop_hook_active: true }).stdout).decision, undefined);
});

test('the block and the warning of a live task come in the same JSON, with the rule of command execution in systemMessage', (t) => {
  const repo = makeRepo(t);
  const result = stop(repo, withMessage('All good.', { background_tasks: [task('b7k2', 'shell', 'running', 'dev server')] }));
  assert.equal(result.stdout.trim().split('\n').length, 1, 'one JSON on one line');
  const output = blocked(result, 'live task and prose');
  assert.ok(output.reason.includes(RULE_CLOSING), output.reason);
  assert.equal(typeof output.systemMessage, 'string');
  assert.ok(output.systemMessage.includes('b7k2') && output.systemMessage.includes('dev server'), output.systemMessage);
  assert.ok(output.systemMessage.includes(RULE_16), output.systemMessage);
});

test('the block, a live task and a stray file share one JSON, and the three warnings share one systemMessage when it does not block', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  repo.write('debug.log', 'x\n');
  const tasks = [task('b7k2', 'monitor', 'running', 'log follower')];
  const block = blocked(stop(repo, withMessage('All good.', { background_tasks: tasks })), 'block with two warnings');
  assert.ok(block.systemMessage.includes('b7k2') && block.systemMessage.includes('debug.log'), block.systemMessage);
  const output = JSON.parse(stop(repo, withMessage('All good.', { background_tasks: tasks, stop_hook_active: true })).stdout);
  assert.deepEqual(Object.keys(output), ['systemMessage']);
  for (const needle of ['b7k2', 'debug.log', RULE_16, 'closing line']) assert.ok(output.systemMessage.includes(needle), `${needle} is missing: ${output.systemMessage}`);
});

test('a valid closing line leaves the warnings of live tasks and stray files alone, with no decision', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  repo.write('debug.log', 'x\n');
  const text = message(stop(repo, closed({ background_tasks: [task('b7k2', 'shell', 'running', 'watcher')] })));
  assert.ok(text.includes('b7k2') && text.includes('debug.log'), text);
  assert.ok(!text.includes('closing line'), text);
});

test('the exit status is always 0, blocking or not, with a closing line or without, and on any stdin', (t) => {
  const repo = makeRepo(t);
  const inputs = [withMessage('All good.'), withMessage('All good.', { stop_hook_active: true }), withMessage('✅ Done.'), withMessage(''), {}];
  for (const input of inputs) assert.equal(repo.script('check-turn-close.mjs', [], JSON.stringify(input)).status, 0, JSON.stringify(input));
  for (const raw of ['', '{ not json', 'null', '[]', '7']) assert.equal(repo.script('check-turn-close.mjs', [], raw).status, 0, raw);
});
