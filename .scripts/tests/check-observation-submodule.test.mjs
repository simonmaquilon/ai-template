// The observation hook counts a submodule on disk by the time of its folder. One that a sparse checkout leaves off the
// disk is no change, whatever the turn did beside it; one deleted in the turn is.

import assert from 'node:assert/strict';
import { existsSync, rmSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ago, message, silent, turn } from './check-observation-fixture.mjs';
import { addSubmodule } from './prompt-plan-nested-fixture.mjs';
import { ok } from './prompt-plan-written-types-fixture.mjs';

// A submodule in apps/web, which a surface names, as it stood before the turn began.
function project(t) {
  const repo = turn(t, { config: JSON.stringify({ command: ['node'], surfaces: ['apps/*'] }) });
  addSubmodule(repo, 'apps/web', { 'a.tsx': 'a\n' });
  for (const folder of ['apps/web', 'apps']) utimesSync(join(repo.dir, folder), ago(300), ago(300));
  silent(repo.stop(), 'before any change');
  return repo;
}

test('the observation hook says nothing of a submodule that a sparse checkout leaves off the disk', (t) => {
  const repo = project(t);
  ok(repo.git('submodule', 'deinit', '-q', '-f', 'apps/web'));
  ok(repo.git('sparse-checkout', 'set', '--cone', '.scripts', '.playwright', 'src', 'styles'));
  rmSync(join(repo.dir, 'apps'), { recursive: true, force: true });
  repo.write('new.txt', 'new\n');
  assert.equal(existsSync(join(repo.dir, 'apps')), false);
  silent(repo.stop(), 'a new file at the root');
});

test('the observation hook warns about a submodule deleted in the turn', (t) => {
  const repo = project(t);
  rmSync(join(repo.dir, 'apps', 'web'), { recursive: true });
  assert.match(message(repo.stop()), /apps\/web/);
});

test('the observation hook warns about a submodule on disk whose folder changed in the turn', (t) => {
  const repo = project(t);
  repo.write('apps/web/new.tsx', 'new\n');
  assert.match(message(repo.stop()), /apps\/web/);
});
