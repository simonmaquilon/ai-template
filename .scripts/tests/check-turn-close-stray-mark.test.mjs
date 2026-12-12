// The turn mark of the stray-file check of the Stop hook check-turn-close.mjs. As check-observation.mjs does, it counts
// only the untracked, not ignored files modified after the turn marker of check-file-length.mjs
// (.temp/check-file-length/<session_id>), so a file left before the turn is never blamed on it. Every input closes with
// a valid line, so the closing check stays out of the way.

import assert from 'node:assert/strict';
import { utimesSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { makeRepo } from './support.mjs';
import { message, silent, startTurn, stop } from './check-turn-close-fixture.mjs';

// Writes an untracked file whose modification time is `seconds` ago, so the turn marker, 60 s ago, is before or after it.
function write(repo, path, text, seconds) {
  repo.write(path, text);
  const time = new Date(Date.now() - seconds * 1000);
  utimesSync(join(repo.dir, path), time, time);
}

test('untracked files that look stray but were last modified before the turn marker are not reported', (t) => {
  const repo = makeRepo(t);
  for (const path of ['debug.log', 'null', 'sub/x.tmp', 'a.orig', 'b.rej']) write(repo, path, 'x\n', 120);
  startTurn(repo);
  silent(stop(repo), 'files of an earlier turn');
});

test('a stray name or extension counts whatever the size: an empty null or .log created after the turn marker is reported', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  for (const path of ['null', 'empty.log']) write(repo, path, '', 10);
  const warning = message(stop(repo));
  for (const path of ['null', 'empty.log']) assert.ok(warning.includes(path), `${path} missing from ${warning}`);
});

test('a null created after the turn marker is reported, and the files that stay silent are not named beside it', (t) => {
  const repo = makeRepo(t);
  write(repo, 'old.log', 'x\n', 120);
  startTurn(repo);
  write(repo, '__init__.py', '', 10);
  write(repo, 'null', 'x\n', 10);
  const warning = message(stop(repo));
  assert.ok(warning.includes('null'), warning);
  assert.ok(warning.includes('Keep temporary and ad-hoc artifacts in `.temp/`'), warning);
  assert.ok(!warning.includes('old.log') && !warning.includes('__init__.py'), warning);
});

test('a stray file modified after the turn marker is reported, whether it is new or only touched again', (t) => {
  const repo = makeRepo(t);
  write(repo, 'before.log', 'x\n', 120);
  write(repo, 'touched.tmp', 'x\n', 120);
  startTurn(repo);
  write(repo, 'touched.tmp', 'y\n', 5);
  write(repo, 'deep/er/new.orig', 'x\n', 5);
  const warning = message(stop(repo));
  for (const path of ['touched.tmp', 'deep/er/new.orig']) assert.ok(warning.includes(path), `${path} missing from ${warning}`);
  assert.ok(!warning.includes('before.log'), warning);
});
