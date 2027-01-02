// The stop hooks read the project's changes unasked. A submodule holds no file of the project, and its configuration can
// name programs that git status there starts, so the hooks never ask it for its changes; the observation hook still
// warns about a submodule that a surface names, by the time of its folder.

import assert from 'node:assert/strict';
import { utimesSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ago, message, silent, turn } from './check-observation-fixture.mjs';
import { addSubmodule, programs } from './prompt-plan-nested-fixture.mjs';

const STOP = JSON.stringify({ session_id: 's1' });

test('the file length and observation hooks start no program that a submodule names', (t) => {
  const repo = turn(t);
  const { touch, started, control } = programs(repo);
  for (const [script, args] of [['check-file-length.mjs', ['--hook']], ['check-observation.mjs', []]]) {
    touch();
    const result = repo.script(script, args, STOP);
    assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
    assert.deepEqual(started(), [], script);
  }
  control();
});

for (const [what, stage] of [['a staged new file', true], ['an untracked new file', false]]) {
  test(`the observation hook warns about ${what} at the root of a submodule that a surface names`, (t) => {
    const repo = turn(t, { config: JSON.stringify({ command: ['node'], surfaces: ['vendor/*'] }) });
    addSubmodule(repo, 'vendor/widgets', { 'a.tsx': 'a\n' });
    // The submodule stood before the turn began.
    const folder = join(repo.dir, 'vendor', 'widgets');
    utimesSync(folder, ago(300), ago(300));
    silent(repo.stop(), 'before the new file');
    repo.write('vendor/widgets/new.tsx', 'new\n');
    if (stage) assert.equal(repo.git('-C', 'vendor/widgets', 'add', 'new.tsx').status, 0);
    assert.match(message(repo.stop()), /vendor\/widgets/);
  });
}
