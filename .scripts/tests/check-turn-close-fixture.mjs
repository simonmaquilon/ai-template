// Helpers for the tests of the Stop hook check-turn-close.mjs, which gathers the warnings of the end of a turn: the
// background tasks still alive, the stray untracked files, and the closing line of the final message.

import assert from 'node:assert/strict';
import { utimesSync } from 'node:fs';
import { join } from 'node:path';

export const SCRIPT = 'check-turn-close.mjs';
export const RULE_16 = '.agents/instructions/16-command-execution.md';
export const RULE_CLOSING = "End every turn's final message with one closing line";
export const CLOSING = '✅ Done.';
// The fixed string that ends the reason of the closing-line block, which turn-marker.mjs reads as a continuation prompt.
export const TOKEN = '[check-turn-close:continuation]';

// Starts the turn of a session with the turn-start pass of check-file-length.mjs, which writes the turn marker under
// .temp/check-file-length/ that the brake and the stray-file check read, and sets its time to `seconds` ago, so a file
// written later is of the turn and one dated before is not.
export function startTurn(repo, seconds = 60, session = 's1') {
  const result = repo.script('check-file-length.mjs', ['--hook', '--turn-start'], JSON.stringify({ session_id: session }));
  assert.equal(result.status, 0, `the turn start never fails: ${result.stderr}`);
  const time = new Date(Date.now() - seconds * 1000);
  utimesSync(join(repo.dir, '.temp', 'check-file-length', session), time, time);
}
export const task = (id, type, status, description, extra = {}) => ({ id, type, status, description, ...extra });

// Stop input whose final message closes validly, so that the closing check stays out of the way, plus extra fields.
export const closed = (extra = {}) => ({ session_id: 's1', last_assistant_message: CLOSING, ...extra });

// Runs the hook in a repository with the given input object or, when raw is given, with that stdin text. The hook always
// exits 0.
export function stop(repo, input = closed(), raw = JSON.stringify(input)) {
  const result = repo.script(SCRIPT, [], raw);
  assert.equal(result.status, 0, `the hook always exits 0: ${result.stderr}`);
  return result;
}

// The output of a warning that does not block: one JSON with systemMessage only and no decision.
export function message(result) {
  assert.notEqual(result.stdout.trim(), '', 'a warning was expected');
  const output = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(output), ['systemMessage']);
  assert.equal(typeof output.systemMessage, 'string');
  return output.systemMessage;
}

export function silent(result, why) {
  assert.deepEqual([result.status, result.stdout], [0, ''], `${why}: ${result.stdout}`);
}
