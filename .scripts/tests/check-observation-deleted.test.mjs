// A deleted surface file, for the Stop hook check-observation.mjs: it takes the modification time of its closest
// existing folder, so it counts in the turn that deleted it and not in a later turn that leaves that folder's entries alone.

import assert from 'node:assert/strict';
import { rmSync, utimesSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { MARKER, OBSERVED, ago, message, silent, touch, turn } from './check-observation-fixture.mjs';

// Deletes a committed file or folder and sets the modification time of `folder` to `seconds` ago.
function remove(repo, path, seconds, folder = dirname(path)) {
  rmSync(join(repo.dir, path), { recursive: true });
  utimesSync(join(repo.dir, folder), ago(seconds), ago(seconds));
}

test('a deleted surface file counts with the modification time of its folder, so it warns until observed', (t) => {
  const repo = turn(t);
  remove(repo, 'src/ui/app.tsx', 30);
  touch(repo, OBSERVED, 90);
  assert.match(message(repo.stop()), /src\/ui\/app\.tsx/);
  touch(repo, OBSERVED, 10);
  silent(repo.stop(), 'observed after the deletion');
});

test('a deletion of a turn that no observation followed does not warn again in the next turn, whose marker is newer', (t) => {
  const repo = turn(t);
  remove(repo, 'src/ui/app.tsx', 30);
  assert.match(message(repo.stop()), /src\/ui\/app\.tsx/, 'turn 1 warns');
  touch(repo, MARKER, 5, String(ago(5).getTime()));
  silent(repo.stop(), 'turn 2 changed nothing');
});

test('a file deleted with its folders takes the modification time of the closest folder that still exists', (t) => {
  const repo = turn(t);
  remove(repo, 'src/ui', 120, 'src');
  silent(repo.stop(), 'the closest folder changed before the turn began');
  utimesSync(join(repo.dir, 'src'), ago(30), ago(30));
  assert.match(message(repo.stop()), /src\/ui\/app\.tsx/);
});
