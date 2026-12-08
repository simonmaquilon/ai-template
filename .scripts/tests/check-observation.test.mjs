// The Stop hook check-observation.mjs: it never blocks, and warns through systemMessage when a file of the configured
// web surfaces changed in the turn (after the turn marker of check-file-length.mjs) and .temp/playwright-cli/.observed is
// missing or older than the newest of them. A deleted file is the case of check-observation-deleted.test.mjs.

import assert from 'node:assert/strict';
import test from 'node:test';
import { OBSERVED, message, silent, touch, turn } from './check-observation-fixture.mjs';

test('a changed surface file with no observation warns with the files, the module and the phrase, and never decides', (t) => {
  const repo = turn(t);
  touch(repo, 'src/ui/app.tsx', 30);
  touch(repo, 'src/ui/new.tsx', 20);
  const text = message(repo.stop());
  assert.ok(text.includes('src/ui/app.tsx') && text.includes('src/ui/new.tsx'), text);
  assert.ok(text.includes('.agents/instructions/07-interface.md'), text);
  assert.ok(text.includes('observe it in the running application'), text);
  assert.match(text, /have no browser observation after their last change: src\/ui\/(app|new)\.tsx/);
  assert.match(text, /requires the agent to observe it/, 'written for the person, about the agent');
  assert.doesNotMatch(text, /util\.ts|README/);
});

test('an observation older than the newest changed surface file warns, and a newer one stays silent', (t) => {
  const repo = turn(t);
  touch(repo, 'src/ui/app.tsx', 50);
  touch(repo, 'styles/site.css', 20);
  touch(repo, OBSERVED, 30);
  assert.match(message(repo.stop()), /styles\/site\.css/);
  touch(repo, OBSERVED, 10);
  silent(repo.stop(), 'observed after the last change');
});

test('files that do not match the globs, or changed before the turn began, stay silent', (t) => {
  const repo = turn(t);
  touch(repo, 'README.md', 30);
  touch(repo, 'src/lib/util.ts', 30);
  silent(repo.stop(), 'no glob matches');
  touch(repo, 'src/ui/app.tsx', 120);
  silent(repo.stop(), 'the matching file changed before the turn marker');
});

test('at most five files are named, the newest ones, and the rest are counted', (t) => {
  const names = Array.from({ length: 7 }, (_, i) => `src/ui/page-${String.fromCharCode(97 + i)}.tsx`);
  const repo = turn(t);
  names.forEach((name, i) => touch(repo, name, 30 + i));
  const text = message(repo.stop());
  assert.deepEqual(names.filter((name) => text.includes(name)), names.slice(0, 5), text);
  assert.ok(text.includes(', and 2 more.'), text);
});

test('without surfaces, with an empty list or without the file, nothing is printed', (t) => {
  for (const config of [JSON.stringify({ command: ['node'] }), JSON.stringify({ surfaces: [] }), '{}', null]) {
    const repo = turn(t, { config });
    touch(repo, 'src/ui/app.tsx', 30);
    silent(repo.stop(), String(config));
  }
});

test('an invalid configuration file warns that it is invalid through systemMessage, without blocking', (t) => {
  const repo = turn(t, { config: '{ not json' });
  touch(repo, 'src/ui/app.tsx', 30);
  const text = message(repo.stop());
  assert.match(text, /observe\.config\.json/);
  assert.match(text, /invalid/i);
});

test('the hook says nothing without a session id or without the turn marker of its session, though a surface file changed', (t) => {
  const repo = turn(t);
  touch(repo, 'src/ui/app.tsx', 30);
  assert.match(message(repo.stop()), /src\/ui\/app\.tsx/, 'the known session warns');
  for (const input of [{}, { session_id: '' }, { session_id: 'other' }]) {
    silent(repo.script('check-observation.mjs', [], JSON.stringify(input)), JSON.stringify(input));
  }
});

test('the hook exits 0 and never emits a decision, whether the stop was continued or not', (t) => {
  const repo = turn(t);
  touch(repo, 'src/ui/app.tsx', 30);
  const result = repo.script('check-observation.mjs', [], JSON.stringify({ session_id: 's1', stop_hook_active: true }));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).decision, undefined);
});
