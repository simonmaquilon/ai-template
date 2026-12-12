// The brake of the closing-line block of the Stop hook check-turn-close.mjs is its own. Both hooks run at the end of a
// turn, in parallel, and keep their count under the turn marker of check-file-length.mjs (.temp/check-file-length/):
// check-file-length.mjs in <session_id>.stop, at most three blocks, and check-turn-close.mjs in <session_id>.close, at
// most one. A block of one hook never spends a block of the other, and they never write the same file.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { makeRepo, numbered } from './support.mjs';
import { startTurn, stop } from './check-turn-close-fixture.mjs';

const OPEN = { session_id: 's1', last_assistant_message: 'All good.', stop_hook_active: false };
const WEEK_AGO = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);

// The turn-end pass of check-file-length.mjs for a client that never sets stop_hook_active, after a new file over the
// limit, which makes the set of violations a new one.
function lengthStop(repo, name) {
  repo.write(name, numbered(151));
  return repo.script('check-file-length.mjs', ['--hook'], JSON.stringify({ session_id: 's1', stop_hook_active: false }));
}

const decision = (repo) => JSON.parse(stop(repo, OPEN).stdout).decision;
const folder = (repo) => join(repo.dir, '.temp', 'check-file-length');

test('a closing-line block spends none of the three blocks of check-file-length.mjs in the same turn', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  assert.equal(decision(repo), 'block', 'the closing line blocks');
  for (const name of ['a.go', 'b.go', 'c.go']) assert.equal(lengthStop(repo, name).status, 2, `${name} still blocks after the closing block`);
  assert.equal(lengthStop(repo, 'd.go').status, 0, 'a fourth set is past the limit of three');
});

test('three blocks of check-file-length.mjs spend nothing of the closing-line block of the turn, which blocks once', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  for (const name of ['a.go', 'b.go', 'c.go']) assert.equal(lengthStop(repo, name).status, 2, name);
  assert.equal(decision(repo), 'block', 'the closing line still blocks');
  assert.equal(decision(repo), undefined, 'and only once');
});

test('a closing-line block writes <session>.close with the turn time and never touches <session>.stop, and a length block the reverse', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  assert.equal(decision(repo), 'block');
  const close = join(folder(repo), 's1.close');
  const [turn, ...prints] = readFileSync(close, 'utf8').split('\n');
  assert.equal(turn, readFileSync(join(folder(repo), 's1'), 'utf8'), 'the state is bound to the turn');
  assert.equal(prints.length, 1, 'one set blocked');
  assert.equal(existsSync(join(folder(repo), 's1.stop')), false, 'the length state was never written');
  assert.equal(lengthStop(repo, 'a.go').status, 2);
  assert.equal(readFileSync(close, 'utf8'), [turn, ...prints].join('\n'), 'a length block leaves the closing state as it was');
  assert.equal(readFileSync(join(folder(repo), 's1.stop'), 'utf8').split('\n').length, 2, 'the length state holds its own block only');
});

test('a new turn restarts the closing brake and the idle sweep of the markers removes a week-old <session>.close, and only a state-shaped one', (t) => {
  const repo = makeRepo(t);
  repo.write('.temp/check-file-length/s2.close', `${Date.now()}\n0123456789abcdef`);
  repo.write('.temp/check-file-length/s3.close', `${Date.now()}\n0123456789abcdef`);
  repo.write('.temp/check-file-length/s4.close', 'precious\n');
  for (const name of ['s2.close', 's4.close']) utimesSync(join(folder(repo), name), WEEK_AGO, WEEK_AGO);
  startTurn(repo);
  assert.equal(decision(repo), 'block');
  startTurn(repo);
  assert.equal(existsSync(join(folder(repo), 's2.close')), false, 'idle state is swept');
  assert.equal(existsSync(join(folder(repo), 's3.close')), true, 'recent state stays');
  assert.equal(existsSync(join(folder(repo), 's4.close')), true, 'a file that is not state-shaped stays');
  assert.equal(decision(repo), 'block', 'the new turn blocks again');
});
