// The check of background tasks in the Stop hook check-turn-close.mjs: it only warns, through systemMessage, when the
// background_tasks of its input hold a shell or monitor task whose status is not terminal, citing the rule of command
// execution. It reads the input with readHookInput, so a missing or malformed payload reads as no tasks. Every input
// here closes with a valid line, so the closing check stays out of the way.

import assert from 'node:assert/strict';
import test from 'node:test';
import { makeRepo } from './support.mjs';
import { RULE_16, closed, message, silent, startTurn, stop, task } from './check-turn-close-fixture.mjs';

const stopWith = (repo, background_tasks) => stop(repo, closed({ background_tasks }));

test('a running shell warns with its id, its description and the rule of command execution, and never decides', (t) => {
  const repo = makeRepo(t);
  const text = message(stopWith(repo, [task('b1x9', 'shell', 'running', 'dev server on port 3000', { command: 'npm run dev' })]));
  assert.ok(text.includes('b1x9'), text);
  assert.ok(text.includes('dev server on port 3000'), text);
  assert.ok(text.includes(RULE_16), text);
});

test('a monitor with an unknown or a missing status counts as alive and warns', (t) => {
  const repo = makeRepo(t);
  const unknown = message(stopWith(repo, [task('m1', 'monitor', 'weird-state', 'watch the deploy log')]));
  assert.ok(unknown.includes('m1') && unknown.includes('watch the deploy log'), unknown);
  const missing = message(stopWith(repo, [{ id: 'm2', type: 'monitor', description: 'follow the build' }]));
  assert.ok(missing.includes('m2') && missing.includes('follow the build'), missing);
  assert.ok(missing.includes(RULE_16), missing);
});

test('shell and monitor tasks in a terminal status stay silent', (t) => {
  const repo = makeRepo(t);
  for (const type of ['shell', 'monitor']) {
    for (const status of ['completed', 'failed', 'killed', 'stopped']) {
      silent(stopWith(repo, [task('t1', type, status, 'already over')]), `${type} ${status}`);
    }
  }
});

test('a terminal task is not named when a live one is, and only the live one is', (t) => {
  const repo = makeRepo(t);
  const text = message(stopWith(repo, [task('done1', 'shell', 'completed', 'finished build'), task('live1', 'shell', 'running', 'open watcher')]));
  assert.ok(text.includes('live1') && text.includes('open watcher'), text);
  assert.ok(!text.includes('done1') && !text.includes('finished build'), text);
});

test('subagent, workflow, teammate and other types stay silent even when running', (t) => {
  const repo = makeRepo(t);
  for (const type of ['subagent', 'workflow', 'teammate', 'remote', 'other']) {
    silent(stopWith(repo, [task('x1', type, 'running', 'not a process of this rule')]), type);
  }
  silent(stopWith(repo, [task('x1', 'subagent', 'running', 'a'), task('x2', 'workflow', 'running', 'b'), task('x3', 'teammate', 'running', 'c')]), 'only non-process types');
});

test('without the field, with an empty array, a non-array value, empty stdin or invalid JSON nothing is printed', (t) => {
  const repo = makeRepo(t);
  silent(stop(repo, closed()), 'no field');
  silent(stopWith(repo, []), 'empty array');
  for (const value of [null, 'running', 7, task('b1', 'shell', 'running', 'd')]) {
    silent(stopWith(repo, value), JSON.stringify(value));
  }
  silent(stop(repo, null, ''), 'empty stdin');
  silent(stop(repo, null, '{ not json'), 'invalid JSON');
  silent(stop(repo, null, 'null'), 'null input');
});

test('invalid stdin never reaches the tasks, even in a repository with a stray file: nothing is printed, as no session id gives no turn marker', (t) => {
  const repo = makeRepo(t);
  startTurn(repo);
  repo.write('debug.log', 'x\n');
  silent(stop(repo, null, '{ not json'), 'invalid stdin beside a stray file');
});

test('every live shell or monitor is named, in one message', (t) => {
  const repo = makeRepo(t);
  const text = message(stopWith(repo, [
    task('s1', 'shell', 'running', 'first watcher'),
    task('s2', 'monitor', 'pending', 'second monitor'),
    task('s3', 'shell', 'completed', 'ended one'),
    task('s4', 'shell', undefined, 'third without status'),
    task('a1', 'subagent', 'running', 'an agent'),
  ]));
  for (const needle of ['s1', 'first watcher', 's2', 'second monitor', 's4', 'third without status', RULE_16]) {
    assert.ok(text.includes(needle), `${needle} is missing: ${text}`);
  }
  assert.ok(!text.includes('ended one') && !text.includes('an agent'), text);
});

test('a task description cannot split the message into several lines', (t) => {
  const repo = makeRepo(t);
  const text = message(stopWith(repo, [task('b1', 'shell', 'running', 'first\nsecond   third')]));
  assert.ok(text.includes('first second third'), text);
});

test('a task id or description cannot reorder the message: bidi controls are shown escaped', (t) => {
  const repo = makeRepo(t);
  const text = message(stopWith(repo, [task('b‮1', 'shell', 'running', 'abc‮def⁦‏')]));
  assert.ok(!/[‮⁦‏]/u.test(text), JSON.stringify(text));
  assert.ok(text.includes('b\\u202e1') && text.includes('abc\\u202edef\\u2066\\u200f'), text);
});

test('the list of live tasks stops at ten and counts the rest, as the list of stray files does', (t) => {
  const repo = makeRepo(t);
  const live = Array.from({ length: 13 }, (_, i) => task(`id${String(i).padStart(2, '0')}`, 'shell', 'running', `watcher ${i}`));
  const text = message(stopWith(repo, [task('gone', 'shell', 'completed', 'ended'), ...live]));
  for (const named of live.slice(0, 10)) assert.ok(text.includes(named.id), `${named.id} is missing: ${text}`);
  for (const hidden of live.slice(10)) assert.ok(!text.includes(hidden.id), `${hidden.id} should not be listed: ${text}`);
  assert.match(text, / and 3 more\. /);
  assert.ok(text.includes(RULE_16) && !text.includes('gone'), text);
});

test('exactly ten live tasks are all named, with no count of the rest', (t) => {
  const repo = makeRepo(t);
  const text = message(stopWith(repo, Array.from({ length: 10 }, (_, i) => task(`id${i}`, 'monitor', 'running', `watcher ${i}`))));
  assert.ok(text.includes('id0') && text.includes('id9'), text);
  assert.ok(!/ more\b/.test(text), text);
});

test('an id or a description that is not a string keeps the warning: it is shown as JSON even when it cannot become a string', (t) => {
  const repo = makeRepo(t);
  const hostile = { toString: 1 };
  const byId = message(stopWith(repo, [task(hostile, 'shell', 'running', 'watcher one')]));
  assert.ok(byId.includes('{"toString":1}') && byId.includes('watcher one') && byId.includes(RULE_16), byId);
  const byDescription = message(stopWith(repo, [task('w2', 'monitor', 'running', hostile)]));
  assert.ok(byDescription.includes('w2') && byDescription.includes('{"toString":1}') && byDescription.includes(RULE_16), byDescription);
  const beside = message(stopWith(repo, [task(hostile, 'shell', 'running', hostile), task('w3', 'shell', 'running', 'third')]));
  assert.ok(beside.includes('w3') && beside.includes('third'), beside);
  const plain = message(stopWith(repo, [task(7, 'shell', 'running', true)]));
  assert.ok(plain.includes('7 (shell: true)'), plain);
});

test('an id nested too deep for JSON.stringify keeps the warning, without the id', (t) => {
  const repo = makeRepo(t);
  const deep = '['.repeat(200000) + ']'.repeat(200000);
  const raw = `{"last_assistant_message":"✅ Done.","background_tasks":[{"id":${deep},"type":"shell","status":"running","description":"deep watcher"}]}`;
  const text = message(stop(repo, null, raw));
  assert.ok(text.includes('deep watcher') && text.includes(RULE_16), text);
});

test('the hook exits 0 and never emits a decision on live tasks, whether the stop was continued or not', (t) => {
  const repo = makeRepo(t);
  for (const stop_hook_active of [true, false]) {
    const result = stop(repo, closed({ stop_hook_active, background_tasks: [task('b1', 'shell', 'running', 'd')] }));
    assert.equal(JSON.parse(result.stdout).decision, undefined);
  }
});
