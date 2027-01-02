// A listing of two spellings of one name, or of a name renamed only in case, shows a name that is no UTF-8 by its bytes,
// so the command the user takes it into names the file. core.ignorecase true gives Linux, which takes such a name, the
// refusals of a file system that ignores case.

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import test from 'node:test';
import { linux, ok, raw } from './prompt-plan-written-types-fixture.mjs';
import { patchPlan, run, startRepo } from './support.mjs';

// Names one byte per character, as a shell takes them and a listing shows them.
const LOWER = "$'a\\xff.txt'";
const UPPER = "$'A\\xff.txt'";
const bash = (repo, command) => ok(run('bash', ['-c', command], { cwd: repo.dir }));

function project(t, setup) {
  const repo = startRepo(t);
  writeFileSync(raw(repo, 'a\xff.txt'), 'lower\n');
  setup(repo);
  for (const args of [['add', '-A'], ['commit', '-q', '-m', 'names']]) ok(repo.git(...args));
  ok(repo.git('config', 'core.ignorecase', 'true'));
  return { repo, ...patchPlan(repo, ['01', '02']) };
}

// The refusal lists the names by their bytes, and never by those of the character that stands for one git cannot decode.
function listed(result, ...lines) {
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  for (const line of lines) assert.ok(result.stderr.split('\n').includes(`  ${line}`), `no line ${line} in:\n${result.stderr}`);
  assert.doesNotMatch(result.stderr, /\\xef\\xbf\\xbd/);
}

test('prompt-plan case bytes: a second spelling added to the index is listed by its bytes', { skip: linux }, (t) => {
  const { repo, patch } = project(t, () => {});
  bash(repo, `printf 'upper\\n' > ${UPPER} && git update-index --add -- ${UPPER}`);
  listed(patch('record', '01', 'before'), `${UPPER} (beside ${LOWER})`);
});

// A deletion, since on Linux core.ignorecase true keeps git add from taking new content for the second spelling.
test('prompt-plan case bytes: a deletion of one of two spellings a history tracks is listed by its bytes', { skip: linux }, (t) => {
  const { repo, patch } = project(t, (made) => writeFileSync(raw(made, 'A\xff.txt'), 'upper\n'));
  ok(patch('record', '01', 'before'));
  bash(repo, `git rm -q -- ${UPPER}`);
  listed(patch('record', '01', 'after'), UPPER);
});

test('prompt-plan case bytes: a rename that only changes case is listed by its bytes', { skip: linux }, (t) => {
  const { repo, patch } = project(t, () => {});
  ok(patch('record', '01', 'before'));
  bash(repo, `git mv -- ${LOWER} ${UPPER}`);
  listed(patch('record', '01', 'after'), `${LOWER} -> ${UPPER}`);
});

test('prompt-plan case bytes: a case change across fragments is listed by its bytes', { skip: linux }, (t) => {
  const { repo, patch } = project(t, () => {});
  ok(patch('record', '01', 'before'));
  bash(repo, `git rm -q -- ${LOWER}`);
  ok(patch('record', '01', 'after'));
  ok(patch('record', '02', 'before'));
  bash(repo, `printf 'upper\\n' > ${UPPER} && git add -- ${UPPER}`);
  listed(patch('record', '02', 'after'), `earlier fragment 01: ${LOWER} -> ${UPPER}`);
});
