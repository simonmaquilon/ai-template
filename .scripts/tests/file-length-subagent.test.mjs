// The SubagentStop pass of check-file-length.mjs: a subagent that created or grew a source file over the limit is sent
// back once, with a message addressed to it that has it move its new code or return any split to its caller, and that block neither carries the continuation token of a
// session stop nor spends the session's own brake.

import assert from 'node:assert/strict';
import { join } from 'node:path';
import { utimesSync } from 'node:fs';
import test from 'node:test';
import { hookFor, makeRepo, numbered, runClientHook } from './support.mjs';

// A repository whose session started its turn a minute ago.
function started(t, id) {
  const repo = makeRepo(t);
  assert.equal(repo.script('check-file-length.mjs', ['--hook', '--turn-start'], JSON.stringify({ session_id: id })).status, 0);
  const past = new Date(Date.now() - 60_000);
  utimesSync(join(repo.dir, '.temp', 'check-file-length', id), past, past);
  return repo;
}
const subagent = (id, extra = {}) => ({ session_id: id, hook_event_name: 'SubagentStop', agent_id: 'a1', stop_hook_active: false, ...extra });

for (const client of ['claude', 'codex']) {
  test(`${client}: a subagent that leaves a source file over the limit is sent back once, with a message addressed to it`, (t) => {
    const id = `sub-${client}`;
    const repo = started(t, id);
    const hook = hookFor(client, 'SubagentStop', 'check-file-length.mjs');
    const stop = (extra) => runClientHook(client, hook, repo, { input: subagent(id, extra) });
    const clean = stop();
    assert.equal(clean.status, 0);
    assert.equal(clean.stdout + clean.stderr, '');
    repo.write('big.go', numbered(151));
    const first = stop();
    assert.equal(first.status, 2);
    assert.match(first.stderr, /^Source files over 150 lines \(03-code-authoring\.md\): big\.go \(151 lines, new\)\. /);
    assert.match(first.stderr, /Move the new code of this change, or part of it, to other files along responsibility boundaries, or return to your caller as an open decision any split of code the request does not cover instead of splitting it; a file already over the limit may change but must not grow; /);
    assert.doesNotMatch(first.stderr, /ask the user/);
    assert.match(first.stderr.trimEnd(), /return any other file to your caller as not yours\.$/);
    assert.doesNotMatch(first.stderr, /continuation/);
    const again = stop({ stop_hook_active: true });
    assert.equal(again.status, 0);
    assert.equal(again.stderr, '');
  });
}

test('the block of a subagent leaves the brake of the session stop untouched, and the session stop keeps its own message', (t) => {
  const repo = started(t, 's1');
  repo.write('big.go', numbered(151));
  const hook = (input) => repo.script('check-file-length.mjs', ['--hook'], JSON.stringify(input));
  assert.equal(hook(subagent('s1')).status, 2);
  assert.equal(hook(subagent('s1', { agent_id: 'a2' })).status, 2, 'each subagent is sent back once');
  const session = hook({ session_id: 's1', hook_event_name: 'Stop', stop_hook_active: false });
  assert.equal(session.status, 2);
  assert.match(session.stderr, /Move the new code of this change, or part of it, to other files along responsibility boundaries, or, before splitting code the request does not cover, ask the user or, as a subagent, return it to your caller as an open decision; a file already over the limit may change but must not grow\. /);
  assert.match(session.stderr.trimEnd(), /Fix the files this task changed and report any other as user-owned\. \[check-file-length:continuation\]$/);
  assert.doesNotMatch(session.stderr, /instead of splitting it|as not yours/);
});

test('a subagent stop without a session id still blocks once, and a continued one goes through', (t) => {
  const repo = makeRepo(t);
  repo.write('big.go', numbered(151));
  const run = (active) => repo.script('check-file-length.mjs', ['--hook'], JSON.stringify({ hook_event_name: 'SubagentStop', agent_id: 'a1', stop_hook_active: active }));
  assert.equal(run(false).status, 2);
  assert.equal(run(true).status, 0);
});

for (const [name, event] of [['a different event name', { hook_event_name: 'Stop' }], ['no event name', {}]]) {
  test(`a stop that carries an agent_id is a subagent stop even with ${name}`, (t) => {
    const repo = started(t, 's2');
    repo.write('big.go', numbered(151));
    const run = (active) => repo.script('check-file-length.mjs', ['--hook'], JSON.stringify({ session_id: 's2', agent_id: 'a1', stop_hook_active: active, ...event }));
    const first = run(false);
    assert.equal(first.status, 2);
    assert.match(first.stderr.trimEnd(), /return any other file to your caller as not yours\.$/);
    assert.doesNotMatch(first.stderr, /continuation/);
    assert.equal(run(true).status, 0);
  });
}
