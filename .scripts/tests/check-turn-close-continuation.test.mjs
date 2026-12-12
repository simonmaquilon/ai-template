// The brake and the continuation token of the closing-line block of the Stop hook check-turn-close.mjs. A client may
// deliver stop_hook_active as false on every stop, so the hook keeps its own count with stop-brake.mjs, under the turn
// marker of check-file-length.mjs (.temp/check-file-length/<session_id>): it blocks at most once in a turn, and the
// following stops of the turn only warn. The reason ends with a token that isContinuation of turn-marker.mjs
// recognizes, so the continuation prompt never redoes the turn marker, which would restart the count.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { isContinuation } from '../turn-marker.mjs';
import { makeRepo } from './support.mjs';
import { TOKEN, startTurn, stop } from './check-turn-close-fixture.mjs';

// A final message with no closing line, from a client that never sets stop_hook_active.
const open = (text = 'All good.') => ({ session_id: 's1', last_assistant_message: text, stop_hook_active: false });

function printed(result) {
  assert.notEqual(result.stdout.trim(), '', 'an output was expected');
  return JSON.parse(result.stdout);
}

// What the hook does in the second stop of a turn: it warns through systemMessage and does not decide.
function warnsOnly(output, label) {
  assert.equal(output.decision, undefined, `${label}: the turn was blocked again: ${JSON.stringify(output)}`);
  assert.deepEqual(Object.keys(output), ['systemMessage'], label);
  assert.ok(output.systemMessage.includes('AGENTS.md') && /closing line/.test(output.systemMessage), output.systemMessage);
}

test('a prompt that carries the continuation token of the turn-close hook is a continuation, wherever the client places it', () => {
  for (const prompt of [TOKEN, `Stop hook feedback: add the closing line. ${TOKEN}`, `note\n${TOKEN}`, `${TOKEN} tail`]) {
    assert.equal(isContinuation(prompt), true, JSON.stringify(prompt));
  }
  for (const prompt of ['a normal prompt', '[check-turn-close:continuatio]', '[check-turn-close]', undefined, null, 7]) {
    assert.equal(isContinuation(prompt), false, String(prompt));
  }
});

test('the reason of the block ends with the continuation token, with a turn marker or without one', (t) => {
  const repo = makeRepo(t);
  const bare = printed(stop(repo, open()));
  assert.equal(bare.decision, 'block');
  assert.ok(bare.reason.trimEnd().endsWith(TOKEN), `no marker: ${bare.reason}`);
  startTurn(repo);
  const marked = printed(stop(repo, open()));
  assert.equal(marked.decision, 'block');
  assert.ok(marked.reason.trimEnd().endsWith(TOKEN), `with a marker: ${marked.reason}`);
});

test('with stop_hook_active always false the hook blocks once in a turn, and the other stops of it only warn, whatever the message', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  assert.equal(printed(stop(repo, open())).decision, 'block', 'the first stop blocks');
  for (const text of ['All good.', 'All good.', 'Another final message without a closing line.']) warnsOnly(printed(stop(repo, open(text))), text);
});

test('a new turn restarts the brake: its first stop blocks and the second only warns', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  assert.equal(printed(stop(repo, open())).decision, 'block');
  warnsOnly(printed(stop(repo, open())), 'second stop of the first turn');
  startTurn(repo);
  assert.equal(printed(stop(repo, open())).decision, 'block', 'the first stop of the new turn blocks');
  warnsOnly(printed(stop(repo, open())), 'second stop of the new turn');
});

test('the brake is kept per session: a turn of another session blocks once as well, and a valid closing line spends nothing', (t) => {
  const repo = makeRepo(t);
  startTurn(repo, 60, 's1');
  startTurn(repo, 60, 's2');
  assert.equal(stop(repo, { session_id: 's1', last_assistant_message: '✅ Done.', stop_hook_active: false }).stdout, '', 'a valid line says nothing');
  assert.equal(printed(stop(repo, open())).decision, 'block', 's1 blocks once');
  warnsOnly(printed(stop(repo, open())), 's1 second stop');
  assert.equal(printed(stop(repo, { ...open(), session_id: 's2' })).decision, 'block', 's2 blocks once too');
});

test('the continuation prompt of the block keeps the turn marker, so the brake still holds when the client never sets stop_hook_active', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  const marker = join(repo.dir, '.temp', 'check-file-length', 's1');
  const original = readFileSync(marker, 'utf8');
  const { reason } = printed(stop(repo, open()));
  const prompt = `Stop hook feedback:\n${reason}`;
  assert.equal(repo.script('check-file-length.mjs', ['--hook', '--turn-start'], JSON.stringify({ session_id: 's1', prompt })).status, 0);
  assert.equal(readFileSync(marker, 'utf8'), original, 'a continuation never redoes the turn marker');
  warnsOnly(printed(stop(repo, open())), 'stop after the continuation prompt');
});
